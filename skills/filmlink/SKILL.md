---
name: filmlink
description: Use the Filmlink library (npm "filmlink", by PigeonPosse) to read, analyse, adapt, storyboard, illustrate, voice or document a novel, screenplay, article or poem collection in JavaScript/TypeScript. Trigger when the user wants to analyse a manuscript or script, get coverage, proofread while keeping the author's voice, adapt novel↔screenplay, finish an unfinished script or novel, build a film/TV/documentary/podcast dossier, a production plan or camera & lighting report, generate a storyboard, comic, illustrated book, cover, concept art, colour palette book, audiobook, EPUB or short film, or export any of these as PDF/DOCX — or when code imports "filmlink".
---

# Filmlink

Filmlink is a story-to-screen **library** (Node.js 20+, ESM, TypeScript types included). It has two halves:

- a **zero-model engine** — deterministic, free, offline (node engine, prose metrics, scene splitter, EPUB, palette book);
- **generative tools** — every model call goes through one provider-agnostic runtime.

```bash
npm install filmlink
```

## Rule 1 — read before you generate

Always start with the free engine. Its facts are what every report is built on, and they answer many questions on their own.

```ts
import { analyzeNodes, measureProse, detectLanguage, xrayDocument } from 'filmlink'
const lang = detectLanguage(text)
const r = analyzeNodes(text)            // r.nodes (kind: character|place|paratext|end-mark), r.locations, r.words, r.layers
const p = measureProse(text, lang)      // sentences, avgSentenceWords, dialoguePct, passivePer1000, overusedWords…
```

## Rule 2 — configure the provider once, never hard-code keys

```ts
import { configure, createHttpRunner } from 'filmlink'
configure({ runner: createHttpRunner({ endpoint: process.env.FILMLINK_GATEWAY_URL!, headers: { authorization: process.env.FILMLINK_GATEWAY_AUTH! } }) })
```

- Or set `FILMLINK_GATEWAY_URL` (+ `FILMLINK_GATEWAY_AUTH`) and skip `configure`.
- A custom runner is any `{ name, run(model, { input }) }`.
- Override models by role: `configure({ models: { text: '…', vision: '…', speech: '…' } })`. Roles: `text`, `textCheap`, `vision`, `visionClaude`, `imageToVideo`, `videoEdit`, `speech`.
- Read secrets from the environment. Never write a key into code, docs or commits.

## Rule 3 — prove it offline, then ask before spending

Run with `MOCK_AI=1` first: every builder and PDF generator runs with fixtures, at zero cost. Real generation calls paid models — tell the user it will, and get a yes, before running it. Report runners accept a USD `budget`.

## Request → function

| The user wants… | Call |
| --- | --- |
| Editorial report on a novel (PDF/DOCX) | `runNodeAnalysis({ text, title, lang, jobId, outDir, budget? })` |
| Finish a novel in the author's voice | `runNodeCompletion({ …, direction, targetPages, authorBlend })` |
| Proofread, keep the voice | `proofreadWithStylePreservation(jobId, text)` → `pdf.generateProofreadDocx` |
| Poetry analysis | `analyzePoemCollection(jobId, text)` → `pdf.generatePoemAnalysisPdf(a, outDir)` |
| Screenplay coverage | `analyzeScreenplayDeep(text, filename)` → `pdf.generateScreenplayDeepPdf(r, name, outDir)` |
| Novel ↔ screenplay | `adaptDocument(jobId, text, 'novel-to-screenplay' \| 'screenplay-to-novel')` |
| Finish a screenplay | `buildScreenplayCompletionGuide(jobId, text, targetPages)` |
| Film / TV / documentary / podcast pitch | `buildFilmDossier` · `buildTvSeriesBible` · `buildDocumentaryDossier` · `buildPodcastBible` |
| Budget + schedule | `buildProductionPlan(text, { country, locations, budgetAvailable, dates, format, level })` |
| Camera & lighting | `buildCameraLightingReport(text, { budget, cameras, visualStyle? })` |
| Storyboard | `generateStoryboardFromScript(script, { orientation, panelsPerPage: 4\|6, annotations })` → `.pdf` Buffer |
| Colour palette book (no model) | `buildPaletteBook({ script: { name, data }, images: [], notes, lang: 'auto', outPath })` |
| Illustrated novel / article / poems (beta) | `illustrateNovel(text, filename, refs, count, lang)` · `illustrateArticle` · `illustratePoems` |
| Comic (beta) | `generateComic(jobId, config)` |
| Cover (beta) | `generateCover(jobId, config)` |
| Audiobook (M4B, needs ffmpeg) | `buildAudiobook({ title, author, ...structureBookOffline(text) }, jobId, { voice })` |
| EPUB (no model) | `buildEpub({ title, author, ...structureBookOffline(text) })` → Buffer |
| Short film | `generateShortfilm(script, stills, characters, outDir, jobId)` |
| Free-form text / JSON | `generateText({ prompt, system? })` · `generateJSON<T>({ prompt })` |
| Read a .pdf/.docx/.txt | `extractTextFromFile(new File([buffer], name))` |

Everything else lives in 22 namespaces: `import { storyboard, pdf, nodes, lenses, comic, audio, video, palette, utils, … } from 'filmlink'`.

## Conventions

- The image and comic tools (illustration, comics, covers, concept art) are **beta**: tell the user so when you use them.

- Long functions take `onProgress(message, percent)`; pass one and surface progress.
- `lang`/`langHint` is optional — language is detected. Reports support `en es fr de pt it`.
- `jobId` keys checkpoints and caches under `FILMLINK_DATA_DIR` (default `/tmp`); use a fresh UUID per job.
- `pdf.*` generators return the absolute path of the file they wrote.

## Never

- Never invent facts the engine can measure (cast, places, page counts) — measure them.
- Never call a paid model in a loop to "try things" — use `MOCK_AI=1`.
- Never add a vendor SDK to route calls — implement a `ModelRunner`.

Docs: https://filmlink.pigeonposse.com
