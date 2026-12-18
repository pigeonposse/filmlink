# Visual

Illustration, comics, covers, concept art and colour, all consistent with the text they come from.

::: warning Beta
The image and comic tools (illustration, comics, covers and concept art) are in **beta**: their APIs and output may change between minor versions. Palette books are stable.
:::

## Illustrated books <Badge type="warning" text="beta" />

```ts
import { illustrateNovel } from 'filmlink'
import { readFile } from 'node:fs/promises'

const refs = [ { buffer: await readFile( 'mood.jpg' ), filename: 'mood.jpg', mime: 'image/jpeg' } ]
const out  = await illustrateNovel( text, 'the-lighthouse.docx', refs, 12, 'en' )

out.world          // the world bible: characters, places, eras
out.masterPalette  // the production palette distilled from your references
out.results        // one result per illustration
```

Key moments are chosen by weighing the prose, a scene bible keeps every character and place consistent across images, and each image is validated before it is accepted. `illustrateArticle` and `illustratePoems` follow the same path.

## Comics <Badge type="warning" text="beta" /> {#comics}

`generateComic( jobId, config )` plans pages from the novel, chooses layouts per page, composes panels with the rule of thirds, places speech bubbles where faces are not, adds onomatopoeia and assembles a lettered PDF. The `comic` and `nca` namespaces expose every step.

## Covers <Badge type="warning" text="beta" /> {#covers}

`generateCover( jobId, config )` analyses the novel, writes front and back prompts and assembles a full jacket; `cover.estimateSpineWidth` sizes the spine from the page count.

## Concept art <Badge type="warning" text="beta" />

`generateCharacterConceptArt` and `generateLocationConceptArt` produce reference sheets that later illustrations and panels are conditioned on.

## Palette books {#palettes}

```ts
import { buildPaletteBook } from 'filmlink'
import { readFile } from 'node:fs/promises'

const book = await buildPaletteBook( {
	script : { name: 'the-lighthouse.fdx', data: await readFile( 'the-lighthouse.fdx' ) },
	images : [],                 // optional reference stills
	notes  : 'cold blues, one warm lamp',
	lang   : 'auto',
	outPath: './palette-book.pdf',
} )
book.pages; book.scenes; book.title
```

The palette engine reads the script scene by scene and builds an A4 landscape colour book — **without calling any model**.
