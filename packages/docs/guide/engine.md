# Node engine

The node engine is Filmlink's foundation: a deterministic reader that turns raw text into **facts** — who is in the story, where it happens, how it is written and how it feels. It runs in milliseconds, costs nothing and calls no model. Every generative report is built on top of what it measured.

## `analyzeNodes`

```ts
import { analyzeNodes } from 'filmlink'

const r = analyzeNodes( manuscript, { keepPages: true } )

r.language     // detected language
r.words        // word count
r.layers       // narrative layers found
r.nodes        // StoryNode[] — characters, places, paratext
r.locations    // [{ heading, place, time, scene }]
r.elapsedMs    // usually a few hundred ms for a full novel
```

Each `StoryNode` carries its `name`, `aliases`, `kind` (`character` · `place` · `paratext` · `end-mark`), `mentions`, first and last appearance, and a `nameConsistency` score that tells a real name from a word that only opens sentences.

## Prose {#prose}

```ts
import { measureProse, readability, keyPhrases, extractiveSummary } from 'filmlink'

const m = measureProse( text, 'en' )
m.sentences; m.avgSentenceWords; m.dialoguePct
m.passivePer1000; m.adverbPer1000; m.lexicalDiversityPct; m.overusedWords
```

## Emotion {#emotion}

```ts
import { emotionArc, arcSparkline } from 'filmlink'

const arc = emotionArc( chapters.map( c => ( { label: c.title, text: c.body } ) ) )
console.log( arcSparkline( arc ) )   // ▁▂▄▆█▅▃
```

## Document X-ray {#xray}

```ts
import { xrayDocument, detectLanguage, buildDocumentMap, structureBookOffline } from 'filmlink'

xrayDocument( text )          // size, form and structure of any document
structureBookOffline( text )  // chapters and table of contents, no model
```

## Reading files

```ts
import { extractTextFromFile } from 'filmlink'
import { readFile } from 'node:fs/promises'

const buf  = await readFile( 'draft.docx' )
const text = await extractTextFromFile( new File( [ buf ], 'draft.docx' ) )   // .pdf · .docx · .txt
```

## Why engine first

Models are asked to *write*, not to *count*. Because characters, places, page ranges and prose numbers are measured before any prompt is built, reports cannot invent a character, miscount a chapter or forget a location — and a dry run shows you everything except the prose.
