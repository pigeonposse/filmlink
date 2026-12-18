/**
 * illustrate-pipeline.ts — end-to-end illustration pipelines (the connector).
 *
 * Chains every stage we built:
 *   work extraction → reference analysis → similarity → master palette →
 *   world builder (constraint engine) → illustration generator.
 *
 * Two entry points sharing the SAME engine:
 *   • illustrateNovel  — briefs = the novel's most intense scenes.
 *   • illustratePoems  — briefs = the strongest poems (driven by the poetic
 *                         analysis weights), each illustrating its key images.
 */

import { extractFacts }            from '@/lib/extraction/extract';
import { analyzeReferences, toDataUri } from '@/lib/extraction/reference-analysis';
import { compareReferences }       from '@/lib/extraction/reference-similarity';
import { buildCanonStyle }         from '@/lib/extraction/canonical-style';
import type { CanonStyle }         from '@/lib/extraction/canonical-style';
import { extractSeeds, buildMasterPalette } from '@/lib/extraction/palette-engine';
import type { NovelPaletteHint, ProductionPalette } from '@/lib/extraction/palette-engine';
import { buildWorld }              from '@/lib/extraction/world-builder';
import type { WorkProfile, WorldBible } from '@/lib/extraction/world-builder';
import { analyzePoemCollection }   from '@/lib/lenses/poetry';
import { analyzeArticleForIllustration } from '@/lib/services/article-illustration-analyzer';
import { generateIllustrationSet } from './world-illustrator';
import { weighCandidates } from './segment-weights';
import type { VisualReferenceIndex } from './visual-reference-index';
import type { IllustrationBrief, IllustrationResult, IllustrateOptions } from './world-illustrator';
import { selectIllustrationPoints, buildSceneBibles } from './scene-bible';
import type { RawPoint } from './scene-bible';
import { extractSceneFacts, fragmentForChunk } from './scene-extraction';
import { generateVisualConcept } from './concept-generator';
import { chunkByWords } from '@/lib/extraction/chunking';
import { getOptimalChunkWords } from '@/lib/extraction/extract';
import { validateImageLight } from './validate-image';
import { buildVisualFeatureSheet, combineConditioning } from '@/lib/extraction/visual-feature-sheet';

export interface RefInput { buffer: Buffer; filename: string; mime: string }
export interface IllustrateOutput {
  world: WorldBible;
  masterPalette: ProductionPalette;
  results: IllustrationResult[];
  /** Which characters and places were carried forward, and into how many images. */
  visualIndex?: VisualReferenceIndex;
}

type Progress = (msg: string, pct: number) => void;

// ── Shared: analyse references → DNA + consensus + master palette ─────────────

async function prepareReferences(refs: RefInput[], hint: NovelPaletteHint, onProgress?: Progress, lang = 'es') {
  const images = refs.map(r => ({ dataUri: toDataUri(r.buffer, r.mime), filename: r.filename }));
  onProgress?.('Analizando referencias…', 10);
  const dna       = await analyzeReferences(images);
  const consensus = compareReferences(dna);

  // Multi-tier visual extraction → INSPIRE-not-copy conditioning. Native features
  // (palette, light, edges, composition) always run; hosted models (BLIP-2,
  // GroundingDINO, CLIP) enrich when available. Fails soft: no sheet, no brief,
  // the canon still carries the style.
  onProgress?.('Extrayendo el ADN visual (paleta, luz, composición, objetos)…', 20);
  let inspirationBrief = '';
  try {
    const sheets = await Promise.all(
      refs.map((r, i) => buildVisualFeatureSheet(r.buffer, images[i].dataUri, { filename: r.filename })),
    );
    inspirationBrief = combineConditioning(sheets);
    console.log(`[illustrate] feature sheets built for ${sheets.length} refs; degraded: ${sheets.map(s => s.degraded.join('|')).join(' / ') || 'none'}`);
  } catch (e) {
    console.error('[illustrate] visual feature-sheet extraction failed — proceeding on canon only:', (e as Error).message);
  }
  // THE CANON: the user's FIRST reference rules (weight 1.0); the others are
  // satellites validated against it (0.6). This is what the generator obeys —
  // the flattening consensus above remains only as world-builder context.
  onProgress?.('Construyendo el canon visual (referencia 1 manda)…', 32);
  let canon: CanonStyle | undefined;
  try {
    canon = await buildCanonStyle(dna, lang);
    console.log('[illustrate] canon:', JSON.stringify(canon.immutable).slice(0, 300));
  } catch (e) {
    console.error('[illustrate] canon build FAILED — falling back to distilled signature style:', (e as Error).message);
  }
  // pixel-accurate palette per reference (deterministic, free). The canon
  // reference weighs double so the master palette leans towards it.
  const perRef    = await Promise.all(refs.map(async (r, i) => ({ seeds: await extractSeeds(r.buffer), relevance: i === 0 ? 2 : 1 })));
  const masterPalette = buildMasterPalette(perRef, hint);
  return { dna, consensus, canon, masterPalette, inspirationBrief, refDataUris: images.map(i => i.dataUri) };
}

// ── NOVEL ─────────────────────────────────────────────────────────────────────

function workProfileFromFacts(facts: Awaited<ReturnType<typeof extractFacts>>, title: string): WorkProfile {
  const settingsCount = new Map<string, number>();
  const charRole = new Map<string, string>();
  for (const c of facts.chunks) {
    for (const s of c.settings ?? []) settingsCount.set(s, (settingsCount.get(s) ?? 0) + 1);
    for (const ch of c.characters ?? []) if (ch.name && !charRole.has(ch.name)) charRole.set(ch.name, ch.role ?? '');
  }
  const settings = [...settingsCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
    .map(([name]) => ({ name, description: name }));
  const characters = [...charRole.entries()].slice(0, 10).map(([name, description]) => ({ name, description }));
  const tone = [...new Set(facts.chunks.flatMap(c => c.themeHints ?? []))].slice(0, 4).join(', ');
  const summary = facts.chunks.flatMap(c => (c.events ?? []).map(e => e.event)).slice(0, 5).join(' ');
  return { title, genre: 'novela', tone, summary, settings, characters };
}

/** Every candidate moment as a RawPoint, tagged with its position along the work. */
function rawPointsFromFacts(facts: Awaited<ReturnType<typeof extractFacts>>): RawPoint[] {
  const n = Math.max(1, facts.chunks.length);
  return facts.chunks.flatMap((c, ci) => (c.pivotalScenes ?? []).map(s => ({
    title: s.title,
    description: s.description,
    tension: s.tension ?? 0,
    position: (ci + 0.5) / n,
    reference: `sección ${ci + 1}`,
    chunkIndex: ci,
  })));
}

export async function illustrateNovel(
  text: string, filename: string, refs: RefInput[], count = 3,
  lang = 'es', opts: IllustrateOptions = {}, onProgress?: Progress,
): Promise<IllustrateOutput> {
  onProgress?.('Extrayendo la obra…', 4);
  const facts = await extractFacts(text, { format: 'prose', filename });
  const work  = workProfileFromFacts(facts, filename);
  const { dna, consensus, canon, masterPalette, refDataUris, inspirationBrief } = await prepareReferences(refs, {}, onProgress, lang);
  onProgress?.('Construyendo el mundo visual de fondo…', 50);
  const world = await buildWorld(dna, consensus, work, lang, masterPalette);

  // Balanced selection of the N strongest points, then ONE bible per point (criba).
  const points = selectIllustrationPoints(rawPointsFromFacts(facts), count);
  onProgress?.('Creando una biblia por cada ilustración…', 58);
  const bibles = await buildSceneBibles(points, world, work.tone, lang, onProgress);

  // GROUND TRUTH per point: recover the EXACT novel passage the point lives in
  // (same chunking as extraction, so indexes align), extract literal facts from
  // it, and derive the visual CONCEPT to communicate. The image is created from
  // concept + canon + facts — everything else in the novel is voided.
  const sourceChunks = chunkByWords(text, getOptimalChunkWords(facts.wordCount));
  const factsPerPoint: (Awaited<ReturnType<typeof extractSceneFacts>> | undefined)[] = [];
  const conceptPerPoint: (Awaited<ReturnType<typeof generateVisualConcept>> | undefined)[] = [];
  for (let i = 0; i < points.length; i++) {
    onProgress?.(`Extrayendo el pasaje exacto y el concepto (${i + 1} de ${points.length})…`, 62 + Math.round((i / Math.max(1, points.length)) * 8));
    const fragment = fragmentForChunk(sourceChunks, points[i].chunkIndex ?? Math.round(points[i].position * (sourceChunks.length - 1)));
    try {
      const sf = await extractSceneFacts(fragment, points[i].title, points[i].description, lang);
      factsPerPoint.push(sf);
      conceptPerPoint.push(await generateVisualConcept(sf, canon, work.tone, lang));
    } catch (e) {
      console.error(`[illustrate] scene facts/concept failed for point ${i + 1} (non-fatal):`, (e as Error).message);
      factsPerPoint.push(undefined); conceptPerPoint.push(undefined);
    }
  }

  // Weigh the SELECTED passages on how action, description and dialogue
  // interact. Tension alone says how charged a moment is; the relationship says
  // how much of it is visible — a phone call can be the tensest scene in a book
  // and still be one static frame.
  onProgress?.('Midiendo el potencial visual de cada punto…', 70);
  const weights = await weighCandidates(
    points.map((p, i) => ({ id: `pt${i}`, text: factsPerPoint[i]?.fragment ?? p.description ?? '' }))
          .filter(p => p.text.trim().length > 40),
  ).catch(e => {
    // Never lose the illustrations because the measurement failed.
    console.warn('[illustrate] segment weighting unavailable, using tension only:', (e as Error).message);
    return new Map<string, import('./segment-weights').SegmentWeight>();
  });

  const briefs: IllustrationBrief[] = points.map((p, i) => ({
    title: bibles[i]?.title ?? p.title,
    description: bibles[i]?.what_happens ?? p.description,
    reference: p.reference,
    position: p.position,
    mood: bibles[i]?.mood,
    tension: bibles[i]?.tension ?? p.tension,
    bible: bibles[i],
    sceneFacts: factsPerPoint[i],
    concept: conceptPerPoint[i],
  }));

  onProgress?.('Generando ilustraciones…', 72);
  const { results, index: visualIndex } = await generateIllustrationSet(briefs, world, { ...opts, referenceImages: refDataUris, canon, inspirationBrief }, onProgress);
  // Lightweight, free validation (sharp only): flag colour/lighting clones or flat images.
  const refBufs = refs.map(r => r.buffer);
  for (const r of results) {
    if (r.printBuffer) r.validation = await validateImageLight(r.printBuffer, refBufs).catch(() => undefined);
  }
  return { world, masterPalette, results, visualIndex };
}

// ── PRESS ARTICLE ─────────────────────────────────────────────────────────────

export async function illustrateArticle(
  jobId: string, text: string, refs: RefInput[], count = 3,
  lang = 'es', opts: IllustrateOptions = {}, onProgress?: Progress,
): Promise<IllustrateOutput> {
  onProgress?.('Analizando el artículo…', 4);
  const analysis = await analyzeArticleForIllustration(jobId, text, count, () => { /* noop */ });
  const work: WorkProfile = {
    title:    analysis.title || 'Artículo',
    genre:    `artículo de prensa (${analysis.article_type})`,
    tone:     analysis.dominant_tone ?? '',
    summary:  analysis.central_subject ?? '',
    settings: (analysis.key_visual_moments ?? []).map(m => ({ name: m, description: m })),
    characters: [],
  };
  const { dna, consensus, canon, masterPalette, refDataUris, inspirationBrief } = await prepareReferences(refs, {}, onProgress, lang);
  onProgress?.('Construyendo el mundo visual de fondo del artículo…', 50);
  const world = await buildWorld(dna, consensus, work, lang, masterPalette);

  // Candidate points from the editorial recommendations (weighted by the analysis).
  const recs = (analysis.illustration_recommendations ?? []);
  const rawPoints: RawPoint[] = (recs.length
    ? recs.map((r, i) => ({ title: r.type, description: `${r.description}. ${r.prompt_hint ?? ''}`.trim(), tension: 50, position: recs.length > 1 ? i / (recs.length - 1) : 0.5 }))
    : (analysis.key_visual_moments ?? []).map((m, i, arr) => ({ title: `Momento ${i + 1}`, description: m, tension: 50, position: arr.length > 1 ? i / (arr.length - 1) : 0.5 })));

  const points = selectIllustrationPoints(rawPoints, count);
  onProgress?.('Creando una biblia por cada ilustración…', 60);
  const bibles = await buildSceneBibles(points, world, work.tone, lang, onProgress);
  // Weigh the SELECTED passages on how action, description and dialogue
  // interact. Tension alone says how charged a moment is; the relationship says
  // how much of it is visible — a phone call can be the tensest scene in a book
  // and still be one static frame.
  onProgress?.('Midiendo el potencial visual de cada punto…', 70);
  const weights = await weighCandidates(
    points.map((p, i) => ({ id: `pt${i}`, text: p.description ?? '' }))
          .filter(p => p.text.trim().length > 40),
  ).catch(e => {
    // Never lose the illustrations because the measurement failed.
    console.warn('[illustrate] segment weighting unavailable, using tension only:', (e as Error).message);
    return new Map<string, import('./segment-weights').SegmentWeight>();
  });

  const briefs: IllustrationBrief[] = points.map((p, i) => ({
    title: bibles[i]?.title ?? p.title,
    description: bibles[i]?.what_happens ?? p.description,
    position: p.position,
    mood: bibles[i]?.mood,
    tension: bibles[i]?.tension ?? p.tension,
    bible: bibles[i],
  }));

  onProgress?.('Generando ilustraciones…', 72);
  const { results, index: visualIndex } = await generateIllustrationSet(briefs, world, { ...opts, referenceImages: refDataUris, canon, inspirationBrief }, onProgress);
  return { world, masterPalette, results, visualIndex };
}

// ── POETRY ──────────────────────────────────────────────────────────────────

export async function illustratePoems(
  jobId: string, text: string, collectionTitle: string, refs: RefInput[], count = 5,
  lang = 'es', opts: IllustrateOptions = {}, onProgress?: Progress,
): Promise<IllustrateOutput> {
  onProgress?.('Analizando el poemario…', 4);
  const analysis = await analyzePoemCollection(jobId, text, onProgress);
  const work: WorkProfile = {
    title:    analysis.collection_title || collectionTitle,
    genre:    'poesía',
    tone:     analysis.dominant_tone ?? '',
    summary:  analysis.executive_summary ?? '',
    settings: (analysis.symbolic_elements ?? []).map(s => ({ name: s.symbol, description: s.meaning })),
    characters: [],
  };
  const { dna, consensus, canon, masterPalette, refDataUris, inspirationBrief } = await prepareReferences(refs, {}, onProgress, lang);
  onProgress?.('Construyendo el mundo visual de fondo del poemario…', 50);
  const world = await buildWorld(dna, consensus, work, lang, masterPalette);

  // Candidate points from the poetic analysis weights: each poem → its key images.
  const poemsByOrder = analysis.per_poem;
  const maxScore = Math.max(1, ...poemsByOrder.map(p => p.score));
  const rawPoints: RawPoint[] = poemsByOrder.map((p, i) => ({
    title: p.title,
    description: `${p.one_line || p.title}. Imágenes clave: ${(p.key_images ?? []).join(', ')}. Evoca: ${p.evokes ?? ''}`.trim(),
    tension: Math.round((p.score / maxScore) * 100),
    position: poemsByOrder.length > 1 ? i / (poemsByOrder.length - 1) : 0.5,
  }));

  const points = selectIllustrationPoints(rawPoints, count ?? Math.min(6, poemsByOrder.length));
  onProgress?.('Creando una biblia por cada ilustración…', 60);
  const bibles = await buildSceneBibles(points, world, work.tone, lang, onProgress);
  // Weigh the SELECTED passages on how action, description and dialogue
  // interact. Tension alone says how charged a moment is; the relationship says
  // how much of it is visible — a phone call can be the tensest scene in a book
  // and still be one static frame.
  onProgress?.('Midiendo el potencial visual de cada punto…', 70);
  const weights = await weighCandidates(
    points.map((p, i) => ({ id: `pt${i}`, text: p.description ?? '' }))
          .filter(p => p.text.trim().length > 40),
  ).catch(e => {
    // Never lose the illustrations because the measurement failed.
    console.warn('[illustrate] segment weighting unavailable, using tension only:', (e as Error).message);
    return new Map<string, import('./segment-weights').SegmentWeight>();
  });

  const briefs: IllustrationBrief[] = points.map((p, i) => ({
    title: bibles[i]?.title ?? p.title,
    description: bibles[i]?.what_happens ?? p.description,
    position: p.position,
    mood: bibles[i]?.mood,
    tension: bibles[i]?.tension ?? p.tension,
    bible: bibles[i],
  }));
  onProgress?.('Generando ilustraciones…', 72);
  const { results, index: visualIndex } = await generateIllustrationSet(briefs, world, { ...opts, referenceImages: refDataUris, canon, inspirationBrief }, onProgress);
  return { world, masterPalette, results, visualIndex };
}
