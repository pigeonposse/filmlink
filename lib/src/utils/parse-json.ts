/**
 * parse-json.ts — Robust JSON extractor for LLM responses
 *
 * LLM responses often wrap JSON in markdown fences or add verbose
 * preamble/postamble. This module provides a balanced-bracket extractor
 * that correctly finds the first complete JSON array or object regardless
 * of surrounding text length.
 *
 * Uses character-by-character scanning that respects string escapes,
 * so it handles deeply nested structures and large (90k+) responses.
 */

/**
 * Walks `text` from the first occurrence of `openChar` and returns
 * the substring spanning the complete balanced structure, or null if
 * no complete structure is found.
 */
function extractFirstJSON(text: string, openChar: '[' | '{'): string | null {
  const closeChar = openChar === '[' ? ']' : '}';
  const start = text.indexOf(openChar);
  if (start === -1) return null;

  let depth    = 0;
  let inString = false;
  let escape   = false;

  for (let i = start; i < text.length; i++) {
    const c = text[i];

    if (escape)              { escape = false; continue; }
    if (inString && c === '\\') { escape = true;  continue; }
    if (c === '"')           { inString = !inString; continue; }
    if (inString)            { continue; }

    if (c === openChar)  { depth++; }
    else if (c === closeChar) {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }

  return null;
}

/**
 * Tries to extract the LAST complete JSON structure of the given open-char type.
 * Iterates occurrences from last to first, stopping at the first valid parse.
 * Capped at 30 attempts to bound cost on very long strings.
 */
function extractLastJSON<T>(text: string, openChar: '[' | '{'): T | null {
  let pos    = text.lastIndexOf(openChar);
  let tries  = 0;
  while (pos >= 0 && tries < 30) {
    tries++;
    const extracted = extractFirstJSON(text.slice(pos), openChar);
    if (extracted) {
      try { return JSON.parse(extracted) as T; } catch { /* fall through */ }
    }
    pos = text.lastIndexOf(openChar, pos - 1);
  }
  return null;
}

/**
 * Parses a JSON value of type T from an LLM response string.
 *
 * Attempts in order:
 *  1. Direct JSON.parse on the trimmed/de-fenced string
 *  2. First balanced JSON array  `[...]`
 *  3. First balanced JSON object `{...}`
 *  4. LAST balanced JSON array   (handles stream-restart duplicates)
 *  5. LAST balanced JSON object
 *
 * Returns null if all attempts fail.
 */
export function parseJSON<T>(raw: string): T | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\n?/, '')
    .replace(/\n?```$/, '')
    .trim();

  // 1. Direct parse (handles perfectly-clean responses)
  try { return JSON.parse(cleaned) as T; } catch { /* fall through */ }

  // 2. First balanced object (objects before arrays — LLMs sometimes wrap objects in [])
  const firstObj = extractFirstJSON(cleaned, '{');
  if (firstObj) { try { return JSON.parse(firstObj) as T; } catch { /* fall through */ } }

  // 3. First balanced array
  const firstArr = extractFirstJSON(cleaned, '[');
  if (firstArr) {
    try {
      const arr = JSON.parse(firstArr);
      // If array contains a single object, unwrap it
      if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === 'object' && !Array.isArray(arr[0])) {
        return arr[arr.length - 1] as T;
      }
      return arr as T;
    } catch { /* fall through */ }
  }

  // 4. Last balanced object (fallback for stream-restart duplicated responses)
  const lastObj = extractLastJSON<T>(cleaned, '{');
  if (lastObj !== null) return lastObj;

  // 5. Last balanced array
  const lastArr = extractLastJSON<T>(cleaned, '[');
  if (lastArr !== null) return lastArr;

  return null;
}

/**
 * Like parseJSON but ONLY accepts a COMPLETE parse: a clean direct parse, or a
 * balanced object/array that begins at the start of the payload. It deliberately
 * does NOT fall back to the "last balanced object" salvage, because that salvage
 * is what silently returns a truncated fragment (a response that hit the token
 * cap mid-JSON) with whole sections missing.
 *
 * Returns null when the payload is truncated/incomplete — the caller should then
 * retry with a larger token budget rather than accept a partial document.
 */
export function parseJSONComplete<T>(raw: string): T | null {
  // Strip an optional ```json fence, then require the WHOLE payload to parse.
  // We deliberately do NOT use extractFirstJSON here: on a truncated response it
  // would recover the first small balanced inner object (e.g. one array element)
  // and wrongly report success. A whole-payload parse is the only reliable
  // "the document came back complete" signal; anything else → retry with more
  // tokens. (Balanced-substring recovery still lives in parseJSON, used only as
  // the last-resort salvage.)
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\n?/, '')
    .replace(/\n?```$/, '')
    .trim();

  try {
    const v = JSON.parse(cleaned) as T;
    return (v && typeof v === 'object') ? v : null;
  } catch {
    return null;
  }
}
