/**
 * runway-client.ts — the video generation layer (via the model runtime).
 *
 * Two stages, because the models play different roles:
 *   • image→video (wan-2.2-i2v-fast): turns a keyframe into a moving BASE clip.
 *     A shortfilm can't come from nothing — every shot starts from a still.
 *   • video edit (runwayml/aleph-2): Runway's in-context editor. It takes the
 *     base clip + the character/style reference images as KEYFRAMES and refines
 *     the shot so characters and look stay consistent across the film — guiding,
 *     not cloning (references steer the edit, they are not pasted in).
 *
 * Both are pinned; both fail loudly. All video URLs are provider-hosted.
 */

import { createRuntime, isRuntimeConfigured } from '@/lib/providers/runtime';

const runtime = createRuntime();

const M_I2V   = (process.env.FILMLINK_I2V_MODEL ??
  'wan-video/wan-2.2-i2v-fast:4eaf2b01d3bf70d8a2e00b219efeb7cb415855ad18b7dacdc4cae664a73a6eea') as `${string}/${string}:${string}`;
const M_ALEPH = (process.env.FILMLINK_VIDEO_EDIT_MODEL ??
  'runwayml/aleph-2:67a723556e73936d6b4a1de17f10e033c94ee4310f8f80225511869b386a82e1') as `${string}/${string}:${string}`;

function toUrl(o: unknown): string {
  if (Array.isArray(o)) return toUrl(o[0]);
  if (typeof o === 'string') return o;
  const f = o as { url?: () => string | URL };
  if (f && typeof f.url === 'function') return String(f.url());
  throw new Error('Unexpected video output shape from the model runtime.');
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Run a model with retries on transient errors; fail fast on billing/auth. */
async function withRetry<T>(label: string, fn: () => Promise<T>, tries = 3): Promise<T> {
  let last = '';
  for (let a = 1; a <= tries; a++) {
    try { return await fn(); }
    catch (e) {
      last = (e as Error).message ?? String(e);
      if (/402|insufficient credit|401|unauthorized|invalid|422/i.test(last) || a === tries) break;
      await sleep(2000 * a);
    }
  }
  throw new Error(`${label} failed: ${last}`);
}

export interface I2VOptions {
  imageUrl: string;       // keyframe (data URI or https)
  prompt: string;
  seconds?: number;       // clip length (default ~5s)
  aspect?: '16:9' | '9:16';
  seed?: number;
}

/** Generate a moving BASE clip from a still keyframe. */
export async function imageToVideoBase(opts: I2VOptions): Promise<string> {
  if (!isRuntimeConfigured()) throw new Error('Missing model runner — cannot generate video.');
  const fps = 16;
  const frames = Math.max(33, Math.min(161, Math.round((opts.seconds ?? 5) * fps) + 1));
  // 480p keeps the base clip comfortably under Aleph's 16MB input ceiling; the
  // Aleph refine pass restores fine detail. Upscaling can happen at the end.
  const output = await withRetry('image-to-video', () => runtime.run(M_I2V, {
    input: {
      image:             opts.imageUrl,
      prompt:            opts.prompt,
      num_frames:        frames,
      frames_per_second: fps,
      resolution:        '480p',
      ...(opts.seed != null ? { seed: opts.seed } : {}),
    },
  }));
  return toUrl(output);
}

export interface AlephEditOptions {
  videoUrl: string;              // base clip to edit (2–30s, <16MB)
  prompt: string;                // the edit to apply
  keyframeImages?: string[];     // up to 5 character/style refs (data URIs or https)
  keyframePositions?: number[];  // one position per keyframe image
  seed?: number;
}

/** Refine/edit a clip with Runway Aleph, steered by keyframe reference images. */
export async function alephEdit(opts: AlephEditOptions): Promise<string> {
  if (!isRuntimeConfigured()) throw new Error('Missing model runner — cannot edit video.');
  const imgs = (opts.keyframeImages ?? []).slice(0, 5);
  const output = await withRetry('aleph-edit', () => runtime.run(M_ALEPH, {
    input: {
      video:  opts.videoUrl,
      prompt: opts.prompt,
      ...(imgs.length ? { keyframe_images: imgs } : {}),
      ...(imgs.length ? { keyframe_positions: opts.keyframePositions ?? imgs.map(() => 0) } : {}),
      ...(opts.seed != null ? { seed: opts.seed } : {}),
    },
  }));
  return toUrl(output);
}

/** Download a produced video URL into a Buffer (for local assembly). */
export async function fetchVideo(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not fetch video (${res.status}) from ${url.slice(0, 80)}`);
  return Buffer.from(await res.arrayBuffer());
}
