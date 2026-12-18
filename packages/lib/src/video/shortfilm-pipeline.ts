/**
 * shortfilm-pipeline.ts — the connector: script + references → a finished film.
 *
 * Chains everything already built for the studio:
 *   text schematisation (tagged-input) → shot breakdown → "inspire, don't copy"
 *   feature sheets (concept + per character) → keyframe image (illustration
 *   engine) → base clip (image→video) → Aleph refine (character/style
 *   consistency) → ffmpeg stitch into one piece.
 *
 * Sequential over shots: a film is an ordered thing, and continuity matters more
 * than throughput. Fails soft per shot — a lost shot is reported, the film still
 * assembles from the rest.
 */

import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { breakdownScript } from './shortfilm-breakdown';
import { imageToVideoBase, alephEdit, fetchVideo } from './runway-client';
import { keyframePrompt, videoPrompt, alephEditPrompt, type ShotConditioning } from './shortfilm-prompts';
import { concatClips } from './video-assembler';
import { renderIllustration } from '@/lib/pipeline/image-client';
import { buildVisualFeatureSheet, featureSheetToConditioning, combineConditioning } from '@/lib/extraction/visual-feature-sheet';
import { toDataUri } from '@/lib/extraction/reference-analysis';
import type { CharacterRef, ShortfilmOptions, ShortfilmResult, ShotResult, VideoShot } from './video-types';

type Progress = (msg: string, pct: number) => void;

/** Build the inspire-not-copy conditioning from concept + character references. */
async function buildConditioning(concept: Buffer[], characters: CharacterRef[], onProgress?: Progress): Promise<ShotConditioning & { charKeyframes: Record<string, string[]> }> {
  onProgress?.('Reading the reference images (concept + characters)…', 52);
  const conceptSheets = await Promise.all(concept.map(b => buildVisualFeatureSheet(b, toDataUri(b), {})));
  const styleConditioning = combineConditioning(conceptSheets);

  const characterConditioning: Record<string, string> = {};
  const charKeyframes: Record<string, string[]> = {};
  for (const c of characters) {
    const sheets = await Promise.all(c.images.map(b => buildVisualFeatureSheet(b, toDataUri(b), {})));
    characterConditioning[c.name] = sheets.map(s => featureSheetToConditioning(s)).join('\n');
    charKeyframes[c.name] = c.images.slice(0, 3).map(b => toDataUri(b)); // for Aleph keyframes
  }
  return { styleConditioning, characterConditioning, charKeyframes };
}

const AR = (a?: '16:9' | '9:16') => (a === '9:16' ? '2:3' : '16:9') as '16:9' | '2:3';

export async function generateShortfilm(
  text: string,
  concept: Buffer[],
  characters: CharacterRef[],
  outputDir: string,
  jobId: string,
  opts: ShortfilmOptions = {},
  onProgress?: Progress,
): Promise<ShortfilmResult> {
  mkdirSync(outputDir, { recursive: true });
  const aspect = opts.aspect ?? '16:9';
  const names = characters.map(c => c.name).filter(Boolean);

  // 1. Understand + break down.
  const plan = await breakdownScript(text, names, opts, onProgress);

  // 2. Reference conditioning.
  const cond = await buildConditioning(concept, characters, onProgress);

  // 3. Per shot: keyframe → base clip → Aleph refine → download.
  const results: ShotResult[] = [];
  const clipPaths: string[] = [];
  const failed: number[] = [];
  const total = plan.shots.length;

  for (let i = 0; i < total; i++) {
    const shot: VideoShot = plan.shots[i];
    const pct = 55 + Math.round((i / total) * 40);
    const r: ShotResult = { shot };
    try {
      onProgress?.(`Shot ${i + 1}/${total} — keyframe…`, pct);
      const keyUrl = await renderIllustration({
        prompt: keyframePrompt(shot, plan, cond),
        negativePrompt: 'text, watermark, logo, subtitles, blurry, deformed',
        aspectRatio: AR(aspect),
      });
      r.keyframeUrl = keyUrl;

      onProgress?.(`Shot ${i + 1}/${total} — base clip…`, pct);
      const baseUrl = await imageToVideoBase({ imageUrl: keyUrl, prompt: videoPrompt(shot, plan), seconds: shot.durationSec, aspect });
      r.baseClipUrl = baseUrl;

      let finalUrl = baseUrl;
      if (opts.refineWithAleph !== false) {
        try {
          onProgress?.(`Shot ${i + 1}/${total} — Aleph refine…`, pct);
          const keyframes = shot.characters.flatMap(n => cond.charKeyframes[n] ?? []).slice(0, 5);
          finalUrl = await alephEdit({ videoUrl: baseUrl, prompt: alephEditPrompt(shot, plan, cond), keyframeImages: keyframes });
        } catch (e) {
          console.error(`[shortfilm] Aleph refine failed for shot ${i + 1}, keeping base clip:`, (e as Error).message);
        }
      }
      r.finalClipUrl = finalUrl;

      const buf = await fetchVideo(finalUrl);
      const clipPath = join(outputDir, `${jobId}-shot-${String(i).padStart(3, '0')}.mp4`);
      writeFileSync(clipPath, buf);
      r.clipPath = clipPath;
      clipPaths.push(clipPath);
    } catch (e) {
      r.error = (e as Error).message;
      failed.push(i);
      console.error(`[shortfilm] shot ${i + 1} failed:`, r.error);
    }
    results.push(r);
  }

  // 4. Stitch.
  let filmPath: string | undefined;
  if (clipPaths.length) {
    onProgress?.('Editing the shortfilm together…', 97);
    try { filmPath = await concatClips(clipPaths, outputDir, jobId, aspect); }
    catch (e) { console.error('[shortfilm] assembly failed:', (e as Error).message); }
  }

  return {
    plan, shots: results, filmPath,
    durationSec: plan.totalSeconds,
    rendered: clipPaths.length,
    failed,
  };
}
