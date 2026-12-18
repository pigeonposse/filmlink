/**
 * generate-palette-pdf.ts — the colour book of a film, in the house style of the Filmlink reports (cover with the black
 * bar, serif titles, contents, ruled headings, footer on every page), laid out on A4 landscape.
 * Everything in it comes from the palette engine (palette-engine/src/core/palette.js): no model is called.
 */
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync } from 'fs';
import { dirname } from 'path';

export interface Colour { hex: string; name: string; share: number; role?: string; x?: number; y?: number; picked?: boolean; from?: string }
export interface Measures { temperature: string; key: string; contrast: string; saturation: string; harmony: string }
export interface Scene { number: number; heading: string; place: string; emotion: string; tension: number; seconds: number; swatches: Colour[]; metrics: Measures; lighting: string; reason: string; quote: string }
export interface Book {
  lang: 'es' | 'en'; title: string; author: string | null; synopsis: string; genres: string[]; look: string; direction: string; seconds: number;
  master: Colour[]; metrics: Measures; light: Colour[]; middle: Colour[]; dark: Colour[]; grade: { shadows: Colour; midtones: Colour; highlights: Colour };
  scenes: Scene[]; acts: { name: string; from: number; to: number; tension: number; colors: Colour[]; metrics: Measures }[];
  places: { name: string; scenes: number[]; colors: Colour[]; metrics: Measures }[]; characters: { name: string; scenes: number[]; colors: Colour[]; background: Colour[] }[];
  references?: { name: string; scenes: number[]; characters: string[] }[];
}
export interface Reference { name: string; jpeg: Buffer; width: number; height: number; colors: Colour[]; scenes?: number[]; characters?: string[] }
export interface Words { label: (id: string, lang: string) => string; emotion: (id: string, lang: string) => string }

const INK = '#1A1A1A', DARK = '#333333', GRAY = '#6B6B6B', LIGHT = '#9A9A9A', RULE = '#E3E3E3';
const PW = 841.89, PH = 595.28, ML = 62, MR = 62, MT = 56, CW = PW - ML - MR, BOTTOM = PH - 62;
const SANS = 'Helvetica', SANSB = 'Helvetica-Bold', SERIF = 'Times-Roman', SERIFB = 'Times-Bold', SERIFI = 'Times-Italic';

export async function generatePalettePdf(book: Book, words: Words, outPath: string, extra: { references?: Reference[]; notes?: string } = {}): Promise<{ pages: number }> {
  const lang = book.lang, T = (es: string, en: string) => (lang === 'es' ? es : en);
  mkdirSync(dirname(outPath), { recursive: true });
  const doc = new PDFDocument({ size: [PW, PH], margin: 0, bufferPages: true, autoFirstPage: false, info: { Title: `${book.title} — ${T('Libro de color', 'Colour book')}`, Author: 'Filmlink' } });
  const stream = createWriteStream(outPath);
  const done = new Promise<void>((resolve, reject) => { stream.on('finish', resolve); stream.on('error', reject); doc.on('error', reject); });
  doc.pipe(stream);
  const pageCount = () => doc.bufferedPageRange().count;

  /** text that never spills onto a new page: it is cut with an ellipsis inside its box */
  const write = (text: string, x: number, y: number, w: number, o: { font?: string; size?: number; color?: string; lines?: number; align?: 'left' | 'right' | 'justify'; spacing?: number; gap?: number } = {}) => {
    const size = o.size ?? 10, gap = o.gap ?? 2;
    doc.font(o.font ?? SANS).fontSize(size).fillColor(o.color ?? DARK);
    const height = (o.lines ?? 1) * (doc.currentLineHeight(true) + gap) + 0.5;
    doc.text(text, x, y, { width: w, height, ellipsis: true, align: o.align ?? 'left', characterSpacing: o.spacing ?? 0, lineGap: gap });
    return doc.y;
  };
  const label = (text: string, x: number, y: number, w = CW) => write(text.toUpperCase(), x, y, w, { font: SANSB, size: 7.6, color: GRAY, spacing: 1.1 });
  const rule = (y: number) => doc.moveTo(ML, y).lineTo(ML + CW, y).strokeColor(RULE).lineWidth(0.8).stroke();
  const box = (x: number, y: number, w: number, h: number, hex: string) => doc.rect(x, y, w, h).fill(hex);
  const bar = (colours: Colour[], x: number, y: number, w: number, h: number) => { const total = colours.reduce((s, c) => s + c.share, 0) || 1; let at = x; for (const c of colours) { const cw = (w * c.share) / total; box(at, y, cw + 0.4, h, c.hex); at += cw; } };
  const onDark = (hex: string) => 0.299 * parseInt(hex.slice(1, 3), 16) + 0.587 * parseInt(hex.slice(3, 5), 16) + 0.114 * parseInt(hex.slice(5, 7), 16) < 150;
  const chips = (colours: Colour[], x: number, y: number, w: number, h: number, o: { percent?: boolean; role?: boolean } = {}) => {
    const gap = 7, cw = (w - gap * (colours.length - 1)) / Math.max(1, colours.length);
    colours.forEach((c, i) => {
      const cx = x + i * (cw + gap);
      doc.roundedRect(cx, y, cw, h, 4).fill(c.hex);
      if (o.percent !== false) write(`${Math.round(c.share * 100)} %`, cx + 7, y + h - 15, cw - 10, { font: SANSB, size: 7.5, color: onDark(c.hex) ? '#FFFFFF' : INK });
      write(o.role && c.role ? c.role : c.name, cx, y + h + 5, cw, { font: SERIFB, size: 9, color: INK });
      write(c.hex.toUpperCase(), cx, y + h + 17, cw, { size: 7, color: GRAY });
      if (o.role && c.role) write(c.name, cx, y + h + 27, cw, { font: SERIFI, size: 8, color: LIGHT });
    });
  };
  const facts = (m: Measures) => [m.temperature, m.key, m.contrast, m.saturation, m.harmony].map((id) => words.label(id, lang));
  const toc: { label: string; page: number }[] = [];
  const page = (title: string, sub = '', listed = true) => {
    doc.addPage(); if (listed) toc.push({ label: title, page: pageCount() });
    write(title, ML, MT, CW, { font: SERIFB, size: 24, color: INK });
    if (sub) write(sub, ML, MT + 28, CW, { size: 9, color: GRAY });
    rule(MT + (sub ? 46 : 36));
    return MT + (sub ? 64 : 54);
  };
  const strip = (x: number, y: number, w: number, h: number) => { let at = x; for (const s of book.scenes) { const sw = (w * s.seconds) / book.seconds; let top = y; for (const c of s.swatches) { box(at, top, sw + 0.35, h * c.share + 0.35, c.hex); top += h * c.share; } at += sw; } };

  // ── cover ──
  doc.addPage();
  box(0, 0, PW, 6, INK);
  write('FILMLINK', ML, 62, CW, { font: SANSB, size: 9, color: GRAY, spacing: 3 });
  write(T('LIBRO DE COLOR DE LA OBRA', 'WORK COLOUR BOOK'), ML, 78, CW, { size: 9, color: LIGHT, spacing: 1.6 });
  const titleSize = book.title.length > 34 ? 36 : 50;
  let y = write(book.title, ML, 118, CW, { font: SERIFB, size: titleSize, color: INK, lines: 2 });
  y = write([book.author, book.genres.join(' · ')].filter(Boolean).join('  ·  '), ML, y + 4, CW, { font: SERIFI, size: 15, color: GRAY });
  strip(ML, 268, CW, 112);
  bar(book.master, ML, 386, CW, 16);
  rule(428);
  const places = new Set(book.places.map((p) => p.name)).size;
  [[T('Escenas', 'Scenes'), book.scenes.length], [T('Localizaciones', 'Locations'), places], [T('Personajes', 'Characters'), book.characters.length], [T('Colores maestros', 'Master colours'), book.master.length]].forEach(([k, v], i) => {
    const x = ML + (i * CW) / 4;
    write(String(v), x, 446, CW / 4 - 10, { font: SERIFB, size: 30, color: INK });
    write(String(k).toUpperCase(), x, 484, CW / 4 - 10, { size: 8, color: GRAY, spacing: 1 });
  });

  // ── contents (filled at the end) ──
  const tocIndex = (page(T('Índice', 'Contents'), '', false), pageCount() - 1);

  // ── director's notes ──
  if (extra.notes?.trim()) {
    y = page(T('Notas del autor', "Author's notes"), T('Lo que pediste al encargar este libro', 'What you asked for when ordering this book'));
    write(extra.notes.trim(), ML, y, CW, { font: SERIF, size: 12, lines: 24, gap: 4 });
  }

  // ── master palette ──
  y = page(T('Paleta maestra', 'Master palette'), T('Los colores que sostienen toda la obra, pesados por duración', 'The colours that carry the whole work, weighted by running time'));
  chips(book.master, ML, y, CW, 150);
  y += 205;
  [[T('Tonos claros', 'Light tones'), book.light], [T('Tonos medios', 'Middle tones'), book.middle], [T('Tonos oscuros', 'Dark tones'), book.dark]].forEach(([name, colours], i) => {
    const list = colours as Colour[]; if (!list.length) return;
    label(name as string, ML, y + i * 44 + 8, 120); bar(list, ML + 130, y + i * 44, CW - 130, 28);
  });
  label(T('La obra escena a escena (ancho = duración)', 'The work scene by scene (width = running time)'), ML, y + 140); strip(ML, y + 154, CW, 62);

  // ── colour direction ──
  y = page(T('Dirección de color', 'Colour direction'), book.genres.join(' · '));
  write(`${book.look}. ${book.direction}.`, ML, y, 350, { font: SERIF, size: 11.5, lines: 6, align: 'justify', gap: 3 });
  if (book.synopsis) { label(T('Sinopsis (frases del texto)', 'Synopsis (lines from the text)'), ML + 380, y, CW - 380); write(book.synopsis, ML + 380, y + 14, CW - 380, { font: SERIFI, size: 10, color: GRAY, lines: 6, gap: 2.5 }); }
  y += 112;
  [T('Temperatura', 'Temperature'), T('Clave', 'Key'), T('Contraste', 'Contrast'), T('Saturación', 'Saturation'), T('Armonía', 'Harmony')].forEach((k, i) => { const x = ML + (i * CW) / 5; label(k, x, y, CW / 5 - 8); write(facts(book.metrics)[i], x, y + 14, CW / 5 - 8, { font: SERIFB, size: 14, color: INK, lines: 2, gap: 0 }); });
  y += 62; rule(y); y += 16;
  label(T('Etalonaje de referencia', 'Reference grade'), ML, y);
  chips([{ ...book.grade.shadows, role: T('Sombras', 'Shadows') }, { ...book.grade.midtones, role: T('Medios', 'Midtones') }, { ...book.grade.highlights, role: T('Altas luces', 'Highlights') }], ML, y + 14, 330, 62, { percent: false, role: true });
  label(T('Tensión a lo largo del metraje', 'Tension across the running time'), ML + 370, y);
  const peak = Math.max(20, ...book.scenes.map((s) => s.tension)), baseY = y + 118, chartW = CW - 370;
  let at = ML + 370;
  for (const s of book.scenes) { const sw = (chartW * s.seconds) / book.seconds, h = (92 * s.tension) / peak; box(at, baseY - h, Math.max(0.6, sw - 0.4), h, s.swatches[0].hex); box(at, baseY - h - 3, Math.max(0.6, sw - 0.4), 3, s.swatches[4].hex); at += sw; }
  box(ML + 370, baseY, chartW, 0.8, INK);

  // ── acts ──
  y = page(T('Evolución por actos', 'Evolution by act'));
  book.acts.forEach((a, i) => { const yy = y + i * 112; write(a.name, ML, yy, 150, { font: SERIFB, size: 14, color: INK }); write(`${T('Escenas', 'Scenes')} ${a.from}–${a.to} · ${T('tensión', 'tension')} ${a.tension}/100`, ML, yy + 19, 150, { size: 8, color: GRAY }); write(facts(a.metrics).join(' · '), ML, yy + 33, 150, { size: 8, color: DARK, lines: 4 }); chips(a.colors, ML + 170, yy, CW - 170, 64); });

  // ── locations and characters, four to a page ──
  book.places.forEach((p, i) => {
    if (i % 4 === 0) y = page(T('Localizaciones', 'Locations'), '', i === 0);
    const yy = y + (i % 4) * 112;
    write(p.name.charAt(0).toUpperCase() + p.name.slice(1), ML, yy, 150, { font: SERIFB, size: 14, color: INK, lines: 2, gap: 0 });
    write(`${T('Escenas', 'Scenes')}: ${p.scenes.join(', ')}`, ML, yy + 34, 150, { size: 7.8, color: GRAY, lines: 3 });
    write(facts(p.metrics).slice(0, 3).join(' · '), ML, yy + 68, 150, { size: 7.8, color: DARK, lines: 2 });
    chips(p.colors, ML + 170, yy, CW - 170, 64);
  });
  book.characters.forEach((c, i) => {
    if (i % 4 === 0) y = page(T('Vestuario y personajes', 'Wardrobe and characters'), '', i === 0);
    const yy = y + (i % 4) * 112;
    write(c.name, ML, yy, 150, { font: SERIFB, size: 15, color: INK });
    write(`${T('Escenas', 'Scenes')}: ${c.scenes.join(', ')}`, ML, yy + 20, 150, { size: 7.8, color: GRAY, lines: 3 });
    label(T('Fondo habitual', 'Usual background'), ML, yy + 56, 150); bar(c.background, ML, yy + 68, 140, 16);
    chips(c.colors, ML + 170, yy, CW - 170, 54, { percent: false, role: true });
  });

  // ── scenes, three to a page ──
  book.scenes.forEach((s, i) => {
    if (i % 3 === 0) y = page(T('Escena a escena', 'Scene by scene'), '', i === 0);
    const yy = y + (i % 3) * 146;
    write(`${s.number}. ${s.heading}`, ML, yy, 420, { font: SERIFB, size: 13, color: INK });
    write(`${s.place} · ${words.emotion(s.emotion, lang)} · ${T('tensión', 'tension')} ${s.tension}/100`, ML + 430, yy + 3, CW - 430, { size: 8, color: GRAY, align: 'right' });
    chips(s.swatches, ML, yy + 20, 400, 46, { role: true });
    write(s.reason, ML + 420, yy + 20, CW - 420, { font: SERIF, size: 9.5, lines: 5, gap: 1.5, align: 'justify' });
    write(`${T('Iluminación', 'Lighting')}: ${s.lighting}`, ML + 420, yy + 88, CW - 420, { font: SANSB, size: 8, color: INK, lines: 2 });
    write(facts(s.metrics).join(' · '), ML + 420, yy + 109, CW - 420, { size: 7.5, color: GRAY, lines: 2 });
    if (s.quote) write(`«${s.quote}»`, ML, yy + 112, 400, { font: SERIFI, size: 8.5, color: LIGHT, lines: 2, gap: 1 });
    rule(yy + 138);
  });

  // ── references: each image with the points its colours come from and where they were used ──
  (extra.references ?? []).forEach((ref, i) => {
    if (i % 2 === 0) y = page(T('Referencias del autor', "Author's references"), T('Los colores capturados de cada imagen y dónde se aplican', 'The colours captured from each image and where they apply'), i === 0);
    const yy = y + (i % 2) * 220, boxW = 270, boxH = 188;
    const scale = Math.min(boxW / ref.width, boxH / ref.height), w = ref.width * scale, h = ref.height * scale;
    try { doc.image(ref.jpeg, ML, yy, { width: w, height: h }); } catch { /* an unreadable image is left out */ }
    for (const c of ref.colors) {
      if (c.x === undefined || c.y === undefined) continue;
      const cx = ML + c.x * w, cy = yy + c.y * h;
      doc.circle(cx, cy, 6).fill('#FFFFFF'); doc.circle(cx, cy, 4.4).fill(c.hex);
    }
    const x = ML + boxW + 24, width = CW - boxW - 24;
    write(ref.name, x, yy, width, { font: SERIFB, size: 14, color: INK });
    const per = 5, gap = 7, cw = (width - gap * (per - 1)) / per;
    ref.colors.slice(0, 10).forEach((c, k) => {
      const cx = x + (k % per) * (cw + gap), cy = yy + 24 + Math.floor(k / per) * 68;
      doc.roundedRect(cx, cy, cw, 34, 4).fill(c.hex);
      if (c.picked) doc.roundedRect(cx, cy, cw, 34, 4).lineWidth(1.4).stroke(INK);
      write(c.name, cx, cy + 38, cw, { font: SERIFB, size: 8.5, color: INK });
      write(c.hex.toUpperCase(), cx, cy + 49, cw, { size: 7, color: GRAY });
    });
    const scenes = ref.scenes ?? [], people = ref.characters ?? [];
    const used = [scenes.length ? `${T('Escenas', 'Scenes')}: ${scenes.join(', ')}` : '', people.length ? `${T('Vestuario', 'Wardrobe')}: ${people.join(', ')}` : ''].filter(Boolean).join('  ·  ');
    label(T('Aplicada en', 'Applied to'), x, yy + 164, width);
    write(used || T('Sin escenas que correspondan a este nombre', 'No scene matches this name'), x, yy + 176, width, { size: 8, color: DARK, lines: 3 });
    rule(yy + 212);
  });

  // ── contents and footers ──
  doc.switchToPage(tocIndex);
  toc.forEach((t, i) => { const yy = MT + 58 + i * 26; if (yy > BOTTOM - 14) return; write(t.label, ML, yy, CW - 60, { font: SANSB, size: 11, color: INK }); write(String(t.page), ML, yy, CW, { size: 9.5, color: GRAY, align: 'right' }); rule(yy + 19); });
  const total = pageCount();
  for (let i = 1; i < total; i++) {
    doc.switchToPage(i);
    doc.moveTo(ML, PH - 40).lineTo(ML + CW, PH - 40).strokeColor(RULE).lineWidth(0.5).stroke();
    write(`FILMLINK  ·  ${book.title}`, ML, PH - 32, CW / 2, { size: 7.4, color: LIGHT });
    write(String(i + 1), ML, PH - 32, CW, { size: 7.4, color: LIGHT, align: 'right' });
  }
  doc.end();
  await done;
  return { pages: total };
}
