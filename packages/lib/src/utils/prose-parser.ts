/**
 * prose-parser.ts — the screenplay parser's counterpart, for prose.
 *
 * A novel has less formal structure than a screenplay, but it is not
 * unstructured: a chapter heading does the work of a slugline, dialogue is
 * marked typographically (an em-dash in Spanish and Russian practice, quotes in
 * English), a scene break is a real signal, and an epigraph is not narration.
 *
 * Classifying those turns "8 000 words of text" into "this chapter is 62%
 * dialogue across 14 exchanges, with short paragraphs" — which is a measurement
 * an analysis can reason from, and which the analysis previously had to guess
 * at from a slice of raw prose.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO
 * It does not try to separate "action" from "description" inside narration.
 * Both are narration typographically, and telling them apart needs to
 * understand the verbs, not the layout. Guessing would produce confident labels
 * that are wrong, which is worse for the model than no label at all — so
 * narration stays one honest category, and pacing is measured instead.
 */

export type ProseElementType =
  | 'chapter_heading'
  | 'scene_break'
  | 'epigraph'
  | 'dialogue'
  | 'narration'
  | 'blank';

export interface ProseElement {
  type: ProseElementType;
  text: string;
  /** 0-based paragraph index within the passage. */
  index: number;
  /** Words in this element — the unit the weights are computed from. */
  words: number;
}

/** Reading colours, matching the screenplay parser's conventions. */
export const PROSE_COLOR: Record<ProseElementType, string> = {
  chapter_heading: '#006400',   // dark green — the spine, as with sluglines
  scene_break:     '#00C853',   // light green
  epigraph:        '#9C27B0',   // purple — a voice from outside the story
  dialogue:        '#E91E63',   // pink — what is said
  narration:       '#B58900',   // gold — what is shown
  blank:           '#000000',
};

export const PROSE_LABEL: Record<ProseElementType, string> = {
  chapter_heading: 'Chapter',
  scene_break:     'Scene break',
  epigraph:        'Epigraph',
  dialogue:        'Dialogue',
  narration:       'Narration',
  blank:           '',
};

/**
 * Dialogue openers, by tradition.
 *
 * The em-dash form carries NO space before the speech ("—Hola"), which is the
 * detail that made an earlier version score every Spanish novel at 0% dialogue.
 */
const DIALOGUE_RE = /^\s*(?:[—–]\s*\S|-\s|["«“„‘']\S)/;

const CHAPTER_RE = /^\s*(?:cap[íi]tulo|chapter|chapitre|kapitel|capitolo|cap[íi]tulo)\s*[\dIVXLC]*\s*[.:—–-]?\s*.{0,60}$/i;
const NUMERIC_HEADING_RE = /^\s*(?:[\dIVXLC]{1,7})\s*[.:—–-]?\s*.{0,60}$/;
const SCENE_BREAK_RE = /^\s*(?:[*#•·§~]\s*){2,}\s*$|^\s*[-–—_]{3,}\s*$/;

/** An epigraph: a short quoted passage with an attribution under it. */
function looksLikeEpigraph(text: string, isFirstFew: boolean): boolean {
  if (!isFirstFew || text.length > 400) return false;
  const quoted = /^\s*[«"“'']/.test(text) && /[»"”'']\s*$/.test(text.split('\n')[0] ?? '');
  const attributed = /\n\s*[—–-]?\s*[A-ZÁÉÍÓÚÑ][\w .'-]{2,40}\s*$/.test(text);
  return quoted || (attributed && text.split(/\s+/).length < 60);
}

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/**
 * Classify a passage of prose into typed paragraphs.
 *
 * Works on paragraphs, not lines, because a paragraph is the unit a novel is
 * built from — a line break inside one is a typesetting artefact.
 *
 * `isChapterHeading` is injected because many novels do not label chapters at
 * all: the real test document titles them "brujas", "visión fantasmal". Those
 * are already recovered from the book's own table of contents by
 * book-structure, and re-deriving them here would produce a second, worse
 * answer that disagrees with the first.
 */
export function parseProse(
  text: string,
  isChapterHeading?: (paragraph: string) => boolean,
): ProseElement[] {
  const paras = text.replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  const out: ProseElement[] = [];

  paras.forEach((raw, i) => {
    const t = raw.trim();
    if (!t) { out.push({ type: 'blank', text: '', index: i, words: 0 }); return; }

    const type: ProseElementType =
      SCENE_BREAK_RE.test(t)                                        ? 'scene_break'
      : isChapterHeading?.(t)                                       ? 'chapter_heading'
      : (CHAPTER_RE.test(t) || (NUMERIC_HEADING_RE.test(t) && t.length < 60)) && wordCount(t) <= 10
                                                                    ? 'chapter_heading'
      : looksLikeEpigraph(t, i < 3)                                 ? 'epigraph'
      : DIALOGUE_RE.test(t)                                         ? 'dialogue'
      :                                                               'narration';

    out.push({ type, text: t, index: i, words: wordCount(t) });
  });

  return out;
}

export interface ProseWeights {
  words: number;
  paragraphs: number;
  dialogueParagraphs: number;
  narrationParagraphs: number;
  /** Share of words spoken rather than narrated, 0-100. */
  dialoguePercent: number;
  /** Mean words per paragraph — the texture of the page. */
  avgParagraphWords: number;
  /** Mean words per sentence — the texture of the prose. */
  avgSentenceWords: number;
  /**
   * 0-100. Short paragraphs and short sentences read fast; long ones read
   * slow. This is a measurement of RHYTHM, not of how much happens — prose
   * cannot be asked that question typographically.
   */
  pace: number;
  sceneBreaks: number;
}

export function weighProse(elements: ProseElement[]): ProseWeights {
  const body = elements.filter(e => e.type === 'dialogue' || e.type === 'narration');
  const words = body.reduce((n, e) => n + e.words, 0);
  const dialogueWords = body.filter(e => e.type === 'dialogue').reduce((n, e) => n + e.words, 0);

  const all = body.map(e => e.text).join(' ');
  const sentences = all.split(/[.!?…]+/).filter(s => s.trim().length > 1);

  const avgParagraphWords = body.length ? words / body.length : 0;
  const avgSentenceWords  = sentences.length ? words / sentences.length : 0;

  // Both scales are inverted: fewer words per unit means a faster read. The
  // anchors (40-word paragraphs, 25-word sentences) are the slow end of
  // ordinary literary prose.
  const paraPace = Math.max(0, Math.min(1, 1 - avgParagraphWords / 40));
  const sentPace = Math.max(0, Math.min(1, 1 - avgSentenceWords / 25));

  return {
    words,
    paragraphs: body.length,
    dialogueParagraphs: body.filter(e => e.type === 'dialogue').length,
    narrationParagraphs: body.filter(e => e.type === 'narration').length,
    dialoguePercent: words ? Math.round((dialogueWords / words) * 100) : 0,
    avgParagraphWords: Math.round(avgParagraphWords),
    avgSentenceWords: Math.round(avgSentenceWords),
    pace: Math.round(((paraPace + sentPace) / 2) * 100),
    sceneBreaks: elements.filter(e => e.type === 'scene_break').length,
  };
}

/**
 * Re-render a passage with its paragraphs tagged, for the model.
 *
 * The same trick the screenplay analyser uses: the model stops having to infer
 * which paragraphs are speech and can spend its attention on what they mean.
 */
export function taggedProse(elements: ProseElement[], maxChars = 0): string {
  const lines = elements
    .filter(e => e.type !== 'blank')
    .map(e => `[${PROSE_LABEL[e.type].toUpperCase()}] ${e.text}`);
  const joined = lines.join('\n\n');
  return maxChars > 0 && joined.length > maxChars ? joined.slice(0, maxChars) : joined;
}
