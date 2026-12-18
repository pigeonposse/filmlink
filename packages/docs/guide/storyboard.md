# Storyboard

Script in, printable boards out — for **every** scene and **every** shot, not a sample.

```ts
import { generateStoryboardFromScript } from 'filmlink'
import { writeFile } from 'node:fs/promises'

const board = await generateStoryboardFromScript( script, {
	orientation   : 'horizontal',   // or 'vertical'
	panelsPerPage : 6,              // 4 | 6
	annotations   : true,           // per-shot notes under each frame
	writingLines  : true,           // ruled lines for notes on set
	projectTitle  : 'The Lighthouse',
	styleNote     : 'charcoal, high contrast, wind',
}, ( msg, pct ) => console.log( pct, msg ) )

await writeFile( 'board.pdf', board.pdf )
board.shotCount; board.sceneCount; board.coverage
```

## The pipeline

1. **Split** — `splitScenes` finds sluglines; long scenes are split further.
2. **Analyse** — each scene becomes shots: type, camera movement, position, what is visible.
3. **Repair** — a deterministic check catches impossible or missing shots; `fillGaps` adds the coverage a scene needs.
4. **Audit** — `auditCoverage` measures the plan against the script before anything is drawn.
5. **Draw** — frames are rendered through your provider; moderation refusals are redrawn with implied violence instead of failing.
6. **Lay out** — `generateStoryboardPdf` composes the boards.

## Zero-model screenplay tools

```ts
import { splitScenes, parseScript, measureScript, storyboard } from 'filmlink'

splitScenes( script )                     // RawScene[]
parseScript( script )                     // elements: slugline, action, character, dialogue…
measureScript( pdfBuffer, text, 'x.pdf' ) // real page count, or an estimate for text
storyboard.generateColoredScriptPdf       // the script printed with its breakdown colours
```

## Boards without a model

`generateStoryboardPdf( shots, options )` accepts your own shot list and optional frame images, so you can lay out boards drawn elsewhere — or print empty frames for hand drawing.
