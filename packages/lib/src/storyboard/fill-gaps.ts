/**
 * fill-gaps.ts — the second pass of the storyboard.
 *
 * A scene whose board is thinner than the scene itself (the audit's own minimum) gets the moments it left out. The model is shown the frames already planned and asks only for the missing ones:
 * above all how the scene CLOSES, what the script itself prescribes for the camera (a view from the ceiling), props that change (a weapon reloaded, a glass refilled) and reactions, each placed
 * after the planned frame it follows. Nothing may come from outside the scene: a spoken line that is not in the scene text is dropped.
 */
import { callClaudeJSON } from '@/lib/services/ai-client';
import { isSlugline, type RawScene } from './scene-splitter';
import { parseScript, taggedText } from './script-parser';
import type { AnalyzedScene } from './scene-analyzer';
import type { Shot } from './storyboard-types';
import { bibleForPlanner, type Bible } from './production-bible';
import { CINEMATIC_GRAMMAR } from './plan-repair';

type Frame = { camera_position?: string; composition?: string; after?: number; description?: string; shot_type?: string; camera_movement?: string; characters?: string[]; main_action?: string; dialogue?: string; emotional_beat?: string; visual_weight?: number; reason?: string };
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();

export async function fillGaps(scene: RawScene, current: AnalyzedScene, need: number, langName: string, bible?: Bible): Promise<AnalyzedScene> {
  if (current.shots.length >= need) return current;
  const missing = Math.max(1, Math.min(12, need - current.shots.length)), sceneNorm = norm(scene.body);
  const res = await callClaudeJSON<{ frames?: Frame[] }>({
    label: `storyboard/gaps-${scene.index}`, max_tokens: 6000,
    prompt: `You are a film director and storyboard artist. Write every text value in ${langName}.

The board for this scene has ${current.shots.length} frames and the scene needs at least ${need}. Find the moments of the scene that are NOT boarded yet and return ONLY those missing frames (about ${missing}, no more than ${missing + 2}).

Look first at: how the scene ENDS (its last actions, the last image, a closing line); camera or point of view the script itself prescribes (e.g. «from the ceiling»); a prop that changes state (a weapon reloaded, a glass refilled); a character's reaction, entrance or exit; a change of place or of light. Do NOT repeat a moment already boarded and do NOT invent: every frame must be something the scene text says or directly implies. A spoken line must be copied from the scene.

${bible ? bibleForPlanner(bible) + '\n\n' : ''}${CINEMATIC_GRAMMAR}

FRAMES ALREADY PLANNED, in order:
${current.shots.map((s, i) => `${i + 1}) ${[s.shotType, s.camera].filter(Boolean).join(', ')} — ${s.action.slice(0, 140)}${s.dialogue ? ` [«${s.dialogue.slice(0, 60)}»]` : ''}`).join('\n')}

SCENE:
"""
${taggedText(parseScript(scene.body, isSlugline))}
"""

Return ONLY valid JSON: {"frames":[{"after": number of the planned frame this one follows in the scene's order (0 = before the first), "description":"what is visible, drawable and concrete","shot_type":"…","camera_movement":"…","camera_position":"where the camera is","composition":"how the frame is composed","characters":["who is in frame"],"main_action":"the single action this frame freezes","dialogue":"a line copied from the scene, or empty","emotional_beat":"…","visual_weight":0-10,"reason":"which part of the scene this frame covers"}]}`,
  });
  const n = current.shots.length;
  const added = (res.frames ?? []).filter(f => f && (f.description || f.main_action)).slice(0, missing + 2).map(f => ({
    after: Math.max(0, Math.min(n, Math.round(Number(f.after)) || n)),
    shot: { shotNumber: 0, scene: current.heading, shotType: f.shot_type ?? '', camera: f.camera_movement ?? '', action: (f.description || f.main_action || '').trim(),
      dialogue: f.dialogue && sceneNorm.includes(norm(f.dialogue)) ? f.dialogue.trim() : undefined, characters: f.characters?.filter(Boolean) ?? [], emotionalBeat: f.emotional_beat ?? '',
      cameraPosition: f.camera_position?.trim() || undefined, composition: f.composition?.trim() || undefined, visualWeight: Math.max(0, Math.min(10, Number(f.visual_weight) || 5)), reason: `(completa un hueco) ${f.reason ?? ''}`.trim() } as Shot,
  }));
  const out: Shot[] = [];
  for (let i = 0; i <= n; i++) { for (const a of added.filter(x => x.after === i)) out.push(a.shot); if (i < n) out.push(current.shots[i]); }
  return { ...current, shots: out, rationale: `${current.rationale}${added.length ? ` · segunda pasada: ${added.length} planos que faltaban` : ''}`.trim() };
}
