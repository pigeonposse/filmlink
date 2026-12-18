/**
 * pdf.ts — what is on each page of a PDF and where. The panel shows the original pages themselves; this finds
 * the paragraphs (or screenplay elements) on them and the rectangle each one occupies, so it can be clicked.
 * Slanted watermarks, running headers and page numbers are not blocks.
 */
import { splitSentences } from '@/lib/utils/sentence-catalog';
export type Rect = [x: number, y: number, w: number, h: number];
/** A clickable unit: a sentence of prose, or a title or screenplay element as a whole. */
export interface PdfBlock { page: number; kind: 'heading' | 'text' | 'dialogue'; text: string; rect: Rect; /** its other lines, on this page or the following ones */ more?: { page: number; rect: Rect }[]; /** the paragraph a sentence belongs to */ para: number }
export interface PdfReading { pages: { width: number; height: number }[]; blocks: PdfBlock[]; text: string; script: boolean }

interface Line { text: string; x0: number; x1: number; top: number; bottom: number; base: number; size: number; /** left and right edge of every character of `text` */ edges: [number, number][] }
/** A character of a paragraph and the line it is written on (none for the spaces that join lines). */
interface Char { c: string; edge?: [number, number]; line?: Line; page: number }
interface Paragraph { kind: PdfBlock['kind']; lines: { line: Line; page: number }[]; chars: Char[]; text: string }

/** Relative widths of the letters of a book face: enough to place a sentence inside its line. */
const NARROW = /[ijl.,;:'’!|ìíîï]/, SLIM = /[ftrI()\[\]\- "“”¡«»]/, WIDE = /[mwMW—…@%]/, CAPITAL = /\p{Lu}/u;
const widthOf = (c: string) => (c === ' ' ? 0.25 : NARROW.test(c) ? 0.28 : SLIM.test(c) ? 0.34 : WIDE.test(c) ? 0.82 : CAPITAL.test(c) ? 0.66 : 0.47);
interface Item { str: string; transform: number[]; width: number; height: number }

// scene headings are written in capitals: «interior» in a sentence is not one
const SCENE = /^(?:\d+[A-Z]?[.)]?\s*)?(?:INT|EXT|INT\.?\/EXT|I\/E|INTERIOR|EXTERIOR)\b[.\s]/;
const CHAPTER = /^(?:cap[ií]tulo|chapter|(?:primera|segunda|tercera|cuarta|quinta) parte|parte\b|part\b|libro\b|book\b|pr[oó]logo|prologue|ep[ií]logo|epilogue|introducci[oó]n|prefacio)\b.{0,70}$/i;
const NUMBERING = /^[-–—\s]*(?:p(?:á|a)g(?:ina|e)?\.?\s*)?\d{1,4}(?:\s*(?:of|de|\/)\s*\d{1,4})?[-–—.\s]*$/i;
const END = /[.!?…:»”")\]]$/;
const CUE = /^[\p{Lu}][\p{Lu}\p{N} .'’\-/]{1,38}(?:\s*\([^)]{0,30}\))?$/u;
const DASH = /^[—–―-]\s?\S/;

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
/** The most frequent value, to the point. */
function mode(v: number[]) { const n = new Map<number, number>(); let best = 0, top = 0; for (const x of v) { const k = Math.round(x); const c = (n.get(k) ?? 0) + 1; n.set(k, c); if (c > top) { top = c; best = k; } } return best; }

async function linesOf(page: { getViewport(o: { scale: number }): { width: number; height: number; convertToViewportPoint(x: number, y: number): number[] }; getTextContent(): Promise<{ items: unknown[] }> }) {
  const view = page.getViewport({ scale: 1 });
  const items: { str: string; x: number; y: number; w: number; size: number }[] = [];
  for (const raw of (await page.getTextContent()).items) {
    const i = raw as Item;
    if (typeof i.str !== 'string' || !i.str.trim()) continue;
    const [a, b, c, d, x, y] = i.transform;
    if (Math.abs(b) > Math.abs(a) * 0.12) continue;                      // slanted: a watermark
    const [vx, vy] = view.convertToViewportPoint(x, y);
    items.push({ str: i.str, x: vx, y: vy, w: i.width, size: Math.hypot(c, d) || i.height || 10 });
  }
  items.sort((p, q) => p.y - q.y || p.x - q.x);
  const rows: (typeof items)[] = [];
  for (const it of items) {
    const row = rows.at(-1);
    if (row && Math.abs(it.y - row[0].y) <= Math.max(2, Math.min(it.size, row[0].size) * 0.45)) row.push(it);
    else rows.push([it]);
  }
  const lines: Line[] = rows.map((row) => {
    row.sort((p, q) => p.x - q.x);
    let text = '', right: number | null = null;
    const edges: [number, number][] = [];
    const put = (c: string, from: number, to: number) => {
      if (/\s/.test(c)) { if (!text || text.endsWith(' ')) return; c = ' '; }
      text += c; edges.push([from, to]);
    };
    for (const t of row) {
      if (right !== null && t.x - right > t.size * 0.12) put(' ', right, t.x);
      const chars = Array.from(t.str.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')), total = chars.reduce((n, c) => n + widthOf(c), 0) || 1;
      let x = t.x;
      for (const c of chars) { const w = (widthOf(c) / total) * t.w; for (let i = 0; i < c.length; i++) put(c[i], x, x + w); x += w; }
      right = t.x + t.w;
    }
    if (text.endsWith(' ')) { text = text.slice(0, -1); edges.pop(); }
    const size = Math.max(...row.map((t) => t.size)), base = row[0].y;
    return { text, x0: row[0].x, x1: Math.max(...row.map((t) => t.x + t.w)), top: base - size * 0.92, bottom: base + size * 0.3, base, size, edges };
  }).filter((l) => l.text);
  return { width: view.width, height: view.height, lines };
}

/** Lines repeated at the top or bottom of the pages, and page numbers, are not part of the work. */
function furniture(pages: { height: number; lines: Line[] }[]) {
  const shape = (s: string) => s.replace(/\d+/g, '#').toLowerCase();
  const edges = pages.map((p) => p.lines.filter((l) => l.top < p.height * 0.09 || l.bottom > p.height * 0.91));
  const seen = new Map<string, number>();
  for (const list of edges) for (const k of new Set(list.map((l) => shape(l.text)))) seen.set(k, (seen.get(k) ?? 0) + 1);
  const often = Math.max(3, Math.ceil(pages.length * 0.4));
  return new Set(edges.flatMap((list) => list.filter((l) => NUMBERING.test(l.text) || (seen.get(shape(l.text)) ?? 0) >= Math.min(often, Math.max(2, pages.length)))));
}

export async function readPdfLayout(data: Uint8Array): Promise<PdfReading> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false } as Parameters<typeof pdfjs.getDocument>[0]).promise;
  const pages: { width: number; height: number; lines: Line[] }[] = [];
  for (let n = 1; n <= doc.numPages; n++) pages.push(await linesOf((await doc.getPage(n)) as unknown as Parameters<typeof linesOf>[0]));

  const skip = furniture(pages);
  const all = pages.flatMap((p) => p.lines.filter((l) => !skip.has(l)));
  const long = all.filter((l) => l.text.length > 40);
  const body = median((long.length ? long : all).map((l) => l.size)) || 11;
  const margin = mode((long.length ? long : all).map((l) => l.x0));
  const rightEdge = [...all.map((l) => l.x1)].sort((a, b) => a - b)[Math.floor(all.length * 0.95)] ?? 0;
  const pitches: number[] = [];
  for (const p of pages) for (let i = 1; i < p.lines.length; i++) { const d = p.lines[i].base - p.lines[i - 1].base; if (d > body * 0.6 && d < body * 4) pitches.push(d); }
  // the normal line step is among the small ones: scripts and dialogue are full of double steps
  const pitch = [...pitches].sort((a, b) => a - b)[Math.floor(pitches.length * 0.25)] || body * 1.4;

  const isCue = (l: Line) => l.x0 > margin + body * 4 && CUE.test(l.text) && /\p{Lu}{2}/u.test(l.text) && l.text.replace(/\([^)]*\)/g, '').trim().split(/\s+/).length <= 5 && !/[.!?…]$/.test(l.text.replace(/\([^)]*\)$/, '').trim());
  const script = all.some((l) => SCENE.test(l.text)) && all.filter(isCue).length >= 3;

  const paragraphs: Paragraph[] = [];
  /** how the last block of the text ends, to know whether the next page goes on with it */
  let tail: Line | null = null;
  const indents = all.filter((l) => l.x0 > margin + body * 1.2 && l.x0 < margin + body * 6).length > all.length * 0.03;
  const sentence = /[.!?…:]["»”’)\]]*$/;
  /** Lines joined as they read: a word cut with a hyphen is one word again. */
  const append = (chars: Char[], next: Char[]) => {
    if (chars.length && next.length) {
      if (chars.at(-1)!.c === '-' && /\p{L}/u.test(chars.at(-2)?.c ?? '') && /\p{Ll}/u.test(next[0].c)) chars.pop();
      else chars.push({ c: ' ', page: next[0].page });
    }
    chars.push(...next);
  };
  pages.forEach((page, index) => {
    const lines = page.lines.filter((l) => !skip.has(l));
    let group: Line[] = [], kind: PdfBlock['kind'] = 'text';
    const close = () => {
      if (!group.length) return;
      const chars: Char[] = [];
      for (const line of group) {
        const next = Array.from({ length: line.text.length }, (_, k) => ({ c: line.text[k], edge: line.edges[k], line, page: index + 1 }));
        append(chars, next);
      }
      const text = kind === 'dialogue'
        ? group.reduce<string[]>((out, l, i) => {            // name, parentheticals and speech on their own lines
            const own = i <= 1 || l.text.startsWith('(') || /\)\.?$/.test(group[i - 1].text);
            if (own) out.push(l.text); else out[out.length - 1] += ` ${l.text}`;
            return out;
          }, []).join('\n')
        : chars.map((c) => c.c).join('');
      const written = group.map((line) => ({ line, page: index + 1 }));
      // a paragraph cut by the end of a page is one paragraph: it goes on if the new page does not open a new one
      const before = paragraphs.at(-1), first = group[0];
      const goesOn = !script && first === lines[0] && kind === 'text' && before?.kind === 'text' && !!tail && before.lines.at(-1)!.page === index
        && Math.abs(first.size - tail.size) < body * 0.12 && first.x0 <= margin + body * 0.8 && !DASH.test(first.text)
        && (/^\p{Ll}/u.test(first.text) || !sentence.test(tail.text) || (indents && tail.x1 >= rightEdge - body * 2.5));
      if (goesOn && before) { append(before.chars, chars); before.lines.push(...written); before.text = before.chars.map((c) => c.c).join(''); }
      else paragraphs.push({ kind, lines: written, chars, text });
      tail = group.at(-1)!;
      group = []; kind = 'text';
    };
    for (const line of lines) {
      const prev = group.at(-1);
      const step = prev ? line.base - prev.base : 0;
      const spaced = !!prev && step > pitch * 1.45;
      const centred = Math.abs((line.x0 + line.x1) / 2 - page.width / 2) < body * 1.6 && line.x0 > margin + body * 2.5 && line.x1 < rightEdge - body * 2.5;
      const big = line.size > body * 1.18 && line.text.split(/\s+/).length <= 14;
      const title = script ? SCENE.test(line.text) : big || (CHAPTER.test(line.text) && (!prev || spaced || centred));
      if (title) {
        // a title written on several lines of the same size is one block
        if (!(prev && kind === 'heading' && !spaced && Math.abs(prev.size - line.size) < 1)) close();
        kind = 'heading'; group.push(line); if (script) close(); continue;
      }
      if (script) {
        if (isCue(line) && !(kind === 'dialogue' && prev && /^\(/.test(prev.text) && !/\)\.?$/.test(prev.text))) { close(); kind = 'dialogue'; group.push(line); continue; }
        if (kind === 'dialogue') { if (!spaced && line.x0 > margin + body) { group.push(line); continue; } close(); }
        if (prev && (spaced || Math.abs(line.x0 - prev.x0) > body * 3)) close();
        group.push(line); continue;
      }
      if (prev) {
        const finished = END.test(prev.text);
        // a sentence that goes on in lower case, with the normal line step, is the same paragraph
        const carries = !finished && !spaced && kind !== 'heading' && Math.abs(line.size - prev.size) <= body * 0.12 && /^\p{Ll}/u.test(line.text);
        const starts = !carries && (kind === 'heading' || spaced || Math.abs(line.size - prev.size) > body * 0.12
          || line.x0 > margin + body * 1.2 && !(centred && Math.abs(line.x0 - prev.x0) < body)   // first-line indent
          || (finished && prev.x1 < rightEdge - body * 2.5)                                       // the previous line stopped short
          || (finished && DASH.test(line.text)) || (centred && prev.x1 - prev.x0 > (rightEdge - margin) * 0.9));
        if (starts) close();
      }
      group.push(line);
    }
    close();
  });

  // ── the clickable units: sentences of prose; titles and screenplay elements whole ──
  const blocks: PdfBlock[] = [];
  const rectOf = (page: number, x0: number, x1: number, top: number, bottom: number, pad: number) => {
    const size = pages[page - 1];
    return { page, rect: [(x0 - pad) / size.width, top / size.height, (x1 - x0 + pad * 2) / size.width, (bottom - top) / size.height] as Rect };
  };
  paragraphs.forEach((p, para) => {
    if (script || p.kind !== 'text') {
      const parts = [...new Set(p.lines.map((l) => l.page))].map((page) => {
        const on = p.lines.filter((l) => l.page === page).map((l) => l.line);
        return rectOf(page, Math.min(...on.map((l) => l.x0)), Math.max(...on.map((l) => l.x1)), on[0].top, on.at(-1)!.bottom, body * 0.3);
      });
      blocks.push({ page: parts[0].page, kind: p.kind, text: p.text, rect: parts[0].rect, more: parts.length > 1 ? parts.slice(1) : undefined, para });
      return;
    }
    for (const s of splitSentences(p.text)) {
      const lines = new Map<Line, { page: number; x0: number; x1: number }>();
      for (const ch of p.chars.slice(s.start, s.end)) {
        if (!ch.line || !ch.edge || ch.c === ' ') continue;
        const at = lines.get(ch.line);
        if (at) { at.x0 = Math.min(at.x0, ch.edge[0]); at.x1 = Math.max(at.x1, ch.edge[1]); }
        else lines.set(ch.line, { page: ch.page, x0: ch.edge[0], x1: ch.edge[1] });
      }
      const parts = [...lines].map(([line, at]) => rectOf(at.page, at.x0, at.x1, line.top, line.bottom, body * 0.1));
      if (parts.length) blocks.push({ page: parts[0].page, kind: 'text', text: s.text, rect: parts[0].rect, more: parts.length > 1 ? parts.slice(1) : undefined, para });
    }
  });
  const text = pages.map((_, i) => paragraphs.filter((p) => p.lines[0].page === i + 1).map((p) => p.text).join('\n\n')).join('\n\f\n');
  return { pages: pages.map(({ width, height }) => ({ width, height })), blocks, text, script };
}
