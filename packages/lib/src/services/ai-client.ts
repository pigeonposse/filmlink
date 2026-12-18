/**
 * ai-client.ts — Unified LLM text client via the Filmlink model runtime.
 *
 * All AI text generation in Filmlink flows through this single wrapper, which
 * sends every call to the runner registered with `configure({ runner })`
 * (see providers/runtime.ts) — the same runner used for image models.
 *
 * IMPORTANT — getting the call right:
 *   The model's output is an ARRAY OF STRING CHUNKS that must be concatenated
 *   (the usual schema for streamed text models). We use
 *   `runtime.run()`, which waits for completion and returns the full array,
 *   then join it. A previous version used `runtime.stream()` and mishandled
 *   the stream, producing empty text → PDFs full of placeholder values
 *   ("Untitled", "Protagonist", blank analysis). Using run()+join fixes that.
 *
 *   Input schema (verified against the model):
 *     prompt         string   (required)
 *     system_prompt  string   (default "")
 *     max_tokens     integer  (default 8192, min 1024, max 128000)
 *     image          string   (optional, a URI or data: URI — for vision)
 *
 * Usage:
 *   import { callClaude } from '@/lib/services/ai-client';
 *   const text = await callClaude({ system: '...', prompt: '...', max_tokens: 8192 });
 */

import { createRuntime, isRuntimeConfigured } from '@/lib/providers/runtime';
import { getMockResponse } from '@/lib/services/ai-mock';
import { shapeJson } from '@/lib/services/shape-json';
import { reuse, callKey } from '@/lib/services/call-cache';
import { briefStore, authorNotes } from '@/lib/nodes/job-context';
import { parseJSON, parseJSONComplete } from '@/lib/utils/parse-json';
import { safeShape } from '@/lib/pipeline/generation-phase';

const runtime = createRuntime();

/**
 * Two-tier model strategy on the provider (any provider works: the input names of each family are handled in buildInput):
 *   NOTE (current defaults): SMART = Gemini 2.5 Flash writes; CHEAP = GPT-4.1-mini analyses short structured data; images go to Claude.
 *
 *   • SMART (anthropic/claude-opus-4.7)   — best quality, most expensive.
 *     Use for final synthesis / the prose that ships in the report.
 *   • CHEAP (anthropic/claude-3.5-haiku)  — far cheaper, fast.
 *     Use for the bulk "extraction" work (per-chunk, per-poem) where volume,
 *     not literary polish, is what matters.
 *
 * Pick a tier per call with `tier: 'cheap' | 'smart'` (default 'smart').
 * For test runs, set AI_FORCE_CHEAP=1 to route EVERY call to the cheap model —
 * the cheapest possible way to exercise the whole pipeline end-to-end.
 * Both slugs are overridable via env without code changes.
 */
const MODEL_SMART = (process.env.FILMLINK_TEXT_MODEL       ?? 'google/gemini-2.5-flash') as `${string}/${string}`;
const MODEL_CHEAP = (process.env.FILMLINK_TEXT_MODEL_CHEAP ?? 'openai/gpt-4.1-mini') as `${string}/${string}`;
/** calls that carry an image keep a vision-capable model: the plain text models above are not asked to see */
const MODEL_CLAUDE_VISION = (process.env.FILMLINK_CLAUDE_VISION_MODEL ?? 'anthropic/claude-sonnet-4.6') as `${string}/${string}`;

// Per-model max_tokens ceiling (the provider rejects anything above the model's max).
const MODEL_MAX_TOKENS: Record<string, number> = {
  'anthropic/claude-opus-4.7':  128000,
  'anthropic/claude-sonnet-4.6': 64000,
  'anthropic/claude-3.5-haiku':   8192,
  'openai/gpt-4.1-mini':         32768,
  'openai/gpt-5-mini':          128000,
  'openai/gpt-5-nano':          128000,
  'google/gemini-2.5-flash':     65536,
  'deepseek-ai/deepseek-v3':      8192,
};
const MIN_TOKENS = 1024;
const DEFAULT_MODEL_CEILING = 8192; // safe fallback for unknown models

// The cheap model (haiku) is intermittently down on the provider (500s). Once it
// fails in this process, stop routing to it: otherwise EVERY cheap-tier call
// (extraction does many) wastes ~9s of retries before falling back to smart —
// the single biggest avoidable source of slow generations. Reset on cold start.
let cheapUnavailable = false;

function resolveModel(opts: ClaudeCallOptions): `${string}/${string}` {
  if (opts.model) return opts.model as `${string}/${string}`;
  if (opts.imageBase64) return MODEL_CLAUDE_VISION;
  if (process.env.AI_FORCE_CHEAP === '1') return MODEL_CHEAP;
  if (opts.tier === 'cheap') return cheapUnavailable ? MODEL_SMART : MODEL_CHEAP;
  return MODEL_SMART;
}

function clampTokens(model: string, requested: number | undefined): number {
  const ceiling = MODEL_MAX_TOKENS[model] ?? DEFAULT_MODEL_CEILING;
  // haiku's floor is 1, others 1024 — clamp to the smaller of (model ceiling, MIN_TOKENS).
  const floor = Math.min(MIN_TOKENS, ceiling);
  return Math.min(ceiling, Math.max(floor, requested ?? 4096));
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * Whether a the provider error is worth retrying. Transient network / server-side
 * hiccups (ReadError, timeouts, 5xx, 429, an async prediction that died) get a
 * retry; PERMANENT errors (no credit, bad auth, bad input) must NOT be retried —
 * retrying them just wastes time and, worse, money.
 */
function isRetryableError(msg: string): boolean {
  // Permanent — never retry.
  if (/402|insufficient credit|payment required|401|unauthorized|invalid (api|token)|forbidden/i.test(msg)) {
    return false;
  }
  // Transient — retry.
  return /readerror|read error|timeout|timed out|etimedout|econnreset|socket hang up|fetch failed|network|enotfound|eai_again|\b(429|500|502|503|504)\b|async prediction failed|prediction failed|stream/i.test(msg);
}

const MAX_API_RETRIES = 2;

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ClaudeCallOptions {
  /** Optional system-level instructions (→ the provider `system_prompt`). */
  system?:     string;
  /** User message / main prompt. */
  prompt:      string;
  /** Max output tokens (default 4 096; clamped to the model's allowed range). */
  max_tokens?: number;
  /** This call carries its own reading of the work: do not add the job's brief. */
  noBrief?:    boolean;
  /** Override the model slug for this call (wins over tier / AI_FORCE_CHEAP). */
  model?:      string;
  /** Quality tier. 'cheap' → Haiku (bulk work); 'smart' (default) → Opus. */
  tier?:       'cheap' | 'smart';
  /**
   * Optional image for vision calls. Pass a data URI
   * ("data:image/jpeg;base64,<...>") or an https URL — both are accepted by
   * The provider's `image` input. NOTE: the cheap (Haiku) model has no vision —
   * vision calls should not use tier:'cheap'.
   */
  imageBase64?: string;
}

/** The input each model family expects: the names of the system prompt and of the token limit differ between providers. */
function buildInput(m: string, opts: ClaudeCallOptions): Record<string, unknown> {
  const max = clampTokens(m, opts.max_tokens);
  if (m.startsWith('openai/')) { const i: Record<string, unknown> = { prompt: opts.prompt, max_completion_tokens: max }; if (opts.system) i.system_prompt = opts.system; if (m.includes('gpt-5')) i.reasoning_effort = 'minimal'; return i; }
  if (m.startsWith('google/')) { // Gemini on the provider stops far short of the limit when it is small (a 2,300 limit ended an answer at 89 tokens); a generous limit lets it finish, and the prompt keeps the length
    const i: Record<string, unknown> = { prompt: opts.prompt, max_output_tokens: Math.min(65535, Math.max(max * 3, 8000)), thinking_budget: 0 }; if (opts.system) i.system_instruction = opts.system; return i; }
  if (m.startsWith('deepseek-ai/')) return { prompt: opts.system ? `${opts.system}\n\n${opts.prompt}` : opts.prompt, max_tokens: max };
  const input: Record<string, unknown> = { prompt: opts.prompt, max_tokens: max };
  if (opts.system)      input.system_prompt = opts.system;
  if (opts.imageBase64) input.image         = opts.imageBase64;
  return input;
}

// ── Output handling ─────────────────────────────────────────────────────────────

/**
 * The model streams its answer as an array of string chunks (concatenate).
 * `runtime.run()` returns that array once complete; join it into one string.
 * Be defensive: also accept a plain string just in case.
 */
function joinOutput(output: unknown): string {
  if (Array.isArray(output)) return output.map(part => String(part)).join('');
  if (typeof output === 'string') return output;
  if (output == null) return '';
  return String(output);
}

// ── Usage counter ────────────────────────────────────────────────────────────
/** what this process has asked of the text models: calls, characters in and out, per model (so a test or a job can say what it cost) */
export const AI_STATS: { calls: number; byModel: Record<string, { calls: number; inChars: number; outChars: number }> } = { calls: 0, byModel: {} };
/** AI_MAX_CALLS=N: after N real calls in this process the next one throws before it is sent (a hard cap for tests). AI_RECORD=1 keeps the last prompts and answers in AI_STATS.last. */
export const AI_LAST: { model: string; system: string; prompt: string; answer: string }[] = [];
export function resetAiStats() { AI_STATS.calls = 0; AI_STATS.byModel = {}; }
function countCall(model: string, inChars: number, outChars: number) { AI_STATS.calls++; const m = AI_STATS.byModel[model] ?? (AI_STATS.byModel[model] = { calls: 0, inChars: 0, outChars: 0 }); m.calls++; m.inChars += inChars; m.outChars += outChars; }

// ── Request pacing ───────────────────────────────────────────────────────────
/**
 * The provider throttles an account with less than $10 in credit: "reduced to 60 requests per minute with a burst of 5 requests" (read from its own 429 answer).
 * An account above that has a far higher limit. So the pace starts FAST (FILMLINK_BURST 40, FILMLINK_PER_MIN 600) and slows to whatever the provider says it is the first time it answers
 * 429 with a stated limit, then goes back to fast after 15 minutes (the balance may have been topped up). Pacing to the stated limit is quieter and quicker than bursting into rejections.
 */
const FAST_BURST = Math.max(1, Number(process.env.FILMLINK_BURST ?? 40)), FAST_PER_MIN = Math.max(1, Number(process.env.FILMLINK_PER_MIN ?? 600));
let pace = { burst: FAST_BURST, perMin: FAST_PER_MIN, until: 0 }, tokens = FAST_BURST, lastRefill = Date.now();
function learnLimit(msg: string) {
  const m = msg.match(/(\d+) requests per minute with a burst of (\d+)/i); if (!m) return;
  pace = { burst: Number(m[2]), perMin: Number(m[1]), until: Date.now() + 15 * 60_000 }; tokens = 0; lastRefill = Date.now();
  console.warn(`[ai-client] the provider limits this account to ${m[1]}/min (burst ${m[2]}); pacing to it for 15 min. A balance of $10 or more lifts it.`);
}
async function acquireSlot(): Promise<void> {
  for (;;) {
    const now = Date.now(); if (pace.until && now > pace.until) { pace = { burst: FAST_BURST, perMin: FAST_PER_MIN, until: 0 }; }
    tokens = Math.min(pace.burst, tokens + (now - lastRefill) * pace.perMin / 60000); lastRefill = now;
    if (tokens >= 1) { tokens -= 1; return; }
    await new Promise(r => setTimeout(r, Math.ceil((1 - tokens) * 60000 / pace.perMin) + 20));
  }
}

// ── Core caller ───────────────────────────────────────────────────────────────

/**
 * Calls Claude (via the model runtime) and returns the complete response text.
 *
 * Throws (never returns silently empty) on: missing token, API error, or an
 * empty model response — so a failure surfaces as a job error, not an empty PDF.
 *
 * Set MOCK_AI=true in .env.local to run without spending credits (dev/test only).
 */
/**
 * The answer to a call. An identical call made before (same model, system, prompt and limit) is answered from the disk store in milliseconds at no cost; see call-cache.ts.
 * Calls that carry an image are never stored. AI_CACHE=0 turns the store off.
 */
export async function callClaude(opts: ClaudeCallOptions): Promise<string> {
  // the engine's reading of the work this job is about goes into the system prompt of every call (unless the call says it brings its own)
  const brief = opts.noBrief || opts.imageBase64 ? undefined : briefStore.getStore();
  if (brief && !(opts.system ?? '').includes(brief.slice(0, 60))) opts = { ...opts, system: `${opts.system ?? ''}${opts.system ? '\n\n' : ''}${brief}` };
  // the author's comments go with every text call of the job, last so they are fresh when the model writes
  const notes = opts.imageBase64 ? undefined : authorNotes.getStore();
  if (notes && !(opts.system ?? '').includes(notes)) opts = { ...opts, system: `${opts.system ?? ''}${opts.system ? '\n\n' : ''}${notes}` };
  if (opts.imageBase64 || process.env.MOCK_AI === 'true') return callClaudeFresh(opts);
  const model = resolveModel(opts);
  return reuse(callKey(model, opts.system ?? '', opts.prompt, opts.max_tokens), () => callClaudeFresh(opts));
}

async function callClaudeFresh(opts: ClaudeCallOptions): Promise<string> {
  if (process.env.AI_MAX_CALLS && AI_STATS.calls >= Number(process.env.AI_MAX_CALLS)) throw new Error(`AI_MAX_CALLS (${process.env.AI_MAX_CALLS}) reached: this call was not sent`);
  // Mock mode — full pipeline runs, AI responses are pre-generated (dev only)
  if (process.env.MOCK_AI === 'true') {
    return getMockResponse(opts.prompt);
  }

  if (!isRuntimeConfigured()) {
    throw new Error(
      'No hay proveedor de modelos configurado (configure({ runner })). El cliente de texto no puede ' +
      'generar contenido sin un proveedor de modelos configurado.',
    );
  }

  const model = resolveModel(opts);

  // Run one model with bounded retries on transient errors.
  async function runModel(m: `${string}/${string}`): Promise<unknown> {
    const input = buildInput(m, opts);
    let lastErr = '';
    // 429 throttling is NOT a failure — the provider drops the limit to ~6 req/min
    // when an account is low on credit. Honour its `retry_after` and keep going
    // (many more attempts) so a job slows down instead of dying. Other transient
    // errors keep the small bounded backoff.
    let throttleRetries = 0;
    const MAX_THROTTLE_RETRIES = 10;
    let transientRetries = 0;
    const MAX_TRANSIENT_RETRIES = 6;
    for (let attempt = 1; attempt <= MAX_API_RETRIES + 1; attempt++) {
      try { await acquireSlot(); return await runtime.run(m, { input }); }
      catch (err) {
        lastErr = (err as Error).message ?? String(err);
        const is429 = /\b429\b|too many requests|throttled|rate limit/i.test(lastErr);
        if (is429) learnLimit(lastErr);
        if (is429 && throttleRetries < MAX_THROTTLE_RETRIES) {
          throttleRetries++;
          attempt--; // a throttle doesn't consume a real attempt
          const after = Number((lastErr.match(/retry_after"?\s*[:=]\s*(\d+)/i) || lastErr.match(/resets in ~?(\d+)\s*s/i) || [])[1]) || 8;
          // Jitter so parallel calls that were all throttled don't retry in lockstep.
          const wait = Math.min(after * 1000 + 500 + Math.floor(Math.random() * 2500), 30000);
          console.warn(`[ai-client] throttled (429) on ${m} — waiting ${wait}ms (retry ${throttleRetries}/${MAX_THROTTLE_RETRIES}). With $10 or more in credit the cap is lifted (see FILMLINK_BURST).`);
          await sleep(wait);
          continue;
        }
        if (isRetryableError(lastErr) && transientRetries < MAX_TRANSIENT_RETRIES) {
          transientRetries++;
          attempt--; // a transient blip doesn't burn a real attempt
          // Exponential backoff capped at 15s so a job survives a ~60s network
          // wobble (network↔provider, a brief 500/timeout) instead of dying.
          const wait = Math.min(1500 * 2 ** (transientRetries - 1), 15000) + Math.floor(Math.random() * 750);
          console.warn(`[ai-client] transient error on ${m} (retry ${transientRetries}/${MAX_TRANSIENT_RETRIES}), waiting ${wait}ms: ${lastErr}`);
          await sleep(wait);
          continue;
        }
        throw new Error(`Model runtime error: ${lastErr}`);
      }
    }
    throw new Error(`Model runtime error: ${lastErr}`);
  }

  // The cheap model is occasionally unavailable on the provider (500 InternalError).
  // Never let that sink a whole job: fall back to the smart model so extraction
  // and any cheap-tier call keep working. Billing/auth errors are NOT masked.
  let output: unknown;
  try {
    output = await runModel(model);
  } catch (err) {
    const msg = (err as Error).message ?? '';
    const isBilling = /402|insufficient credit|401|unauthorized|invalid token/i.test(msg);
    if (model === MODEL_CHEAP && MODEL_CHEAP !== MODEL_SMART && !isBilling) {
      cheapUnavailable = true; // stop wasting round-trips on it for the rest of this process
      console.warn(`[ai-client] cheap model ${MODEL_CHEAP} failed (${msg}); disabling it for this process and falling back to ${MODEL_SMART}.`);
      output = await runModel(MODEL_SMART);
    } else if (model === MODEL_SMART && MODEL_CHEAP !== MODEL_SMART && !isBilling && !opts.model) {
      // the writing model failed for good (after its own retries): one more try on the other provider, so a bad hour at one of them does not sink the job
      console.warn(`[ai-client] ${MODEL_SMART} failed (${msg}); trying ${MODEL_CHEAP} once.`);
      output = await runModel(MODEL_CHEAP);
    } else {
      console.error(`[ai-client] the provider call failed (${model}): ${msg}`);
      throw err;
    }
  }

  const result = joinOutput(output);
  countCall(model, (opts.system?.length ?? 0) + opts.prompt.length, result.length);
  if (process.env.AI_RECORD === '1') AI_LAST.push({ model, system: opts.system ?? '', prompt: opts.prompt, answer: result });

  if (!result.trim()) {
    throw new Error(
      `El modelo (${model}) devolvió una respuesta vacía. Revisa el modelo y ` +
      'el proveedor configurado.',
    );
  }

  console.log(`[ai-client] ${model}: ${result.length} chars returned`);
  return shapeJson(opts.prompt, result);
}

// ── GPT-5 vision (via the model runtime) ───────────────────────────────────────────────

/**
 * Professional image analysis with OpenAI GPT-5 through the model runtime.
 * Unlike callClaude's single `image`, GPT-5 takes a LIST of images, so one call
 * can compare several references side by side. Used for reference DNA analysis
 * and post-render audits. Throws on failure — callers decide the fallback
 * (usually Claude vision).
 */
const MODEL_VISION = (process.env.FILMLINK_VISION_MODEL ?? 'openai/gpt-5') as `${string}/${string}`;

export async function callGpt5Vision(opts: {
  prompt: string;
  images: string[];              // data URIs or https URLs
  system?: string;
  max_tokens?: number;
  /** How hard GPT-5 looks at the image. Defaults to 'high' so the extraction is
   *  100% visual — it reads every detail off the pixels, not a shallow gist.
   *  Pass 'low'/'medium' for cheap audits. Env: FILMLINK_VISION_EFFORT. */
  reasoningEffort?: 'minimal' | 'low' | 'medium' | 'high';
  /** How much detail GPT-5 writes back. Defaults to 'high'. Env: FILMLINK_VISION_VERBOSITY. */
  verbosity?: 'low' | 'medium' | 'high';
}): Promise<string> {
  if (process.env.MOCK_AI === 'true') return getMockResponse(opts.prompt);
  if (!isRuntimeConfigured()) throw new Error('No hay proveedor de modelos configurado (configure({ runner }))');

  // Max out visual analysis by default: a high reasoning_effort makes GPT-5
  // actually inspect the image (line, palette, micro-expression, materials)
  // instead of returning a generic description. Overridable per-call and by env.
  const effort    = opts.reasoningEffort ?? (process.env.FILMLINK_VISION_EFFORT    as string | undefined) ?? 'high';
  const verbosity = opts.verbosity       ?? (process.env.FILMLINK_VISION_VERBOSITY as string | undefined) ?? 'high';

  const output = await runtime.run(MODEL_VISION, {
    input: {
      prompt:                opts.prompt,
      image_input:           opts.images.slice(0, 10),
      ...(opts.system ? { system_prompt: opts.system } : {}),
      reasoning_effort:      effort,
      verbosity:             verbosity,
      max_completion_tokens: Math.max(1024, opts.max_tokens ?? 4000),
    },
  });
  const result = joinOutput(output);
  if (!result.trim()) throw new Error(`GPT-5 vision (${MODEL_VISION}) devolvió una respuesta vacía.`);
  console.log(`[ai-client] ${MODEL_VISION} (vision, ${opts.images.length} img): ${result.length} chars`);
  return result;
}

/** callGpt5Vision + JSON parse with one retry; throws if unparseable. */
export async function callGpt5VisionJSON<T>(
  opts: Parameters<typeof callGpt5Vision>[0] & { label?: string },
): Promise<T> {
  const label = opts.label ?? 'gpt5-vision';
  for (let attempt = 1; attempt <= 2; attempt++) {
    const raw = await callGpt5Vision(opts);
    const parsed = parseJSON<T>(raw);
    if (parsed !== null && parsed !== undefined) return safeShape(parsed);
    console.error(`[ai-client] GPT-5 vision JSON parse failed for "${label}" (attempt ${attempt}/2)`);
  }
  throw new Error(`GPT-5 vision did not return valid JSON for "${label}".`);
}

// ── JSON caller with retry ──────────────────────────────────────────────────────

/**
 * Calls Claude and parses the response as JSON of type T.
 *
 * The failure that produced half-empty paid documents was SILENT: a big pass
 * asked for more than its max_tokens allowed, the model hit the cap mid-JSON,
 * and the salvage parser recovered a truncated fragment with whole sections
 * gone — no error, just a thin document. So this now prefers a COMPLETE parse
 * (`parseJSONComplete`) and, when it only gets a truncated payload, RETRIES with
 * a materially larger token budget (up to the model's ceiling, enforced by
 * callClaude's clamp) before ever settling for a salvaged partial. Only if every
 * attempt is unparseable does it throw.
 *
 * @param label  Human-readable name of the call, used in error messages/logs.
 */
export async function callClaudeJSON<T>(
  opts: ClaudeCallOptions & { label?: string; attempts?: number },
): Promise<T> {
  const label    = opts.label ?? 'response';
  // 3 attempts gives a truncated pass two escalating retries (e.g. 9k → 16k →
  // 29k tokens). A pass that parses whole on the first try never pays for more.
  const attempts = opts.attempts ?? 3;

  let lastRaw = '';
  let maxTokens = opts.max_tokens;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const raw = await callClaude({ ...opts, max_tokens: maxTokens });
    lastRaw   = raw;

    // A COMPLETE parse means the document came back whole — return it.
    const complete = parseJSONComplete<T>(raw);
    if (complete !== null && complete !== undefined) return safeShape(complete);

    // Otherwise the payload is truncated/malformed. Give the model much more
    // room and try again — this is what rescues the sections a token cap ate.
    maxTokens = Math.round((maxTokens ?? 8000) * 1.8);
    console.error(
      `[ai-client] "${label}" did not parse cleanly (attempt ${attempt}/${attempts}, ` +
      `${raw.length} chars) — likely truncated; retrying with up to ${maxTokens} tokens.`,
    );
  }

  // Last resort: rather than fail the paid job outright, accept whatever the
  // salvage parser can recover from the final attempt (may be partial).
  const salvaged = parseJSON<T>(lastRaw);
  if (salvaged !== null && salvaged !== undefined) {
    console.warn(`[ai-client] "${label}": accepting a salvaged (possibly partial) parse after ${attempts} attempts.`);
    return safeShape(salvaged);
  }

  throw new Error(
    `The AI did not return valid JSON for "${label}" after ${attempts} attempts ` +
    `(last response was ${lastRaw.length} chars). This usually means the response was ` +
    `truncated or malformed — please retry.`,
  );
}
