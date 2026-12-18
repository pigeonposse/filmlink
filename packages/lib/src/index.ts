/**
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │  filmlink — the story-to-screen engine by PigeonPosse                   │
 * │  Read it. Break it down. Board it. Light it. Voice it. Ship it.          │
 * └──────────────────────────────────────────────────────────────────────────┘
 *
 * Two ways in:
 *   1. Headline functions, exported flat:  import { analyzeNodes, generateStoryboardFromScript } from 'filmlink'
 *   2. Every engine, by domain namespace:   import { storyboard, palette, nodes } from 'filmlink'
 *
 * Model calls go through the provider-agnostic runtime — call `configure({ runner })`
 * once, or set MOCK_AI=1 to run every pipeline offline.
 */

// ── Runtime (providers) ──────────────────────────────────────────────────────
export {
  configure, resetRuntime, isRuntimeConfigured, modelFor, createRuntime,
  createHttpRunner, createMockRunner, FilmlinkProviderError, MODEL_ROLES,
} from './providers/runtime';
export type {
  ModelRunner, RunRequest, FilmlinkConfig, ModelRole, HttpRunnerOptions, FileOutput,
} from './providers/runtime';
export { assetPath, paletteEngineDir } from './assets';

// ── Zero-model engines (deterministic, offline, free) ────────────────────────
export { analyzeNodes } from './nodes/engine';
export { measureProse } from './lenses/prose-metrics';
export { xrayDocument } from './utils/document-xray';
export { detectLanguage } from './utils/detect-language';
export { readability, keyPhrases, extractiveSummary, topicClusters, countSyllables } from './utils/text-metrics';
export { emotionArc, arcSparkline } from './utils/emotion-arc';
export { catalogText } from './utils/sentence-catalog';
export { buildDocumentMap } from './utils/document-map';
export { structureBookOffline } from './utils/book-structure';
export { splitScenes } from './storyboard/scene-splitter';
export { parseScript } from './storyboard/script-parser';
export { measureScript } from './storyboard/script-length';
export { buildEpub } from './ebook/epub-builder';
export { buildPaletteBook } from './palette/build';
export { captureColours } from './palette/extract';
export { extractTextFromFile } from './utils/extract-text';

// ── Text generation ──────────────────────────────────────────────────────────
export { callClaude as generateText, callClaudeJSON as generateJSON } from './services/ai-client';
export type { ClaudeCallOptions as GenerateTextOptions } from './services/ai-client';

// ── Narrative intelligence ───────────────────────────────────────────────────
export { analyzeNovel } from './services/novel-analysis';
export { runNodeAnalysis, runNodeCompletion } from './nodes/run-reports';
export { analyzePoemCollection } from './lenses/poetry/index';
export { analyzeNarrative } from './lenses/narrative/index';
export { proofreadWithStylePreservation } from './lenses/narrative/style-proofreader';
export { generateCreativeBible } from './lenses/narrative/creative-bible';
export { buildBookLaunchDossier } from './lenses/narrative/book-launch';
export { buildCollage } from './lenses/narrative/collage';
export { buildSequelReport } from './lenses/sequel-architect';
export { buildWorldEncyclopedia } from './lenses/world-encyclopedia';
export { generateNovel } from './novel/novel-generator';
export { generateNovelBlueprint } from './novel/novel-blueprint';

// ── Screen & production ──────────────────────────────────────────────────────
export { analyzeScreenplay } from './lenses/cinema/screenplay-analysis';
export { analyzeScreenplayDeep } from './lenses/cinema/screenplay-deep';
export { adaptDocument } from './lenses/cinema/screenplay-adapter';
export { buildScreenplayCompletionGuide } from './lenses/cinema/screenplay-completion';
export { buildOpening } from './lenses/cinema/opening-generator';
export { buildFilmDossier } from './lenses/cinema/film-dossier';
export { buildDocumentaryDossier } from './lenses/cinema/documentary';
export { buildTvSeriesBible } from './lenses/cinema/tv-series';
export { buildPodcastBible } from './lenses/cinema/podcast';
export { buildProductionPlan } from './lenses/cinema/production-plan';
export { buildCameraLightingReport } from './lenses/cinema/camera-lighting';
export { generateStoryboardFromScript } from './storyboard/storyboard-generator';
export { generateStoryboardPdf } from './storyboard/generate-storyboard-pdf';
export { generateShortfilm } from './video/shortfilm-pipeline';

// ── Visual & audio ───────────────────────────────────────────────────────────
export { illustrateNovel, illustrateArticle, illustratePoems } from './illustration/illustrate-pipeline';
export { generateComic } from './pipeline/comic-generator';
export { generateCover } from './cover/cover-generator';
export { generateCharacterConceptArt, generateLocationConceptArt } from './concept-art/concept-art-engine';
export { buildAudiobook } from './audio/audiobook-pipeline';

// ── Every engine, by domain ──────────────────────────────────────────────────
export * as audio from './modules/audio';
export * as comic from './modules/comic';
export * as conceptArt from './modules/conceptArt';
export * as consistency from './modules/consistency';
export * as cover from './modules/cover';
export * as ebook from './modules/ebook';
export * as extraction from './modules/extraction';
export * as illustration from './modules/illustration';
export * as lenses from './modules/lenses';
export * as nca from './modules/nca';
export * as nodes from './modules/nodes';
export * as novel from './modules/novel';
export * as opening from './modules/opening';
export * as palette from './modules/palette';
export * as pdf from './modules/pdf';
export * as pipeline from './modules/pipeline';
export * as resources from './modules/resources';
export * as review from './modules/review';
export * as services from './modules/services';
export * as storyboard from './modules/storyboard';
export * as utils from './modules/utils';
export * as video from './modules/video';

/** Library version. */
export const VERSION = '1.0.0';
