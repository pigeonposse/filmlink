/**
 * script-length.ts — how long is this script, really?
 *
 * The storyboard is priced per page, because the work is one drawing per shot
 * and shot count tracks page count. Length is therefore the price, so it is
 * never taken from the form: it is measured from the document itself, on the
 * server, before payment. There is nothing for a buyer to declare and nothing
 * to misdeclare.
 *
 * THE MEASURE
 * The industry rule is one script page ≈ one minute of screen time. For a PDF
 * the page count is read straight from the file, which is exact. For .txt/.docx
 * there are no pages, so it is estimated from word count at the density of a
 * correctly formatted screenplay (~190 words per page including slugs, action
 * and dialogue). Estimates are marked as such in the quote shown to the author,
 * so a figure we cannot guarantee is never presented as exact.
 */

/** Words per page in a correctly formatted screenplay. */
const WORDS_PER_PAGE = 190;

export interface ScriptLength {
  pages: number;
  /** True when pages were estimated from word count rather than read from a PDF. */
  estimated: boolean;
}

/** Count pages in a PDF without parsing it: the page objects are countable. */
function pdfPageCount(buf: Buffer): number | null {
  const s = buf.toString('latin1');
  const byType  = (s.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  if (byType > 0) return byType;
  // Linearised PDFs may only declare the total in the catalogue.
  const byCount = s.match(/\/Count\s+(\d+)/);
  return byCount ? Number(byCount[1]) : null;
}

/**
 * Measure a script. `buf` is the raw upload (used for exact PDF paging) and
 * `text` its extracted text (used when the format has no pages of its own).
 */
export function measureScript(buf: Buffer | undefined, text: string, filename = ''): ScriptLength {
  if (buf && /\.pdf$/i.test(filename)) {
    const pages = pdfPageCount(buf);
    if (pages && pages > 0) return { pages, estimated: false };
  }
  const words = text.split(/\s+/).filter(Boolean).length;
  const pages = Math.max(1, Math.round(words / WORDS_PER_PAGE));
  return { pages, estimated: true };
}

// ── Pricing ───────────────────────────────────────────────────────────────────

/** A short film — up to 30 pages — is the base price. */
export const BASE_PRICE = 14.99;
export const BASE_PAGES = 30;

/** Each page past the base. Cost scales with panels, so price does too. */
export const PRICE_PER_EXTRA_PAGE = 0.25;

/** Nobody's storyboard should cost more than this, whatever they upload. */
export const MAX_PRICE = 59.99;

/**
 * Price for a script of N pages.
 *
 * Granular rather than banded: the work is one drawing per shot and the shot
 * count tracks page count, so a 40-page script genuinely costs less to produce
 * than a 110-page one and should not pay the same. Anchored so that a short
 * film is $14.99 and a standard 90-page feature lands at $29.99.
 *
 * Rounded to the nearest .49/.99 — a storyboard priced at $23.74 reads like a
 * spreadsheet leaked into the checkout.
 */
export function priceForPages(pages: number): number {
  const raw = BASE_PRICE + Math.max(0, pages - BASE_PAGES) * PRICE_PER_EXTRA_PAGE;
  const rounded = Math.round(raw * 2) / 2 - 0.01;   // → x.49 or x.99
  return Math.min(MAX_PRICE, Math.max(BASE_PRICE, Number(rounded.toFixed(2))));
}
