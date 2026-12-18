# Getting started

<img class="fl-banner" src="/banner.png" alt="Filmlink by PigeonPosse" />

**Filmlink** is a TypeScript library that turns stories into production material. It reads novels, screenplays, articles and poems; measures them with a deterministic engine; and — when you plug in a model provider — writes analyses, adaptations, storyboards, illustrations, audiobooks and more, each delivered as a document.

## Install

::: code-group
```bash [npm]
npm install filmlink
```
```bash [pnpm]
pnpm add filmlink
```
```bash [yarn]
yarn add filmlink
```
:::

Filmlink is ESM-only and needs **Node.js 20+**.

## Your first reading (no model, no key)

```ts
import { analyzeNodes, measureProse, detectLanguage, emotionArc } from 'filmlink'

const lang  = detectLanguage( text )           // 'en'
const read  = analyzeNodes( text )             // nodes, places, layers…
const prose = measureProse( text, lang )       // sentences, dialogue %, passives…

const cast = read.nodes
	.filter( n => n.kind === 'character' )
	.sort( ( a, b ) => b.mentions - a.mentions )
	.map( n => `${n.name} (${n.mentions})` )

console.log( cast, read.locations, prose.dialoguePct )
```

Everything above is pure TypeScript: instant, free and deterministic.

## Your first generated document

Generative tools need a [provider](/guide/providers). To try them without one, turn on the offline mock:

```bash
MOCK_AI=1 node my-script.mjs
```

```ts
import { buildFilmDossier, pdf } from 'filmlink'

const dossier = await buildFilmDossier( treatment, ( msg, pct ) => console.log( pct, msg ) )
const file    = await pdf.generateFilmDossierPdf( dossier, 'the-lighthouse', './out' ) // → absolute PDF path
```

When you are ready for real output, register a runner once at startup:

```ts
import { configure, createHttpRunner } from 'filmlink'

configure( {
	runner : createHttpRunner( {
		endpoint : 'https://models.example.com/run',
		headers  : { authorization: `Bearer ${process.env.GATEWAY_KEY}` },
	} ),
} )
```

## How the library is organised

| Entry | Contains |
| --- | --- |
| **Headline functions** | `analyzeNodes`, `generateStoryboardFromScript`, `buildPaletteBook`, `illustrateNovel`, … exported flat |
| **Domain namespaces** | `storyboard`, `palette`, `nodes`, `lenses`, `pdf`, `audio`, `video`, `comic`, … — 22 in total |
| **`filmlink/providers`** | The runtime alone: `configure`, runners, `MODEL_ROLES` |

```ts
import { storyboard, nodes, utils } from 'filmlink'

storyboard.splitScenes( script )      // screenplay → scenes
nodes.detectLang( text )              // 'es' | 'en' | …
utils.keyPhrases( text, 'en' )        // the phrases that carry the text
```

## Environment variables

| Variable | Effect |
| --- | --- |
| `MOCK_AI=1` | Answer every model call offline with schema-shaped fixtures |
| `FILMLINK_GATEWAY_URL` | Auto-register an HTTP runner (zero-code setup) |
| `FILMLINK_GATEWAY_AUTH` | `Authorization` header for that gateway |
| `FILMLINK_TEXT_MODEL`, `FILMLINK_VISION_MODEL`, … | Override a model role |
| `FILMLINK_DATA_DIR` | Where jobs, checkpoints and caches persist (default `/tmp`) |
| `FILMLINK_ASSETS_DIR`, `FILMLINK_ENGINE_DIR` | Relocate bundled assets (rarely needed) |
