/**
 * Image client wrapper.
 *
 * Image models:
 *   • black-forest-labs/flux-schnell (fast, comic panels)
 *   • black-forest-labs/flux-dev     (quality, illustrations)
 *   • black-forest-labs/flux-dev-lora (LoRA support)
 *   • bytedance/seedream-5-lite      (book illustrations — portrait-first)
 *
 * This file handles IMAGE generation only. Text generation also runs on
 * The provider (anthropic/claude-opus-4.7) but through its own wrapper —
 * see src/lib/services/ai-client.ts.
 */

import { createRuntime, isRuntimeConfigured } from '@/lib/providers/runtime';
import type { FileOutput } from '@/lib/providers/runtime';
import type { LayoutDecision } from '@/lib/nca/nca-types';
import type { ModelSpec }   from '@/lib/pipeline/model-router';

const runtime = createRuntime();

// ── Output validation ─────────────────────────────────────────────────────────

function isHttpUrl(s: string): boolean {
  return /^https?:\/\/\S+/i.test(s.trim());
}

/**
 * Normalizes any image model output into a single usable URL string, or
 * THROWS if the shape is unusable.
 *
 * Without this, a malformed response (empty array, null, an object whose
 * `url()` is missing) silently became the literal string "undefined" via
 * `String(output[0])`. That broken URL then failed to download downstream and
 * left a grey "[Illustration]" placeholder in the finished book — a sparse,
 * "poor" result with no error surfaced. Now a bad response fails loudly so the
 * caller can retry or fall back.
 */
function toImageUrl(output: unknown, model: string): string {
  const candidate: unknown = Array.isArray(output) ? output[0] : output;

  // FileOutput objects expose .url()
  if (candidate && typeof (candidate as FileOutput).url === 'function') {
    try {
      const u = (candidate as FileOutput).url().toString();
      if (isHttpUrl(u)) return u;
    } catch { /* fall through to error */ }
  }

  if (typeof candidate === 'string' && isHttpUrl(candidate)) return candidate;

  throw new Error(
    `El modelo de imagen "${model}" devolvió una respuesta sin URL válida ` +
    `(forma inesperada). Vuelve a intentarlo.`,
  );
}

export interface PanelRenderConfig {
  prompt: string;
  negativePrompt: string;
  layout: LayoutDecision;
  aspectRatio: '16:9' | '3:4' | '1:1';
  loraUrl?: string;
  /**
   * 'fast'     → flux-schnell (4 steps)  — previews, comic tier
   * 'standard' → flux-dev    (28 steps)  — comic_cover + kit tiers
   * Default: 'fast'
   */
  quality?: 'fast' | 'standard';
}

// Dimensions for comic panels (balanced speed vs. quality)
const ASPECT_DIMENSIONS: Record<string, { width: number; height: number }> = {
  '16:9': { width: 1344, height: 768  },
  '3:4':  { width: 1024, height: 1360 },  // bumped from 768×1024
  '2:3':  { width: 1024, height: 1536 },  // bumped from 768×1152 — book page
  '1:1':  { width: 1024, height: 1024 },
};

// Dimensions for literary illustrations — larger, print-quality
// Used when LoRA is active (Seedream path auto-selects 4K natively)
const ILLUSTRATION_DIMENSIONS: Record<string, { width: number; height: number }> = {
  '16:9': { width: 1440, height: 810  },  // near-4K landscape
  '3:4':  { width: 1088, height: 1456 },  // ~1.6 MP portrait
  '2:3':  { width: 1088, height: 1632 },  // tall book proportion
  '1:1':  { width: 1440, height: 1440 },
};

export async function renderPanel(cfg: PanelRenderConfig): Promise<string> {
  const dims = ASPECT_DIMENSIONS[cfg.aspectRatio] ?? ASPECT_DIMENSIONS['3:4'];

  const useLoRA = !!cfg.loraUrl && !cfg.loraUrl.startsWith('pending:');

  if (useLoRA) {
    // Flux Dev with LoRA
    const output = await runtime.run(
      'black-forest-labs/flux-dev-lora' as `${string}/${string}`,
      {
        input: {
          prompt: cfg.prompt,
          hf_lora: cfg.loraUrl,
          width: dims.width,
          height: dims.height,
          num_inference_steps: 28,
          guidance_scale: 3.5,
          output_format: 'webp',
          output_quality: 90,
        },
      }
    );
    return toImageUrl(output, 'flux-dev-lora');
  }

  // Quality mode: standard → Flux Dev (28 steps), fast → Flux Schnell (4 steps)
  if (cfg.quality === 'standard') {
    const output = await runtime.run(
      'black-forest-labs/flux-dev' as `${string}/${string}`,
      {
        input: {
          prompt:              cfg.prompt,
          width:               dims.width,
          height:              dims.height,
          num_inference_steps: 28,
          guidance_scale:      3.5,
          output_format:       'webp',
          output_quality:      92,
        },
      }
    );
    return toImageUrl(output, 'flux-dev');
  }

  // Flux Schnell (fast, no LoRA) — comic tier / preview
  const output = await runtime.run(
    'black-forest-labs/flux-schnell' as `${string}/${string}`,
    {
      input: {
        prompt:              cfg.prompt,
        width:               dims.width,
        height:              dims.height,
        num_outputs:         1,
        num_inference_steps: 4,
        output_format:       'webp',
        output_quality:      90,
      },
    }
  );
  return toImageUrl(output, 'flux-schnell');
}

/**
 * Clarity Upscaler — diffusion-based upscale that ADDS real detail and, unlike
 * ESRGAN's ~2 MP input cap, handles 4K sources. creativity/resemblance are kept
 * conservative so the print upscale refines texture without repainting content.
 */
export async function clarityUpscale(imageUrl: string, scaleFactor = 2): Promise<string> {
  const output = await runtime.run(
    'philz1337x/clarity-upscaler:dfad41707589d68ecdccd1dfa600d55a208f9310748e44bfe35b4a6291453d5e' as `${string}/${string}:${string}`,
    {
      input: {
        image:         imageUrl,
        scale_factor:  scaleFactor,
        creativity:    0.2,   // low: refine, don't reinvent
        resemblance:   1.2,   // high: stay faithful to the source
        dynamic:       4,
        sharpen:       0,     // the print pass does its own capture-sharpen
        output_format: 'png',
      },
    },
  );
  return toImageUrl(output, 'clarity-upscaler');
}

/**
 * Bria Increase-Resolution — the PREMIUM HD upscaler. A dedicated (non-diffusion)
 * super-resolution model that raises real resolution while preserving the exact
 * original content (no regeneration, no repaint). This is the real HD path for
 * print: it genuinely adds pixels, unlike a Lanczos stretch that only interpolates.
 *
 * `desired_increase` is 2 or 4 (the model's only allowed factors). The model caps
 * the OUTPUT at 8192×8192 (~67 MP), so the caller must not ask for a factor that
 * pushes the source past that — `hdUpscaleFactorFor()` picks a safe factor.
 *
 * Model: bria/increase-resolution (pinned version).
 */
export async function briaIncreaseResolution(
  imageUrl: string,
  desiredIncrease: 2 | 4 = 4,
): Promise<string> {
  const output = await runtime.run(
    'bria/increase-resolution:53f1c804909dba21ec57397ac0193347ff8d425a0c3ed77b1ba30bf03ef1bf35' as `${string}/${string}:${string}`,
    {
      input: {
        image:              imageUrl,
        desired_increase:   desiredIncrease,
        preserve_alpha:     false,  // deliverable is an opaque print JPEG
        content_moderation: false,
        sync:               true,   // return the upscaled image URL directly
      },
    },
  );
  return toImageUrl(output, 'bria-increase-resolution');
}

/**
 * Pick the largest Bria factor (4 → 2 → 1) that both (a) reaches the target
 * scale and (b) keeps the output within Bria's 8192×8192 ceiling. Returns 1 when
 * no AI upscale is needed or possible (caller then Lanczos-resizes only).
 */
export function hdUpscaleFactorFor(srcW: number, srcH: number, targetScale: number): 1 | 2 | 4 {
  const MAX_AREA = 8192 * 8192;
  const fits = (f: number) => srcW * f * srcH * f <= MAX_AREA;
  if (targetScale > 2 && fits(4)) return 4;
  if (targetScale > 1.05 && fits(2)) return 2;
  return 1;
}

/**
 * Real-ESRGAN detail-recovery upscale. `scale` should be the SMALLEST factor
 * that covers the print target — ×4 on an already-4K render produces a ~200 MP
 * output the model cannot handle (the caller decides, see finalizeForPrint).
 */
export async function upscaleImage(imageUrl: string, scale: 2 | 4 = 4): Promise<string> {
  const output = await runtime.run(
    'nightmareai/real-esrgan:b3ef194191d13140337468c916c2c5b96dd0cb06dffc032a022a31807f6a5ea8' as `${string}/${string}:${string}`,
    {
      input: {
        image: imageUrl,
        scale,
        face_enhance: false,
      },
    }
  );
  return toImageUrl(output, 'real-esrgan upscaler');
}

// ── Book illustration renderer ────────────────────────────────────────────────
// Uses Flux Dev for higher quality (28 steps vs schnell's 4).
// Full-page art, not a comic panel — no layout constraints.

export interface IllustrationRenderConfig {
  prompt:         string;
  negativePrompt: string;
  aspectRatio:    '16:9' | '3:4' | '2:3' | '1:1';
  loraUrl?:       string;
}

export async function renderIllustration(cfg: IllustrationRenderConfig): Promise<string> {
  // Use the larger illustration-specific dimensions (not panel dimensions)
  const dims   = ILLUSTRATION_DIMENSIONS[cfg.aspectRatio] ?? ILLUSTRATION_DIMENSIONS['2:3'];
  const useLoRA = !!cfg.loraUrl && !cfg.loraUrl.startsWith('pending:');

  if (useLoRA) {
    const output = await runtime.run(
      'black-forest-labs/flux-dev-lora' as `${string}/${string}`,
      {
        input: {
          prompt:               cfg.prompt,
          hf_lora:              cfg.loraUrl,
          width:                dims.width,
          height:               dims.height,
          num_inference_steps:  40,  // bumped for higher detail in illustrations
          guidance_scale:       4.5,
          output_format:        'webp',
          output_quality:       100,
        },
      }
    );
    return toImageUrl(output, 'flux-dev-lora (illustration)');
  }

  // Seedream 4.5 — 4K quality for book illustrations (no LoRA needed)
  // Falls back to Flux Dev for aspect ratios not supported by Seedream
  const seedreamRatios: Record<string, string> = {
    '16:9': '16:9', '3:4': '3:4', '2:3': '2:3', '1:1': '1:1',
  };
  const seedreamRatio = seedreamRatios[cfg.aspectRatio];
  if (seedreamRatio) {
    const sd45Output = await runtime.run(
      'bytedance/seedream-4.5' as `${string}/${string}`,
      {
        input: {
          prompt:       cfg.prompt,
          aspect_ratio: seedreamRatio,
          size:         '4K',
        },
      },
    ) as FileOutput[];
    return toImageUrl(sd45Output, 'seedream-4.5 (illustration)');
  }

  // Fallback: Flux Dev for non-standard ratios
  const output = await runtime.run(
    'black-forest-labs/flux-dev' as `${string}/${string}`,
    {
      input: {
        prompt:               cfg.prompt,
        width:                dims.width,
        height:               dims.height,
        num_inference_steps:  28,
        guidance_scale:       3.5,
        output_format:        'webp',
        output_quality:       95,
      },
    }
  );
  return toImageUrl(output, 'flux-dev (illustration fallback)');
}

// ── Smart model dispatcher ────────────────────────────────────────────────────
//
// Called by illustration pipelines after model-router has selected the best model.
// Dispatches to the correct image model with its tuned parameters.
// Falls back to renderIllustration() (Seedream 4.5) on any error.

export async function renderIllustrationSmart(
  cfg:    IllustrationRenderConfig,
  model:  ModelSpec,
): Promise<string> {
  const dims    = ILLUSTRATION_DIMENSIONS[cfg.aspectRatio] ?? ILLUSTRATION_DIMENSIONS['2:3'];
  const modelId = model.modelId as `${string}/${string}`;

  console.log(`[image-client] Smart render → ${model.name} (${model.modelId})`);

  try {
    // Seedream 4.5 uses a different input schema (aspect_ratio + size, no width/height)
    if (model.modelId === 'bytedance/seedream-4.5') {
      const seedreamRatios: Record<string, string> = {
        '16:9': '16:9', '3:4': '3:4', '2:3': '2:3', '1:1': '1:1',
      };
      const ratio  = seedreamRatios[cfg.aspectRatio] ?? '2:3';
      const output = await runtime.run(modelId, {
        input: { prompt: cfg.prompt, aspect_ratio: ratio, size: '4K' },
      }) as FileOutput[];
      return toImageUrl(output, model.name);
    }

    // Seedream 5 Lite (portrait, character-focused)
    if (model.modelId === 'bytedance/seedream-5-lite') {
      const output = await runtime.run(modelId, {
        input: { prompt: cfg.prompt, aspect_ratio: cfg.aspectRatio },
      }) as FileOutput[];
      return toImageUrl(output, model.name);
    }

    // Recraft V3 (editorial / design — uses width/height style schema)
    if (model.modelId.startsWith('recraft-ai/')) {
      const output = await runtime.run(modelId, {
        input: {
          prompt:       cfg.prompt,
          width:        dims.width,
          height:       dims.height,
          output_format:'webp',
        },
      });
      return toImageUrl(output, model.name);
    }

    // Ideogram V2 Turbo (uses aspect_ratio string)
    if (model.modelId.startsWith('ideogram-ai/')) {
      const output = await runtime.run(modelId, {
        input: {
          prompt:       cfg.prompt,
          aspect_ratio: cfg.aspectRatio,
          output_format:'webp',
        },
      });
      return toImageUrl(output, model.name);
    }

    // FLUX family (flux-dev, flux-1.1-pro, etc.) — standard width/height schema
    const output = await runtime.run(modelId, {
      input: {
        prompt:               cfg.prompt,
        width:                dims.width,
        height:               dims.height,
        num_inference_steps:  model.params.num_inference_steps,
        guidance_scale:       model.params.guidance_scale,
        output_format:        'webp',
        output_quality:       model.params.output_quality,
      },
    });
    return toImageUrl(output, model.name);

  } catch (err) {
    console.warn(
      `[image-client] Smart render failed for ${model.name}, falling back to renderIllustration:`,
      (err as Error).message,
    );
    return renderIllustration(cfg);
  }
}

export async function generateCoverImage(prompt: string, aspectRatio: string): Promise<string> {
  const dims = ASPECT_DIMENSIONS[aspectRatio] ?? ASPECT_DIMENSIONS['3:4'];
  const output = await runtime.run(
    'black-forest-labs/flux-dev' as `${string}/${string}`,
    {
      input: {
        prompt: `Epic comic book cover. ${prompt} Dramatic lighting, high detail, cinematic composition, vibrant colors.`,
        width: dims.width,
        height: dims.height,
        num_inference_steps: 28,
        guidance_scale: 3.5,
        output_format: 'webp',
        output_quality: 95,
      },
    }
  );
  return toImageUrl(output, 'flux-dev (cover)');
}

// ── Seedream 5 Lite — book illustration renderer ──────────────────────────────
// ByteDance model optimised for portrait-format literary illustration.
// Returns a URL string for the generated image.

export interface SeedreamRenderConfig {
  prompt:      string;
  aspectRatio: '16:9' | '3:4' | '2:3' | '1:1';
}

export async function renderWithSeedream(cfg: SeedreamRenderConfig): Promise<string> {
  const output = await runtime.run(
    'bytedance/seedream-5-lite' as `${string}/${string}`,
    {
      input: {
        prompt:       cfg.prompt,
        aspect_ratio: cfg.aspectRatio,
      },
    },
  ) as FileOutput[];

  return toImageUrl(output, 'seedream-5-lite');
}

// ── Seedream 4.5 — 4K book cover & illustration renderer ──────────────────────
// Supports explicit "4K" size output — ideal for print-ready covers at 300 DPI.
// Returns a URL string for the generated image.

export type Seedream45Size = '1K' | '2K' | '4K';

export interface Seedream45Config {
  prompt:      string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '3:4' | '4:3' | '2:3' | '3:2';
  size?:       Seedream45Size;   // default '4K'
  /** Reference images (data URIs or URLs) — Seedream's image_input, for STYLE
   *  transfer from the user's references. 1-14 images. */
  referenceImages?: string[];
}

/**
 * Krea 2 Medium — tuned specifically for illustration and artistic styles.
 * The all-rounder of the style catalog AND the only model with a NATIVE
 * style-reference mechanism (style_reference_images copies TECHNIQUE, not
 * subject — unlike Seedream's image_input, which traces content).
 */
export async function renderWithKrea(cfg: {
  prompt: string; aspectRatio: string; styleRefs?: string[]; styleStrength?: number;
}): Promise<string> {
  const refs = (cfg.styleRefs ?? []).slice(0, 3);
  // Krea's aspect set differs (no 3:4/3:4-like); map to the nearest supported.
  const KREA_ASPECT: Record<string, string> = {
    '1:1': '1:1', '4:3': '4:3', '3:2': '3:2', '16:9': '16:9',
    '3:4': '4:5', '2:3': '2:3', '9:16': '9:16',
  };
  const output = await runtime.run(
    'krea/krea-2-medium' as `${string}/${string}`,
    {
      input: {
        prompt:       cfg.prompt,
        aspect_ratio: KREA_ASPECT[cfg.aspectRatio] ?? '2:3',
        ...(refs.length ? {
          style_reference_images:   refs,
          style_reference_strength: cfg.styleStrength ?? 0.75,
        } : {}),
      },
    },
  );
  return toImageUrl(output, 'krea-2-medium');
}

/**
 * FLUX 2 — dev for concept art / digital painting / fantasy (complex prompts,
 * dramatic lighting), pro for photorealism blended with illustration.
 */
export async function renderWithFlux2(cfg: {
  prompt: string; aspectRatio: string; tier?: 'dev' | 'pro';
}): Promise<string> {
  const model = cfg.tier === 'pro' ? 'black-forest-labs/flux-2-pro' : 'black-forest-labs/flux-2-dev';
  const output = await runtime.run(
    model as `${string}/${string}`,
    {
      input: {
        prompt:        cfg.prompt,
        aspect_ratio:  cfg.aspectRatio,
        output_format: 'jpg',
        ...(cfg.tier === 'pro' ? {} : { disable_safety_checker: true }),
      },
    },
  );
  return toImageUrl(output, model.split('/')[1]);
}

/**
 * Recraft V4 — professional flat/vector/clean design. Routed to when the CANON
 * reference is flat design, vector or minimal.
 */
export async function renderWithRecraftV4(cfg: { prompt: string; aspectRatio: string }): Promise<string> {
  const output = await runtime.run(
    'recraft-ai/recraft-v4' as `${string}/${string}`,
    {
      input: {
        prompt:       cfg.prompt.slice(0, 950),  // recraft caps prompt length
        aspect_ratio: cfg.aspectRatio,
      },
    },
  );
  return toImageUrl(output, 'recraft-v4');
}

/**
 * Animagine XL 4.0 — the anime/manga standard. Routed to when the CANON
 * reference is anime, manga or cel-shaded.
 */
export async function renderWithAnimagineXL(cfg: { prompt: string; negativePrompt?: string; aspectRatio: string }): Promise<string> {
  const portrait = cfg.aspectRatio !== '16:9' && cfg.aspectRatio !== '4:3' && cfg.aspectRatio !== '3:2';
  const output = await runtime.run(
    'aisha-ai-official/animagine-xl-4.0:057e2276ac5dcd8d1575dc37b131f903df9c10c41aed53d47cd7d4f068c19fa5' as `${string}/${string}:${string}`,
    {
      input: {
        prompt:          cfg.prompt.slice(0, 2000),
        negative_prompt: cfg.negativePrompt ?? 'lowres, bad anatomy, text, watermark, photo, 3d render',
        width:           portrait ? 896  : 1152,
        height:          portrait ? 1152 : 896,
        steps:           28,
        cfg_scale:       6,
      },
    },
  );
  return toImageUrl(output, 'animagine-xl-4.0');
}

export async function renderWithSeedream45(cfg: Seedream45Config): Promise<string> {
  const refs = (cfg.referenceImages ?? []).slice(0, 14);
  const output = await runtime.run(
    'bytedance/seedream-4.5' as `${string}/${string}`,
    {
      input: {
        prompt:       cfg.prompt,
        aspect_ratio: cfg.aspectRatio,
        size:         cfg.size ?? '4K',
        // Book illustrations legitimately depict fictional violence; with
        // image_input attached Seedream's default moderation over-blocks
        // (E005 on e.g. a narrated decapitation). Relaxed = only worst blocked.
        disable_safety_checker: true,
        ...(refs.length ? { image_input: refs } : {}),
      },
    },
  ) as FileOutput[];

  return toImageUrl(output, 'seedream-4.5');
}

// ── The illustration model catalogue ─────────────────────────────────────────
// One renderer per style family. Routing lives in world-illustrator's
// pickModelForCanon; these are the raw calls.

/**
 * Ideogram v4 — the strongest general illustrator: detailed, editorial, fantasy.
 * Two tiers: `quality` for the final look, `balanced` when throughput matters.
 */
export async function renderWithIdeogram(cfg: {
  prompt: string; aspectRatio: string; tier?: 'quality' | 'balanced'; styleRef?: string;
}): Promise<string> {
  const model = cfg.tier === 'balanced'
    ? 'ideogram-ai/ideogram-v4-balanced'
    : 'ideogram-ai/ideogram-v4-quality';
  const input: Record<string, unknown> = {
    prompt:        cfg.prompt,
    aspect_ratio:  cfg.aspectRatio,
    magic_prompt:  'Off',   // our prompt is already engineered; do not rewrite it
  };
  // Ideogram takes style references through its own channel (technique, not content).
  if (cfg.styleRef) input.style_reference_images = [cfg.styleRef];
  const output = await runtime.run(model as `${string}/${string}`, { input });
  return toImageUrl(output, model.split('/')[1]);
}

/**
 * FLUX.2 Flex — detailed fantasy and illustrations that carry text/design.
 */
export async function renderWithFlux2Flex(cfg: { prompt: string; aspectRatio: string }): Promise<string> {
  const output = await runtime.run(
    'black-forest-labs/flux-2-flex' as `${string}/${string}`,
    { input: { prompt: cfg.prompt, aspect_ratio: cfg.aspectRatio, output_format: 'jpg' } },
  );
  return toImageUrl(output, 'flux-2-flex');
}

/**
 * FLUX.1 Kontext Pro — edits/continues FROM an existing image, so a character
 * drawn once keeps their face in every later illustration. This is the only
 * model in the catalogue that takes a previous illustration as real input
 * rather than as a style hint, which makes it the right engine the moment the
 * collection has already drawn someone in this scene.
 */
export async function renderWithFluxKontext(cfg: {
  prompt: string; aspectRatio: string; inputImage: string;
}): Promise<string> {
  const output = await runtime.run(
    'black-forest-labs/flux-kontext-pro' as `${string}/${string}`,
    {
      input: {
        prompt:        cfg.prompt,
        input_image:   cfg.inputImage,
        aspect_ratio:  cfg.aspectRatio,
        output_format: 'jpg',
      },
    },
  );
  return toImageUrl(output, 'flux-kontext-pro');
}

/** Proteus v0.3 — versatile, fast anime for characters and backgrounds. */
export async function renderWithProteus(cfg: { prompt: string; negativePrompt?: string; aspectRatio: string }): Promise<string> {
  const [w, h] = aspectToSize(cfg.aspectRatio);
  const output = await runtime.run(
    'datacte/proteus-v0.3' as `${string}/${string}`,
    { input: { prompt: cfg.prompt, negative_prompt: cfg.negativePrompt ?? '', width: w, height: h } },
  );
  return toImageUrl(output, 'proteus-v0.3');
}

/** Anything v4.0 — general anime, cheap; the volume option for long sets. */
export async function renderWithAnythingV4(cfg: { prompt: string; negativePrompt?: string; aspectRatio: string }): Promise<string> {
  const [w, h] = aspectToSize(cfg.aspectRatio);
  const output = await runtime.run(
    'cjwbw/anything-v4.0' as `${string}/${string}`,
    { input: { prompt: cfg.prompt, negative_prompt: cfg.negativePrompt ?? '', width: w, height: h } },
  );
  return toImageUrl(output, 'anything-v4.0');
}

/** Mirage Ghibli — soft, fantastical, children's-book Ghibli look. */
export async function renderWithMirageGhibli(cfg: { prompt: string; aspectRatio: string }): Promise<string> {
  const output = await runtime.run(
    'aaronaftab/mirage-ghibli' as `${string}/${string}`,
    { input: { prompt: cfg.prompt, aspect_ratio: cfg.aspectRatio } },
  );
  return toImageUrl(output, 'mirage-ghibli');
}

/** Diffusion models take pixel dimensions, not an aspect string. */
function aspectToSize(aspect: string): [number, number] {
  switch (aspect) {
    case '3:4':  return [896, 1152];
    case '4:3':  return [1152, 896];
    case '16:9': return [1344, 768];
    case '9:16': return [768, 1344];
    default:     return [1024, 1024];
  }
}
