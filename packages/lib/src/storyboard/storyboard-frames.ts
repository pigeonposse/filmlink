/**
 * storyboard-frames.ts — draw one black-and-white frame per shot.
 *
 * A storyboard is not illustration. It has no style to choose: it is the
 * industry's own drafting language — clean black line on white, grey wash for
 * volume, readable at a glance, disposable. Nothing here is configurable by the
 * author, on purpose. A "styled" storyboard is a worse storyboard, because the
 * whole point is that a director, a DP and a gaffer can all read the staging
 * without the drawing getting in the way.
 *
 * COMPLETENESS IS THE CONTRACT
 * Every shot in the list gets a frame, in order, one at a time. A shot whose
 * render fails is retried, and if it still fails it is recorded as a failure
 * rather than silently dropped — a storyboard with a missing shot number is
 * worse than useless on a set, because the gap is invisible until someone is
 * standing there looking for a shot that was never drawn.
 */

import { renderWithIdeogram } from '@/lib/pipeline/image-client';
import type { Shot } from './storyboard-types';
import { bibleForImage, stripHidden, type Bible } from './production-bible';

/**
 * The drafting language, fixed. Written once and prepended to every frame so
 * the whole board is drawn in a single consistent hand.
 */
const STORYBOARD_STYLE =
  'Black and white STORYBOARD panel in the standard film-industry drafting style. ' +
  'Clean confident black ink line art on white, light grey marker shading for volume and depth, ' +
  'no colour whatsoever, no rendering flourish, no painterly texture, no photorealism. ' +
  'Clear readable staging: the viewer must instantly understand who is where, facing which way, ' +
  'and what the camera is doing. Simple backgrounds — only what defines the space. ' +
  'Figures drawn with correct anatomy and clear silhouettes, faces indicated rather than detailed. ' +
  'This is a working production drawing, not an illustration.';

const NEGATIVE =
  'No colour, no text, no speech bubbles, no captions, no watermark, no signature, ' +
  'no frame borders drawn inside the image, no photorealism, no anime styling.';

/** Attempts per shot before it is recorded as failed. */
const ATTEMPTS = 3;

export interface StoryboardFrame {
  shotNumber: number;
  /** Rendered image URL, or undefined when every attempt failed. */
  url?: string;
  error?: string;
}

/**
 * When the image model refuses a frame for graphic violence, the frame is drawn again with the violence IMPLIED, as a production sketch would: level 1 turns blood and wounds into a dark stain or a mark and asks
 * for the consequence rather than the act; level 2 draws only the reaction (the face, the gesture) with the cause out of frame. A refused frame is never simply lost.
 */
const GRAPHIC: [RegExp, string][] = [
  [/empapad[oa]s? en sangre|ensangrentad[oa]s?|bañad[oa]s? en (?:su propia )?sangre|cubiert[oa]s? de sangre|sangrante/gi, 'manchada de oscuro'], [/sangre/gi, 'una mancha oscura'],
  [/herida abierta|herida|heridas/gi, 'una marca'], [/blood-soaked|bloody|covered in blood|blood|bleeding/gi, 'a dark stain'], [/open wound|wound/gi, 'a mark'],
];
const soften1 = (t: string) => GRAPHIC.reduce((x, [re, to]) => x.replace(re, to), t).replace(/ensangrentad[oa]s?|gotea\w*|gotas?\b|bañad[oa]s?|empapad[oa]s?|drip\w*|soaked/gi, 'oscurecid$&'.slice(0, 0) + 'manchad' + 'a');
const IMPLIED = 'KEEP IT RESTRAINED AND IMPLIED, as a quiet production sketch: show the consequence and the reaction, never the act — a dark stain on cloth, a hand pressed to the body, a face, a shadow.';   // it names none of the words that raised the refusal (blood, wound, weapon): a negated word still reaches the filter
/** Turn one shot into the drawing instruction for its frame. `soften` (0–2) is raised only after the image model refused the frame. */
export function framePrompt(shot: Shot, soften = 0, bible?: Bible): string {
  const camera = [shot.shotType, shot.camera].filter(Boolean).join(', ');
  const action = soften === 0 ? stripHidden(shot.action, bible) : soften === 1 ? GRAPHIC.reduce((t, [re, to]) => t.replace(re, to), shot.action) : `Close-up on ${(shot.characters ?? []).join(' and ') || 'the character'}: the reaction on the face (shock, stillness); what causes it stays out of frame.`;
  return [
    STORYBOARD_STYLE,
    camera ? `CAMERA: ${camera}.` : '',
    shot.scene ? `SCENE: ${shot.scene}.` : '',
    bible ? bibleForImage(bible) : '',
    shot.cameraPosition ? `CAMERA POSITION: ${soften ? soften1(shot.cameraPosition) : shot.cameraPosition}.` : '',
    shot.composition && soften < 2 ? `COMPOSITION: ${soften ? soften1(stripHidden(shot.composition, bible)) : stripHidden(shot.composition, bible)}.` : '',   // the composition carried the refused words too: it is softened at level 1 and left out at level 2
    `ACTION IN FRAME (draw exactly this and nothing else): ${action}`,
    soften ? IMPLIED : '',
    NEGATIVE,
  ].filter(Boolean).join('\n');
}

/**
 * Render every shot, in order, one at a time.
 *
 * Serial by design: the board must be complete and in sequence, and running
 * these in parallel only trades that guarantee for throughput on a job the
 * author is already waiting minutes for.
 */
export async function renderStoryboardFrames(
  shots: Shot[],
  opts: { orientation?: 'horizontal' | 'vertical'; /** the production bible of each scene, by heading */ bibles?: Record<string, Bible> } = {},
  onProgress?: (msg: string, pct: number) => void,
): Promise<StoryboardFrame[]> {
  const aspect = opts.orientation === 'vertical' ? '4:3' : '16:9';
  const frames: StoryboardFrame[] = [];

  for (let i = 0; i < shots.length; i++) {
    const shot = shots[i];
    let url: string | undefined;
    let lastErr = '', throttles = 0, soften = 0;

    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        url = await renderWithIdeogram({
          prompt: framePrompt(shot, soften, shot.scene ? opts.bibles?.[shot.scene] : undefined),
          aspectRatio: aspect,
          // Balanced rather than quality: a storyboard frame is a fast, plain
          // drawing, and a board is dozens of them.
          tier: 'balanced',
        });
        break;
      } catch (e) {
        lastErr = (e as Error).message;
        // No credit or a bad token will not fix itself on the next attempt.
        if (/402|insufficient credit|401|unauthorized/i.test(lastErr)) break;
        // a frame refused for graphic content is drawn again with the violence implied (it does not use up an attempt, up to two levels)
        if (/ContentModerationError|flagged for|moderation/i.test(lastErr) && soften < 2) { soften++; attempt--; continue; }
        // a throttled request says how long to wait: it is waited out (the old fixed 1.5–3 s backoff was shorter than the wait asked for and burned the attempts), and a throttle does not use up an attempt
        const throttle = /429|throttl/i.test(lastErr), wait = throttle ? (Number(/retry_after"?:\s*(\d+)/i.exec(lastErr)?.[1]) || 8) + 3 : 1.5 * attempt;
        if (throttle && throttles++ < 12) attempt--;
        await new Promise(r => setTimeout(r, wait * 1000));
      }
    }

    if (!url) {
      console.error(`[storyboard] shot ${shot.shotNumber} failed after ${ATTEMPTS} attempts: ${lastErr}`);
    }
    frames.push({ shotNumber: shot.shotNumber, url, error: url ? undefined : lastErr });

    onProgress?.(
      `Dibujando plano ${i + 1} de ${shots.length}…`,
      Math.round(((i + 1) / shots.length) * 100),
    );
  }

  return frames;
}
