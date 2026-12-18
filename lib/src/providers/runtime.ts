/**
 * Filmlink model runtime — the single door every model call goes through.
 *
 * Filmlink never ships with a hard-wired AI vendor. Text, vision, image,
 * speech and video calls all resolve to `runtime.run(model, { input })`, and
 * the runtime hands them to whichever `ModelRunner` you registered:
 *
 *   import { configure, createHttpRunner } from 'filmlink';
 *   configure({ runner: createHttpRunner({ endpoint: 'https://my-gateway/run' }) });
 *
 * A runner is any object with `run(model, { input })`. Plug in your own
 * gateway, a local model server, a queue — or the built-in mock runner, which
 * lets every pipeline run offline at zero cost.
 */

/** An output file returned by a runner (anything exposing a URL). */
export interface FileOutput {
  url(): URL | string;
  blob?(): Promise<Blob>;
}

export interface RunRequest {
  input: Record<string, unknown>;
  signal?: AbortSignal;
}

/** The only contract a provider must fulfil. */
export interface ModelRunner {
  /** Human-readable name, used in logs and errors. */
  readonly name: string;
  /** Run `model` with `input` and resolve with its raw output. */
  run(model: string, request: RunRequest): Promise<unknown>;
  /** Optional token stream (text models). */
  stream?(model: string, request: RunRequest): AsyncIterable<unknown>;
}

export interface FilmlinkConfig {
  /** The provider every model call is sent to. */
  runner?: ModelRunner;
  /** Override default model identifiers by role (see `MODEL_ROLES`). */
  models?: Partial<Record<ModelRole, string>>;
  /** Called after every model call — useful for metering and tracing. */
  onCall?: (event: { model: string; ms: number; ok: boolean; error?: string }) => void;
}

/** Roles a model can play in Filmlink. Each has a sensible default identifier. */
export const MODEL_ROLES = {
  text:          'google/gemini-2.5-flash',
  textCheap:     'openai/gpt-4.1-mini',
  vision:        'openai/gpt-5',
  visionClaude:  'anthropic/claude-sonnet-4.6',
  imageToVideo:  'runwayml/gen4-turbo',
  videoEdit:     'runwayml/gen4-aleph',
  speech:        'elevenlabs/v3',
} as const;
export type ModelRole = keyof typeof MODEL_ROLES;

export class FilmlinkProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FilmlinkProviderError';
  }
}

type RuntimeState = { runner: ModelRunner | null; models: Partial<Record<ModelRole, string>>; onCall?: FilmlinkConfig['onCall'] };
/** Process-wide state: shared across bundles/chunks (e.g. Next.js route handlers). */
const g = globalThis as typeof globalThis & { __filmlinkRuntime?: RuntimeState };
const state: RuntimeState = (g.__filmlinkRuntime ??= { runner: null, models: {} });

/** Register the provider (and optional model overrides) for the whole process. */
export function configure(config: FilmlinkConfig): void {
  if (config.runner) state.runner = config.runner;
  if (config.models) state.models = { ...state.models, ...config.models };
  if (config.onCall) state.onCall = config.onCall;
}

/** Remove the registered provider (mainly for tests). */
export function resetRuntime(): void {
  state.runner = null;
  state.models = {};
  state.onCall = undefined;
}

const isMock = () => /^(1|true)$/i.test(process.env.MOCK_AI ?? '');

/** True when a runner is registered or the offline mock is on. */
export function isRuntimeConfigured(): boolean {
  return state.runner !== null || isMock() || !!process.env.FILMLINK_GATEWAY_URL;
}

/** The model identifier for a role: configure() > FILMLINK_<ROLE>_MODEL env > default. */
export function modelFor(role: ModelRole, envName?: string): string {
  const fromEnv = envName ? process.env[envName] : undefined;
  return state.models[role] ?? fromEnv ?? MODEL_ROLES[role];
}

function activeRunner(): ModelRunner {
  if (state.runner) return state.runner;
  if (isMock()) return createMockRunner();
  // Zero-code setup: FILMLINK_GATEWAY_URL (+ optional FILMLINK_GATEWAY_AUTH) registers an HTTP runner.
  if (process.env.FILMLINK_GATEWAY_URL) {
    const auth = process.env.FILMLINK_GATEWAY_AUTH;
    state.runner = createHttpRunner({ endpoint: process.env.FILMLINK_GATEWAY_URL, headers: auth ? { authorization: auth } : undefined });
    return state.runner;
  }
  throw new FilmlinkProviderError(
    'No model runner configured. Call configure({ runner }), set FILMLINK_GATEWAY_URL, ' +
    'or set MOCK_AI=1 to run every pipeline offline.',
  );
}

/**
 * The runtime handle the pipelines use. It looks up the runner at call time,
 * so `configure()` can run after modules are imported.
 */
export function createRuntime() {
  return {
    async run(model: string, request: RunRequest): Promise<object> {
      const runner = activeRunner();
      const t0 = Date.now();
      try {
        const out = await runner.run(model, request);
        state.onCall?.({ model, ms: Date.now() - t0, ok: true });
        return out as object;
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        state.onCall?.({ model, ms: Date.now() - t0, ok: false, error });
        throw e;
      }
    },
    async *stream(model: string, request: RunRequest): AsyncIterable<unknown> {
      const runner = activeRunner();
      if (runner.stream) { yield* runner.stream(model, request); return; }
      yield await runner.run(model, request);
    },
  };
}

// ── Built-in runners ──────────────────────────────────────────────────────────

export interface HttpRunnerOptions {
  /** URL that accepts `POST { model, input }` and answers `{ output }`. */
  endpoint: string;
  /** Extra headers (e.g. your gateway's auth header). */
  headers?: Record<string, string>;
  /** Custom fetch (defaults to global fetch). */
  fetch?: typeof fetch;
  /** Request timeout in ms (default 10 min — image and video models are slow). */
  timeoutMs?: number;
}

/** A provider-agnostic HTTP runner: point it at any gateway that speaks `{ model, input } → { output }`. */
export function createHttpRunner(opts: HttpRunnerOptions): ModelRunner {
  const doFetch = opts.fetch ?? fetch;
  return {
    name: `http:${new URL(opts.endpoint).host}`,
    async run(model, { input, signal }) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 600_000);
      signal?.addEventListener('abort', () => ctrl.abort());
      try {
        const res = await doFetch(opts.endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...opts.headers },
          body: JSON.stringify({ model, input }),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new FilmlinkProviderError(`${res.status} ${res.statusText}: ${await res.text().catch(() => '')}`);
        const body = await res.json() as { output?: unknown };
        return body.output ?? body;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** A tiny 1×1 PNG, returned by the mock runner for image models. */
const MOCK_IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** Offline runner: deterministic, zero-cost output for every model family. */
export function createMockRunner(): ModelRunner {
  return {
    name: 'mock',
    async run(model, { input }) {
      const prompt = String(input.prompt ?? input.text ?? '');
      if (/flux|seedream|recraft|ideogram|imagen|krea|kontext|animagine|proteus|anything|ghibli|upscal|clarity|bria/i.test(model)) {
        return [MOCK_IMAGE];
      }
      if (/eleven|tts|speech/i.test(model)) return MOCK_IMAGE;
      if (/gen4|video|runway/i.test(model)) return MOCK_IMAGE;
      return [`[mock:${model}] ${prompt.slice(0, 120)}`];
    },
  };
}
