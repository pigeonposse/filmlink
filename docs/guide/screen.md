# Screen & production

From draft to set: coverage, adaptation, completion and the paperwork a production runs on.

## Screenplay coverage

```ts
import { analyzeScreenplayDeep, pdf } from 'filmlink'

const report = await analyzeScreenplayDeep( script, 'the-lighthouse.fountain' )
await pdf.generateScreenplayDeepPdf( report, 'the-lighthouse', './out' )
```

Act breakdown and turning points, character weight and dialogue share, tension curve, format and nomenclature quality, themes, opening hook, and a colour palette recommended per scene type. Screenplays may come as `.pdf`, `.docx`, `.txt`, `.fdx` or `.fountain`.

`analyzeScreenplay` is the fast structural pass; the deep version adds the reading a producer acts on.

## Adaptation {#adaptation}

```ts
import { adaptDocument } from 'filmlink'

await adaptDocument( jobId, novel, 'novel-to-screenplay' )
await adaptDocument( jobId, script, 'screenplay-to-novel', 'keep it in first person', 220 )
```

## Completion {#completion}

```ts
import { buildScreenplayCompletionGuide } from 'filmlink'

const guide = await buildScreenplayCompletionGuide( jobId, partialScript, 110 /* target pages */ )
// where the draft stops, which beats are missing, and a scene-by-scene plan
```

## Dossiers & bibles {#dossiers}

| Function | For |
| --- | --- |
| `buildFilmDossier( treatment )` | Feature films — logline, characters, comparables, keys |
| `buildTvSeriesBible( idea, config )` | Series — season arc, episodes, characters |
| `buildDocumentaryDossier( text )` | Documentaries — research, voices, structure, production |
| `buildPodcastBible( config )` | Podcasts — format, episodes, guests |
| `buildOpening( … )` | Title sequences — music map, master escaleta, editing plan |

Each has a matching generator in `pdf.*`.

## Production {#production}

```ts
import { buildProductionPlan, buildCameraLightingReport } from 'filmlink'

const plan = await buildProductionPlan( script, {
	country : 'Spain', locations : 'Galician coast, one lighthouse interior',
	budgetAvailable : '€180,000', dates : 'March–April', format : 'short film',
	level : 'realistic',                 // 'low' | 'realistic' | 'premium'
} )
// three-scenario budget, full schedule, shooting plan, team

const lighting = await buildCameraLightingReport( script, { budget, cameras: 2, visualStyle: 'natural, wind-blown' } )
```
