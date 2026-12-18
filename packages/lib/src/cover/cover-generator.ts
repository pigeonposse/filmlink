/**
 * cover-generator.ts — Pipeline principal del generador de portadas
 *
 * Flujo:
 *  1. Analizar novela (Claude) → NovelCoverAnalysis
 *  2. Construir prompts Flux (front + back)
 *  3. Renderizar imágenes con Flux Dev (calidad máxima, 300 DPI)
 *  4. Ensamblar wraparound con Sharp + tipografía SVG
 *  5. Devolver CoverGenerationResult (4 buffers + análisis + dimensiones)
 *
 * Integra con el job-store para progress updates en tiempo real.
 */

import { createRuntime, isRuntimeConfigured } from '@/lib/providers/runtime';
import { analyzeNovelForCover }  from './cover-analyzer';
import { buildFrontCoverPrompt, buildBackCoverPrompt, buildCoverNegativePrompt } from './cover-prompt-builder';
import { assembleCover }         from './cover-compositor';
import { BOOK_FORMAT_DIMS, estimateSpineWidth } from './cover-types';
import type { CoverGenerationConfig, CoverGenerationResult, BookDimensions } from './cover-types';
import { updateJob }             from '@/lib/pipeline/job-store';
import type { FileOutput } from '@/lib/providers/runtime';

const runtime = createRuntime();

// ── Seedream 4.5 — 4K cover surface renderer ─────────────────────────────────
// Uses 4K explicit size — no resolution cap workaround needed.
// Portrait book covers → 2:3 aspect ratio.
// Falls back to Flux Dev for img2img references (seedream-4.5 is text-to-image only).

async function renderCoverSurface(
  prompt:          string,
  widthPx:         number,
  heightPx:        number,
  referenceUrl?:   string,
): Promise<string> {
  // Determine aspect ratio from pixel dimensions
  const ratio = widthPx / heightPx;
  const aspectRatio = ratio > 1.2 ? '3:2' : ratio < 0.8 ? '2:3' : '1:1';

  // Use img2img when a reference is provided (style consistency)
  if (referenceUrl) {
    const MAX_SIDE = 1536;
    let w = widthPx;
    let h = heightPx;
    const maxDim = Math.max(w, h);
    if (maxDim > MAX_SIDE) {
      const scale = MAX_SIDE / maxDim;
      w = Math.round(w * scale / 8) * 8;
      h = Math.round(h * scale / 8) * 8;
    }
    const output = await runtime.run(
      'lucataco/flux-dev-img2img' as `${string}/${string}`,
      {
        input: {
          image:               referenceUrl,
          prompt,
          strength:            0.75,
          num_inference_steps: 28,
          guidance_scale:      3.5,
          width:               w,
          height:              h,
          output_format:       'png',
          output_quality:      100,
        },
      }
    );
    return Array.isArray(output) ? String(output[0]) : String(output);
  }

  // Seedream 4.5 — 4K quality, print-ready
  const sd45Output = await runtime.run(
    'bytedance/seedream-4.5' as `${string}/${string}`,
    {
      input: {
        prompt,
        aspect_ratio: aspectRatio,
        size:         '4K',
      },
    },
  ) as FileOutput[];
  return sd45Output[0].url().toString();
}


// ── Dimension resolver ────────────────────────────────────────────────────────

function resolveDimensions(config: CoverGenerationConfig, estimatedPages: number): BookDimensions {
  const spineWidthIn = estimateSpineWidth(estimatedPages);

  if (config.bookFormat === 'custom') {
    if (!config.customDimensions) {
      throw new Error('customDimensions required when bookFormat is "custom"');
    }
    return {
      format:         'custom',
      widthIn:        config.customDimensions.widthIn,
      heightIn:       config.customDimensions.heightIn,
      spineWidthIn,
      estimatedPages,
    };
  }

  const base = BOOK_FORMAT_DIMS[config.bookFormat];
  return {
    format:         config.bookFormat,
    widthIn:        base.widthIn,
    heightIn:       base.heightIn,
    spineWidthIn,
    estimatedPages,
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Main cover generation pipeline.
 *
 * @param jobId   Job ID for progress tracking (updateJob calls)
 * @param config  CoverGenerationConfig from the API request
 */
export async function generateCover(
  jobId:  string,
  config: CoverGenerationConfig,
): Promise<CoverGenerationResult> {

  // ── Step 1: Analyze novel ──────────────────────────────────────────────────
  updateJob(jobId, {
    status:        'analyzing',
    statusMessage: 'Analizando manuscrito para diseño de portada...',
    progress:      10,
  });

  const analysis = await analyzeNovelForCover(
    config.manuscriptText,
    config.confirmedGenre,
    config.bookFormat,
    config.referenceImages ?? [],
    config.authorName,
    config.language,
  );

  // ── Step 2: Resolve book dimensions ───────────────────────────────────────
  const dims = resolveDimensions(config, analysis.estimatedPages);

  updateJob(jobId, {
    statusMessage: `Portada "${analysis.title}" — ${dims.widthIn}"×${dims.heightIn}", lomo ${dims.spineWidthIn.toFixed(3)}"`,
    progress:      25,
  });

  // ── Step 3: Build Flux prompts ─────────────────────────────────────────────
  const hasRef      = (config.referenceImages?.length ?? 0) > 0;
  const frontPrompt = buildFrontCoverPrompt(analysis, dims, hasRef);
  const backPrompt  = buildBackCoverPrompt(analysis);
  const _negPrompt  = buildCoverNegativePrompt();   // stored for debugging

  // ── Step 4: Render pixel dimensions (capped for Flux) ─────────────────────
  // We render at a mid-res (600 DPI equivalent at 50%) then Sharp upscales.
  // Actual output is assembled at 300 DPI by compositor.
  const DPI_RENDER = 150;   // render at 150 DPI, compositor works at 300 DPI
  const frontW = Math.round(dims.widthIn  * DPI_RENDER / 8) * 8;
  const frontH = Math.round(dims.heightIn * DPI_RENDER / 8) * 8;
  const backW  = frontW;
  const backH  = frontH;

  // ── Step 5: Render front cover ─────────────────────────────────────────────
  updateJob(jobId, {
    statusMessage: 'Generando ilustración de portada (Flux Dev)...',
    progress:      35,
  });

  const referenceUrl = config.referenceImages?.[0];
  const frontImageUrl = await renderCoverSurface(frontPrompt, frontW, frontH, referenceUrl);

  updateJob(jobId, {
    statusMessage: 'Portada principal generada ✓',
    progress:      60,
    previewUrls:   [frontImageUrl],
  });

  // ── Step 6: Render back cover ──────────────────────────────────────────────
  updateJob(jobId, {
    statusMessage: 'Generando fondo de contraportada...',
    progress:      65,
  });

  const backImageUrl = await renderCoverSurface(backPrompt, backW, backH);

  updateJob(jobId, {
    statusMessage: 'Contraportada generada ✓',
    progress:      80,
    previewUrls:   [frontImageUrl, backImageUrl],
  });

  // ── Step 7: Assemble wraparound ────────────────────────────────────────────
  updateJob(jobId, {
    statusMessage: 'Ensamblando portada wraparound (tipografía + lomo)...',
    progress:      88,
  });

  const result = await assembleCover(
    frontImageUrl,
    backImageUrl,
    analysis,
    dims,
    config.customSynopsis,
  );

  // Inject prompts into result (for debugging / transparency)
  result.prompts.front = frontPrompt;
  result.prompts.back  = backPrompt;

  // ── Step 8: Done ───────────────────────────────────────────────────────────
  updateJob(jobId, {
    status:        'complete',
    statusMessage: `Portada lista — ${result.dimensions.totalWidth}×${result.dimensions.height}px (${dims.widthIn * 2 + dims.spineWidthIn}"×${dims.heightIn}")`,
    progress:      100,
  });

  return result;
}
