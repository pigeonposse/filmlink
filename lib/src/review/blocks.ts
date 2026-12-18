/**
 * blocks.ts — the document cut into clickable blocks: paragraphs of prose, or the elements of a screenplay.
 */
import { splitSentences, catalogText } from '@/lib/utils/sentence-catalog';

export type BlockKind = 'heading' | 'text' | 'dialogue';
export interface Block { id: number; kind: BlockKind; text: string; page: number; /** first line in the source text (0-based) */ line: number; /** where it sits on its PDF page, as fractions: left, top, width, height */ rect?: [number, number, number, number]; /** its other lines, on this page or the following ones */ more?: { page: number; rect: [number, number, number, number] }[]; /** the paragraph a sentence belongs to */ para?: number }

const SCENE = /^\s*(?:\d+[A-Z]?[.)]?\s+)?(?:INT|EXT|INT\.?\/EXT|I\/E)[.\s]/i;
const CHAPTER = /^\s*(?:cap[ií]tulo|chapter|parte|part|pr[oó]logo|prologue|ep[ií]logo|epilogue)\b.{0,60}$/i;
const CUE = /^\s*[\p{Lu}][\p{Lu}\p{N} .'’\-/]{1,38}(?:\s*\([^)]{0,30}\))?\s*$/u;
const MAX_BLOCK = 900;

/** A script keeps its columns whatever tool it is brought to: it has scene headings and several character cues. */
export function looksLikeScript(text: string): boolean {
  const lines = text.split('\n').map((l) => l.trim());
  const cues = lines.filter((l, i) => CUE.test(l) && !SCENE.test(l) && !CHAPTER.test(l) && !lines[i - 1] && !!lines[i + 1] && !/[!?¡¿…]/.test(l)).length;
  return lines.some((l) => SCENE.test(l)) && cues >= 3;
}

export function toBlocks(text: string, script: boolean): Block[] {
  const lines = text.replace(/\r/g, '').split('\n');
  const pages = text.includes('\f');
  const out: Block[] = [];
  // many files carry one whole paragraph per line: then every line is a block of its own
  const written = lines.map((l) => l.trim()).filter(Boolean);
  const perLine = !script && written.length > 1 && written.reduce((n, l) => n + l.length, 0) / written.length > 110;
  let buffer: string[] = [], start = 0, kind: BlockKind = 'text', words = 0, lineNo = 0, sheet = 1;
  const pageNow = () => (pages ? sheet : script ? Math.floor(lineNo / 55) + 1 : Math.floor(words / 250) + 1);
  const flush = () => {
    const body = buffer.join(kind === 'dialogue' ? '\n' : ' ').replace(/[ \t]+/g, ' ').trim();
    if (body) { out.push({ id: out.length, kind, text: body, page: pageNow(), line: start }); words += body.split(/\s+/).length; }
    buffer = []; kind = 'text';
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], line = raw.replace(/\f/g, '').trim();
    lineNo = i;
    if (raw.includes('\f')) { flush(); sheet++; }
    if (!line) { flush(); continue; }
    if ((script && SCENE.test(line)) || (!script && CHAPTER.test(line))) { flush(); start = i; kind = 'heading'; buffer.push(line); flush(); continue; }
    // un personaje abre su bloque tras una línea en blanco; en mayúsculas dentro del parlamento es grito, no personaje
    if (script && CUE.test(line) && (lines[i + 1] ?? '').trim() && (kind !== 'dialogue' || !(lines[i - 1] ?? '').trim()) && !/[!?¡¿…]/.test(line)) { flush(); start = i; kind = 'dialogue'; buffer.push(line); continue; }
    if (!buffer.length) start = i;
    buffer.push(line);
    if (perLine) { flush(); continue; }
    // extracted PDFs often have no blank lines: a long run is cut at the end of a sentence
    const size = buffer.reduce((n, l) => n + l.length, 0);
    if (kind !== 'dialogue' && size > MAX_BLOCK * 0.6 && /[.!?…”"»]$/.test(line)) flush();
    else if (size > MAX_BLOCK * 1.6) flush();
  }
  flush();
  return out;
}

/** Prose is chosen sentence by sentence: each paragraph becomes its sentences. */
export function bySentence(blocks: Block[]): Block[] {
  const out: Block[] = [];
  blocks.forEach((b, para) => {
    const parts = b.kind === 'text' ? splitSentences(b.text) : [{ text: b.text }];
    for (const s of parts) out.push({ ...b, id: out.length, text: s.text, para });
  });
  return out;
}

/** The blocks that make one paragraph, in order. */
export function paragraphs(blocks: Block[]): Block[][] {
  const out: Block[][] = [];
  for (const b of blocks) {
    const last = out.at(-1);
    if (last && b.para !== undefined && last[0].para === b.para) last.push(b);
    else out.push([b]);
  }
  return out;
}

/**
 * A node of the structure: front matter, a part, a chapter or scene. `head` are its title blocks,
 * `blocks` the text that hangs directly from it, `children` the chapters of a part.
 */
export interface Section { kind: 'front' | 'part' | 'chapter' | 'page'; title: string; head: number[]; blocks: number[]; children: Section[] }

const PART = /^\s*(?:(?:primera|segunda|tercera|cuarta|quinta|sexta|first|second|third|fourth|fifth|[ivx]+|\d+)\.?[ªº]?\s+)?(?:parte|part|libro|book|acto|act)\b/i;
const STORY = /^\s*(?:(?:\d+[A-Z]?[.)]?\s*)?(?:INT|EXT|I\/E)\b[.\s]|cap[ií]tulo\b|chapter\b|pr[oó]logo\b|prologue\b)/i;
const AFTER = /^\s*(?:agradecimientos|acknowledg\w*|sobre (?:el|la) autor\w*|about the author|glosario|glossary|ap[eé]ndice|appendix|bibliograf\w+|notas|notes)\b/i;
const words = (list: Block[]) => list.reduce((n, b) => n + b.text.split(/\s+/).length, 0);

/** What a page before the story is: cover, dedication, quotation, credits, contents or an introductory text. */
function frontLabel(list: Block[], first: boolean, es: boolean): string {
  const text = list.map((b) => b.text).join('\n'), n = words(list), last = list.at(-1)!.text.trim();
  const kinds = new Set(catalogText(text).spans.map((x) => x.category));
  if (/©|copyright|isbn|todos los derechos|all rights reserved|dep[oó]sito legal/i.test(text)) return es ? 'Créditos' : 'Credits';
  if (/^\s*(?:[ií]ndice|contenido|contents|table of contents)\b/i.test(text)) return es ? 'Índice' : 'Contents';
  if (n < 60 && (kinds.has('dedication') || /^\s*(?:a |para |dedicad[oa] |en memoria|for |to )/i.test(text))) return es ? 'Dedicatoria' : 'Dedication';
  // a quotation: short, and signed on its own line (a name in capitals, or after a dash)
  if (n < 120 && list.length > 1 && last.split(/\s+/).length <= 5 && (last === last.toUpperCase() || /^[—–-]/.test(last))) return es ? 'Cita' : 'Epigraph';
  if (n < 120 && /^\s*[«“"]/.test(text)) return es ? 'Cita' : 'Epigraph';
  if (first && n < 60) return es ? 'Portada' : 'Cover';
  const titled = list.find((b) => b.kind === 'heading');
  return titled && !first ? titled.text : es ? 'Texto introductorio' : 'Introductory text';
}

/** Front matter, then parts with their chapters (or chapters, or scenes); a work without titles, by pages. */
export function structure(blocks: Block[], lang: 'es' | 'en'): Section[] {
  const es = lang === 'es', out: Section[] = [];
  const node = (kind: Section['kind'], title: string): Section => ({ kind, title, head: [], blocks: [], children: [] });
  if (!blocks.some((b) => b.kind === 'heading')) {
    for (const b of blocks) {
      const title = `${es ? 'Página' : 'Page'} ${b.page}`;
      if (out.at(-1)?.title !== title) out.push(node('page', title));
      out.at(-1)!.blocks.push(b.id);
    }
    return out;
  }
  // the story starts at the first title that names a part, chapter or scene, or that is past a first page with little text
  const slight = words(blocks.filter((b) => b.page === blocks[0].page)) < 60;
  let start = blocks.findIndex((b) => b.kind === 'heading' && (PART.test(b.text) || STORY.test(b.text) || b.page > blocks[0].page || !slight));
  if (start < 0) start = blocks.length;
  const front = blocks.slice(0, start);
  for (const page of [...new Set(front.map((b) => b.page))]) {
    const list = front.filter((b) => b.page === page), title = frontLabel(list, page === blocks[0].page, es);
    const last = out.at(-1);
    if (last && last.title === title) last.blocks.push(...list.map((b) => b.id));
    else out.push({ ...node('front', title), blocks: list.map((b) => b.id) });
  }
  let part: Section | null = null, chapter: Section | null = null;
  for (let i = start; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.kind === 'heading') {
      if (AFTER.test(b.text)) { part = null; chapter = { ...node('front', b.text), head: [b.id] }; out.push(chapter); continue; }
      if (PART.test(b.text)) { part = { ...node('part', b.text), head: [b.id] }; chapter = null; out.push(part); continue; }
      // a title written in two blocks, with nothing between them, is one title
      if (chapter && !chapter.blocks.length && blocks[i - 1]?.page === b.page) { chapter.title += ` ${b.text}`; chapter.head.push(b.id); continue; }
      chapter = { ...node('chapter', b.text), head: [b.id] };
      (part ? part.children : out).push(chapter);
      continue;
    }
    const into: Section = chapter ?? part ?? (out.at(-1) ?? (out.push(node('front', es ? 'Inicio' : 'Beginning')), out.at(-1)!));
    into.blocks.push(b.id);
  }
  return out;
}

/** Commented text is marked like with a highlighter: half-strength colour multiplied over the words. */
export const MARK = { backgroundColor: 'rgba(250, 204, 21, 0.5)', mixBlendMode: 'multiply' } as const;
export const MARK_SELECTED = { backgroundColor: 'rgba(245, 158, 11, 0.55)', mixBlendMode: 'multiply' } as const;
