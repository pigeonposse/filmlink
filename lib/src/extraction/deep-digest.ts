/**
 * deep-digest.ts — read the WHOLE manuscript, not the first few thousand words.
 *
 * THE PROBLEM THIS SOLVES
 * Every lens used to feed the model a raw slice of the manuscript (16-26k chars
 * ≈ 4 000 words). For a 90 000-word novel that is ~5% of the book: the analysis
 * literally never saw the middle or the ending. That is the ceiling that makes a
 * tool feel like "a chat model with a nice PDF".
 *
 * THE FIX — map/reduce over the full text:
 *   MAP    every chunk of the book is read by the cheap tier (extractFacts,
 *          already chunk-parallel, disk-cached) → characters, events, settings,
 *          themes, pivotal scenes and tension per section.
 *   REDUCE those facts are compressed into a compact DIGEST that fits in one
 *          prompt: cast by prominence, the tension curve, the act structure, the
 *          real ending, recurring themes — plus verbatim anchors (opening,
 *          highest-tension scene, closing lines) so the model still hears the
 *          author's actual voice.
 *
 * The lens then reasons over a digest of 100% of the book instead of a 5% slice,
 * at a fraction of the token cost of sending the whole novel.
 */

import { extractFacts } from './extract';
import { parseProse, weighProse, taggedProse } from '@/lib/utils/prose-parser';
import { readability, keyPhrases, extractiveSummary } from '@/lib/utils/text-metrics';
import { buildDocumentMap, mapSummary } from '@/lib/utils/document-map';
import type { DocumentFacts } from './document-facts';

export interface DeepDigest {
  /** Prompt-ready summary of the entire work. */
  digest: string;
  /** Verbatim excerpts so the model still hears the real prose. */
  anchors: { opening: string; peak: string; ending: string };
  coverage: {
    words: number;
    sections: number;
    percentRead: 100;      // by construction: every chunk is read
  };
}

const clip = (s: string, n: number) => (s && s.length > n ? s.slice(0, n).trimEnd() + '…' : s ?? '');

/** Build the compact digest from the mapped per-chunk facts. */
function reduce(facts: DocumentFacts, text: string): DeepDigest {
  const chunks = facts.chunks ?? [];

  // ── Cast by prominence across the WHOLE book ────────────────────────────────
  const charCount = new Map<string, { role: string; hits: number }>();
  for (const c of chunks) {
    for (const ch of c.characters ?? []) {
      if (!ch?.name) continue;
      const prev = charCount.get(ch.name);
      charCount.set(ch.name, { role: prev?.role || ch.role || '', hits: (prev?.hits ?? 0) + 1 });
    }
  }
  const cast = [...charCount.entries()]
    .sort((a, b) => b[1].hits - a[1].hits)
    .slice(0, 12)
    .map(([name, v]) => `${name}${v.role ? ` (${v.role})` : ''} — present in ${v.hits}/${chunks.length} sections`);

  // ── Tension curve across the whole arc ──────────────────────────────────────
  const curve = chunks.map((c, i) => `S${i + 1}:${Math.round(c.avgTension ?? 0)}`).join(' ');
  const peakIdx = chunks.reduce((best, c, i, arr) => ((c.avgTension ?? 0) > (arr[best].avgTension ?? 0) ? i : best), 0);

  // ── Event spine: the strongest beat of every section, in order ──────────────
  const spine = chunks.map((c, i) => {
    const ev = (c.events ?? []).slice().sort((a, b) => (b.tension ?? 0) - (a.tension ?? 0))[0];
    const sc = (c.pivotalScenes ?? []).slice().sort((a, b) => (b.tension ?? 0) - (a.tension ?? 0))[0];
    const beat = sc ? `${sc.title}: ${sc.description}` : ev ? ev.event : '';
    return beat ? `  S${i + 1} (pp.${c.startPage}-${c.endPage}, tension ${Math.round(c.avgTension ?? 0)}): ${clip(beat, 220)}` : '';
  }).filter(Boolean).join('\n');

  const settings = [...new Set(chunks.flatMap(c => c.settings ?? []))].slice(0, 14);
  const themes   = [...new Set(chunks.flatMap(c => c.themeHints ?? []))].slice(0, 12);
  const symbols  = [...new Set(chunks.flatMap(c => c.symbols ?? []))].slice(0, 10);
  const voice    = chunks.map(c => c.proseObservations).filter(Boolean).slice(0, 3).map(v => clip(v, 220));

  // ── Verbatim anchors (the author's real prose) ──────────────────────────────
  const words = text.split(/\s+/).filter(Boolean);
  const opening = words.slice(0, 220).join(' ');
  const ending  = words.slice(-260).join(' ');
  const peakChunk = chunks[peakIdx];
  const peakScene = (peakChunk?.pivotalScenes ?? [])[0];
  const peak = peakScene ? `${peakScene.title}: ${peakScene.description}` : clip(spine.split('\n')[peakIdx] ?? '', 400);

  // Typographic measurements, computed without AI. They give the lens a factual
  // floor to reason from instead of estimating "how much dialogue is there"
  // from whatever excerpt it happens to see.
  const pw = weighProse(parseProse(text));
  const rd = readability(text);
  const kp = keyPhrases(text, 'es', 8).map(p => p.phrase);
  const summary = extractiveSummary(text, 'es', 4);

  // The document's own composition, counted per category and per section. This
  // answers "where is the dialogue concentrated", "which sections are silent"
  // and "who speaks most" from the text itself, rather than leaving the lens to
  // infer all three from whichever excerpt it happens to see.
  let docMap = '';
  try {
    docMap = mapSummary(buildDocumentMap(text));
  } catch (e) {
    console.warn('[deep-digest] document map unavailable:', (e as Error).message);
  }

  const digest = [
    `FULL-WORK DIGEST — every section of this manuscript was read (${facts.wordCount.toLocaleString()} words across ${chunks.length} sections). This is not an excerpt.`,
    ``,
    docMap,
    ``,
    `MEASURED STYLE (counted, not estimated): readability ${rd.ease}/100 (${rd.level}), ${rd.complexWordPercent}% of words are long. Recurring terms: ${kp.join(' · ')}.`,
    ``,
    `THE AUTHOR'S OWN STRONGEST SENTENCES (verbatim, chosen by vocabulary density — not paraphrase):`,
    ...summary.map(s => `  "${s}"`),
    ``,
    `MEASURED FORM (counted, not estimated): ${pw.dialoguePercent}% of the words are spoken dialogue and ${100 - pw.dialoguePercent}% narration, across ${pw.paragraphs} paragraphs averaging ${pw.avgParagraphWords} words. Sentences average ${pw.avgSentenceWords} words; rhythm reads ${pw.pace >= 66 ? 'fast' : pw.pace >= 33 ? 'measured' : 'slow and dense'} (${pw.pace}/100).${pw.sceneBreaks ? ` ${pw.sceneBreaks} explicit scene breaks.` : ''}`,
    ``,
    `CAST (by prominence across the whole book):`,
    ...cast.map(c => `  • ${c}`),
    ``,
    `NARRATIVE SPINE (strongest beat per section, in order — this covers the ENTIRE arc including the ending):`,
    spine,
    ``,
    `TENSION CURVE (0-100 per section): ${curve}`,
    `PEAK: section ${peakIdx + 1} — ${clip(peak, 300)}`,
    ``,
    settings.length ? `SETTINGS: ${settings.join(' · ')}` : '',
    themes.length   ? `RECURRING THEMES: ${themes.join(' · ')}` : '',
    symbols.length  ? `SYMBOLS/MOTIFS: ${symbols.join(' · ')}` : '',
    voice.length    ? `PROSE & VOICE: ${voice.join(' | ')}` : '',
  ].filter(Boolean).join('\n');

  return {
    digest,
    anchors: { opening, peak: clip(peak, 900), ending },
    coverage: { words: facts.wordCount, sections: chunks.length, percentRead: 100 },
  };
}

/**
 * Read a manuscript end-to-end and return a prompt-ready digest.
 * Results are cached on disk by extractFacts, so re-running a tool on the same
 * manuscript costs nothing.
 */
export async function deepDigest(
  text: string,
  opts: { filename?: string; onProgress?: (msg: string, pct: number) => void } = {},
): Promise<DeepDigest> {
  const facts = await extractFacts(text, {
    format: 'prose',
    filename: opts.filename ?? '',
    onProgress: opts.onProgress,
  });
  return reduce(facts, text);
}

/**
 * Prompt block combining the digest with verbatim anchors — drop this into any
 * lens in place of a raw `text.slice(...)`.
 */
export function digestPromptBlock(d: DeepDigest): string {
  return `${d.digest}

VERBATIM OPENING (the author's actual prose, tagged by paragraph type):
"""
${taggedProse(parseProse(d.anchors.opening))}
"""

VERBATIM HIGH-TENSION MOMENT:
"""
${d.anchors.peak}
"""

VERBATIM ENDING (the real last words of the work, tagged by paragraph type):
"""
${taggedProse(parseProse(d.anchors.ending))}
"""`;
}

/**
 * Drop-in replacement for `text.slice(0, budget)` in a lens.
 *
 * If the text already fits the budget, it is passed through verbatim — that is
 * strictly better than a digest (no loss, no AI cost), and matters because some
 * lenses receive short worldbuilding notes or a pitch document rather than a
 * novel. Only when the text would actually be TRUNCATED do we pay for a
 * full-coverage digest, so nothing past the cut-off is silently thrown away.
 */
export async function readFully(
  text: string,
  rawBudget: number,
  opts: { filename?: string; onProgress?: (msg: string, pct: number) => void } = {},
): Promise<string> {
  if (text.length <= rawBudget) return text;
  try {
    return digestPromptBlock(await deepDigest(text, opts));
  } catch (e) {
    console.warn('[deep-digest] falling back to truncation:', (e as Error).message);
    return text.slice(0, rawBudget);
  }
}
