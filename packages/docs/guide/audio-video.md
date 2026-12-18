# Audio & video

## Audiobooks

```ts
import { structureBookOffline, buildAudiobook, audio } from 'filmlink'

const book = { title: 'The Lighthouse', author: 'A. Writer', ...structureBookOffline( text ) }
const result = await buildAudiobook( book, jobId, { voice: audio.defaultVoiceFor( 'female' ), langHint: 'en' } )
```

Chapters are normalised for speech (numbers, roman numerals, abbreviations), synthesised in parallel through your provider's speech role, joined with measured silences and packaged as **M4B with chapter markers**. Requires `ffmpeg` on the `PATH` for packaging.

## EPUB {#epub}

```ts
import { buildEpub } from 'filmlink'
import { writeFile } from 'node:fs/promises'

await writeFile( 'the-lighthouse.epub', buildEpub( book ) )
```

Pure TypeScript, no model, no external tool.

## Short films {#short-films}

```ts
import { generateShortfilm } from 'filmlink'

const film = await generateShortfilm( script, conceptStills, characters, './out', jobId )
```

The script is broken down into shots, keyframes are drawn, each keyframe becomes a clip through the `imageToVideo` role, optional edits go through `videoEdit`, and the clips are cut together with `ffmpeg`.
