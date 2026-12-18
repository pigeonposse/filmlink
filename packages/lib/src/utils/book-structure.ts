/**
 * book-structure.ts — turn a raw manuscript into a STRUCTURED book.
 *
 * Shared by the Ebook/KDP Formatter, the Audiobook Creator and the free
 * document x-ray. All three need the same thing: title, author, language, and
 * the ordered chapters — with front matter (dedication, epigraph, index)
 * correctly identified so it is never narrated or mis-typeset.
 *
 * THE KEY IDEA — read the book's own index.
 * Real books rarely name chapters "Chapter 1". They use titles like "Brujas" or
 * "Adiós, duquesa", which no generic regex can guess. But those books almost
 * always carry a TABLE OF CONTENTS that lists every chapter title in order.
 * So: parse the index → that IS the ground-truth chapter list → find each title
 * in the body → split exactly on it. The index becomes the structural key
 * instead of noise that gets read aloud.
 *
 * Detection ladder (first that works wins):
 *   1. TOC-driven  — the book's own index gives canonical titles.
 *   2. Heading-driven — classic "Chapter N / Capítulo N / Prologue" lines.
 *   3. Even split — last resort for a headingless block of prose.
 */

import { callClaudeJSON } from '@/lib/services/ai-client';
import { detectLanguage } from '@/lib/utils/detect-language';

export interface BookChapter {
  index: number;
  title: string;
  body: string;
  kind: 'front' | 'chapter' | 'back';
  /** False for dedication / epigraph / index: never narrated, never a chapter. */
  narrate: boolean;
}

export interface StructuredBook {
  title: string;
  author: string;
  language: string;
  chapters: BookChapter[];
  /** How the split was obtained — surfaced in the x-ray so the user can trust it. */
  method: 'toc' | 'headings' | 'even';
  /** Non-story blocks that were identified and excluded from narration. */
  frontMatter: string[];
}

// ── Patterns ──────────────────────────────────────────────────────────────────

const TOC_HEADER_RE = /^\s*(índice|indice|contents|table of contents|sumario|tabla de contenidos|contenido)\s*$/i;
/** A TOC entry: "Brujas — 09", "Brujas .... 9", "Brujas 9". */
const TOC_ENTRY_RE  = /^\s*(.{2,60}?)\s*(?:[—–\-]{1,2}|[.·…]{2,})?\s*(\d{1,4})\s*$/;
/** Part/section divider: "· primera parte ·", "PART TWO". */
const PART_RE       = /^\s*[·•*\-—]*\s*(primera|segunda|tercera|cuarta|quinta|part[e]?\s*(one|two|three|i{1,3}v?|\d+)|libro\s+\w+)\s*(parte)?\s*[·•*\-—]*\s*$/i;

const CLASSIC_HEADING_RE = new RegExp(
  '^\\s*(chapter|cap[ií]tulo|part|parte|prologue|pr[oó]logo|epilogue|ep[ií]logo|' +
  'introduction|introducci[oó]n|foreword|preface|prefacio|afterword|' +
  'acknowledgements|agradecimientos|dedication|dedicatoria)\\b.*$', 'i');
const NUMBERED_RE = /^\s*(\d{1,3}|[ivxlcdm]{1,7})\s*[.\-–—:)]?\s*$/i;

const FRONT_RE = /pr[oó]logo|prologue|introduc|foreword|preface|prefacio|dedicat|dedication|agradecim|acknowledg/i;
const BACK_RE  = /ep[ií]logo|epilogue|afterword|about the author|sobre el autor|nota del autor/i;

function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

// ── 1. TOC-driven split ───────────────────────────────────────────────────────

interface TocResult { titles: string[]; tocEndLine: number }

/** Find the index block and pull the canonical chapter titles out of it. */
function parseToc(lines: string[]): TocResult | null {
  const headerIdx = lines.findIndex(l => TOC_HEADER_RE.test(l.trim()));
  if (headerIdx === -1) return null;

  const titles: string[] = [];
  let i = headerIdx + 1;
  let misses = 0;
  let lastHit = headerIdx;
  // Walk forward collecting "title — page" entries; tolerate part dividers and
  // blank lines, stop after a run of non-entries (we've left the index).
  while (i < lines.length && misses < 6) {
    const raw = lines[i].trim();
    if (!raw)            { i++; continue; }
    if (PART_RE.test(raw)) { i++; lastHit = i; continue; }
    const m = raw.match(TOC_ENTRY_RE);
    if (m && m[1] && !/^\d+$/.test(m[1].trim())) {
      titles.push(m[1].trim().replace(/[.·…\-—–\s]+$/, ''));
      misses = 0; lastHit = i;
    } else {
      misses++;
    }
    i++;
  }
  return titles.length >= 3 ? { titles, tocEndLine: lastHit } : null;
}

/** Split the body using the TOC's canonical titles as anchors. */
function splitByToc(lines: string[], toc: TocResult): BookChapter[] | null {
  const wanted = toc.titles.map(t => ({ raw: t, key: norm(t) }));
  // Locate each title as its own (short) line AFTER the index block.
  const anchors: { line: number; title: string }[] = [];
  let searchFrom = toc.tocEndLine + 1;
  for (const w of wanted) {
    let found = -1;
    // Pass 1 — exact (accent/case-insensitive) match on a short standalone line.
    for (let i = searchFrom; i < lines.length; i++) {
      const l = lines[i].trim();
      if (!l || l.length > 70) continue;
      if (norm(l) === w.key) { found = i; break; }
    }
    // Pass 2 — fuzzy: the heading may carry extra ornament ("· Brujas ·") or a
    // slightly different wording than the index entry.
    if (found === -1) {
      for (let i = searchFrom; i < lines.length; i++) {
        const l = lines[i].trim();
        if (!l || l.length > 70) continue;
        const k = norm(l);
        if (!k) continue;
        const ratio = Math.min(k.length, w.key.length) / Math.max(k.length, w.key.length);
        if (ratio >= 0.7 && (k.includes(w.key) || w.key.includes(k))) { found = i; break; }
      }
    }
    if (found >= 0) { anchors.push({ line: found, title: w.raw }); searchFrom = found + 1; }
  }
  // Need most of the index to actually appear in the body for this to be safe.
  if (anchors.length < Math.max(3, Math.ceil(wanted.length * 0.6))) return null;

  const chapters: BookChapter[] = [];
  anchors.forEach((a, i) => {
    const to = i + 1 < anchors.length ? anchors[i + 1].line : lines.length;
    const body = lines.slice(a.line + 1, to).join('\n').trim();
    if (!body) return;
    const kind = FRONT_RE.test(a.title) ? 'front' : BACK_RE.test(a.title) ? 'back' : 'chapter';
    chapters.push({ index: chapters.length, title: a.title, body, kind, narrate: true });
  });
  return chapters.length >= 3 ? chapters : null;
}

// ── 2. Classic heading split ──────────────────────────────────────────────────

function splitByHeadings(lines: string[]): BookChapter[] | null {
  const marks: { line: number; title: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    if (!l || l.length > 60) continue;
    if (CLASSIC_HEADING_RE.test(l) || NUMBERED_RE.test(l)) marks.push({ line: i, title: l });
  }
  if (marks.length < 2) return null;
  const chapters: BookChapter[] = [];
  marks.forEach((mk, i) => {
    const to = i + 1 < marks.length ? marks[i + 1].line : lines.length;
    const body = lines.slice(mk.line + 1, to).join('\n').trim();
    if (!body) return;
    const kind = FRONT_RE.test(mk.title) ? 'front' : BACK_RE.test(mk.title) ? 'back' : 'chapter';
    chapters.push({ index: chapters.length, title: mk.title, body, kind, narrate: true });
  });
  return chapters.length >= 2 ? chapters : null;
}

// ── 3. Even split (last resort) ───────────────────────────────────────────────

function splitEvenly(text: string, targetWords = 3500): BookChapter[] {
  const words = text.split(/\s+/).filter(Boolean);
  const n = Math.max(1, Math.ceil(words.length / targetWords));
  const per = Math.ceil(words.length / n);
  const out: BookChapter[] = [];
  for (let i = 0; i < n; i++) {
    const body = words.slice(i * per, (i + 1) * per).join(' ');
    if (body) out.push({ index: i, title: `Section ${i + 1}`, body, kind: 'chapter', narrate: true });
  }
  return out;
}

// ── Front matter ──────────────────────────────────────────────────────────────

/**
 * Everything before the first real chapter (dedication, epigraph, the index
 * itself) is front matter: kept for the ebook, NEVER narrated.
 */
function extractFrontMatter(lines: string[], firstChapterLine: number, toc: TocResult | null): { blocks: BookChapter[]; labels: string[] } {
  const blocks: BookChapter[] = [];
  const labels: string[] = [];
  const head = lines.slice(0, Math.max(0, firstChapterLine)).join('\n').trim();
  if (!head) return { blocks, labels };

  if (toc) labels.push('Index (table of contents)');
  // The prose before the index = dedication / epigraph.
  const beforeToc = toc
    ? lines.slice(0, lines.findIndex(l => TOC_HEADER_RE.test(l.trim()))).join('\n').trim()
    : head;
  if (beforeToc) {
    const w = (beforeToc.match(/\S+/g) ?? []).length;
    labels.push(w < 120 ? 'Dedication / epigraph' : 'Opening front matter');
    blocks.push({ index: 0, title: 'Front matter', body: beforeToc, kind: 'front', narrate: false });
  }
  return { blocks, labels };
}

// ── Metadata ──────────────────────────────────────────────────────────────────

async function detectMeta(text: string): Promise<{ title: string; author: string }> {
  try {
    const r = await callClaudeJSON<{ title: string; author: string }>({
      label: 'book-structure/meta',
      max_tokens: 400,
      prompt: `From the opening of this manuscript, identify its TITLE and AUTHOR if present.
If a value is not clearly stated, return an empty string. Do not invent.

OPENING:
"""
${text.slice(0, 3000)}
"""

Return ONLY valid JSON: { "title": "", "author": "" }`,
    });
    return { title: (r.title ?? '').trim(), author: (r.author ?? '').trim() };
  } catch {
    return { title: '', author: '' };
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Structure a manuscript WITHOUT any AI call (used by the free x-ray). */
export function structureBookOffline(text: string): Omit<StructuredBook, 'title' | 'author'> {
  const lines = text.replace(/\r/g, '').split('\n');
  const toc = parseToc(lines);

  let chapters: BookChapter[] | null = null;
  let method: StructuredBook['method'] = 'even';
  if (toc) { chapters = splitByToc(lines, toc); if (chapters) method = 'toc'; }
  if (!chapters) { chapters = splitByHeadings(lines); if (chapters) method = 'headings'; }
  if (!chapters) { chapters = splitEvenly(text); method = 'even'; }

  // Front matter = everything before the first narrated chapter.
  let firstLine = 0;
  if (method !== 'even') {
    const firstTitle = norm(chapters[0].title);
    firstLine = Math.max(0, lines.findIndex(l => norm(l.trim()) === firstTitle));
  }
  const { blocks, labels } = extractFrontMatter(lines, firstLine, toc);

  const all = [...blocks, ...chapters].map((c, i) => ({ ...c, index: i }));
  return { chapters: all, language: detectLanguage(text), method, frontMatter: labels };
}

/** Full structuring (adds title/author via one small AI call). */
export async function structureBook(text: string, filename = ''): Promise<StructuredBook> {
  const offline = structureBookOffline(text);
  const meta = await detectMeta(text);
  const title = meta.title || filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Untitled';
  return { ...offline, title, author: meta.author };
}
