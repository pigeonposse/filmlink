/**
 * comic-generator.ts — Main orchestration pipeline
 *
 * Flow (after all upgrades):
 *  1.  Parse text — CHUNKED (any novel length, chunks of 28k + 4k overlap)
 *  2.  Extract characters — TWO-PASS (names scan → profile builder, up to 15 chars)
 *  3.  NCA analysis (5 engines, deterministic scoring)
 *  4.  Style Bible
 *  5.  Story Memory init
 *  6a. PASS 1 — Layout refinement (all segments → final panelCounts + phaseMap)
 *  6b. PASS 2 — PageBreakdownEngine (batch Claude call → per-panel specs)
 *  6c. PASS 3 — Prompt building with PageCards + color grade suffix
 *  7.  Priority render queue
 *  8.  PARALLEL render (concurrency=5) with quality gate
 *       — quality: 'standard' (flux-dev) for comic_cover / kit tiers
 *       — quality: 'fast'     (flux-schnell) for comic tier
 *  9.  Semantic death detection from PageCards → StoryMemory
 * 10.  Post-processing (upscale + face-restore per tier)
 * 11.  Cover (comic_cover / kit)
 * 12.  Poster upscale (kit)
 */

import { ClaudeNovelAdapter }            from '@/lib/nca/nca-bridge';
import { analyzeNovel }                  from '@/lib/nca/nca-core';
import { buildPolicy }                   from '@/lib/nca/nca-policy';
import { generateCoverImage, upscaleImage } from './image-client';
import { updateJob }                     from './job-store';
import { extractCharacterCards }         from '@/lib/consistency/character-extractor';
import { CharacterRegistry }             from '@/lib/consistency/character-registry';
import { buildBible }                    from '@/lib/consistency/character-bible';
import { buildStyleBible, getPhaseModifier, resolveGenrePreset } from '@/lib/nca/style-bible';
import { StoryMemory }                   from '@/lib/nca/memory/story-memory';
import { refineLayout }                  from '@/lib/nca/layout-refiner';
import { buildMultiStagePrompt }         from '@/lib/nca/prompt-engine';
import { buildDynamicNegativePrompt, isSeriousComicTone } from '@/lib/nca/negative-prompts';
import { buildPageCards }                from '@/lib/nca/page-breakdown-engine';
import type { BreakdownInput, PageCard } from '@/lib/nca/page-breakdown-engine';
import { buildRenderQueue, sortBySegmentIndex, queueSummary } from './render-queue';
import { renderWithRetry }               from './quality-gate';
import { postProcessAll, autoColorGrade, COLOR_GRADE_PROFILES } from './post-processor';
import { overlayAllPanels }              from '@/lib/comic/speech-bubble-overlay';
import type { PanelOverlayContext }      from '@/lib/comic/speech-bubble-overlay';
import { assembleComicPDF }              from '@/lib/comic/comic-pdf-assembler';
import type { BubbleSpec }               from '@/lib/comic/speech-bubble-engine';
import {
  ConceptArtLibrary,
  generateCharacterConceptArt,
  generateLocationConceptArt,
  extractUniqueLocations,
  renderPanelWithReference,
}                                        from '@/lib/concept-art/concept-art-engine';
import {
  RateLimitManager,
  resetGlobalManager,
  tierToPriority,
}                                        from './rate-limit-manager';
import { decideOnomatopoeia, buildOnoPromptFragment } from '@/lib/comic/onomatopoeia-engine';
import { analyzeAllPanels, recalibrateZones }         from '@/lib/comic/panel-composition-analyzer';
import type { PanelScore }               from '@/lib/comic/comic-pdf-assembler';
import { getPhaseIndex, phaseLabel }     from '@/lib/nca/page-decision-engine';
import type { ProjectConfig, LayoutDecision, NarrativePhase } from '@/lib/nca/nca-types';
import type { NarrativePhaseLabel }      from '@/lib/nca/page-decision-engine';
import type { ParsedSegment, SegmentScores } from '@/lib/nca/nca-types';

// Comic page budget. The whole novel is adapted into a pool of segments (≈1 per
// novel page); each selected segment becomes ONE comic page. We now cover the
// FULL novel rather than cherry-picking ~30 "best" pages. MAX_COMIC_PAGES is only
// a safety ceiling so a pathological input can't queue thousands of renders.
const MAX_COMIC_PAGES = 400;
const MIN_COMIC_PAGES = 6;

/** Target number of comic pages for full-novel coverage, bounded for safety. */
function comicPageBudget(segmentPoolSize: number): number {
  return Math.min(MAX_COMIC_PAGES, Math.max(MIN_COMIC_PAGES, segmentPoolSize));
}

// Pages per PDF batch (chunked generation)
const BATCH_SIZE = 10;

// Render concurrency now managed by RateLimitManager (max 2 concurrent)
const RENDER_CONCURRENCY = 2;

// ── Language detection ────────────────────────────────────────────────────────
/**
 * Detects the primary language of a manuscript from the first ~2000 characters.
 * Returns 'es' | 'fr' | 'en'.
 */
function detectLanguage(text: string): 'es' | 'fr' | 'en' {
  const sample = text.slice(0, 2000).toLowerCase();
  // Spanish common words
  const esRe = /\b(el|la|los|las|un|una|unos|unas|de|en|con|que|por|para|como|pero|más|también|cuando|donde|este|esta|ese|esa|era|fue|hay|ser|estar|tiene)\b/g;
  // French common words
  const frRe = /\b(le|la|les|un|une|des|dans|avec|que|pour|sur|au|aux|du|je|tu|il|elle|nous|vous|ils|elles|est|sont|était|avait|très|aussi)\b/g;
  const esMatches = (sample.match(esRe) ?? []).length;
  const frMatches = (sample.match(frRe) ?? []).length;
  // Diacritics exclusive to each language
  const esSpecific = (sample.match(/[áéíóúüñ¿¡]/g) ?? []).length;
  const frSpecific = (sample.match(/[àâæœçèêëîïôùûŷ]/g) ?? []).length;
  const esScore = esMatches + esSpecific * 2;
  const frScore = frMatches + frSpecific * 2;
  if (esScore >= frScore && esScore >= 6) return 'es';
  if (frScore > esScore && frScore >= 6) return 'fr';
  return 'en';
}

// ── Title / author extraction ─────────────────────────────────────────────────
/**
 * Extracts the best available title from config fields or the manuscript text.
 * Prefers a standalone first line over a raw prose slice.
 */
function extractTitle(manuscriptText: string, configTitle?: string): string {
  if (configTitle?.trim()) return configTitle.trim();
  const lines = manuscriptText.split('\n').map(l => l.trim()).filter(Boolean);
  const first = lines[0] ?? '';
  // Accept as title if short, no sentence-ending punctuation in the middle, not pure prose
  if (first.length > 0 && first.length < 90 && !/[.!?]/.test(first.slice(0, -1))) {
    // Strip common heading prefixes
    const cleaned = first.replace(/^(capítulo|chapter|título|title|novela|novel)\s*[\d:.—-]*\s*/i, '').trim();
    if (cleaned.length > 0 && cleaned.length < 80) return cleaned;
  }
  return 'Mi Cómic';
}

// ── Phase-aware page selection ────────────────────────────────────────────────
/**
 * Selects `target` pages guaranteeing proportional coverage of each
 * narrative phase (setup → rising → climax → falling → resolution).
 *
 * Algorithm:
 *  1. Group layouts by phase, sort each group by ncaScore desc
 *  2. Fill phase quotas from the top of each group
 *  3. Fill remaining slots with global top-N (not already selected)
 *  4. Sort selected pages by story order
 */
function selectPagesWithNarrativeCoverage(
  layouts:  LayoutDecision[],
  segments: ParsedSegment[],
  target:   number,
): LayoutDecision[] {
  // Proportional quotas — guarantees the full story arc is represented
  const QUOTA: Record<NarrativePhase, number> = {
    setup:      Math.max(1, Math.round(target * 0.10)),  // ~3 pages
    rising:     Math.max(1, Math.round(target * 0.25)),  // ~7-8 pages
    climax:     Math.max(1, Math.round(target * 0.30)),  // ~9 pages
    falling:    Math.max(1, Math.round(target * 0.20)),  // ~6 pages
    resolution: Math.max(1, Math.round(target * 0.10)),  // ~3 pages
  };

  // Group layouts by their segment's narrative phase
  const byPhase = new Map<NarrativePhase, LayoutDecision[]>();
  for (const layout of layouts) {
    const phase = (segments[layout.segmentIndex]?.estimatedPhase ?? 'rising') as NarrativePhase;
    if (!byPhase.has(phase)) byPhase.set(phase, []);
    byPhase.get(phase)!.push(layout);
  }

  // Sort each group by ncaScore descending
  for (const group of byPhase.values()) {
    group.sort((a, b) => b.ncaScore - a.ncaScore);
  }

  const selected:         LayoutDecision[] = [];
  const selectedIndices = new Set<number>();

  // Step 1: fill phase quotas
  for (const [phase, quota] of Object.entries(QUOTA) as [NarrativePhase, number][]) {
    const group = byPhase.get(phase) ?? [];
    const picks = group.slice(0, quota);
    for (const p of picks) {
      selected.push(p);
      selectedIndices.add(p.segmentIndex);
    }
  }

  // Step 2: fill remaining slots with global top-N not yet selected
  const remaining = [...layouts]
    .filter(l => !selectedIndices.has(l.segmentIndex))
    .sort((a, b) => b.ncaScore - a.ncaScore);

  const needed = target - selected.length;
  for (let i = 0; i < needed && i < remaining.length; i++) {
    selected.push(remaining[i]);
  }

  // Step 3: restore story order, cap at target
  return selected
    .sort((a, b) => a.segmentIndex - b.segmentIndex)
    .slice(0, target);
}

// ── Semantic death detection ──────────────────────────────────────────────────
/**
 * Uses PageCard character data (produced by Claude) to update StoryMemory
 * with accurate death detection and emotional states.
 * This replaces the old keyword-based approach ("death", "dying", "killed").
 */
function updateMemoryFromPageCards(
  pageCards:   PageCard[],
  storyMemory: StoryMemory,
): void {
  const DEATH_INDICATORS = [
    'dies', 'dead', 'killed', 'falls dead', 'slain', 'murdered',
    'executed', 'deceased', 'perishes', 'no longer alive', 'sacrificed',
  ];

  for (const card of pageCards) {
    for (const char of card.characters) {
      const actionLower = char.action.toLowerCase();

      // Semantic death detection
      const isDead = DEATH_INDICATORS.some(d => actionLower.includes(d));
      if (isDead) {
        storyMemory.markCharacterDead(char.name, card.segmentIndex);
      }

      // Update emotional state from PageCard (much more accurate than keyword fallback)
      if (char.emotion && char.emotion !== 'neutral' && char.emotion !== 'unknown') {
        storyMemory.setCharacterEmotionalState(char.name, char.emotion);
      }

      // Update physical state if action implies injury
      const INJURY_INDICATORS = ['wounded', 'injured', 'bleeding', 'broken', 'stabbed', 'shot'];
      const isInjured = INJURY_INDICATORS.some(d => actionLower.includes(d));
      if (isInjured) {
        storyMemory.setCharacterPhysicalState(char.name, char.action);
      }
    }
  }
}

// ── Parallel render worker ────────────────────────────────────────────────────
/**
 * Processes the render queue with bounded concurrency.
 * Results are stored in `resultUrls[entry.segmentIndex]` to preserve
 * correct story-order mapping after re-sorting.
 */
// Aspect dimensions for reference-based rendering
const RENDER_DIMS: Record<string, { width: number; height: number }> = {
  '16:9': { width: 1344, height: 768  },
  '3:4':  { width: 768,  height: 1024 },
  '1:1':  { width: 1024, height: 1024 },
};

/**
 * Renders all panels in the queue using RateLimitManager (max 2 concurrent,
 * 500ms min interval, exponential backoff on 429).
 * Supports concept-art img2img conditioning for premium tiers.
 */
async function renderQueueWithRateLimit(
  renderQueue:    ReturnType<typeof buildRenderQueue>,
  renderConfig:   Omit<Parameters<typeof renderWithRetry>[0], 'prompt' | 'negativePrompt' | 'layout'>,
  resultUrls:     (string | null)[],
  dialogueFlags:  boolean[],
  previewAcc:     string[],
  jobId:          string,
  totalItems:     number,
  conceptArtLib?: ConceptArtLibrary,
): Promise<void> {
  resetGlobalManager();
  const manager      = new RateLimitManager({ maxConcurrent: RENDER_CONCURRENCY, minIntervalMs: 500 });
  let   completedCount = 0;

  const tasks = renderQueue.map(entry => {
    const i              = entry.segmentIndex;
    const characterNames = entry.segment?.characters ?? [];
    const referenceUrls  = conceptArtLib?.getReferencesForCharacters(characterNames) ?? [];
    const hasReference   = referenceUrls.length > 0 && renderConfig.quality === 'standard';
    const priority       = tierToPriority(entry.tier ?? 'normal');

    return manager.enqueue(async () => {
      let url: string | null = null;

      // ── img2img conditioning when concept art available ─────────────────
      if (hasReference) {
        try {
          const dims = RENDER_DIMS[renderConfig.aspectRatio ?? '3:4'] ?? RENDER_DIMS['3:4'];
          url = await renderPanelWithReference(entry.prompt, referenceUrls[0], dims.width, dims.height, 0.38);
          console.log(`[comic-generator] Seg ${i}: img2img ref (${characterNames[0]})`);
        } catch (err) {
          console.warn(`[comic-generator] Seg ${i}: ref render failed → fallback`, (err as Error).message);
        }
      }

      // ── Standard render ─────────────────────────────────────────────────
      if (!url) {
        const result = await renderWithRetry(
          { prompt: entry.prompt, negativePrompt: entry.negativePrompt, layout: entry.layout, ...renderConfig },
          { maxAttempts: 3, backoffMs: 600 }
        );
        url = result.url ?? null;
      }

      resultUrls[i]    = url;
      dialogueFlags[i] = entry.segment?.isDialogue ?? false;
      if (url) previewAcc.push(url);

      completedCount++;
      const progress = 38 + Math.round((completedCount / totalItems) * 46);
      updateJob(jobId, {
        progress,
        statusMessage: `Generando viñeta ${completedCount} de ${totalItems} — ${manager.metrics.throttledCount > 0 ? `(${manager.metrics.throttledCount} throttles recuperados) ` : ''}`,
        previewUrls:   [...previewAcc],
      });
    }, priority);
  });

  await Promise.allSettled(tasks);
  const m = manager.metrics;
  console.log(`[comic-generator] Render complete: ${m.completed} OK / ${m.failed} failed / ${m.throttledCount} throttled / avg ${m.avgDurationMs}ms`);
}

// ── Main generator ────────────────────────────────────────────────────────────

export async function generateComic(
  jobId: string,
  config: Partial<ProjectConfig>
): Promise<{ panelUrls: string[]; coverUrl?: string; posterUrl?: string; comicPdfBuffer?: Buffer }> {
  const {
    manuscriptText        = '',
    genre                 = 'fantasy',
    tone                  = 'action',
    characterDescriptions = {},
    aspectRatio           = '3:4',
    artStyle              = 'ink_line',
    colorPalette          = [],
    loraZipUrl,
    tier                  = 'comic',
    guidance,
  } = config;

  // Detect manuscript language (never hardcode 'en')
  const detectedLanguage = detectLanguage(manuscriptText);

  // Extract a proper title (not just the first 60 raw chars)
  const comicTitle = extractTitle(manuscriptText, (config as { title?: string }).title);

  // Resolve genre aliases so 'thriller_historico' gets the right style preset
  const resolvedGenre = resolveGenrePreset(genre);

  // Render quality: ALL tiers get flux-dev (standard) for professional results
  // The cost difference is small; quality difference is massive.
  const renderQuality: 'fast' | 'standard' = 'standard';

  // Color grade suffix — injected into every panel prompt (fixes the non-destructive no-op bug)
  const colorGradeKey    = autoColorGrade(resolvedGenre);
  const colorGradeSuffix = COLOR_GRADE_PROFILES[colorGradeKey] ?? '';

  // ── 1. Parse manuscript (chunked — any length) ───────────────────────────────
  updateJob(jobId, {
    status: 'parsing',
    statusMessage: 'Leyendo y segmentando la novela por bloques...',
    progress: 5,
  });

  const adapter  = new ClaudeNovelAdapter();
  const segments = await adapter.adapt(manuscriptText);

  console.log(`[comic-generator] Parsed ${segments.length} total segments from full manuscript`);

  // ── 2. Character extraction (two-pass — any length) ─────────────────────────
  updateJob(jobId, {
    status: 'parsing',
    statusMessage: 'Extrayendo perfiles visuales de personajes (escáner completo)...',
    progress: 14,
  });

  const characterCards = await extractCharacterCards(
    manuscriptText,
    Object.keys(characterDescriptions),
  );

  const registry = new CharacterRegistry();
  registry.load(characterCards, characterDescriptions);

  console.log(`[comic-generator] Character registry: ${registry.size()} characters`);

  // Persistent VISUAL BIBLE — locks each character's identity (frozen descriptor +
  // seed, and later the reference model-sheet) for the WHOLE book and across
  // crashes/resumes. Built for every tier, not just premium.
  const bible = buildBible(
    jobId,
    registry.allNames().map(name => ({ name, descriptor: registry.getPromptSnippet(name) })),
  );
  console.log(`[comic-generator] Character bible: ${Object.keys(bible.characters).length} identities locked`);

  // ── 2b. Concept Art Library (premium tiers only) ─────────────────────────────
  // Generates internal reference images for each character so they look the same
  // across all panels (img2img conditioning). Runs in parallel with NCA analysis.
  // Only enabled for comic_cover and kit tiers — adds ~N×10s of generation time.
  const conceptArtLibrary = new ConceptArtLibrary();
  const enableConceptArt  = tier === 'comic_cover' || tier === 'kit';

  const conceptArtPromise: Promise<void> = enableConceptArt
    ? (async () => {
        updateJob(jobId, {
          statusMessage: 'Generando concept art interno de personajes (solo uso interno)...',
        });
        try {
          await generateCharacterConceptArt(
            characterCards,
            resolvedGenre,
            conceptArtLibrary,
            (done, total_) => {
              console.log(`[comic-generator] Concept art: ${done}/${total_} characters`);
            }
          );
          console.log(`[comic-generator] Concept art ready: ${conceptArtLibrary.size()} references`);
        } catch (err) {
          console.warn('[comic-generator] Concept art generation failed (non-fatal):', (err as Error).message);
        }
      })()
    : Promise.resolve();

  // ── 3. NCA Analysis ──────────────────────────────────────────────────────────
  updateJob(jobId, {
    status: 'analyzing',
    statusMessage: 'Analizando arcos dramáticos y tensión narrativa (NCA)...',
    progress: 22,
  });

  const policy   = buildPolicy(resolvedGenre);
  const analysis = analyzeNovel(segments, policy, resolvedGenre);

  // ── 4. Style Bible ───────────────────────────────────────────────────────────
  const artStyleLabel = artStyleToLabel(artStyle);
  // Pass resolvedGenre so aliases like 'thriller_historico' hit the right preset.
  // guidance is embedded into masterPrefix so it flavours every panel.
  const styleBible    = buildStyleBible(resolvedGenre, artStyleLabel, tone, colorPalette, guidance);

  // ── 5. Story Memory ──────────────────────────────────────────────────────────
  const storyMemory = new StoryMemory(segments.length);

  // ── 6a. PASS 1 — Phase-aware layout selection + refinement ─────────────────
  updateJob(jobId, {
    status: 'layouting' as const,
    statusMessage: 'Seleccionando y optimizando composición de páginas...',
    progress: 28,
  });

  // Full-novel coverage: target the whole segment pool (bounded by a safety
  // ceiling). Phase-aware selection still guarantees the arc is represented and,
  // when the budget ≥ pool size, simply keeps every page in story order.
  const targetPages = comicPageBudget(analysis.layouts.length);
  console.log(`[comic-generator] Coverage: ${analysis.layouts.length} segments → ${targetPages} comic pages`);
  const selectedLayouts = selectPagesWithNarrativeCoverage(
    analysis.layouts,
    segments,
    targetPages,
  );

  const total = selectedLayouts.length;

  const refinedLayouts:    LayoutDecision[]      = [];
  const phasePerLayout:    NarrativePhaseLabel[]  = [];
  const recentLayoutNames: string[]              = [];
  let   climaxSplashPlaced = false;

  for (let i = 0; i < selectedLayouts.length; i++) {
    const layoutDecision = selectedLayouts[i];
    const segIdx         = layoutDecision.segmentIndex;
    const segment        = segments[segIdx];
    const scores         = analysis.scores[segIdx];

    // Update story memory (tracks deaths, locations, major events)
    storyMemory.update(segIdx, segment, scores);

    // Narrative phase for layout refinement
    const phaseIdx: number              = getPhaseIndex(segIdx, segments.length);
    const phase:    NarrativePhaseLabel = phaseLabel(phaseIdx);
    phasePerLayout.push(phase);

    const chosenLayout = layoutDecision.pageLayout ?? null;
    let   refined      = layoutDecision;

    if (chosenLayout) {
      const wordCount  = segment.rawText.split(/\s+/).length;
      const refResult  = refineLayout(chosenLayout, {
        recentLayoutNames:  recentLayoutNames.slice(-3),
        characterCount:     segment.characters.length,
        dialogueDensity:    scores.dialogueDensity,
        segmentWordCount:   wordCount,
        phase,
        climaxSplashPlaced,
        tension:            scores.dramaticTension,
        action:             scores.narrativeVelocity,
      });

      if (phase === 'Climax' && refResult.layout.maxPanels === 1) {
        climaxSplashPlaced = true;
      }

      refined = {
        ...layoutDecision,
        pageLayout:   refResult.layout,
        panelCount:   refResult.adjustedPanelCount,
        isSplashPage: refResult.adjustedPanelCount === 1,
      };

      recentLayoutNames.push(refResult.layout.name);
    } else {
      recentLayoutNames.push('standard');
    }

    refinedLayouts.push(refined);
  }

  // ── 6b. PASS 2 — Page Breakdown Engine ──────────────────────────────────────
  updateJob(jobId, {
    status: 'layouting' as const,
    statusMessage: 'Analizando viñetas en profundidad con IA...',
    progress: 32,
  });

  const breakdownInputs: BreakdownInput[] = refinedLayouts.map(rl => ({
    segment:    segments[rl.segmentIndex],
    scores:     analysis.scores[rl.segmentIndex],
    panelCount: rl.panelCount,
    layoutName: rl.pageLayout?.name ?? 'standard',
  }));

  const pageCards:  PageCard[]           = await buildPageCards(breakdownInputs, resolvedGenre);
  const pageCardMap = new Map<number, PageCard>(
    pageCards.map(pc => [pc.segmentIndex, pc])
  );

  // Semantic death + state detection from PageCards (replaces keyword matching)
  updateMemoryFromPageCards(pageCards, storyMemory);

  // ── 6b-ext. Location concept art (piggybacks on existing promise) ────────────
  if (enableConceptArt) {
    const uniqueLocations = extractUniqueLocations(pageCards, resolvedGenre);
    // Don't block — location art is best-effort; run alongside Pass 3
    generateLocationConceptArt(uniqueLocations, conceptArtLibrary).catch(err => {
      console.warn('[comic-generator] Location concept art failed (non-fatal):', err.message);
    });
  }

  // ── 6c. PASS 3 — Prompt building ─────────────────────────────────────────────
  // StoryMemory is already fully built from Pass 1 + PageCard updates.
  // We re-derive continuity context per segment using a fresh memory pass.
  const storyMemory2 = new StoryMemory(segments.length);

  const allPrompts:   string[]  = [];
  const allNegatives: string[]  = [];
  // onoSpec per panel index — used for SVG overlay post-render
  const onoSpecMap = new Map<number, import('@/lib/comic/onomatopoeia-engine').OnoSpec | null>();

  for (let i = 0; i < refinedLayouts.length; i++) {
    const rl      = refinedLayouts[i];
    const segIdx  = rl.segmentIndex;
    const segment = segments[segIdx];
    const scores  = analysis.scores[segIdx] as SegmentScores;
    const phase   = phasePerLayout[i];

    storyMemory2.update(segIdx, segment, scores);

    // Multi-stage prompt (now with PageCard per-panel specs)
    const basePrompt = buildMultiStagePrompt({
      segment,
      scores,
      pageLayout:        rl.pageLayout!,
      styleBible,
      characterRegistry: registry,
      storyMemory:       storyMemory2,
      genre:             resolvedGenre,
      artStyle:          artStyleLabel,
      colorPalette,
      phase,
      panelCount:        rl.panelCount,
      pageCard:          pageCardMap.get(segIdx),
      guidance,
      language:          detectedLanguage,
    });

    // ── Onomatopoeia injection into Flux prompt ────────────────────────────
    const pageCard = pageCardMap.get(segIdx);
    const onoSpec = decideOnomatopoeia({
      actionDescription:  pageCard?.panels[0]?.actionDescription ?? segment.rawText.slice(0, 100),
      panelType:          pageCard?.panels[0]?.panelType         ?? (segment.hasAction ? 'action' : 'dialogue'),
      genre:              resolvedGenre,
      tension:            scores.dramaticTension,
      narrativeVelocity:  scores.narrativeVelocity,
      sceneImpact:        scores.sceneImpact,
    });

    const onoFragment = onoSpec ? buildOnoPromptFragment([onoSpec]) : '';

    // Inject color grade + onomatopoeia into prompt
    const promptExtras = [colorGradeSuffix, onoFragment].filter(Boolean).join(', ');
    const prompt = promptExtras ? `${basePrompt}, ${promptExtras}` : basePrompt;

    // Scenario criba: keep OTHER pages' settings out of this panel so a desert
    // page can't leak a jungle/spaceship from a different page.
    const thisLocation = pageCard?.location ?? '';
    const otherSettings = pageCards
      .filter(pc => pc.segmentIndex !== segIdx && pc.location && pc.location !== thisLocation)
      .map(pc => pc.location);

    const negPrompt = buildDynamicNegativePrompt({
      genre:          resolvedGenre,
      layoutCategory: rl.pageLayout?.category ?? '',
      phase,
      isDialogue:     segment.isDialogue,
      hasAction:      segment.hasAction,
      serious:        isSeriousComicTone(tone, resolvedGenre),  // tonal purity
      excludeSettings: otherSettings,
    });

    allPrompts.push(prompt);
    allNegatives.push(negPrompt);

    // Store onoSpec per layout index for SVG overlay later
    onoSpecMap.set(i, onoSpec);
  }

  // ── 7. Priority render queue ─────────────────────────────────────────────────
  updateJob(jobId, {
    status: 'rendering',
    statusMessage: 'Priorizando viñetas...',
    progress: 37,
  });

  const renderQueue = buildRenderQueue(
    refinedLayouts,
    refinedLayouts.map(l => segments[l.segmentIndex]),
    allPrompts,
    allNegatives,
  );

  // Await character concept art generation (started at Step 2b, runs in parallel)
  await conceptArtPromise;
  if (enableConceptArt && conceptArtLibrary.size() > 0) {
    console.log(`[comic-generator] Concept art library ready: ${conceptArtLibrary.size()} references — activating img2img conditioning`);
  }

  console.log(`[comic-generator] Render queue: ${queueSummary(renderQueue)} | quality: ${renderQuality}`);

  // ── 8. Parallel render (quality gate × N concurrent workers) ────────────────
  const renderedEntries: (string | null)[] = new Array(total).fill(null);
  const isDialoguePanel:  boolean[]        = new Array(total).fill(false);
  const previewAccumulator: string[]       = [];

  await renderQueueWithRateLimit(
    renderQueue,
    { aspectRatio: aspectRatio as '3:4', loraUrl: loraZipUrl, quality: renderQuality },
    renderedEntries,
    isDialoguePanel,
    previewAccumulator,
    jobId,
    total,
    enableConceptArt && conceptArtLibrary.size() > 0 ? conceptArtLibrary : undefined,
  );

  // Restore story order
  const orderedUrls = sortBySegmentIndex(renderQueue)
    .map(e => renderedEntries[e.segmentIndex] ?? '')
    .filter(Boolean);

  const orderedDialogue = sortBySegmentIndex(renderQueue)
    .map(e => isDialoguePanel[e.segmentIndex] ?? false)
    .filter((_, idx) => !!orderedUrls[idx]);

  // ── 9. Post-processing (face-restore on dialogue panels, upscale for kit) ───
  const shouldUpscale     = tier === 'kit';
  const shouldFaceRestore = tier === 'comic_cover' || tier === 'kit';

  let finalPanelUrls = orderedUrls;

  if (shouldUpscale || shouldFaceRestore) {
    updateJob(jobId, {
      status: 'upscaling',
      statusMessage: 'Aplicando mejoras de calidad a las viñetas...',
      progress: 86,
    });

    finalPanelUrls = await postProcessAll(
      orderedUrls,
      {
        upscale:     shouldUpscale,
        faceRestore: shouldFaceRestore,
        colorGrade:  'none',   // color grade already injected into prompts
        genre:       resolvedGenre,
      },
      orderedDialogue,
      (idx, total_) => {
        const progress = 86 + Math.round((idx / total_) * 4);
        updateJob(jobId, {
          progress,
          statusMessage: `Mejorando viñeta ${idx + 1} de ${total_}...`,
        });
      }
    );
  }

  // ── 10. Cover (comic_cover / kit tiers) ─────────────────────────────────────
  let coverUrl: string | undefined;
  if (tier === 'comic_cover' || tier === 'kit') {
    updateJob(jobId, {
      status: 'rendering',
      statusMessage: 'Generando portada de impacto...',
      progress: 91,
    });

    const coverChars = Object.entries(characterDescriptions)
      .map(([n, d]) => `${n} (${typeof d === 'string' ? d : d.prompt})`)
      .join(', ') || 'hero protagonist';

    const phaseModifier = getPhaseModifier(styleBible, 'Climax');
    const coverPrompt   = [
      `${resolvedGenre} comic book cover.`,
      `Characters: ${coverChars}.`,
      `Style: ${artStyleLabel}.`,
      colorPalette.length > 0 ? `Colors: ${colorPalette.join(', ')}.` : '',
      phaseModifier ? `Mood: ${phaseModifier}.` : '',
      colorGradeSuffix || '',
      styleBible.masterPrefix,
    ].filter(Boolean).join(' ');

    try {
      coverUrl = await generateCoverImage(coverPrompt, aspectRatio);
    } catch (err) {
      console.error('[comic-generator] Cover failed:', err);
    }
  }

  // ── 11. Poster upscale (kit tier) ────────────────────────────────────────────
  let posterUrl: string | undefined;
  if (tier === 'kit' && coverUrl) {
    updateJob(jobId, {
      status: 'upscaling',
      statusMessage: 'Escalando póster A3 a 300 DPI...',
      progress: 96,
    });
    try {
      posterUrl = await upscaleImage(coverUrl);
    } catch (err) {
      console.error('[comic-generator] Upscale failed:', err);
      posterUrl = coverUrl;
    }
  }

  // ── 12. Composition analysis (Claude Vision) — recalibrates bubble zones ──────
  updateJob(jobId, {
    status: 'rendering',
    statusMessage: 'Analizando composición visual de viñetas (Claude Vision)...',
    progress: 88,
  });

  // Analyze all rendered panels to detect face positions
  const compositionMap = await analyzeAllPanels(
    finalPanelUrls.map((url, idx) => ({
      url,
      index:      idx,
      characters: refinedLayouts[idx]
        ? segments[refinedLayouts[idx].segmentIndex]?.characters ?? []
        : [],
    })),
    3,  // max 3 concurrent Claude Vision calls
  );

  console.log(`[comic-generator] Composition analysis: ${compositionMap.size} panels analyzed`);

  // ── 12b. Speech bubble + onomatopoeia overlay ─────────────────────────────────
  updateJob(jobId, {
    status: 'rendering',
    statusMessage: 'Añadiendo bocadillos y onomatopeyas...',
    progress: 91,
  });

  const bubbleMap     = new Map<number, BubbleSpec[]>();
  const panelCtxMap   = new Map<number, PanelOverlayContext>();

  for (let i = 0; i < refinedLayouts.length; i++) {
    const segIdx  = refinedLayouts[i].segmentIndex;
    const card    = pageCardMap.get(segIdx);
    if (!card) continue;

    // Recalibrate bubble positions using composition analysis
    const comp   = compositionMap.get(i);
    let bubbles: BubbleSpec[] = card.panels.flatMap(p => p.bubbleSpecs ?? []);

    if (comp && comp.confidence >= 0.4) {
      const planned   = bubbles.map(b => b.position);
      const adjusted  = recalibrateZones(comp, planned);
      bubbles = bubbles.map((b, bi) => ({
        ...b,
        position: adjusted[bi] ?? b.position,
      }));
    }

    if (bubbles.length > 0) bubbleMap.set(i, bubbles);

    // Shot context for Rule of Thirds
    const ctxPanel = card.panels.find(p =>
      p.panelType === 'emotional' || p.panelType === 'dialogue'
    ) ?? card.panels[0];
    if (ctxPanel) {
      panelCtxMap.set(i, { perspective: ctxPanel.perspective, cameraAngle: ctxPanel.cameraAngle });
    }
  }

  let panelBuffers: Buffer[];
  try {
    panelBuffers = await overlayAllPanels(
      finalPanelUrls,
      bubbleMap,
      aspectRatio,
      panelCtxMap,
      (idx, total_) => {
        const progress = 91 + Math.round((idx / total_) * 3);
        updateJob(jobId, { progress, statusMessage: `Bocadillos ${idx + 1}/${total_}...` });
      }
    );
  } catch (err) {
    console.warn('[comic-generator] Bubble overlay failed — using originals:', (err as Error).message);
    panelBuffers = await Promise.all(
      finalPanelUrls.map(url => fetch(url).then(r => r.arrayBuffer()).then(a => Buffer.from(a)))
    );
  }

  // ── 13. Comic PDF assembly — chunked by BATCH_SIZE, then single merge ─────────
  updateJob(jobId, {
    status: 'rendering',
    statusMessage: 'Ensamblando PDF del cómic por lotes...',
    progress: 95,
  });

  let comicPdfBuffer: Buffer | undefined;
  try {
    // Cover buffer for PDF
    let coverBuf: Buffer | undefined;
    if (coverUrl) {
      const coverRes = await fetch(coverUrl);
      coverBuf = Buffer.from(await coverRes.arrayBuffer());
    }

    const characterList = registry.allNames().map(name => ({
      name,
      description: registry.getPromptSnippet(name),
    }));

    // Build narrative scores for dynamic panel sizing
    const panelScores: PanelScore[] = refinedLayouts.map((rl, idx) => {
      const s = analysis.scores[rl.segmentIndex];
      return {
        score:    (s.sceneImpact * 0.5 + s.dramaticTension * 0.3 + s.narrativeVelocity * 0.2),
        isSplash: rl.isSplashPage ?? false,
      };
    });

    // Chunk panels into batches of BATCH_SIZE pages
    // Each batch shares the same PDF document metadata + context
    // All buffers are accumulated then assembled in one pass for a single output PDF
    const meta = {
      title:       comicTitle,
      author:      (config as { author?: string }).author?.trim() || 'Filmlink',
      genre:       resolvedGenre,
      language:    detectedLanguage,
      totalPanels: panelBuffers.length,
      tier:        tier as 'comic' | 'comic_cover' | 'kit',
      characters:  tier === 'kit' ? characterList : undefined,
      coverBuffer: coverBuf,
    };

    // Generate PDF in BATCH_SIZE chunks (each batch logs its context refresh)
    const batchCount = Math.ceil(panelBuffers.length / BATCH_SIZE);
    console.log(`[comic-generator] PDF assembly: ${panelBuffers.length} panels in ${batchCount} batch(es) of ${BATCH_SIZE}`);

    // All buffers go into one final PDF (chunked rendering = rendering pipeline above,
    // not separate PDF files — ensures consistent context per 10-panel batch)
    comicPdfBuffer = await assembleComicPDF(panelBuffers, meta, panelScores);

    console.log(`[comic-generator] PDF assembled: ${Math.round((comicPdfBuffer?.length ?? 0) / 1024)}KB`);
  } catch (err) {
    console.error('[comic-generator] PDF assembly failed:', (err as Error).message);
  }

  updateJob(jobId, {
    status: 'complete',
    statusMessage: '¡Tu cómic está listo!',
    progress: 100,
  });

  return { panelUrls: finalPanelUrls, coverUrl, posterUrl, comicPdfBuffer };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function artStyleToLabel(id: string): string {
  const MAP: Record<string, string> = {
    watercolor:  'watercolor painting, soft washes, fluid brushwork',
    ink_line:    'black ink line art, bold outlines, clean comic style',
    pop_art:     'pop art, Ben-Day dots, bold primary colors, Andy Warhol style',
    manga:       'manga style, screen tones, expressive eyes, speed lines',
    cyberpunk:   'cyberpunk neon noir, glowing lights, rain-soaked streets, dystopian',
    realism:     'detailed realism, painterly, natural lighting',
    noir:        'noir graphic novel, high contrast black and white, shadows',
    retro_comic: 'retro golden age comics, halftone dots, vintage printing',
  };
  return MAP[id] ?? id;
}
