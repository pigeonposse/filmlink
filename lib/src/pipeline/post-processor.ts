/**
 * post-processor.ts — Post-Processing Pipeline (#10)
 *
 * Applies a configurable chain of post-processors to each rendered panel URL:
 *   1. Upscale      — Real-ESRGAN ×4 (via the model runtime)
 *   2. Face Restore — GFPGAN face enhancement (via the model runtime)
 *   3. Color Grade  — adjusts saturation/contrast via a CSS-filter-style
 *                     mapping (cheap, no API call needed)
 *
 * Each step is optional and can be toggled per-job based on tier.
 */

import { createRuntime, isRuntimeConfigured } from '@/lib/providers/runtime';
import type { FileOutput } from '@/lib/providers/runtime';

const runtime = createRuntime();

// ── Output normalization ──────────────────────────────────────────────────────

function isHttpUrl(s: string): boolean {
  return /^https?:\/\/\S+/i.test(s.trim());
}

/**
 * Normalizes a post-processing output into a usable URL, or returns
 * `null` if the shape is unusable. Post-processing must only ever IMPROVE an
 * image — it must never replace a good source URL with a broken value like the
 * literal "[object Object]" that `String(fileOutput)` can yield.
 */
function toUrlOrNull(output: unknown): string | null {
  const candidate: unknown = Array.isArray(output) ? output[0] : output;

  if (candidate && typeof (candidate as FileOutput).url === 'function') {
    try {
      const u = (candidate as FileOutput).url().toString();
      if (isHttpUrl(u)) return u;
    } catch { /* fall through */ }
  }
  if (typeof candidate === 'string' && isHttpUrl(candidate)) return candidate;

  // GFPGAN returns { output: url }
  if (candidate && typeof candidate === 'object') {
    const inner = (candidate as Record<string, unknown>).output;
    if (typeof inner === 'string' && isHttpUrl(inner)) return inner;
  }
  return null;
}

// ── Config ────────────────────────────────────────────────────────────────────

export interface PostProcessConfig {
  /** ×4 upscale via Real-ESRGAN. Only use for final output, not previews. */
  upscale:     boolean;
  /** Face enhancement via GFPGAN. Use when dialogue/close-up panels need crisp faces. */
  faceRestore: boolean;
  /**
   * Color grade profile — adjusts rendering metadata tags injected in
   * the *next* render pass (non-destructive, since we can't filter images
   * server-side without sharp/canvas).
   * Applied as a prompt suffix to the re-render if needed.
   */
  colorGrade: 'none' | 'warm' | 'cool' | 'desaturated' | 'vivid' | 'noir';
  /** Genre used to auto-select color grade if colorGrade is not set explicitly. */
  genre: string;
}

// ── Color grade profiles ──────────────────────────────────────────────────────
// These are prompt suffixes injected into any re-render or the cover render.

export const COLOR_GRADE_PROFILES: Record<string, string> = {
  none:        '',
  warm:        'warm color grading, golden tones, amber highlights',
  cool:        'cool color grading, desaturated blues, cold atmosphere',
  desaturated: 'heavily desaturated, near-monochromatic, gritty',
  vivid:       'vivid saturated colors, high contrast, punchy',
  noir:        'near black and white, only subtle color accents, high contrast noir',
};

// ── Auto-select color grade by genre ─────────────────────────────────────────

export function autoColorGrade(genre: string): PostProcessConfig['colorGrade'] {
  const map: Record<string, PostProcessConfig['colorGrade']> = {
    dark_fantasy:        'cool',
    horror:              'desaturated',
    horror_cosmic:       'desaturated',
    thriller:            'cool',
    noir:                'noir',
    cyberpunk:           'vivid',
    post_apocalyptic:    'desaturated',
    dystopian:           'desaturated',
    romance:             'warm',
    romantasy:           'warm',
    fantasy:             'vivid',
    historical_fiction:  'warm',
    magical_realism:     'warm',
    western:             'warm',
  };
  return map[genre.toLowerCase()] ?? 'none';
}

/** Returns the color grade prompt suffix for the given config/genre. */
export function getColorGradeSuffix(cfg: PostProcessConfig): string {
  const grade = cfg.colorGrade === 'none' && cfg.genre
    ? autoColorGrade(cfg.genre)
    : cfg.colorGrade;
  return COLOR_GRADE_PROFILES[grade] ?? '';
}

// ── Post-processing models ──────────────────────────────────────────────────────

async function upscalePanel(imageUrl: string): Promise<string> {
  const output = await runtime.run(
    'nightmareai/real-esrgan:f121d640bd286e1fdc67f9799164c1d5be36ff74576ee2d96b07e76d8f7d9e8' as `${string}/${string}:${string}`,
    {
      input: {
        image:        imageUrl,
        scale:        4,
        face_enhance: false,
      },
    }
  );
  // Keep the original URL if upscale returned an unusable shape — never corrupt
  // a good image with a broken "[object Object]" value.
  return toUrlOrNull(output) ?? imageUrl;
}

async function faceRestorePanel(imageUrl: string): Promise<string> {
  const output = await runtime.run(
    'tencentarc/gfpgan:9283608cc6b7be6b65a8e44983db012355fde4132009bf99d976b2f0896856a3' as `${string}/${string}:${string}`,
    {
      input: {
        img:    imageUrl,
        scale:  2,
        version: 'v1.4',
      },
    }
  );
  return toUrlOrNull(output) ?? imageUrl;
}

// ── Main pipeline ─────────────────────────────────────────────────────────────

/**
 * Runs the configured post-processing chain on a single panel URL.
 * Returns the processed URL (or original if all steps are disabled / fail).
 */
export async function postProcessPanel(
  imageUrl: string,
  cfg: PostProcessConfig
): Promise<string> {
  let url = imageUrl;

  // Step 1: Face restore (before upscale — works better on lower-res)
  if (cfg.faceRestore) {
    try {
      url = await faceRestorePanel(url);
    } catch (err) {
      console.warn('[post-processor] face-restore failed, continuing:', (err as Error).message);
    }
  }

  // Step 2: Upscale
  if (cfg.upscale) {
    try {
      url = await upscalePanel(url);
    } catch (err) {
      console.warn('[post-processor] upscale failed, continuing:', (err as Error).message);
    }
  }

  // Step 3: Color grade is applied as a prompt suffix (non-destructive)
  // — no API call needed here; the suffix is retrieved by getColorGradeSuffix()
  //   and used in the next render or the cover render.

  return url;
}

/**
 * Upscales a batch of illustration URLs to A3 print quality (×4 Real-ESRGAN).
 * Used universally for all tiers — every generated illustration gets upscaled.
 * Falls back to the original URL on error (never drops an image).
 */
export async function upscaleAllForPrint(
  imageUrls:   string[],
  onProgress?: (index: number, total: number) => void,
): Promise<string[]> {
  const results: string[] = [];

  for (let i = 0; i < imageUrls.length; i++) {
    let url = imageUrls[i];
    if (url) {
      try {
        url = await upscalePanel(url);
      } catch (err) {
        console.warn(
          `[post-processor] upscaleAllForPrint[${i}] failed, keeping original:`,
          (err as Error).message,
        );
      }
    }
    results.push(url);
    onProgress?.(i, imageUrls.length);
  }

  return results;
}

/**
 * Batch post-processor for all panels.
 * Applies face-restore only to dialogue-heavy panels (more faces visible)
 * and upscale only if the tier requires it.
 */
export async function postProcessAll(
  panelUrls: string[],
  cfg: PostProcessConfig,
  isDialoguePanel: boolean[],
  onProgress?: (index: number, total: number) => void
): Promise<string[]> {
  const results: string[] = [];

  for (let i = 0; i < panelUrls.length; i++) {
    const panelCfg: PostProcessConfig = {
      ...cfg,
      // Only run face restore on dialogue panels
      faceRestore: cfg.faceRestore && (isDialoguePanel[i] ?? false),
    };

    const processed = await postProcessPanel(panelUrls[i], panelCfg);
    results.push(processed);
    onProgress?.(i, panelUrls.length);
  }

  return results;
}
