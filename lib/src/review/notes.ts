/**
 * notes.ts — the author's comments on specific passages, from the review panel to the model. They travel as a
 * JSON field (`comments`) with the exact passage and its place in the work, and become one block that is added
 * to EVERY model call of the job (see job-context.ts), so none is lost however the tool splits its work.
 */
export interface PassageComment {
  page: number;
  /** the passage itself, so it can be found whatever way the model reads the work */
  quote: string;
  text: string;
  /** where it sits: «Part › Chapter · paragraph 3, sentence 2» */
  where?: string;
}

export const MAX_COMMENTS = 60;
export const MAX_COMMENT_CHARS = 600;
export const MAX_QUOTE_CHARS = 400;
export const MAX_WHERE_CHARS = 200;
/** the largest well-formed field: every comment at its longest, escaped */
const MAX_FIELD_CHARS = MAX_COMMENTS * (MAX_COMMENT_CHARS + MAX_QUOTE_CHARS + MAX_WHERE_CHARS + 200) * 2;

const clean = (s: unknown, n: number) => String(s ?? '').replace(/[«»]/g, '"').replace(/"{3,}/g, '"').replace(/\s+/g, ' ').trim().slice(0, n);

/** Anything that is not a well-formed list of comments is ignored. */
export function parseComments(raw: unknown): PassageComment[] {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > MAX_FIELD_CHARS) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list.slice(0, MAX_COMMENTS).map((c) => ({
      page: Math.max(1, Math.min(99_999, Math.round(Number((c as PassageComment)?.page) || 1))),
      quote: clean((c as PassageComment)?.quote, MAX_QUOTE_CHARS),
      text: clean((c as PassageComment)?.text, MAX_COMMENT_CHARS),
      where: clean((c as PassageComment)?.where, MAX_WHERE_CHARS) || undefined,
    })).filter((c) => c.text);
  } catch { return []; }
}

/** The block the model reads ('' when there are no comments). Each comment is numbered and located. */
export function commentsBlock(raw: unknown): string {
  const list = parseComments(raw);
  if (!list.length) return '';
  return [
    `THE AUTHOR'S COMMENTS ON SPECIFIC PASSAGES (${list.length}) — HIGH PRIORITY.`,
    'They are the author\'s instructions about the passages quoted. Apply each one wherever your task touches that passage, its chapter or its characters; find a passage by its quoted words (page numbers refer to the author\'s file). A comment that has nothing to do with your task needs no mention.',
    ...list.map((c, i) => `[C${i + 1}] Page ${c.page}${c.where ? ` · ${c.where}` : ''}\nPassage: «${c.quote}»\nAuthor: ${c.text}`),
  ].join('\n');
}
