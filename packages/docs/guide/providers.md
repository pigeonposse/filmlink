# Providers

Filmlink never hard-wires an AI vendor. Every model call — text, vision, image, speech, video — resolves to a single call:

```ts
runtime.run( model: string, { input } )
```

and the runtime hands it to the **runner** you registered. A runner is any object that implements one method.

## The `ModelRunner` contract

```ts
interface ModelRunner {
	readonly name : string
	run( model: string, request: { input: Record<string, unknown>, signal?: AbortSignal } ): Promise<unknown>
	stream?( model: string, request: { input: Record<string, unknown> } ): AsyncIterable<unknown>
}
```

Return whatever your model returns: a string, an array of text chunks, an image URL, an object with `url()`. Filmlink normalises the common shapes.

```ts
import { configure } from 'filmlink'

configure( {
	runner : {
		name : 'my-gateway',
		async run( model, { input } ) {
			return myClient.invoke( { model, ...input } )
		},
	},
} )
```

## HTTP runner

The built-in `createHttpRunner` speaks the simplest possible protocol: `POST { model, input }` → `{ output }`.

```ts
import { configure, createHttpRunner } from 'filmlink'

configure( {
	runner : createHttpRunner( {
		endpoint  : 'https://models.example.com/run',
		headers   : { authorization: `Bearer ${process.env.GATEWAY_KEY}` },
		timeoutMs : 10 * 60_000, // image and video models are slow
	} ),
} )
```

**Zero-code setup:** set `FILMLINK_GATEWAY_URL` (and optionally `FILMLINK_GATEWAY_AUTH`) and the runtime registers this runner on first use.

## Mock runner

```bash
MOCK_AI=1 node build-reports.mjs
```

With `MOCK_AI=1` every model call is answered locally: text calls get schema-shaped fixtures, image calls a valid PNG, audio and video calls a placeholder. The **real** builders and **real** PDF generators still run, which makes it ideal for CI, demos and layout work. You can also register it explicitly:

```ts
import { configure, createMockRunner } from 'filmlink'
configure( { runner: createMockRunner() } )
```

## Model roles

Filmlink names models by role. Override any of them per process or per environment variable.

| Role | Default identifier | Env override |
| --- | --- | --- |
| `text` | `google/gemini-2.5-flash` | `FILMLINK_TEXT_MODEL` |
| `textCheap` | `openai/gpt-4.1-mini` | `FILMLINK_TEXT_MODEL_CHEAP` |
| `vision` | `openai/gpt-5` | `FILMLINK_VISION_MODEL` |
| `visionClaude` | `anthropic/claude-sonnet-4.6` | `FILMLINK_CLAUDE_VISION_MODEL` |
| `imageToVideo` | `runwayml/gen4-turbo` | `FILMLINK_I2V_MODEL` |
| `videoEdit` | `runwayml/gen4-aleph` | `FILMLINK_VIDEO_EDIT_MODEL` |
| `speech` | `elevenlabs/v3` | `FILMLINK_TTS_MODEL` |

```ts
configure( { models: { text: 'anthropic/claude-sonnet-4.6' } } )
```

Identifiers are opaque strings: your runner decides what they mean.

## Metering

```ts
configure( {
	onCall : ( { model, ms, ok, error } ) => metrics.track( 'filmlink.call', { model, ms, ok, error } ),
} )
```

## Reliability built in

- **Retries** for transient failures (timeouts, 5xx, 429) — never for permanent ones (auth, credit, bad input).
- **Throttle awareness:** a 429 waits for the provider's `retry_after` without burning an attempt.
- **Call cache** so identical calls inside a job are not paid twice.
- **Budgets:** report runners accept a USD ceiling and stop before spending more.
- **Checkpoints** so long jobs resume after a crash.
