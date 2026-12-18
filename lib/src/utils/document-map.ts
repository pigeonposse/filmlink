/**
 * document-map.ts — the document as a queryable structure, not a wall of text.
 *
 * WHAT THIS IS FOR
 * The parsers classify each line or paragraph. That classification was being
 * used for two thin things: to tag text for a prompt, and to print a coloured
 * PDF. Both waste it.
 *
 * The classification's real value is that it makes a document ADDRESSABLE. Once
 * every span knows its category and its position, you can ask questions no
 * amount of reading the raw text answers cheaply:
 *
 *   • where in the book is the dialogue concentrated?
 *   • which sections are pure description with no one speaking?
 *   • give me everything this character says, in order
 *   • which section has the highest density of action?
 *
 * Those are the questions an analysis actually needs, and every one of them is
 * currently answered by handing a model an excerpt and hoping. Answering them
 * by counting is cheaper, exact, and repeatable.
 *
 * Every span keeps its offset into the ORIGINAL text, so any finding can be
 * traced back to the exact words that produced it. A metric you cannot trace
 * is a number the author has to take on faith.
 */

import { parseScript, statsFor, type ElementType } from '@/lib/storyboard/script-parser';
import { isSlugline, splitScenes } from '@/lib/storyboard/scene-splitter';
import { parseProse, type ProseElementType } from './prose-parser';
import { structureBookOffline } from './book-structure';

export type Category = ElementType | ProseElementType;

export interface Span {
  category: Category;
  text: string;
  /** Character offset into the original document. */
  start: number;
  end: number;
  words: number;
  /** Which section (chapter or scene) this span belongs to. */
  section: number;
  /** For dialogue: who is speaking, when the format states it. */
  speaker?: string;
}

export interface SectionMap {
  index: number;
  label: string;
  start: number;
  end: number;
  words: number;
  /** Words per category inside this section. */
  byCategory: Partial<Record<Category, number>>;
  /** Share of the section that is dialogue, 0-100. */
  dialoguePercent: number;
  /** Share of the whole document this section represents, 0-100. */
  documentShare: number;
}

export interface DocumentMap {
  form: 'screenplay' | 'prose';
  totalWords: number;
  spans: Span[];
  sections: SectionMap[];
  /** Words per category across the whole document. */
  byCategory: Partial<Record<Category, number>>;
  /** Everyone who speaks, most words first. */
  speakers: { name: string; words: number; lines: number }[];
}

/**
 * Build the map.
 *
 * Sections come from the caller for prose (the book's own chapters, already
 * recovered from its index) and from sluglines for a screenplay. Re-deriving
 * chapters here would produce a second answer that disagrees with the first.
 */
export function buildDocumentMap(
  text: string,
  sectionsHint?: { label: string; start: number; end: number }[],
): DocumentMap {
  const isScreenplay = countSluglines(text) >= 2;
  return isScreenplay ? mapScreenplay(text) : mapProse(text, sectionsHint ?? sectionsFromBook(text));
}

/**
 * Chapter bounds from the book's own structure, when the caller passes none.
 *
 * Without this a novel that does not literally write "Chapter 1" — which is
 * most of them; the test book titles its chapters "brujas", "visión fantasmal"
 * — collapses into a single section, and every per-section figure the map
 * exists to produce becomes one meaningless average.
 */
function sectionsFromBook(text: string): { label: string; start: number; end: number }[] | undefined {
  try {
    const book = structureBookOffline(text);
    const chapters = book.chapters.filter(c => c.narrate && c.body.trim().length > 0);
    if (chapters.length < 2) return undefined;

    const bounds: { label: string; start: number; end: number }[] = [];
    let cursor = 0;
    for (const c of chapters) {
      const probe = c.body.slice(0, 60);
      const at = probe ? text.indexOf(probe, cursor) : -1;
      const start = at >= 0 ? at : cursor;
      const end = start + c.body.length;
      bounds.push({ label: c.title || `Chapter ${bounds.length + 1}`, start, end });
      cursor = end;
    }
    return bounds;
  } catch {
    return undefined;
  }
}

function countSluglines(text: string): number {
  let n = 0;
  for (const line of text.split(/\r?\n/)) if (isSlugline(line)) n++;
  return n;
}

const wc = (s: string) => (s.match(/\S+/g) ?? []).length;

function mapScreenplay(text: string): DocumentMap {
  const scenes = splitScenes(text);
  const elements = parseScript(text, isSlugline);
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  // Line index → character offset, so a span can point at the original text.
  const lineStart: number[] = [];
  let acc = 0;
  for (const l of lines) { lineStart.push(acc); acc += l.length + 1; }

  const spans: Span[] = [];
  for (const el of elements) {
    if (el.type === 'blank') continue;
    const start = lineStart[el.line] ?? 0;
    const section = sectionForOffset(scenes.map(s => s.offset), start);
    spans.push({
      category: el.type, text: el.text, start, end: start + el.text.length,
      words: wc(el.text), section, speaker: el.speaker,
    });
  }

  const sections: SectionMap[] = scenes.map((sc, i) => {
    const end = i + 1 < scenes.length ? scenes[i + 1].offset : text.length;
    return summariseSection(i, sc.heading || `Scene ${i + 1}`, sc.offset, end, spans);
  });

  return finish('screenplay', text, spans, sections, statsFor(elements).speakers);
}

function mapProse(
  text: string,
  sectionsHint?: { label: string; start: number; end: number }[],
): DocumentMap {
  const clean = text.replace(/\r\n?/g, '\n');
  const elements = parseProse(clean);

  // Paragraph index → offset. The parser splits on blank lines, so walking the
  // same split keeps the two in step.
  const paras = clean.split(/\n\s*\n/);
  const paraStart: number[] = [];
  let acc = 0;
  for (const p of paras) { paraStart.push(acc); acc += p.length + 2; }

  const bounds = sectionsHint?.length
    ? sectionsHint
    : deriveSectionsFromHeadings(elements, paraStart, clean.length);

  const spans: Span[] = [];
  for (const el of elements) {
    if (el.type === 'blank') continue;
    const start = paraStart[el.index] ?? 0;
    spans.push({
      category: el.type, text: el.text, start, end: start + el.text.length,
      words: el.words, section: sectionForOffset(bounds.map(b => b.start), start),
    });
  }

  const sections = bounds.map((b, i) => summariseSection(i, b.label, b.start, b.end, spans));
  return finish('prose', clean, spans, sections, []);
}

/** Sections from the headings the parser found, when the caller gives none. */
function deriveSectionsFromHeadings(
  elements: ReturnType<typeof parseProse>,
  paraStart: number[],
  total: number,
): { label: string; start: number; end: number }[] {
  const heads = elements.filter(e => e.type === 'chapter_heading');
  if (heads.length === 0) return [{ label: 'Full text', start: 0, end: total }];
  return heads.map((h, i) => ({
    label: h.text,
    start: paraStart[h.index] ?? 0,
    end: i + 1 < heads.length ? (paraStart[heads[i + 1].index] ?? total) : total,
  }));
}

/** Which section an offset falls in, given each section's start. */
function sectionForOffset(starts: number[], offset: number): number {
  let s = 0;
  for (let i = 0; i < starts.length; i++) if (offset >= starts[i]) s = i;
  return s;
}

function summariseSection(
  index: number, label: string, start: number, end: number, spans: Span[],
): SectionMap {
  const mine = spans.filter(s => s.start >= start && s.start < end);
  const byCategory: Partial<Record<Category, number>> = {};
  for (const s of mine) byCategory[s.category] = (byCategory[s.category] ?? 0) + s.words;

  const dialogue = byCategory.dialogue ?? 0;
  const body = dialogue + (byCategory.action ?? 0) + (byCategory.narration ?? 0);

  return {
    index, label, start, end,
    words: mine.reduce((n, s) => n + s.words, 0),
    byCategory,
    dialoguePercent: body ? Math.round((dialogue / body) * 100) : 0,
    documentShare: 0,     // filled once the total is known
  };
}

function finish(
  form: 'screenplay' | 'prose',
  text: string,
  spans: Span[],
  sections: SectionMap[],
  scriptSpeakers: string[],
): DocumentMap {
  const totalWords = spans.reduce((n, s) => n + s.words, 0);
  for (const s of sections) {
    s.documentShare = totalWords ? Number(((s.words / totalWords) * 100).toFixed(1)) : 0;
  }

  const byCategory: Partial<Record<Category, number>> = {};
  for (const s of spans) byCategory[s.category] = (byCategory[s.category] ?? 0) + s.words;

  const speakerMap = new Map<string, { words: number; lines: number }>();
  for (const s of spans) {
    if (s.category !== 'dialogue' || !s.speaker) continue;
    const e = speakerMap.get(s.speaker) ?? { words: 0, lines: 0 };
    e.words += s.words; e.lines += 1;
    speakerMap.set(s.speaker, e);
  }
  for (const name of scriptSpeakers) if (!speakerMap.has(name)) speakerMap.set(name, { words: 0, lines: 0 });

  return {
    form, totalWords, spans, sections, byCategory,
    speakers: [...speakerMap.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.words - a.words),
    // `text` is not stored: the offsets index it, and keeping a second copy of
    // a whole novel in memory for every map is not worth the convenience.
  };
}

// ── Queries ───────────────────────────────────────────────────────────────────

/** Every span of a category, in reading order. */
export function spansOf(map: DocumentMap, category: Category): Span[] {
  return map.spans.filter(s => s.category === category);
}

/** Everything one character says, in order. */
export function linesBy(map: DocumentMap, speaker: string): Span[] {
  const k = speaker.trim().toLowerCase();
  return map.spans.filter(s => s.category === 'dialogue' && s.speaker?.trim().toLowerCase() === k);
}

/**
 * Sections ranked by how much of a category they carry, densest first.
 *
 * Density rather than volume: a long chapter would otherwise top every list
 * simply for being long.
 */
export function densestSections(map: DocumentMap, category: Category, limit = 5): SectionMap[] {
  return [...map.sections]
    .filter(s => s.words > 0)
    .sort((a, b) => ((b.byCategory[category] ?? 0) / b.words) - ((a.byCategory[category] ?? 0) / a.words))
    .slice(0, limit);
}

/**
 * Sections with no dialogue at all — pure description or action.
 *
 * The floor depends on the form: a scene of twenty words with nobody speaking
 * is a real silent scene a director would want flagged, while twenty words of
 * prose is a fragment, not a chapter. One threshold for both either buried the
 * screenplay's silent scenes or filled a novel's list with noise.
 */
export function silentSections(map: DocumentMap): SectionMap[] {
  const floor = map.form === 'screenplay' ? 10 : 50;
  return map.sections.filter(s => s.words >= floor && (s.byCategory.dialogue ?? 0) === 0);
}

/**
 * A compact summary for a prompt: what the document is made of, by category,
 * with the sections that stand out.
 */
export function mapSummary(map: DocumentMap): string {
  const cats = Object.entries(map.byCategory)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .map(([c, w]) => `${c} ${Math.round(((w ?? 0) / map.totalWords) * 100)}%`)
    .join(' · ');

  const talky = densestSections(map, 'dialogue', 2).map(s => `"${s.label}" (${s.dialoguePercent}%)`);
  const silent = silentSections(map).slice(0, 3).map(s => `"${s.label}"`);
  const voices = map.speakers.slice(0, 6)
    .map(s => `${s.name} (${s.lines} lines)`).join(', ');

  return [
    `DOCUMENT MAP (counted from the ${map.form}, not estimated): ${map.sections.length} sections, ${map.totalWords.toLocaleString()} words.`,
    `Composition by category: ${cats}.`,
    talky.length ? `Most dialogue-driven: ${talky.join(', ')}.` : '',
    silent.length ? `Sections with no dialogue at all: ${silent.join(', ')}.` : '',
    voices ? `Speaking parts by volume: ${voices}.` : '',
  ].filter(Boolean).join('\n');
}
