/**
 * shortfilm-breakdown.ts — script → a shot plan for video.
 *
 * This is the "storyboard, but for video" stage. It reuses the tools already
 * built so the model works on STRUCTURE, not flat prose:
 *   • splitScenes()   — cut the script on its own sluglines (every scene).
 *   • tagForPrompt()  — the schematisation layer: the model is handed the text
 *     already tagged by element (scene / action / dialogue) plus counted facts,
 *     so it reasons about meaning, not layout.
 * Each scene is then broken into video SHOTS: what happens, shot grammar, the
 * keyframe (first frame) and the motion prompt, weighted by the scene's charge.
 */

import { splitScenes } from '@/lib/storyboard/scene-splitter';
import { tagForPrompt } from '@/lib/utils/tagged-input';
import { detectLanguage } from '@/lib/utils/detect-language';
import { callClaudeJSON } from '@/lib/services/ai-client';
import type { VideoShot, ShortfilmPlan, ShortfilmOptions } from './video-types';

interface RawShot {
  action: string; shot_type: string; camera_move: string; mood: string;
  characters: string[]; duration_sec: number; keyframe_prompt: string; video_prompt: string;
}

const LANG = (l: string) => (l.startsWith('es') ? 'español' : l.startsWith('fr') ? 'français' : 'English');

/** Header pass: title, logline and the film's overall visual style. */
async function buildHeader(taggedDigest: string, lang: string, characterNames: string[]): Promise<{ title: string; logline: string; style: string }> {
  try {
    return await callClaudeJSON<{ title: string; logline: string; style: string }>({
      label: 'shortfilm-header',
      max_tokens: 800,
      prompt:
`You are a film director planning a shortfilm from this material. Write EVERY value in ${LANG(lang)}.
${characterNames.length ? `The user's characters: ${characterNames.join(', ')}.` : ''}

${taggedDigest.slice(0, 6000)}

Return ONLY JSON:
{ "title": "a working title", "logline": "one sentence", "style": "the film's overall visual style in 1-2 sentences: palette, light, texture, era, mood" }`,
    });
  } catch { return { title: 'Shortfilm', logline: '', style: '' }; }
}

/** Break ONE scene into its video shots. */
async function shotsForScene(sceneBody: string, heading: string, style: string, lang: string, characterNames: string[]): Promise<RawShot[]> {
  try {
    const res = await callClaudeJSON<{ shots: RawShot[] }>({
      label: 'shortfilm-scene',
      max_tokens: 3000,
      prompt:
`You are a director breaking a scene into the shots a video generator will produce. Write EVERY value in ${LANG(lang)}.
FILM STYLE (keep every shot in it): ${style || 'consistent, cinematic'}
${characterNames.length ? `Characters that may appear (use these exact names): ${characterNames.join(', ')}.` : ''}

SCENE — ${heading}
"""
${sceneBody.slice(0, 4000)}
"""

Break it into 1–6 shots, ordered. For each shot give:
- action: what literally happens in this shot (ground truth, no invention)
- shot_type: wide | full | medium | medium close-up | close-up | insert
- camera_move: static | pan | tilt | dolly in | dolly out | tracking | handheld | crane
- mood: the emotional tone of the shot
- characters: which of the named characters are in frame (subset, or [])
- duration_sec: 3–8 (how long the shot lasts)
- keyframe_prompt: a rich description of the FIRST FRAME (composition, subject, light, palette) — an image prompt, in the film style
- video_prompt: what MOVES and how during the shot (subject motion + camera), one or two sentences

Return ONLY JSON: { "shots": [ { ...as above... } ] }`,
    });
    return Array.isArray(res.shots) ? res.shots : [];
  } catch (e) {
    console.error(`[shortfilm-breakdown] scene "${heading}" failed:`, (e as Error).message);
    return [];
  }
}

const CONCURRENCY = 3;

export async function breakdownScript(
  text: string,
  characterNames: string[],
  opts: ShortfilmOptions = {},
  onProgress?: (msg: string, pct: number) => void,
): Promise<ShortfilmPlan> {
  const lang = opts.lang ?? detectLanguage(text);
  const scenes = splitScenes(text);
  if (scenes.length === 0) throw new Error('No scenes detected in the document.');

  // Schematised digest (tagged + counted) drives the header pass.
  const tagged = tagForPrompt(text, 6000);
  onProgress?.('Understanding the work (schematised, not flat text)…', 8);
  const header = await buildHeader(tagged.block, lang, characterNames);

  // Per-scene shot breakdown, bounded concurrency.
  const perScene = new Array<RawShot[]>(scenes.length);
  let next = 0, done = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= scenes.length) return;
      perScene[i] = await shotsForScene(scenes[i].body, scenes[i].heading || `Scene ${i + 1}`, header.style, lang, characterNames);
      done++;
      onProgress?.(`Breaking down scene ${done}/${scenes.length}…`, 8 + Math.round((done / scenes.length) * 40));
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, scenes.length) }, worker));

  // Flatten into a global, weight-ordered shot list.
  const shots: VideoShot[] = [];
  let gi = 0;
  const n = Math.max(1, scenes.length);
  for (let s = 0; s < scenes.length; s++) {
    const position = (s + 0.5) / n;
    for (const r of perScene[s] ?? []) {
      shots.push({
        index: gi++, sceneIndex: s, heading: scenes[s].heading || `Scene ${s + 1}`, position,
        action: r.action ?? '', shotType: r.shot_type ?? 'medium', cameraMove: r.camera_move ?? 'static',
        mood: r.mood ?? '', characters: Array.isArray(r.characters) ? r.characters : [],
        durationSec: Math.max(3, Math.min(8, Math.round(r.duration_sec || 5))),
        keyframePrompt: r.keyframe_prompt ?? r.action ?? '', videoPrompt: r.video_prompt ?? '',
      });
    }
  }
  if (shots.length === 0) throw new Error('The breakdown produced no shots.');

  const capped = opts.maxShots && opts.maxShots > 0 ? shots.slice(0, opts.maxShots) : shots;
  capped.forEach((sh, i) => { sh.index = i; });

  return {
    title: header.title || 'Shortfilm',
    logline: header.logline || '',
    style: header.style || '',
    shots: capped,
    totalSeconds: capped.reduce((a, s) => a + s.durationSec, 0),
  };
}
