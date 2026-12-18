# Filmlink by *PIGEONPOSSE*

[![HEADER](https://github.com/pigeonposse/filmlink/blob/main/packages/docs/banner.png?raw=true)](https://filmlink.pigeonposse.com)

[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)
[![npm](https://img.shields.io/badge/npm-filmlink%201.0.0-cb3837.svg)](https://www.npmjs.com/package/filmlink)
![Node](https://img.shields.io/badge/node-20%2B-5FA04E.svg)
![TypeScript](https://img.shields.io/badge/types-included-3178C6.svg)
![ESM](https://img.shields.io/badge/module-ESM-111111.svg)
![Tests](https://img.shields.io/badge/smoke%20tests-12%20passing-brightgreen.svg)
![Audit](https://img.shields.io/badge/engine%20audit-15%2F15%20documents-brightgreen.svg)
![Typecheck](https://img.shields.io/badge/typecheck-0%20errors-brightgreen.svg)
![Offline](https://img.shields.io/badge/offline%20mode-MOCK__AI%3D1-brightgreen.svg)
![Domains](https://img.shields.io/badge/engine%20domains-22-111111.svg)
![API](https://img.shields.io/badge/public%20functions-694-111111.svg)
![Types](https://img.shields.io/badge/exported%20types-623-111111.svg)
![Documents](https://img.shields.io/badge/PDF%20%2B%20DOCX%20generators-34-111111.svg)
![Languages](https://img.shields.io/badge/report%20languages-6-111111.svg)
![Providers](https://img.shields.io/badge/providers-bring%20your%20own-6b7280.svg)
![Vendor lock-in](https://img.shields.io/badge/vendor%20lock--in-none-6b7280.svg)

> Every number above comes from the repository itself: `pnpm check` (typecheck + smoke tests) and `pnpm audit:engine` (15 document tools run end-to-end through the real builder → PDF pipeline with zero model calls). No number is aspirational.

**A story-to-screen engine for JavaScript.** Feed Filmlink a manuscript, a screenplay or a poem collection and it reads it the way a script editor, a director of photography and a line producer would — then hands you the paperwork they would hand you.

- 🎬 **Read** — characters, places, scenes, tension, voice and emotion, measured by a deterministic node engine *before* any model is asked anything.
- 🧠 **Understand** — narrative, screenplay and poetry analysis, craft diagnostics, style-preserving proofreading.
- 🗂 **Plan** — film dossiers, TV bibles, production plans with budgets and shooting schedules, camera & lighting reports.
- 🖼 **See** — storyboards, colour palette books and, in beta, comics with speech bubbles, illustrated novels, covers and concept art.
- 🗣 **Hear** — audiobooks with chapter markers, EPUB, and short films from keyframes.
- 📦 **Deliver** — print-ready PDF and DOCX, every one of them.

```ts
import { analyzeNodes, generateStoryboardFromScript, configure, createHttpRunner } from 'filmlink'

// 1 · Zero-model reading — instant, free, offline
const read = analyzeNodes( manuscript )
console.log( read.words, read.nodes.filter( n => n.kind === 'character' ).map( n => n.name ) )
// 🎭 ['Marta', 'Tomás', …]   📍 read.locations   📈 read.layers

// 2 · Plug in any model provider — one function, no SDK
configure( { runner: createHttpRunner( { endpoint: process.env.MY_GATEWAY! } ) } )

// 3 · Board the whole script
const board = await generateStoryboardFromScript( script, {
	orientation   : 'horizontal',
	panelsPerPage : 6,
	annotations   : true,
	projectTitle  : 'The Lighthouse',
} )
// 🎞 board.pdf  ·  board.shotCount  ·  board.coverage
```

Then it goes further than an analysis tool:

- 🔌 **Provider-agnostic runtime.** Text, vision, image, speech and video all go through one `ModelRunner` contract — `run(model, { input })`. Point it at your own gateway, a local server or a queue. Filmlink ships no vendor SDK and reads no vendor token.
- 🧪 **Offline by design.** `MOCK_AI=1` answers every model call with schema-shaped fixtures, so every pipeline — including PDF rendering — runs in CI in seconds at zero cost.
- 🧬 **Engine first, model second.** The node engine, prose metrics, emotion arc, scene splitter and script measurer are pure TypeScript. Models only write what the engine has already measured.
- 💸 **Budget-aware.** Per-job spend ledgers, a call cache, a rate-limit manager and resumable checkpoints keep long generations cheap and crash-safe.
- 🌍 **Multilingual.** Reports in English, Spanish, French, German, Portuguese and Italian; language is detected, not configured.

## 📚 Documentation

| | Section | What you will find |
| --- | --- | --- |
| 🚀 | **[Getting started](https://filmlink.pigeonposse.com/guide/)** | Install, first reading, first PDF |
| 🔌 | **[Providers](https://filmlink.pigeonposse.com/guide/providers)** | The `ModelRunner` contract, HTTP runner, mock runner, model roles |
| 🧬 | **[Node engine](https://filmlink.pigeonposse.com/guide/engine)** | Deterministic reading: nodes, places, layers, prose metrics |
| 📖 | **[Narrative](https://filmlink.pigeonposse.com/guide/narrative)** | Novel, poetry and style analysis; proofreading; sequels; world bibles |
| 🎬 | **[Screen](https://filmlink.pigeonposse.com/guide/screen)** | Screenplay analysis, adaptation, completion, dossiers, production plans |
| 🎞 | **[Storyboard](https://filmlink.pigeonposse.com/guide/storyboard)** | Script → scenes → shots → frames → printable boards |
| 🖼 | **[Visual](https://filmlink.pigeonposse.com/guide/visual)** | Palette books · illustration, comics, covers and concept art *(beta)* |
| 🗣 | **[Audio & video](https://filmlink.pigeonposse.com/guide/audio-video)** | Audiobooks, EPUB, short films |
| 📦 | **[Documents](https://filmlink.pigeonposse.com/guide/documents)** | The 34 PDF and DOCX generators |
| 🧭 | **[API reference](https://filmlink.pigeonposse.com/api/)** | Headline functions and the 22 domain namespaces |
| 🤖 | **[AI agents](https://filmlink.pigeonposse.com/guide/ai-agents)** | The Filmlink skill for Claude and other models |

## The six layers

### **1 · Runtime**

| Layer | What it does | Why it matters |
| --- | --- | --- |
| 🔌 **[`configure`](https://filmlink.pigeonposse.com/guide/providers)** | Registers one `ModelRunner` for the whole process | Swap providers without touching a pipeline |
| 🌐 **[`createHttpRunner`](https://filmlink.pigeonposse.com/guide/providers#http-runner)** | Speaks `POST { model, input } → { output }` | Any gateway, any host, any model |
| 🧪 **[`createMockRunner`](https://filmlink.pigeonposse.com/guide/providers#mock-runner)** | Deterministic offline answers for every model family | Free CI, reproducible demos |
| 🎚 **[`MODEL_ROLES`](https://filmlink.pigeonposse.com/guide/providers#model-roles)** | Text, cheap text, vision, image-to-video, video edit, speech | Override any role per process or per env var |

### **2 · Reading (zero-model)**

| Layer | What it does | Why it matters |
| --- | --- | --- |
| 🧬 **[`analyzeNodes`](https://filmlink.pigeonposse.com/guide/engine)** | Characters, places, paratext and narrative layers from raw text | The facts every report is built on — measured, not guessed |
| ✍️ **[`measureProse`](https://filmlink.pigeonposse.com/guide/engine#prose)** | Sentence length, dialogue share, passives, adverbs, lexical diversity | Editorial numbers in milliseconds |
| 📈 **[`emotionArc`](https://filmlink.pigeonposse.com/guide/engine#emotion)** | Emotional curve per section, with a sparkline | See the shape of a story at a glance |
| 🩻 **[`xrayDocument`](https://filmlink.pigeonposse.com/guide/engine#xray)** | Structure, size and form of any document | Route the right tool to the right text |
| 🎞 **[`splitScenes` · `parseScript` · `measureScript`](https://filmlink.pigeonposse.com/guide/storyboard)** | Sluglines, scenes, elements and real page counts | Screenplay plumbing that never calls a model |

### **3 · Narrative**

| Layer | What it does | Why it matters |
| --- | --- | --- |
| 📖 **[`runNodeAnalysis`](https://filmlink.pigeonposse.com/guide/narrative)** | Full editorial report on a novel, with a hard USD budget | A script editor's read, priced before it runs |
| ✒️ **[`proofreadWithStylePreservation`](https://filmlink.pigeonposse.com/guide/narrative#proofreading)** | Fixes grammar and consistency, keeps the author's voice | Corrections that respect intention |
| 🎼 **[`analyzePoemCollection`](https://filmlink.pigeonposse.com/guide/narrative#poetry)** | Seven literary axes, meter, imagery, emotional curve | Poetry gets a real reading too |
| 🌍 **[`buildWorldEncyclopedia` · `buildSequelReport`](https://filmlink.pigeonposse.com/guide/narrative#worlds)** | World bibles and continuation architectures | Franchises start here |
| 📚 **[`generateNovel` · `generateNovelBlueprint`](https://filmlink.pigeonposse.com/guide/narrative#novels)** | Save-the-Cat beat structure, author styles, blueprints | From premise to plan |

### **4 · Screen & production**

| Layer | What it does | Why it matters |
| --- | --- | --- |
| 🎬 **[`analyzeScreenplayDeep`](https://filmlink.pigeonposse.com/guide/screen)** | Acts, turning points, character weight, scene palettes | Coverage a producer can act on |
| 🔁 **[`adaptDocument`](https://filmlink.pigeonposse.com/guide/screen#adaptation)** | Novel ↔ screenplay, keeping story and arc | One story, two formats |
| 🧩 **[`buildScreenplayCompletionGuide`](https://filmlink.pigeonposse.com/guide/screen#completion)** | Where the draft stops and what is missing, scene by scene | Finish the script you started |
| 🗃 **[`buildFilmDossier` · `buildTvSeriesBible` · `buildDocumentaryDossier` · `buildPodcastBible`](https://filmlink.pigeonposse.com/guide/screen#dossiers)** | Pitch-ready dossiers and bibles | Walk into the room prepared |
| 🧾 **[`buildProductionPlan` · `buildCameraLightingReport`](https://filmlink.pigeonposse.com/guide/screen#production)** | Three-scenario budgets, schedules, lenses and lighting | The bridge between page and set |
| 🎞 **[`generateStoryboardFromScript`](https://filmlink.pigeonposse.com/guide/storyboard)** | Every scene, every shot, coverage-audited, printable | Boards for the whole film, not a sample |

### **5 · Visual & audio**

> 🧪 The image and comic tools (illustration, comics, covers, concept art) are in **beta**: their APIs and output may change between minor versions.

| Layer | What it does | Why it matters |
| --- | --- | --- |
| 🖼 **[`illustrateNovel` · `illustrateArticle` · `illustratePoems`](https://filmlink.pigeonposse.com/guide/visual)** ![beta](https://img.shields.io/badge/beta-orange.svg) | Key-moment selection, scene bibles, consistent characters | Illustrations that belong to the text |
| 💬 **[`generateComic`](https://filmlink.pigeonposse.com/guide/visual#comics)** ![beta](https://img.shields.io/badge/beta-orange.svg) | Page layouts, rule-of-thirds panels, speech bubbles, onomatopoeia | Comics with real lettering |
| 📕 **[`generateCover`](https://filmlink.pigeonposse.com/guide/visual#covers)** ![beta](https://img.shields.io/badge/beta-orange.svg) | Front, back and spine width from page count | Print-ready jackets |
| 🎨 **[`buildPaletteBook`](https://filmlink.pigeonposse.com/guide/visual#palettes)** | Script + references → scene-by-scene colour book, no model | A colour script for your DP |
| 🎧 **[`buildAudiobook`](https://filmlink.pigeonposse.com/guide/audio-video)** | Chapters, voices, normalisation, M4B packaging | Narrated books end to end |
| 🎥 **[`generateShortfilm`](https://filmlink.pigeonposse.com/guide/audio-video#short-films)** | Script breakdown → keyframes → clips → cut | A teaser from a page |

### **6 · Delivery**

| Layer | What it does | Why it matters |
| --- | --- | --- |
| 📦 **[`pdf.*`](https://filmlink.pigeonposse.com/guide/documents)** | 34 PDF and DOCX generators with shared typography | Every result ships as a document |
| 📘 **[`buildEpub`](https://filmlink.pigeonposse.com/guide/audio-video#epub)** | Valid EPUB from a structured book | Straight to e-readers |
| ♻️ **[`pipeline.*`](https://filmlink.pigeonposse.com/api/#pipeline)** | Jobs, checkpoints, retries, rate limiting, storage paths | Long jobs that survive restarts |

## Install

```bash
npm install filmlink
# or
pnpm add filmlink
```

## Requirements

- **Node.js 20+** (ESM).
- **Optional:** `ffmpeg` on the `PATH` for audiobook packaging and short-film cuts.
- **Optional:** a model gateway for generative tools. Everything in layer 2 — and every pipeline under `MOCK_AI=1` — needs none.

## Development

```bash
pnpm install
pnpm check          # typecheck + smoke tests
pnpm audit:engine   # 15 document tools, real PDFs, zero model calls
pnpm build          # bundle packages/lib/ to dist/
pnpm docs           # documentation site on http://localhost:5180
```

## ☕ Donate

Help us to develop more interesting things.

[![Donate](https://img.shields.io/badge/Donate-grey?style=for-the-badge)](https://pigeonposse.com/?popup=donate)

## 📜 License

This software is licensed with **[MIT](/LICENSE)**.

[![Read more](https://img.shields.io/badge/Read-more-grey?style=for-the-badge)](/LICENSE)

## 🐦 About us

*PigeonPosse* is a ✨ **code development collective** ✨ focused on creating practical and interesting tools that help developers and users enjoy a more agile and comfortable experience. Our projects cover various programming sectors and we do not have a thematic limitation in terms of projects.

[![More](https://img.shields.io/badge/Read-more-grey?style=for-the-badge)](https://github.com/pigeonposse)

### Collaborators

| | Name | Role | GitHub |
| --- | --- | --- | --- |
| <img src="https://github.com/alejomalia.png?size=72" alt="Alejo" style="border-radius:100%"/> | Alejo | Author & Development | [@alejomalia](https://github.com/alejomalia) |
| <img src="https://github.com/pigeonposse.png?size=72" alt="PigeonPosse" style="border-radius:100%"/> | PigeonPosse | Collective | [@PigeonPosse](https://github.com/pigeonposse) |

<br>
<p align="center">

[![Web](https://img.shields.io/badge/Web-grey?style=for-the-badge&logoColor=white)](https://pigeonposse.com)
[![About Us](https://img.shields.io/badge/About%20Us-grey?style=for-the-badge&logoColor=white)](https://pigeonposse.com?popup=about)
[![Donate](https://img.shields.io/badge/Donate-pink?style=for-the-badge&logoColor=white)](https://pigeonposse.com/?popup=donate)
[![Github](https://img.shields.io/badge/Github-black?style=for-the-badge&logo=github&logoColor=white)](https://github.com/pigeonposse)
[![Twitter](https://img.shields.io/badge/Twitter-black?style=for-the-badge&logo=twitter&logoColor=white)](https://twitter.com/pigeonposse_)
[![Instagram](https://img.shields.io/badge/Instagram-black?style=for-the-badge&logo=instagram&logoColor=white)](https://www.instagram.com/pigeon.posse/)
[![Medium](https://img.shields.io/badge/Medium-black?style=for-the-badge&logo=medium&logoColor=white)](https://medium.com/@pigeonposse)

</p>
