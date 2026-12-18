/**
 * prompt-quality.ts — Shared prompt directives that lift EVERY analysis tool to
 * the quality bar we built for the poem analyzer.
 *
 *   • langInstruction()  — write the report in the SAME language as the source
 *     (so a Spanish manuscript gets a Spanish report, not English).
 *   • depthDirective()   — demand deep, specific, evidenced, expert analysis with
 *     no generic filler and no empty fields (a paid-grade document).
 *
 * Prepend BOTH to any analysis/synthesis prompt:
 *   const prompt = `${qualityPreamble(language)}\n\n${theActualPrompt}`;
 */

import { detectLanguage } from '@/lib/utils/detect-language';

const LANG_NAMES: Record<string, string> = {
  es: 'Spanish', en: 'English', fr: 'French', de: 'German', pt: 'Portuguese', it: 'Italian',
};

export function langName(codeOrText: string): string {
  const code = codeOrText.length <= 3 ? codeOrText : detectLanguage(codeOrText);
  return LANG_NAMES[code] ?? 'the same language as the source';
}

/** Forces the model to write the human-readable output in the source's language. */
export function langInstruction(langCodeOrName: string): string {
  const name = LANG_NAMES[langCodeOrName] ?? langCodeOrName;
  return `CRITICAL LANGUAGE RULE: Write EVERY human-readable value in ${name}. The whole ` +
         `report must read natively in ${name} (it is the language of the source work). ` +
         `Keep ONLY the JSON keys in English; every value the reader sees must be in ${name}.`;
}

/** Demands paid-grade depth, evidence and expertise — no generic, no empty fields. */
export function depthDirective(): string {
  return [
    'QUALITY BAR (non-negotiable — this is a PAID, professional document a serious writer will study):',
    '- Go BENEATH the surface: interpret meaning, subtext, symbolism, structure and craft — not a summary.',
    '- Ground EVERY claim in the actual text, quoting specific words/lines/scenes as evidence.',
    '- Name concrete references, influences, traditions or comparable works where relevant — be specific.',
    '- Give insight a careful reader would NOT reach at first glance. Never generic, never obvious.',
    '- Fill EVERY field with substantive, detailed content. Never leave a field empty, vague or padded.',
  ].join('\n');
}

/** For GENERATION tools (bibles, novels, adaptations): demand rich, pro output. */
export function richnessDirective(): string {
  return [
    'QUALITY BAR (this is a PAID, professional deliverable):',
    '- Be RICH, specific, vivid and fully developed — never thin, generic, placeholder or repetitive.',
    '- Every field must contain real, concrete, usable content a professional would be proud to ship.',
    '- Show craft and depth; avoid clichés and filler.',
  ].join('\n');
}

/** Convenience: language + ANALYSIS depth, given a language code or the source text. */
export function qualityPreamble(langCodeOrText: string): string {
  const code = langCodeOrText.length <= 3 ? langCodeOrText : detectLanguage(langCodeOrText);
  return `${langInstruction(code)}\n${depthDirective()}`;
}

/** Convenience: language + GENERATION richness. */
export function richnessPreamble(langCodeOrText: string): string {
  const code = langCodeOrText.length <= 3 ? langCodeOrText : detectLanguage(langCodeOrText);
  return `${langInstruction(code)}\n${richnessDirective()}`;
}

// ── Robust JSON array/object extraction (ported from the poem analyzer) ─────────
import { parseJSON } from '@/lib/utils/parse-json';

/** Pulls an array of objects out of a model response, whatever wrapper it used. */
export function extractArray(raw: string): Record<string, unknown>[] | null {
  const parsed = parseJSON<unknown>(raw);
  if (!parsed) return null;
  if (Array.isArray(parsed)) return parsed as Record<string, unknown>[];
  if (typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    for (const v of Object.values(obj)) if (Array.isArray(v)) return v as Record<string, unknown>[];
  }
  return null;
}
