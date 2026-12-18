/**
 * plan-repair.ts — a plan that breaks its own bible is mended before a single image is bought.
 * Only the flagged frames are rewritten (a person who is not there, a prop that must stay out of sight, a third face in a row); the rest of the board is left as it is.
 */
import { callClaudeJSON } from '@/lib/services/ai-client';
import { bibleForPlanner, validatePlan, type Bible, type PlanIssue } from './production-bible';
import type { Shot } from './storyboard-types';

export const CINEMATIC_GRAMMAR = `CINEMATIC GRAMMAR (applies to every frame):
- Establish the space first and keep ONE geography for the whole scene: say who sits or stands where (screen left / right) and never change it.
- A conversation between two people is covered with two-shots and over-the-shoulder pairs (shot / reverse shot, same screen direction, never crossing the line), NOT face after face. A close-up is for a turn, a reveal or a reaction; never more than two in a row.
- Every frame says where the CAMERA is (behind whom, at what height and distance, looking toward what) and how the frame is COMPOSED (who is where in it, a foreground object, the depth behind, the eyelines).
- Props that matter get an insert; what is only heard gets the reaction, not the source.
- Add nothing that the script or the author's notes do not say.`;

type Fix = { shot?: number; description?: string; shot_type?: string; camera_movement?: string; camera_position?: string; composition?: string; characters?: string[]; main_action?: string; dialogue?: string; emotional_beat?: string; visual_weight?: number; reason?: string };
export async function repairPlan(shots: Shot[], issues: PlanIssue[], bible: Bible, langName: string): Promise<Shot[]> {
  if (!issues.length) return shots;
  const flagged = [...new Set(issues.filter(i => i.kind !== 'ending not boarded').map(i => i.shot))], ending = issues.filter(i => i.kind === 'ending not boarded');
  const res = await callClaudeJSON<{ frames?: Fix[]; append?: Fix[] }>({
    label: 'storyboard/repair-plan', max_tokens: 5000,
    prompt: `You are a film director and storyboard artist. Write every text value in ${langName}.

${bibleForPlanner(bible)}

${CINEMATIC_GRAMMAR}

The plan below breaks the rules above in the frames listed under PROBLEMS. Rewrite ONLY those frames so that they obey them, keeping their place in the story and what the script says happens there.

PLAN:
${shots.map(s => `${s.shotNumber}) ${[s.shotType, s.camera].filter(Boolean).join(', ')} — ${s.action.slice(0, 170)}${s.dialogue ? ` [«${s.dialogue.slice(0, 50)}»]` : ''}`).join('\n')}

PROBLEMS:
${issues.map(i => `- frame ${i.shot}: ${i.kind} — ${i.detail}`).join('\n')}

For a frame that showed what must stay out of sight, board the REACTION, the place the sound comes from, or the hand and the body language that imply it. For a third face in a row, change the size or the angle (two-shot, over-the-shoulder, insert, wide) while keeping the beat. For a flipped screen side, redraw the frame with each person on the side they have in the rest of the scene (in an over-the-shoulder, the foreground shoulder is on that person's own side). For an ending that is not boarded, ADD closing frames in "append" (after the last frame) for exactly what is missing (a fade to black, the last image), and never show what the bible keeps out of sight.

Return ONLY valid JSON: {"frames":[{"shot": frame number, "description":"what is visible, drawable and concrete","shot_type":"…","camera_movement":"…","camera_position":"where the camera is","composition":"how the frame is composed","characters":["who is in frame"],"main_action":"…","dialogue":"a line copied from the scene or empty","emotional_beat":"…","visual_weight":0-10,"reason":"…"}]}  (only frames ${flagged.join(', ') || 'none'}); and, only if the PROBLEMS mention an ending, an "append" array with the closing frames in the same format, no "shot" number.`,
  });
  const by = new Map<number, Fix>((res.frames ?? []).filter(f => f && Number.isFinite(Number(f.shot))).map(f => [Number(f.shot), f]));
  const mk = (f: Fix, n: number): Shot => ({ shotNumber: n, scene: shots[shots.length - 1]?.scene, shotType: f.shot_type ?? '', camera: f.camera_movement ?? '', action: (f.description || f.main_action || '').trim(), dialogue: f.dialogue?.trim() || undefined, characters: f.characters?.filter(Boolean) ?? [], emotionalBeat: f.emotional_beat ?? '', visualWeight: Number.isFinite(Number(f.visual_weight)) ? Number(f.visual_weight) : 6, cameraPosition: f.camera_position, composition: f.composition, reason: `(corregido: final sin tablear) ${f.reason ?? ''}`.trim() });
  const appended = ending.length ? (res.append ?? []).filter(f => f && (f.description || f.main_action)).slice(0, 3).map((f, i) => mk(f, shots.length + i + 1)) : [];
  return [...shots.map(s => { const f = by.get(s.shotNumber); if (!f || !(f.description || f.main_action)) return s;
    return { ...s, shotType: f.shot_type ?? s.shotType, camera: f.camera_movement ?? s.camera, action: (f.description || f.main_action || s.action).trim(), cameraPosition: f.camera_position, composition: f.composition, characters: f.characters?.filter(Boolean) ?? s.characters, dialogue: f.dialogue?.trim() || s.dialogue, emotionalBeat: f.emotional_beat ?? s.emotionalBeat, visualWeight: Number.isFinite(Number(f.visual_weight)) ? Number(f.visual_weight) : s.visualWeight, reason: `(corregido: ${issues.filter(i => i.shot === s.shotNumber).map(i => i.kind).join(', ')}) ${f.reason ?? ''}`.trim() }; }), ...appended];
}
/** validate, repair once, validate again: what is left is reported, never hidden */
export async function checkAndRepair(shots: Shot[], bible: Bible, langName: string, sceneBody?: string): Promise<{ shots: Shot[]; before: PlanIssue[]; after: PlanIssue[] }> {
  // the order check (orderPlan) is NOT applied here: placing a frame in the script by shared words moved the closing black frame to the middle of the plan in tests, so a plan is never reordered automatically
  const before = validatePlan(shots, bible, sceneBody); if (!before.length) return { shots, before, after: [] };
  let fixed = shots; try { fixed = await repairPlan(shots, before, bible, langName); } catch (e) { console.error('[plan-repair] failed:', (e as Error).message); }
  const renum = fixed.map((s, i) => ({ ...s, shotNumber: i + 1 }));
  return { shots: renum, before, after: validatePlan(renum, bible, sceneBody) };
}
