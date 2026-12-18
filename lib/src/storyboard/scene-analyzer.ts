/**
 * scene-analyzer.ts — one scene in, a shot breakdown out.
 *
 * WHY THE FRAME COUNT IS NOT FIXED
 * A three-line transition and a five-page confrontation are not the same job.
 * Boarding both at "N shots per scene" either wastes panels on the first or
 * flattens the second into uselessness — and the second is the one the director
 * actually needs boarded. So each scene is weighed first, and the weights decide
 * how many frames it earns.
 *
 * The weights are asked for explicitly rather than left implicit in the prose,
 * because a model told to "decide how many shots this needs" will drift towards
 * a comfortable average. Made to score tension, action density, dialogue weight,
 * character count and visual richness first, its own numbers then justify the
 * breakdown — and the numbers travel to the PDF, so a director can see why a
 * scene got twelve frames instead of four.
 *
 * The scene is analysed ALONE. It never sees its neighbours, which keeps a
 * dramatic scene from bleeding its intensity into the quiet one after it.
 */

import { callClaudeJSON } from '@/lib/services/ai-client';
import { detectLanguage } from '@/lib/utils/detect-language';
import { splitLongScene, isSlugline, type RawScene } from './scene-splitter';
import { parseScript, taggedText } from './script-parser';
import type { Shot } from './storyboard-types';
import type { SceneHint } from './engine-hints';
import { bibleForPlanner, type Bible } from './production-bible';
import { CINEMATIC_GRAMMAR } from './plan-repair';

const LANG_NAMES: Record<string, string> = {
  es: 'Spanish', en: 'English', fr: 'French', de: 'German', pt: 'Portuguese', it: 'Italian',
};

export interface SceneWeights {
  /** 0-10. How much dramatic pressure the scene carries. */
  tension: number;
  /** 0-10. How much physically happens. */
  action_density: number;
  /** 0-10. How much of the scene's meaning is carried by what is said. */
  dialogue_weight: number;
  /** 0-10. How much there is to look at. */
  visual_richness: number;
  /** How many people are meaningfully present. */
  character_count: number;
  /** 0-10, the analyst's overall verdict. Drives the frame budget. */
  overall_importance: number;
}

export interface AnalyzedScene {
  index: number;
  heading: string;
  location: string;
  time: string;
  weights: SceneWeights;
  /** Why this scene earned the number of frames it got. */
  rationale: string;
  shots: Shot[];
}

/**
 * How many frames a scene may have, from its own weights.
 *
 * A floor of three so even a transition is boarded rather than skipped, and a
 * ceiling that rises with importance so a climax can legitimately take fifteen.
 * The model is given this as a range, not a number: it still decides, but it
 * cannot quietly settle on the same count for every scene.
 */
export function frameBudget(w: Partial<SceneWeights>): { min: number; max: number } {
  const importance = w.overall_importance ?? 5;
  const density    = Math.max(w.action_density ?? 0, w.tension ?? 0);
  const heat = (importance + density) / 2;          // 0-10

  if (heat >= 8.5) return { min: 8,  max: 18 };     // climax, set piece
  if (heat >= 6.5) return { min: 6,  max: 12 };
  if (heat >= 4.5) return { min: 4,  max: 8  };
  return              { min: 3,  max: 6  };         // transition, short beat
}

type Analysis = {
  location?: string;
  time?: string;
  weights?: Partial<SceneWeights>;
  rationale?: string;
  key_frames?: {
    description?: string;
    shot_type?: string;
    camera_movement?: string;
    characters?: string[];
    main_action?: string;
    dialogue?: string;
    emotional_beat?: string;
    visual_weight?: number;
    reason?: string;
    camera_position?: string;
    composition?: string;
  }[];
};

const num = (v: unknown, dflt: number, hi = 10) =>
  (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(hi, v)) : dflt);

/**
 * Weigh one scene, then break it into the frames those weights justify.
 *
 * Both happen in a single request: splitting them would double the cost and
 * make the model re-read the scene to apply its own judgement to it.
 */
export async function analyzeScene(scene: RawScene, langName: string, hint?: SceneHint, bible?: Bible): Promise<AnalyzedScene> {
  // A scene too long for one request is analysed in ordered parts and stitched,
  // rather than truncated.
  const parts = splitLongScene(scene.body);
  const collected: Shot[] = [];
  let meta: Analysis = {};

  for (let pi = 0; pi < parts.length; pi++) {
    const partNote = parts.length > 1
      ? `\nThis is part ${pi + 1} of ${parts.length} of a long scene. Board only what is in THIS part; the other parts are handled separately.`
      : '';

    const res = await callClaudeJSON<Analysis>({
      label: `storyboard/scene-${scene.index}${parts.length > 1 ? `-${pi + 1}` : ''}`,
      max_tokens: 8000,
      prompt: `You are a film director and storyboard artist with twenty years of experience.
Write every text value in ${langName}.

Weigh this scene, then break it into the shots it actually needs.

HOW MANY SHOTS: there is NO fixed number. Weigh the scene first, then let the
weights decide. A quiet transition earns three or four; a confrontation, a
chase or a revelation can legitimately earn twelve, fifteen or more. Never
settle on a comfortable average — a scene that deserves fifteen and gets five
is a scene the director cannot shoot from your board.

BREAK DENSE MOMENTS DOWN. A fight, a reveal or a sharp emotional turn is not one
frame: it is a small sequence of consecutive frames. Any moment you score above
9 for visual weight gets several frames, not one.

ALWAYS give its own frame to: a character entering or leaving, a change of
place within the scene, and the first look at anything the scene is about.

SHOOT IT LIKE A FILM. Vary the shot sizes and the camera deliberately — do not
repeat the same size twice in a row without a reason. Every frame must be
drawable: describe what is IN THE FRAME, not what a character feels or knows.

${hint ? `THIS SCENE WAS ALREADY READ BY CODE — do not re-weigh it. Tension ${hint.weights.tension}/10, action ${hint.weights.action_density}/10, dialogue ${hint.weights.dialogue_weight}/10, visual richness ${hint.weights.visual_richness}/10, ${hint.cast.length} speaking character(s)${hint.cast.length ? ` (${hint.cast.slice(0, 6).join(', ')})` : ''}.
It earns between ${hint.budget.min} and ${hint.budget.max} frames${parts.length > 1 ? ' across the whole scene (split them over its parts)' : ''}.
MOMENTS THE READING FOUND, in order — each deserves a frame unless it cannot be drawn; add the frames the budget still allows (entrances, exits, changes of place, the first look at something):
${hint.moments.map((m, i) => `${i + 1}) ${m}`).join('\n')}

` : ''}${bible ? bibleForPlanner(bible) + '\n\n' : ''}${CINEMATIC_GRAMMAR}

SCENE HEADING: ${scene.heading || '(none — treat as a continuous passage)'}

The scene is TAGGED by element, so you can tell action from dialogue without
guessing. Board the action and the moments the dialogue creates; never draw the
tags themselves.

SCENE:
"""
${taggedText(parseScript(parts[pi], isSlugline))}
"""${partNote}

Return ONLY valid JSON:
{
  "location": "where this happens, from the heading or the text",
  "time": "day/night/dawn… as stated, or empty",${hint ? '' : `
  "weights": {
    "tension": 0-10,
    "action_density": 0-10,
    "dialogue_weight": 0-10,
    "visual_richness": 0-10,
    "character_count": 0-20,
    "overall_importance": 0-10
  },
  "rationale": "one sentence: why this scene earns the number of frames you gave it",`}
  "key_frames": [
    {
      "description": "what is visible in the frame — drawable, concrete",
      "shot_type": "Wide shot | Medium | Close-up | Extreme close-up | Over-the-shoulder | Two-shot | Insert…",
      "camera_movement": "static | slow pan left | tracking | handheld | crane down | push in…",
      "camera_position": "where the camera is: behind whom, at what height and distance, looking toward what",
      "composition": "who is where in the frame, the foreground object, the depth behind, the eyelines",
      "characters": ["who is in frame"],
      "main_action": "the single action this frame freezes",
      "dialogue": "the key line spoken here, or empty",
      "emotional_beat": "the feeling this frame carries",
      "visual_weight": 0-10,
      "reason": "why this moment deserves a frame"
    }
  ]
}`,
    });

    if (pi === 0) meta = res;
    for (const f of res.key_frames ?? []) {
      if (!f?.description && !f?.main_action) continue;
      collected.push({
        shotNumber: 0,                       // numbered once the whole script is in
        scene: scene.heading || meta.location || '',
        shotType: f.shot_type ?? '',
        camera: f.camera_movement ?? '',
        action: (f.description || f.main_action || '').trim(),
        dialogue: f.dialogue?.trim() || undefined,
        characters: f.characters?.filter(Boolean) ?? [],
        emotionalBeat: f.emotional_beat ?? '',
        visualWeight: num(f.visual_weight, 5),
        reason: f.reason ?? '',
        cameraPosition: f.camera_position?.trim() || undefined,
        composition: f.composition?.trim() || undefined,
      });
    }
  }

  const w = hint ? hint.weights : (meta.weights ?? {});
  return {
    index: scene.index,
    heading: scene.heading,
    location: meta.location ?? '',
    time: meta.time ?? '',
    weights: {
      tension:            num(w.tension, 5),
      action_density:     num(w.action_density, 5),
      dialogue_weight:    num(w.dialogue_weight, 5),
      visual_richness:    num(w.visual_richness, 5),
      character_count:    num(w.character_count, 1, 20),
      overall_importance: num(w.overall_importance, 5),
    },
    rationale: hint ? hint.rationale : (meta.rationale ?? ''),
    shots: collected,
  };
}

export function languageNameFor(script: string): string {
  return LANG_NAMES[detectLanguage(script)] ?? 'the source language';
}
