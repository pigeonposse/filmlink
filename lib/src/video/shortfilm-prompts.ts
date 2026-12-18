/**
 * shortfilm-prompts.ts — assemble the per-shot prompts.
 *
 * Reuses the illustration pipeline's "inspire, don't copy" conditioning: the
 * concept references and each character's reference images are distilled into a
 * feature sheet (palette/light/medium/objects), and that conditioning is folded
 * into every shot prompt so the film shares the references' qualities without
 * reproducing them. Character names carry their own conditioning so a character
 * stays visually consistent across shots.
 */

import type { VideoShot, ShortfilmPlan } from './video-types';

export interface ShotConditioning {
  /** Inspire-not-copy block distilled from the concept references. */
  styleConditioning: string;
  /** Inspire-not-copy block per character name. */
  characterConditioning: Record<string, string>;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** The keyframe (first-frame) image prompt for a shot. */
export function keyframePrompt(shot: VideoShot, plan: ShortfilmPlan, cond: ShotConditioning): string {
  const chars = shot.characters
    .map(name => cond.characterConditioning[name] ? `${name}: ${clip(cond.characterConditioning[name], 260)}` : name)
    .filter(Boolean);
  return [
    `A single cinematic frame (film still, not a photo of a screen).`,
    plan.style ? `FILM STYLE (render the whole frame in it): ${clip(plan.style, 300)}` : '',
    `SHOT: ${shot.shotType}. ${clip(shot.keyframePrompt, 600)}`,
    shot.mood ? `Mood: ${shot.mood}.` : '',
    chars.length ? `CHARACTERS in frame (keep them consistent; inspire from their references, never copy them):\n${chars.map(c => `• ${c}`).join('\n')}` : '',
    cond.styleConditioning ? clip(cond.styleConditioning, 650) : '',
    `Composition purposeful and readable; a single coherent light source. No text, no watermark.`,
  ].filter(Boolean).join('\n').slice(0, 3500);
}

/** The motion/edit prompt for the video stage (base clip + Aleph refine). */
export function videoPrompt(shot: VideoShot, plan: ShortfilmPlan): string {
  return [
    clip(shot.videoPrompt || shot.action, 400),
    `Camera: ${shot.cameraMove}. Shot: ${shot.shotType}.`,
    shot.mood ? `Keep the mood: ${shot.mood}.` : '',
    plan.style ? `Hold the film's look: ${clip(plan.style, 200)}.` : '',
    `Natural, continuous motion; no morphing, no flicker, no text overlay.`,
  ].filter(Boolean).join(' ').slice(0, 900);
}

/** The Aleph edit prompt: refine the base clip toward the film's look and characters. */
export function alephEditPrompt(shot: VideoShot, plan: ShortfilmPlan, cond: ShotConditioning): string {
  const chars = shot.characters.filter(n => cond.characterConditioning[n]);
  return [
    `Refine this shot to the film's look and keep it consistent with the reference keyframes.`,
    plan.style ? `Film style: ${clip(plan.style, 220)}.` : '',
    chars.length ? `Keep these characters on-model from the keyframe references: ${chars.join(', ')}.` : '',
    shot.mood ? `Mood: ${shot.mood}.` : '',
    `Preserve the action and camera move; do not add text, logos or new characters.`,
  ].filter(Boolean).join(' ').slice(0, 900);
}
