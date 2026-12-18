/**
 * import.js — un PDF o un Word convertidos en un guion limpio. Usa la maquetación (márgenes,
 * sangrías, texto inclinado) para distinguir acción, personaje, acotación y diálogo, descarta
 * marcas de agua y numeración, y conserva los saltos de página (\f), que miden el tiempo.
 */
const HEADING = /^(?:\d+[A-Z]?\s*[.)\-–]?\s*)?(?:INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|INT|EXT|INTERIOR|EXTERIOR|ESCENA|SCENE)\b/i;
const CAPS = /^[\p{Lu}\d][\p{Lu}\d .'’\-\/&]{0,38}(?:\s*\([^)]*\))?$/u;
const SPEAKER = /^[\p{Lu}][\p{L} ]{1,24}:\s*/u;
const PAREN = /^\(.*\)\.?$/;
const END = /[.!?…:"»”)]$/;
const NUMBER = /^[-–— ]*\d{1,4}[.\-–— ]*$/;
const NOISE = /^\(?(?:CONTINUED|CONTINÚA|MORE|MÁS)\)?:?$/i;
const clean = (s) => s.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();

/** Líneas de una página a partir de los fragmentos de pdf.js: {str, x, y, w}. Devuelve {text, x, y}. */
export function layoutLines(items, gapRatio = 1.5) {
  const rows = new Map();
  for (const it of items) {
    if (!clean(it.str ?? '')) continue;
    const y = Math.round(it.y);
    const key = [y, y + 1, y - 1, y + 2, y - 2].find((k) => rows.has(k)) ?? y;
    (rows.get(key) ?? rows.set(key, []).get(key)).push(it);
  }
  const ys = [...rows.keys()].sort((a, b) => b - a);
  const gaps = ys.slice(1).map((y, i) => ys[i] - y).filter((g) => g > 0).sort((a, b) => a - b);
  // el interlineado normal es de los saltos pequeños: en un guion abundan los dobles
  const pitch = gaps.length ? gaps[Math.floor((gaps.length - 1) * 0.2)] : 0;
  return ys.map((y, i) => {
    let line = '', right = null;
    const row = rows.get(y).sort((a, b) => a.x - b.x);
    for (const t of row) { if (right !== null && t.x - right > 1.2 && !/\s$/.test(line) && !/^\s/.test(t.str)) line += ' '; line += t.str; right = t.x + t.w; }
    return { text: clean(line), x: row[0].x, y, gap: i > 0 && pitch > 0 && ys[i - 1] - y >= pitch * gapRatio };
  });
}

/** Une las líneas partidas de una lista de páginas de texto plano. */
export function reflow(pages) {
  const out = [];
  for (const [p, lines] of pages.entries()) {
    if (p) out.push('\f');
    lines.forEach((raw, i) => {
      const line = clean(raw);
      if (NUMBER.test(line) && (i < 2 || i > lines.length - 3)) return;
      if (NOISE.test(line)) return;
      if (!line) { if (out.at(-1) && out.at(-1) !== '\f') out.push(''); return; }
      const solid = (s) => HEADING.test(s) || CAPS.test(s) || PAREN.test(s);
      const base = out.at(-1);
      const lower = /^[\p{Ll},;]/u.test(line);
      if (base && base !== '\f' && !solid(line) && !SPEAKER.test(line) && !HEADING.test(base) && !CAPS.test(base) && !PAREN.test(base) && (!END.test(base) || lower)) {
        out[out.length - 1] = /\p{L}-$/u.test(base) && lower ? base.slice(0, -1) + line : `${base} ${line}`;
      } else out.push(line);
    });
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Páginas con posiciones → guion. Si el documento está maquetado como guion (personajes y diálogo
 * sangrados) se reconstruye por su estructura; si es prosa, por párrafos.
 */
export function fromLayout(pages) {
  const all = pages.flat().filter((l) => !NOISE.test(l.text));
  const counts = new Map();
  for (const l of all) { const k = Math.round(l.x / 4) * 4; counts.set(k, (counts.get(k) ?? 0) + 1); }
  const heads = all.filter((l) => HEADING.test(l.text)).map((l) => l.x);
  const margin = heads.length ? Math.min(...heads) : Math.min(...[...counts].filter(([, n]) => n >= Math.max(2, all.length * 0.04)).map(([x]) => x), ...(all.length ? [] : [0]));
  const indented = (l) => l.x - margin > 18;
  const cue = (l) => indented(l) && CAPS.test(l.text) && l.text.replace(/\([^)]*\)/g, '').trim().split(/\s+/).length <= 5 && /\p{Lu}{2}/u.test(l.text) && !/[.!?…]$/.test(l.text.replace(/\([^)]*\)$/, '').trim());
  const screenplay = all.filter(cue).length >= 3;
  const trim = (lines) => lines.filter((l, i) => !(NUMBER.test(l.text) && (i < 2 || i > lines.length - 3)) && !NOISE.test(l.text));
  if (!screenplay) return reflow(pages.map((lines) => trim(lines).flatMap((l) => (l.gap ? ['', l.text] : [l.text]))));

  const out = [];
  let speaking = false, kind = null, paren = false;
  const push = (text, k, join) => {
    if (join && kind === k && out.length && out.at(-1) !== '\f') out[out.length - 1] += ` ${text}`;
    else out.push(text);
    kind = k;
  };
  for (const [p, lines] of pages.entries()) {
    if (p) out.push('\f');
    for (const l of trim(lines)) {
      const t = l.text;
      if (HEADING.test(t) && !indented(l)) { out.push(''); push(t, 'heading'); speaking = false; kind = null; continue; }
      if (cue(l) && !paren) { out.push(''); push(t, 'cue'); speaking = true; continue; }
      if (speaking && (indented(l) || /^\(/.test(t))) {
        if (paren) { out[out.length - 1] += ` ${t}`; paren = !/\)\.?$/.test(t); continue; }
        if (/^\(/.test(t)) { push(t, 'paren'); paren = !/\)\.?$/.test(t); continue; }
        push(t, 'speech', true);
        continue;
      }
      speaking = false; paren = false;
      if (/^(?:fin|the end|fade out|fundido a negro)\.?$/i.test(t)) { out.push(''); push(t, 'closing'); continue; }
      if (!indented(l) || kind !== 'action') {
        const prev = out.at(-1);
        const join = kind === 'action' && !l.gap && prev && prev !== '\f' && prev !== '';
        if (!join) out.push('');
        push(t, 'action', join);
      } else push(t, 'action', true);
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Lo que el archivo dice de sí mismo: nombre y marcas de agua. Sirve para la ficha. */
export function fileHints(name = '', marks = []) {
  const bare = name.replace(/\.[a-z0-9]{2,8}$/i, '').replace(/[_]+/g, ' ').replace(/-\d$/, '').trim();
  const parts = bare.split(/\s+[—–|-]\s+|\s*[—–|]\s*/).map((s) => s.trim()).filter(Boolean);
  const version = /\bv\.?\s?\d+(?:\.\d+)*(?:\s+(?:19|20)\d\d)?\b/i, year = /\((19|20)\d\d\)/;
  const person = (s) => /^\p{Lu}[\p{Ll}'’]+(?:\s+(?:de |del |van |von )?\p{Lu}[\p{Ll}'’]+){1,3}$/u.test(s);
  let title = null, author = null, ver = null;
  for (const [i, part] of parts.entries()) {
    if (version.test(part)) { ver ??= version.exec(part)[0]; continue; }
    const stripped = part.replace(year, '').trim();
    if (i > 0 && person(stripped)) author ??= stripped;
    else if (i === 0 && stripped.length > 1 && !/^(scan|document[o]?|guion|script|sin titulo|untitled)\b/i.test(stripped)) title = stripped;
  }
  const mark = marks.join(' ');
  if (!author) author = mark.split(/\s*[—–|]\s*/).map((s) => s.trim()).find(person) ?? null;
  return { title, author, version: ver ?? version.exec(mark)?.[0] ?? null, year: year.exec(bare)?.[0].slice(1, -1) ?? null, watermark: clean(mark) || null };
}

/** Lee un PDF con pdf.js ya cargado. El texto inclinado se trata como marca de agua. */
export async function readPdf(pdfjs, data, onPage) {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const pages = [], marks = new Set();
  for (let n = 1; n <= doc.numPages; n++) {
    onPage?.(n, doc.numPages);
    const content = await (await doc.getPage(n)).getTextContent();
    const items = [];
    for (const i of content.items) {
      if (!('str' in i)) continue;
      const [a, b, , , x, y] = i.transform;
      if (Math.abs(b) > Math.abs(a) * 0.12) { if (clean(i.str)) marks.add(clean(i.str)); continue; }
      items.push({ str: i.str, x, y, w: i.width });
    }
    pages.push(layoutLines(items));
  }
  return { text: fromLayout(pages), marks: [...marks], pages: doc.numPages };
}

// ── Word (.docx): es un zip con XML dentro; no hace falta ninguna librería ──
async function unzip(buffer, wanted) {
  const v = new DataView(buffer), bytes = new Uint8Array(buffer);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not-a-docx');
  let at = v.getUint32(end + 16, true);
  for (let i = 0; i < v.getUint16(end + 10, true); i++) {
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), nameLen = v.getUint16(at + 28, true), skip = v.getUint16(at + 30, true) + v.getUint16(at + 32, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    if (name === wanted) {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), raw = bytes.subarray(start, start + size);
      if (method === 0) return new TextDecoder().decode(raw);
      if (size > 30e6) throw new Error('too-large');
      return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    at += 46 + nameLen + skip;
  }
  throw new Error('not-a-docx');
}
const unescape = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[n.toLowerCase()]));

/** document.xml → páginas con posiciones equivalentes a las de un PDF. */
export function docxPages(xml) {
  const pages = [[]];
  let blank = false;
  for (const [p] of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)) {
    const breaks = /<w:br [^>]*w:type="page"|<w:pageBreakBefore\/>|<w:lastRenderedPageBreak\/>/.test(p);
    if (breaks && pages.at(-1).length) { pages.push([]); blank = false; }
    const text = clean([...p.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br)\/>/g)].map((m) => (m[2] ? ' ' : unescape(m[1]))).join(''));
    if (!text) { blank = true; continue; }
    const indent = Number(/<w:ind [^>]*w:(?:left|start)="(\d+)"/.exec(p)?.[1] ?? 0) / 20;
    const centred = /<w:jc w:val="center"\/>/.test(p);
    pages.at(-1).push({ text, x: 72 + (centred ? Math.max(40, (450 - text.length * 5.5) / 2) : indent), y: 0, gap: blank });
    blank = false;
  }
  return pages.filter((p) => p.length);
}
export async function readDocx(buffer) {
  const pages = docxPages(await unzip(buffer, 'word/document.xml'));
  return { text: fromLayout(pages), marks: [], pages: pages.length };
}
