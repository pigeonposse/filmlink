# API reference

Filmlink exposes **694 functions and values** and **623 types** in two layers: flat headline functions for the common jobs, and 22 domain namespaces with every engine.

```ts
import { analyzeNodes, generateStoryboardFromScript } from 'filmlink'   // headline
import { storyboard, pdf, nodes } from 'filmlink'                      // namespaces
import { configure, createHttpRunner } from 'filmlink/providers'       // runtime only
```

Every function ships with TypeScript declarations — your editor is the most complete reference.

## Runtime

| Export | Kind | Description |
| --- | --- | --- |
| `configure(config)` | function | Register the runner, model overrides and an `onCall` hook |
| `createHttpRunner(options)` | function | Runner for any `POST { model, input } → { output }` gateway |
| `createMockRunner()` | function | Offline, deterministic runner |
| `createRuntime()` | function | The handle pipelines use (`run`, `stream`) |
| `isRuntimeConfigured()` | function | `true` when a runner, a gateway URL or `MOCK_AI` is present |
| `modelFor(role, env?)` | function | Resolve a model identifier for a role |
| `resetRuntime()` | function | Clear the runner (tests) |
| `MODEL_ROLES` | const | Default identifier per role |
| `FilmlinkProviderError` | class | Thrown when no runner is configured |
| `ModelRunner`, `RunRequest`, `FilmlinkConfig`, `ModelRole`, `HttpRunnerOptions`, `FileOutput` | types | |

## Headline functions

### Zero-model
`analyzeNodes` · `measureProse` · `xrayDocument` · `detectLanguage` · `readability` · `keyPhrases` · `extractiveSummary` · `topicClusters` · `countSyllables` · `emotionArc` · `arcSparkline` · `catalogText` · `buildDocumentMap` · `structureBookOffline` · `splitScenes` · `parseScript` · `measureScript` · `buildEpub` · `buildPaletteBook` · `extractTextFromFile`

### Text
`generateText({ prompt, system?, max_tokens?, tier?, model? })` · `generateJSON<T>({ …same, label?, attempts? })`

### Narrative
`analyzeNovel` · `runNodeAnalysis` · `runNodeCompletion` · `analyzePoemCollection` · `analyzeNarrative` · `proofreadWithStylePreservation` · `generateCreativeBible` · `buildBookLaunchDossier` · `buildCollage` · `buildSequelReport` · `buildWorldEncyclopedia` · `generateNovel` · `generateNovelBlueprint`

### Screen & production
`analyzeScreenplay` · `analyzeScreenplayDeep` · `adaptDocument` · `buildScreenplayCompletionGuide` · `buildOpening` · `buildFilmDossier` · `buildDocumentaryDossier` · `buildTvSeriesBible` · `buildPodcastBible` · `buildProductionPlan` · `buildCameraLightingReport` · `generateStoryboardFromScript` · `generateStoryboardPdf` · `generateShortfilm`

### Visual & audio
`illustrateNovel` · `illustrateArticle` · `illustratePoems` · `generateComic` · `generateCover` · `generateCharacterConceptArt` · `generateLocationConceptArt` <Badge type="warning" text="beta" /> · `buildAudiobook`

## Namespaces

| Namespace | Functions | Types | What lives there |
| --- | ---: | ---: | --- |
| `nodes` {#nodes} | 182 | 142 | The node engine, chapter views, completion writer, report writer, lexicons |
| `pipeline` {#pipeline} | 63 | 21 | Jobs, checkpoints, retries, rate limiting, image model router, quality gate, storage paths |
| `extraction` | 48 | 52 | Facts, style DNA, world builder, palette engine, image features, reference analysis |
| `lenses` | 44 | 154 | Every analysis lens: narrative, cinema, poetry, craft, world, sequels |
| `comic` | 41 | 40 | Page planning, layouts, bubbles, expressions, onomatopoeia, compositor |
| `utils` | 39 | 29 | Text metrics, emotion arc, document map, prose parsing, JSON repair |
| `pdf` | 37 | 7 | The PDF and DOCX generators |
| `storyboard` | 37 | 20 | Scene splitting, shot planning, repair, coverage audit, frames, boards |
| `illustration` | 32 | 32 | Key moments, scene bibles, prompts, validation, assembly |
| `nca` | 32 | 32 | Narrative comic architecture: page decisions, style bible, prompt engine |
| `services` | 28 | 3 | Text client, mock, retrieval, TTS, novel analysis |
| `review` | 24 | 11 | Commented review of manuscripts and PDFs |
| `audio` | 20 | 9 | Audiobook pipeline, voices, speech normalisation, M4B packaging |
| `novel` | 17 | 18 | Beat structure, author styles, blueprints, generator |
| `opening` | 10 | 17 | Opening scoring and weight system |
| `video` | 10 | 9 | Shortfilm pipeline, clip assembly, video prompts |
| `consistency` | 8 | 5 | Character cards, identity, conditioning across images |
| `cover` | 8 | 9 | Cover analysis, prompts, spine width, assembly |
| `conceptArt` | 5 | 2 | Character and location concept art |
| `palette` | 5 | 8 | Palette book builder and PDF |
| `resources` | 3 | 3 | Bilingual craft knowledge base for writers |
| `ebook` | 1 | 0 | EPUB builder |

## Conventions

- **Progress:** long functions take `onProgress(message: string, percent: number)`.
- **Language:** a `lang` / `langHint` argument is optional — the language of the work is detected.
- **Jobs:** functions that take a `jobId` use it for checkpoints, caches and storage under `FILMLINK_DATA_DIR`.
- **Output:** builders return typed objects; `pdf.*` generators turn them into files and return the path.
