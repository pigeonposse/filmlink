/**
 * meta.js — la ficha de la obra: título, autoría, sinopsis, temas y cifras. El título se busca como
 * lo buscaría una persona (portada, «Título:», una línea sola al principio) y, si no está, se
 * propone con lo que Cascading Textflow encuentra más presente en el texto.
 */
import { read } from '../../vendor/textflow/engine.js';
import { norm } from './lexicon.js';

const HEADING = /^\s*(?:INT\.?\/EXT|INT|EXT|ESCENA|SCENE|FADE IN|FUNDIDO)\b/i;
const TITLE_TAG = /^\s*(?:t[ií]tulo(?: de (?:la )?obra)?|title|obra)\s*[:\-–]\s*(.+)$/i;
const AUTHOR_TAG = /^\s*(?:autor[ae]?s?|author|escrito por|gui[oó]n de|un guion de|una historia de|written by|screenplay by|story by|by|por|de)\s*(?::|\s)\s*(\p{Lu}[\p{L}.'’\- ]{2,60})$/iu;
const AUTHOR_ALONE = /^\s*(?:autor[ae]?s?|author|escrito por|gui[oó]n de|written by|screenplay by|story by|by|por)\s*:?\s*$/i;
const KIND = /^\s*(?:gui[oó]n(?: de (?:cortometraje|cine))?|cortometraje|short film|screenplay|a short film|borrador.*|draft.*|versi[oó]n.*)\s*$/i;

const tidy = (s) => {
  const t = s.replace(/^[«"“'#*\s]+|[»"”'*\s.]+$/g, '');
  return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
};

/** Separa la portada del cuerpo: {title, titleSource, author, body}. */
export function splitCover(text) {
  const lines = text.replace(/\r/g, ' ').replace(/\f/g, '\n').split('\n');
  const used = new Set();
  let title = null, titleSource = null, author = null;
  const filled = lines.map((l, i) => [l.trim(), i]).filter(([l]) => l).slice(0, 12);
  for (let k = 0; k < filled.length; k++) {
    const [line, i] = filled[k];
    if (HEADING.test(line)) break;
    // encabezado de versión («V.6 2023 — Nombre»): no es el título
    if (/\bv\.?\s?\d+(?:\.\d+)*\b|\b(?:versi[oó]n|draft|borrador)\b/i.test(line) && line.split(/\s+/).length <= 10) {
      const name = line.split(/\s*[—–|]\s*/).find((s) => /^\p{Lu}[\p{Ll}'’]+(?:\s+\p{Lu}[\p{Ll}'’]+){1,3}$/u.test(s));
      if (name) author ??= name;
      used.add(i); continue;
    }
    const tag = TITLE_TAG.exec(line);
    if (tag) { title = tidy(tag[1]); titleSource = 'indicado en el texto'; used.add(i); continue; }
    const by = AUTHOR_TAG.exec(line);
    if (by && line.split(/\s+/).length <= 9 && !/[,;]/.test(line) && (k < 4 || /^(autor|author|escrito|written|screenplay)/i.test(line))) { author ??= by[1].trim(); used.add(i); continue; }
    if (AUTHOR_ALONE.test(line) && filled[k + 1]) { author ??= filled[k + 1][0]; used.add(i).add(filled[k + 1][1]); k++; continue; }
    if (KIND.test(line) && (title || k < 3)) { used.add(i); continue; }
    // una línea corta, sola y sin punto final, antes de que empiece la historia
    const alone = !lines[i + 1]?.trim();
    const nextIsAuthor = filled[k + 1] && (AUTHOR_TAG.test(filled[k + 1][0]) || AUTHOR_ALONE.test(filled[k + 1][0]) || KIND.test(filled[k + 1][0]));
    if (!title && k === 0 && (alone || nextIsAuthor) && filled.length > 1 && line.split(/\s+/).length <= 10 && !/[.:,;]$/.test(line) && !/^[\p{Lu} ]+\s*\(/u.test(line)) {
      title = tidy(line.replace(/^#+\s*/, '')); titleSource = 'portada del texto'; used.add(i); continue;
    }
    break;
  }
  // `masked` conserva la longitud: cada plano puede señalar su sitio exacto en el texto
  const masked = lines.map((l, i) => (used.has(i) ? ' '.repeat(l.length) : l)).join('\n');
  return { title, titleSource, author, masked, body: lines.filter((_, i) => !used.has(i)).join('\n').replace(/^\n+/, '') };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** La ficha completa. `project` es el resultado de buildProject. */
export function describeWork(text, project, source = null, hints = null) {
  const cover = splitCover(text);
  const flow = read(cover.body, { minMentions: 2, layerSize: 80 });
  const names = new Set(project.cast.flatMap((c) => [norm(c.name), c.id.replace('+', '')]));
  const weight = new Map(flow.nodes.map((n) => [n.chain, n.weight]));
  // frases que más reúnen lo recurrente: la sinopsis sale del propio texto, no se inventa
  const narrated = project.blocks.filter((b) => !b.dialogue && b.text.split(/\s+/).length >= 5);
  const scored = narrated.map((b, i) => {
    const words = new Set(norm(b.text).match(/\p{L}+/gu) ?? []);
    return { text: b.text, i, score: [...weight].reduce((s, [chain, w]) => s + (words.has(norm(chain)) ? w : 0), 0) / Math.sqrt(words.size || 1) + (i === 0 ? 2 : 0) };
  });
  const synopsis = [...scored].sort((a, b) => b.score - a.score).slice(0, 3).sort((a, b) => a.i - b.i).map((s) => s.text).join(' ');
  const themes = flow.nodes.filter((n) => !names.has(norm(n.chain)) && !/^(int|ext|noche|dia|night|day)$/.test(norm(n.chain))).slice(0, 10).map((n) => ({ word: n.chain, mentions: n.mentions, trace: n.trace, orbit: n.orbit.slice(0, 5) }));

  let { title, titleSource } = cover;
  if (!title && hints?.title) { title = tidy(hints.title); titleSource = 'tomado del nombre del archivo'; }
  if (!title) {
    const theme = themes.find((t) => t.word.length > 3), lead = project.cast.find((c) => c.role === 'lead');
    title = theme && lead ? `${cap(lead.name)} y ${theme.word}` : theme ? cap(theme.word) : lead ? cap(lead.name) : 'Obra sin título';
    titleSource = 'propuesto: el texto no lleva título';
  }
  const dialogue = project.blocks.filter((b) => b.dialogue).reduce((s, b) => s + b.dialogue.line.split(/\s+/).length, 0);
  const peak = project.blocks.reduce((best, b, i) => ((b.emotion?.tension ?? 0) > (best.tension ?? -1) ? { index: i, tension: b.emotion.tension, text: b.text } : best), {});
  return {
    title, titleSource, author: cover.author ?? hints?.author ?? null, version: hints?.version ?? null, year: hints?.year ?? null, hints, source, synopsis, themes,
    links: flow.links.slice(0, 6).map((l) => ({ a: l.a, b: l.b, strength: l.strength })),
    stats: {
      words: flow.words, pages: Math.max(1, Math.round(project.pages.length * 10) / 10 || 1), language: project.language === 'en' ? 'Inglés' : 'Español',
      scenes: project.scenes.length, shots: project.blocks.length, seconds: Math.round(project.blocks.reduce((s, b) => s + b.duration, 0)),
      characters: project.cast.reduce((s, c) => s + c.count, 0), places: new Set(project.scenes.map((s) => s.location)).size,
      dialogueShare: flow.words ? Math.round(dialogue / flow.words * 100) : 0,
    },
    peak,
  };
}
