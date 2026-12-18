/**
 * format.ts — document format detection for the shared extraction core.
 *
 * Three input families drive how a document is read into facts:
 *   • prose  → novels, articles, short stories (chunk by words/paragraphs)
 *   • script → screenplays / stage plays (sluglines, character cues)
 *   • verse  → poetry collections (stanzas, short lines)
 *
 * detectFormat is a cheap, deterministic heuristic — NO AI. Callers may always
 * override it (e.g. a "poem analysis" tool forces 'verse').
 */

export type DocumentFormat = 'prose' | 'script' | 'verse';

const SLUGLINE_RE = /^\s*(INT\.|EXT\.|INT\/EXT|EXT\/INT|ESC\.|ESCENA\b|SCENE\b)/im;
const CUE_RE      = /^\s*[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ .'-]{1,30}\s*$/; // ALLCAPS character cue line

/**
 * Classify a document into prose / script / verse using structural signals only.
 */
export function detectFormat(text: string): DocumentFormat {
  const sample = text.slice(0, 12000);
  const rawLines = sample.split('\n');
  const lines = rawLines.map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) return 'prose';

  // ── Script signals ──────────────────────────────────────────────────────────
  let sluglines = 0;
  let cues = 0;
  for (const l of lines) {
    if (SLUGLINE_RE.test(l)) sluglines++;
    else if (CUE_RE.test(l) && l.split(/\s+/).length <= 4) cues++;
  }
  // Several sluglines, or a screenplay-like density of ALLCAPS character cues.
  if (sluglines >= 3 || (sluglines >= 1 && cues >= 6) || cues / lines.length > 0.18) {
    return 'script';
  }

  // ── Verse signals ───────────────────────────────────────────────────────────
  // Verse tends to be many short lines with frequent stanza breaks and few
  // sentence-ending punctuation marks relative to line count.
  const shortLines = lines.filter(l => l.length <= 55).length;
  const avgLen     = lines.reduce((s, l) => s + l.length, 0) / lines.length;
  const blankRatio = (rawLines.length - lines.length) / rawLines.length; // stanza gaps
  const sentenceEnds = (sample.match(/[.!?]["'»)]?\s/g) ?? []).length;
  const endsPerLine  = sentenceEnds / lines.length;

  // A novel pulled out of a PDF is wrapped at a fixed width, so it has short lines too — but its sentences end in the MIDDLE of a line ("… la ciudad. Luego volvió …").
  // Verse ends its sentences where its lines end; a mark inside a line is rare there.
  const inLineEnds = lines.reduce((n, l) => n + (l.match(/[.!?…]["»”')]?\s+[\p{Lu}¿¡«“"]/gu) ?? []).length, 0) / lines.length;

  if (
    shortLines / lines.length > 0.7 &&
    avgLen < 50 &&
    endsPerLine < 0.5 &&
    blankRatio > 0.12 &&
    inLineEnds < 0.1
  ) {
    return 'verse';
  }

  return 'prose';
}
