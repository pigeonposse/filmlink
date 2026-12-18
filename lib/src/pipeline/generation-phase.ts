/**
 * generation-phase.ts — the ONE place the document-generation mechanism is
 * hardened, shared by every tool.
 *
 * Each tool (lens) has its own PROMPTS (a documentary is not a dossier), but the
 * MECHANISM they all run through is a single shared call — callClaudeJSON in
 * ai-client.ts. The recurring production failure was never a tool's logic: it was
 * that a model occasionally omits a field, and a lens then does
 * `result.voices.map(...)` on `undefined` → "Cannot read properties of undefined
 * (reading 'map')" → the whole PAID job dies at 40%.
 *
 * Fixing that per tool would mean editing dozens of files. Instead this module
 * provides `safeShape`, and callClaudeJSON wraps EVERY parsed result with it, so
 * a missing field degrades gracefully (an empty section) instead of crashing —
 * once, centrally, for all tools.
 *
 * safeShape returns a transparent view of the parsed JSON where reading a field
 * that the model omitted yields a SAFE-EMPTY value: it behaves as an empty array
 * (`.map`, `.forEach`, `.length`, iteration, spread all work) AND as an object
 * (nested reads keep returning safe-empty), so any access chain the tool makes is
 * crash-proof. Present fields are returned untouched; JSON.stringify, Object.keys
 * and `in` still see only the real keys.
 */

/** A value that is safe to `.map`, index, spread, or drill into — an empty array
 *  whose every missing property returns itself. */
const SAFE_EMPTY: unknown = new Proxy([] as unknown as object, {
  get(target, prop, receiver) {
    if (prop in target) return Reflect.get(target, prop, receiver);   // length, map, iterator…
    if (typeof prop === 'symbol') return undefined;
    return SAFE_EMPTY;                                                 // deeper missing access
  },
});

function wrap(v: unknown): unknown {
  if (v === null || typeof v !== 'object') return v;
  // Arrays and objects: wrap lazily so nested values are wrapped on access only.
  return new Proxy(v as object, {
    get(target, prop, receiver) {
      const val = Reflect.get(target, prop, receiver);
      if (val !== undefined) return typeof val === 'function' ? val.bind(target) : wrap(val);
      if (typeof prop === 'symbol') return undefined;           // never fake symbols (iterator, toPrimitive, toJSON)
      if (prop === 'then' || prop === 'toJSON') return undefined; // stay thenable-safe & JSON-safe
      if (Array.isArray(target)) return undefined;              // out-of-range index stays undefined
      return SAFE_EMPTY;                                        // missing object key → safe-empty
    },
  });
}

/** Wrap a parsed model result so missing fields never crash a consumer.
 *
 * Use at BUILD time (callClaudeJSON): a lens reads `p.research.key_questions`
 * while composing the next prompt; if the model omitted it, that must not throw.
 * The proxy is deliberately truthy, which is fine mid-pipeline but WRONG at the
 * render boundary — see `materialize`. */
export function safeShape<T>(value: T): T {
  return wrap(value) as T;
}

/** Collapse a value to a PLAIN object for the render boundary (PDF/EPUB/etc.).
 *
 * `safeShape` proxies leak through spread reassembly (`{ ...p1, ...p2 }`) into a
 * lens's final output, where a MISSING field becomes a truthy empty proxy. That
 * silently defeats a generator's own guards — `if (!x) return`, `x ?? ''`,
 * `x ?? []` — so absent sections render as blank headers/labels instead of being
 * skipped. Materializing (a JSON round-trip) turns every omitted field back into
 * a genuine `undefined`, so those idiomatic guards work exactly as written and a
 * generator emits ONLY the sections it actually has data for. The input here is
 * always pure model JSON (never Buffers), so the round-trip is safe and ~free. */
export function materialize<T>(value: T): T {
  try { return JSON.parse(JSON.stringify(value ?? {})) as T; }
  catch { return value; }
}
