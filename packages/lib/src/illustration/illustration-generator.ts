/**
 * illustration-generator.ts — Book Illustration Pipeline Orchestrator
 *
 * Mirrors the Python BookIllustrationGenerator but is fully integrated
 * with the NCA engine and every reusable TypeScript component:
 *
 *   NCA analysis     → finds which segments are worth illustrating
 *   KeyMomentSelector→ picks the N highest-impact moments
 *   CharacterRegistry→ visual consistency across all illustrations
 *   StyleBible       → master style prefix injected into every prompt
 *   StoryMemory      → continuity context (deaths, locations, events)
 *   IllustrationPromptBuilder → full-page art prompts (no panel language)
 *   renderIllustration → Flux Dev (higher quality than Schnell)
 *   QualityGate      → auto-retry with prompt variation
 *   PostProcessor    → face-restore + ×4 upscale for premium tier
 */

import { ClaudeNovelAdapter }            from '@/lib/nca/nca-bridge';
import { analyzeNovel }                  from '@/lib/nca/nca-core';
import { buildPolicy }                   from '@/lib/nca/nca-policy';
import { extractCharacterCards }         from '@/lib/consistency/character-extractor';
import { CharacterRegistry }             from '@/lib/consistency/character-registry';
import { buildStyleBible }               from '@/lib/nca/style-bible';
import { StoryMemory }                   from '@/lib/nca/memory/story-memory';
import { getPhaseIndex, phaseLabel }     from '@/lib/nca/page-decision-engine';
import { renderIllustration,
         renderIllustrationSmart }        from '@/lib/pipeline/image-client';
import { getAllModels }                   from '@/lib/pipeline/model-router';
import { postProcessAll }                from '@/lib/pipeline/post-processor';
import { updateJob }                     from '@/lib/pipeline/job-store';
import { selectKeyMoments }              from './key-moment-selector';
import {
  buildIllustrationPrompt,
  buildIllustrationNegativePrompt,
} from './illustration-prompt-builder';
import type {
  IllustrationConfig,
  FinalIllustration,
  IllustrationJobResult,
} from './illustration-types';
import type { NarrativePhaseLabel }      from '@/lib/nca/page-decision-engine';

// ── Quality gate (inline — avoids importing PanelRenderConfig type) ───────────

const RETRY_SUFFIXES = [
  ', stunning book illustration, masterwork, highly detailed fine art',
  ', award-winning editorial illustration, cinematic quality, breathtaking',
];

import type { ModelSpec } from '@/lib/pipeline/model-router';

async function renderWithIllustrationRetry(
  prompt:         string,
  negativePrompt: string,
  aspectRatio:    '16:9' | '3:4' | '2:3' | '1:1',
  loraUrl?:       string,
  maxAttempts     = 3,
  preferredModel?: ModelSpec,
): Promise<string> {
  let lastError = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1) {
      await new Promise(r => setTimeout(r, 600 * Math.pow(2, attempt - 2)));
    }

    const finalPrompt = attempt === 1
      ? prompt
      : prompt + (RETRY_SUFFIXES[(attempt - 2) % RETRY_SUFFIXES.length] ?? '');

    const cfg = { prompt: finalPrompt, negativePrompt, aspectRatio, loraUrl };

    try {
      const url = preferredModel
        ? await renderIllustrationSmart(cfg, preferredModel)
        : await renderIllustration(cfg);

      if (url && url.trim().length > 0 && !url.startsWith('pending:')) {
        return url;
      }
      lastError = `respuesta vacía o no lista ("${url}")`;
    } catch (err) {
      lastError = (err as Error).message;
      console.error(`[illustration-generator] Attempt ${attempt}/${maxAttempts} failed:`, lastError);
    }
  }

  // Never return an empty URL — that would silently become a grey placeholder in
  // the finished book. Throw so the caller decides (skip vs. fail the whole job).
  throw new Error(`No se pudo generar la ilustración tras ${maxAttempts} intentos: ${lastError}`);
}

// ── Estimated pages ───────────────────────────────────────────────────────────
// Rough heuristic: average literary novel = 250 words per page.

function estimatePageCount(text: string): number {
  const words = text.trim().split(/\s+/).length;
  return Math.max(1, Math.round(words / 250));
}

// ── Main generator ────────────────────────────────────────────────────────────

export async function generateIllustrations(
  jobId:  string,
  config: IllustrationConfig
): Promise<IllustrationJobResult> {
  const {
    manuscriptText        = '',
    genre                 = 'fantasy',
    tone                  = 'action',
    numIllustrations      = 10,
    artStyle              = 'watercolor',
    colorPalette          = [],
    characterDescriptions = {},
    aspectRatio           = '2:3',
    loraZipUrl,
    tier                  = 'standard',
    preferredModelId,
  } = config;

  // Resolve preferred model spec (if provided by model-router)
  const preferredModel = preferredModelId
    ? getAllModels().find(m => m.modelId === preferredModelId) ?? null
    : null;
  if (preferredModel) {
    console.log(`[illustration-generator] Preferred model: ${preferredModel.name}`);
  }

  const estimatedPages  = estimatePageCount(manuscriptText);

  // ── 1. Parse manuscript ───────────────────────────────────────────────────
  updateJob(jobId, {
    status: 'parsing',
    statusMessage: 'Leyendo manuscrito y extrayendo escenas...',
    progress: 5,
  });

  const adapter  = new ClaudeNovelAdapter();
  let segments = await adapter.adapt(manuscriptText);

  // ── Fallback: if NCA produced 0 segments (text too short / parse failure),
  //    synthesize simple segments by splitting the text into equal chunks.
  if (segments.length === 0) {
    console.warn('[illustration-generator] NCA returned 0 segments — using text-chunk fallback.');
    const words = manuscriptText.trim().split(/\s+/);
    const wordsPerChunk = Math.max(50, Math.floor(words.length / Math.max(1, numIllustrations)));
    const syntheticSegments: import('@/lib/nca/nca-types').ParsedSegment[] = [];
    for (let i = 0; i < words.length; i += wordsPerChunk) {
      const chunkWords = words.slice(i, i + wordsPerChunk);
      const pos = i / Math.max(1, words.length);
      const phase: import('@/lib/nca/nca-types').NarrativePhase =
        pos < 0.15 ? 'setup' : pos < 0.45 ? 'rising' : pos < 0.65 ? 'climax' : pos < 0.85 ? 'falling' : 'resolution';
      syntheticSegments.push({
        index:             syntheticSegments.length,
        rawText:           chunkWords.join(' '),
        characters:        [],
        location:          '',
        isDialogue:        false,
        hasAction:         true,
        emotionalKeywords: [],
        estimatedPhase:    phase,
      });
      if (syntheticSegments.length >= numIllustrations * 2) break;
    }
    segments = syntheticSegments;
  }

  // ── 2. Character extraction (consistency #1) ──────────────────────────────
  updateJob(jobId, {
    status: 'parsing',
    statusMessage: 'Analizando personajes y construyendo perfiles visuales...',
    progress: 12,
  });

  const characterCards = await extractCharacterCards(
    manuscriptText,
    Object.keys(characterDescriptions),
  );
  const registry = new CharacterRegistry();
  registry.load(characterCards, characterDescriptions);

  // ── 3. NCA Analysis ───────────────────────────────────────────────────────
  updateJob(jobId, {
    status: 'analyzing',
    statusMessage: 'Analizando tensión dramática, impacto visual y arco narrativo...',
    progress: 20,
  });

  const policy   = buildPolicy(genre);
  const analysis = analyzeNovel(segments, policy, genre);

  // ── 4. Select key moments ─────────────────────────────────────────────────
  updateJob(jobId, {
    status: 'analyzing',
    statusMessage: `Seleccionando los ${numIllustrations} momentos más impactantes para ilustrar...`,
    progress: 30,
  });

  const keyMoments = selectKeyMoments(
    segments,
    analysis.scores,
    numIllustrations,
    estimatedPages
  );

  console.log(
    `[illustration-generator] Selected ${keyMoments.length} key moments from ${segments.length} segments.`
  );

  // ── 5. Style Bible + Story Memory ─────────────────────────────────────────
  const artStyleLabel = artStyleToLabel(artStyle);
  const styleBible    = buildStyleBible(genre, artStyleLabel, tone, colorPalette);
  const storyMemory   = new StoryMemory(segments.length);

  // Pre-warm memory by scanning all segments up to each moment
  // (so continuity context is available even for early illustrations)
  for (let i = 0; i < segments.length; i++) {
    storyMemory.update(i, segments[i], analysis.scores[i]);
  }

  // ── 6. Render illustrations ───────────────────────────────────────────────
  updateJob(jobId, {
    status: 'rendering',
    statusMessage: 'Generando ilustraciones...',
    progress: 35,
  });

  const negativePrompt = buildIllustrationNegativePrompt(genre, artStyle);
  const illustrations:  FinalIllustration[] = [];
  const isDialogueList: boolean[]           = [];
  const previewAccumulator: string[]        = [];
  let   failedCount = 0;

  for (let i = 0; i < keyMoments.length; i++) {
    const moment  = keyMoments[i];
    const segment = segments[moment.segmentIndex];
    const scores  = analysis.scores[moment.segmentIndex];

    const phaseIdx = getPhaseIndex(moment.segmentIndex, segments.length);
    const phase: NarrativePhaseLabel = phaseLabel(phaseIdx);

    const prompt = buildIllustrationPrompt({
      moment,
      segment,
      scores,
      styleBible,
      characterRegistry: registry,
      storyMemory,
      genre,
      artStyle,
      colorPalette,
      phase,
    });

    // A single image failing must NOT silently become a grey placeholder in the
    // book. Retry hard; if it still fails, skip this illustration (don't ship a
    // broken one) and track it — we fail the whole job below if too many fail.
    let imageUrl: string;
    try {
      imageUrl = preferredModel && !loraZipUrl
        ? await renderWithIllustrationRetry(prompt, negativePrompt, aspectRatio, loraZipUrl, 3, preferredModel)
        : await renderWithIllustrationRetry(prompt, negativePrompt, aspectRatio, loraZipUrl, 3);
    } catch (err) {
      failedCount++;
      console.error(
        `[illustration-generator] Illustration ${i + 1}/${keyMoments.length} failed permanently:`,
        (err as Error).message,
      );
      continue;
    }

    isDialogueList.push(segment.isDialogue);
    previewAccumulator.push(imageUrl);

    illustrations.push({
      index:             illustrations.length + 1,
      pageReference:     moment.estimatedPage,
      segmentIndex:      moment.segmentIndex,
      sceneDescription:  moment.justification,
      fullPrompt:        prompt,
      negativePrompt,
      imageUrl,
      styleBibleSummary: styleBible.label,
      scores: {
        tension:   moment.tensionScore,
        emotional: moment.emotionalImpact,
        visual:    moment.visualPotential,
        combined:  moment.combinedScore,
      },
    });

    const progress = 35 + Math.round(((i + 1) / keyMoments.length) * 50);
    updateJob(jobId, {
      progress,
      statusMessage: `Ilustración ${i + 1} de ${keyMoments.length} — pág. ~${moment.estimatedPage}...`,
      previewUrls:   [...previewAccumulator],
    });
  }

  // Quality gate: never ship a near-empty or mostly-broken illustration set.
  if (illustrations.length === 0) {
    throw new Error(
      'No se pudo generar ninguna ilustración (todas las solicitudes al modelo de ' +
      'imagen fallaron). Revisa el proveedor de modelos o vuelve a intentarlo.',
    );
  }
  if (failedCount > keyMoments.length / 3) {
    throw new Error(
      `Demasiadas ilustraciones fallaron (${failedCount} de ${keyMoments.length}). ` +
      `Para no entregar un libro incompleto se ha detenido el proceso. Vuelve a intentarlo.`,
    );
  }

  // ── 7. Post-processing — upscale ALL tiers to A3 print quality ───────────
  // Face-restore is applied for premium tier only (dialogue panels).
  // ×4 Real-ESRGAN upscale runs for every tier so output is A3-ready.
  updateJob(jobId, {
    status: 'upscaling',
    statusMessage: 'Escalando ilustraciones a calidad de impresión A3 (×4)...',
    progress: 87,
  });

  const rawUrls = illustrations.map(ill => ill.imageUrl);

  const processedUrls = await postProcessAll(
    rawUrls,
    { upscale: true, faceRestore: tier === 'premium', colorGrade: 'none', genre },
    isDialogueList,
    (idx, total) => {
      const progress = 87 + Math.round((idx / total) * 8);
      updateJob(jobId, {
        progress,
        statusMessage: `Mejorando ilustración ${idx + 1} de ${total}...`,
      });
    }
  );

  // Replace imageUrls with upscaled versions
  processedUrls.forEach((url, idx) => {
    if (url && illustrations[idx]) {
      illustrations[idx].imageUrl = url;
    }
  });

  updateJob(jobId, {
    status: 'complete',
    statusMessage: `¡${illustrations.length} ilustraciones listas!`,
    progress: 100,
  });

  return {
    totalIllustrations: illustrations.length,
    illustrations,
    styleBibleLabel:    styleBible.label,
    genre,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function artStyleToLabel(id: string): string {
  const MAP: Record<string, string> = {
    watercolor:  'watercolor painting, soft washes, fluid brushwork',
    ink_line:    'black ink line art, bold outlines, expressive linework',
    pop_art:     'pop art, bold colors, graphic illustration',
    manga:       'manga style, clean linework, expressive',
    cyberpunk:   'cyberpunk digital painting, neon atmosphere',
    realism:     'detailed realism, painterly, natural lighting',
    noir:        'noir illustration, high contrast, ink wash',
    retro_comic: 'vintage illustration, retro aesthetic, warm palette',
  };
  return MAP[id] ?? id;
}
