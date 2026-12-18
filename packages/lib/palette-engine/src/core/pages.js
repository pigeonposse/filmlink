/**
 * pages.js — la regla del oficio: una página de guion es un minuto de pantalla. Si el documento
 * trae páginas (PDF, Word) se respetan; si es texto suelto, una página son 55 líneas.
 */
export const LINES_PER_PAGE = 55;
export const SECONDS_PER_PAGE = 60;
const CUE = /^[\p{Lu}][\p{Lu} \/.'’\-]{1,38}(?:\([^)]*\))?\s*$/u;

/** Renglones que ocupa cada línea del texto, con su posición. El diálogo va en columna estrecha. */
export function textLines(text) {
  let at = 0, speaking = false;
  return text.split('\n').map((line) => {
    const start = at; at += line.length + 1;
    const t = line.trim();
    if (line.includes('\f')) return { start, end: at, units: 0, brk: true };
    if (!t) { speaking = false; return { start, end: at, units: 1, blank: true }; }
    const cue = CUE.test(t) && !/^(?:\d+\W*)?(?:INT|EXT)\b/.test(t);
    const units = Math.max(1, Math.ceil(t.length / (speaking && !cue ? 38 : 64)));
    if (cue) speaking = true;
    return { start, end: at, units };
  });
}

/** Páginas del texto: [{start, end, units, minutes}] */
export function pageMap(text) {
  const lines = textLines(text), real = lines.some((l) => l.brk), pages = [];
  let page = { start: 0, end: 0, units: 0, content: 0 };
  const close = (end) => { page.end = end; pages.push(page); page = { start: end, end, units: 0, content: 0 }; };
  for (const l of lines) {
    if (l.brk) { close(l.end); continue; }
    if (!real && page.units + l.units > LINES_PER_PAGE && page.content) close(l.start);
    page.units += l.units; if (!l.blank) page.content += l.units;
    page.end = l.end;
  }
  if (page.content) close(page.end);
  // una página escrita entera es un minuto; la última cuenta lo que ocupa
  const full = real ? Math.max(24, ...pages.slice(0, -1).map((p) => p.units)) : LINES_PER_PAGE;
  return pages.map((p, i) => ({ ...p, minutes: real && i < pages.length - 1 ? (p.content ? 1 : 0) : Math.min(1, p.units / full) }));
}

export const pageOf = (pages, offset) => Math.max(0, pages.findIndex((p) => offset < p.end));
