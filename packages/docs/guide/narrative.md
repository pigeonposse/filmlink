# Narrative

Editorial tools for novels, poetry and long-form prose. All of them accept an `onProgress(message, percent)` callback and detect the language of the work.

## Full editorial report

```ts
import { runNodeAnalysis } from 'filmlink'

const result = await runNodeAnalysis( {
	text, title : 'The Lighthouse', lang : 'en',
	jobId : crypto.randomUUID(), outDir : './out',
	budget : 2.5,                         // USD ceiling — the job stops before spending more
	guidance : { notes: 'Is the middle too slow?', focus: [ 'pacing' ] },
	layers : [ 'cinema' ],                // optional cinematic reading
	onProgress : ( msg, pct ) => console.log( pct, msg ),
} )

result.files   // PDF (and DOCX) paths
result.usd     // what it really cost
```

`runNodeCompletion` takes the same options plus `direction`, `targetPages` and `authorBlend` to write the missing part of an unfinished work in the author's own voice.

Reports are written in **English, Spanish, French, German, Portuguese or Italian**.

## Proofreading {#proofreading}

```ts
import { proofreadWithStylePreservation } from 'filmlink'

const out = await proofreadWithStylePreservation( jobId, text )
out.corrections     // [{ original, corrected, type, note }]
out.corrected_text  // the clean manuscript
out.style_dna       // the voice profile that was protected
```

Grammar, spelling, punctuation and consistency are fixed; the author's voice, dialect and deliberate choices are detected first and left alone.

## Poetry {#poetry}

```ts
import { analyzePoemCollection, pdf } from 'filmlink'

const a = await analyzePoemCollection( jobId, collection )
// seven axes: density, musicality, imagery, lyrical emotion, narrative, characters, structure
await pdf.generatePoemAnalysisPdf( a, './out' )
```

## Worlds & sequels {#worlds}

```ts
import { buildWorldEncyclopedia, buildSequelReport } from 'filmlink'

await buildWorldEncyclopedia( notes, 'extended' )        // 'summary' | 'extended'
await buildSequelReport( manuscript, 'trilogy', 'the brother' )  // 'sequel' | 'trilogy'
```

## More lenses

| Function | Delivers |
| --- | --- |
| `analyzeNarrative` | Dramatic arc, character balance, tension map, voice, themes — from engine facts |
| `generateCreativeBible` | A creative bible from a premise or draft |
| `buildBookLaunchDossier` | Comparable titles, positioning, ad copy |
| `buildCollage` | Characters, act two, outline, symbols and comps in one collage |

## Novels {#novels}

```ts
import { generateNovelBlueprint, generateNovel, novel } from 'filmlink'

novel.beatsByAct()          // Save the Cat — 15 beats grouped by act
novel.listAuthorNames()     // the available author styles

const plan = await generateNovelBlueprint( brief )
const book = await generateNovel( jobId, config )
```
