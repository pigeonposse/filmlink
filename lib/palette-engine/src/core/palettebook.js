/** palettebook.js — el libro de color en PDF: tira de la película, paleta maestra, actos, lugares, vestuario y escenas. */
import { createPdf } from './pdf.js';
import { label, emotionLabel } from './palette.js';

const INK = '#09090b', MUTED = '#71717a', FAINT = '#a1a1aa', LINE = '#e4e4e7';
const L = {
  es: { book: 'Libro de color', master: 'Paleta maestra', strip: 'La película, escena a escena (ancho = duración)', direction: 'Dirección de color', synopsis: 'Sinopsis (frases del texto)', genre: 'Género', temperature: 'Temperatura', key: 'Clave', contrast: 'Contraste', saturation: 'Saturación', harmony: 'Armonía', grade: 'Etalonaje de referencia', shadows: 'Sombras', midtones: 'Medios', highlights: 'Altas luces', light: 'Tonos claros', middle: 'Tonos medios', dark: 'Tonos oscuros', tension: 'Tensión a lo largo del metraje', acts: 'Evolución por actos', places: 'Localizaciones', characters: 'Vestuario y personajes', against: 'Fondo habitual', scenes: 'Escenas', scene: 'Escena', lighting: 'Iluminación', refs: 'Referencias del autor', page: 'pág.' },
  en: { book: 'Colour book', master: 'Master palette', strip: 'The film, scene by scene (width = running time)', direction: 'Colour direction', synopsis: 'Synopsis (lines from the text)', genre: 'Genre', temperature: 'Temperature', key: 'Key', contrast: 'Contrast', saturation: 'Saturation', harmony: 'Harmony', grade: 'Reference grade', shadows: 'Shadows', midtones: 'Midtones', highlights: 'Highlights', light: 'Light tones', middle: 'Middle tones', dark: 'Dark tones', tension: 'Tension across the running time', acts: 'Evolution by act', places: 'Locations', characters: 'Wardrobe and characters', against: 'Usual background', scenes: 'Scenes', scene: 'Scene', lighting: 'Lighting', refs: 'Author references', page: 'p.' },
};
const readable = (hex) => (0.299 * parseInt(hex.slice(1, 3), 16) + 0.587 * parseInt(hex.slice(3, 5), 16) + 0.114 * parseInt(hex.slice(5, 7), 16) > 150 ? INK : '#ffffff');

/** `images` = [{ name, jpeg, colors }] · `logo` = jpeg de la marca. */
export function palettePdf(book, { logo = null, measure, images = [] } = {}) {
  const l = L[book.lang === 'en' ? 'en' : 'es'], lang = book.lang;
  const pdf = createPdf({ measure }), W = pdf.width, H = pdf.height, M = 36, inner = W - M * 2;
  let page = 0;
  const over = (text, x, y) => pdf.text(text.toUpperCase(), x, y, { size: 7, bold: true, color: FAINT, spacing: 1 });
  const brand = (x, y, h) => { if (logo) pdf.image(logo, x, y, h * logo.w / logo.h, h); else pdf.text('filmlink', x, y, { size: h, bold: true }); };
  const open = (title) => {
    pdf.page(); page++;
    if (title) { pdf.text(title, M, 28, { size: 18, bold: true }); brand(W - M - 72, 30, 12); pdf.rect(M, 54, inner, 1, { fill: INK }); pdf.text(`${book.title} · ${l.page} ${page}`, W - M, H - 24, { size: 7.5, color: FAINT, align: 'right' }); }
  };
  /** franja proporcional */
  const bar = (colors, x, y, w, h) => { let at = x; const total = colors.reduce((s, c) => s + c.share, 0) || 1; for (const c of colors) { const cw = w * c.share / total; pdf.rect(at, y, cw + 0.4, h, { fill: c.hex }); at += cw; } };
  /** muestras con nombre, código y porcentaje */
  const chips = (colors, x, y, w, h, { percent = true, role = false, size = 7.5 } = {}) => {
    const gap = 6, cw = (w - gap * (colors.length - 1)) / colors.length;
    colors.forEach((c, i) => {
      const cx = x + i * (cw + gap);
      pdf.rect(cx, y, cw, h, { fill: c.hex, radius: 6 });
      if (percent) pdf.text(`${Math.round(c.share * 100)} %`, cx + 6, y + h - size - 5, { size, bold: true, color: readable(c.hex) });
      pdf.paragraph(role && c.role ? c.role : c.name, cx, y + h + 5, cw, { size, bold: true, maxLines: 1 });
      pdf.text(c.hex.toUpperCase(), cx, y + h + 5 + size * 1.4, { size, color: MUTED });
      if (role && c.role) pdf.paragraph(c.name, cx, y + h + 5 + size * 2.8, cw, { size: size - 0.5, color: FAINT, maxLines: 1 });
    });
  };
  const facts = (m) => [label(m.temperature, lang), label(m.key, lang), label(m.contrast, lang), label(m.saturation, lang), label(m.harmony, lang)];
  const strip = (x, y, w, h) => { let at = x; for (const s of book.scenes) { const sw = w * s.seconds / book.seconds; let top = y; for (const c of s.swatches) { pdf.rect(at, top, sw + 0.35, h * c.share + 0.35, { fill: c.hex }); top += h * c.share; } at += sw; } };

  // ── portada ──
  open(); brand(M, M, 16); over(l.book, M, 78);
  let y = 94 + pdf.paragraph(book.title, M, 94, inner, { size: 34, bold: true, maxLines: 2, leading: 38 });
  pdf.text([book.author, book.genres.join(' · '), `${book.scenes.length} ${l.scenes.toLowerCase()}`].filter(Boolean).join('   ·   '), M, y, { size: 11, color: MUTED });
  over(l.strip, M, 210); strip(M, 224, inner, 150);
  over(l.master, M, 398); chips(book.master, M, 412, inner, 100, { size: 8.5 });

  // ── dirección de color ──
  open(l.direction);
  over(l.genre, M, 72); pdf.paragraph(`${book.genres.join(' · ')}. ${book.look}. ${book.direction}.`, M, 86, 370, { size: 10, color: '#3f3f46', maxLines: 5 });
  if (book.synopsis) { over(l.synopsis, M + 400, 72); pdf.paragraph(book.synopsis, M + 400, 86, inner - 400, { size: 9.5, color: '#3f3f46', maxLines: 8 }); }
  [l.temperature, l.key, l.contrast, l.saturation, l.harmony].forEach((k, i) => { const x = M + i * (inner / 5); pdf.rect(x, 200, inner / 5 - 8, 46, { stroke: LINE, radius: 9 }); over(k, x + 10, 210); pdf.paragraph(facts(book.metrics)[i], x + 10, 224, inner / 5 - 26, { size: 11, bold: true, maxLines: 1 }); });
  over(l.grade, M, 268);
  chips([['shadows', l.shadows], ['midtones', l.midtones], ['highlights', l.highlights]].map(([k, n]) => ({ ...book.grade[k], role: n, share: 1 })), M, 282, 330, 56, { percent: false, role: true });
  [[l.light, book.light], [l.middle, book.middle], [l.dark, book.dark]].forEach(([name, colors], i) => { const yy = 268 + i * 38; if (!colors.length) return; over(name, M + 360, yy); bar(colors, M + 440, yy - 6, inner - 440, 28); });
  over(l.tension, M, 400);
  const peak = Math.max(20, ...book.scenes.map((s) => s.tension));
  let at = M;
  for (const s of book.scenes) { const sw = inner * s.seconds / book.seconds, h = 130 * s.tension / peak; pdf.rect(at, 548 - h, Math.max(0.6, sw - 0.4), h, { fill: s.swatches[0].hex }); pdf.rect(at, 548 - h - 3, Math.max(0.6, sw - 0.4), 3, { fill: s.swatches[4].hex }); at += sw; }
  pdf.rect(M, 548, inner, 1, { fill: INK });

  // ── actos ──
  open(l.acts);
  book.acts.forEach((a, i) => { const yy = 70 + i * 126; pdf.text(a.name, M, yy, { size: 12, bold: true }); pdf.text(`${l.scenes} ${a.from}–${a.to} · ${lang === 'en' ? 'tension' : 'tensión'} ${a.tension}/100`, M, yy + 18, { size: 8.5, color: MUTED }); pdf.paragraph(facts(a.metrics).join(' · '), M, yy + 34, 150, { size: 8.5, color: '#3f3f46', maxLines: 4 }); chips(a.colors, M + 180, yy, inner - 180, 74); });

  // ── localizaciones, 4 por página ──
  book.places.forEach((p, i) => {
    if (i % 4 === 0) open(l.places);
    const yy = 70 + (i % 4) * 126;
    pdf.paragraph(p.name.charAt(0).toUpperCase() + p.name.slice(1), M, yy, 165, { size: 12, bold: true, maxLines: 2 });
    pdf.paragraph(`${l.scenes}: ${p.scenes.join(', ')}`, M, yy + 32, 160, { size: 8, color: MUTED, maxLines: 3 });
    pdf.paragraph(facts(p.metrics).slice(0, 3).join(' · '), M, yy + 68, 160, { size: 8, color: '#3f3f46', maxLines: 2 });
    chips(p.colors, M + 180, yy, inner - 180, 74);
  });

  // ── vestuario, 4 por página ──
  book.characters.forEach((c, i) => {
    if (i % 4 === 0) open(l.characters);
    const yy = 70 + (i % 4) * 126;
    pdf.text(c.name, M, yy, { size: 13, bold: true });
    pdf.paragraph(`${l.scenes}: ${c.scenes.join(', ')}`, M, yy + 20, 160, { size: 8, color: MUTED, maxLines: 3 });
    over(l.against, M, yy + 58); bar(c.background, M, yy + 70, 150, 18);
    chips(c.colors, M + 180, yy, inner - 180, 62, { percent: false, role: true });
  });

  // ── escenas, 3 por página ──
  book.scenes.forEach((s, i) => {
    if (i % 3 === 0) open(l.scenes);
    const yy = 68 + (i % 3) * 168;
    pdf.paragraph(`${s.number}. ${s.heading}`, M, yy, 330, { size: 11.5, bold: true, maxLines: 1 });
    pdf.text(`${s.place} · ${emotionLabel(s.emotion, lang)} · ${lang === 'en' ? 'tension' : 'tensión'} ${s.tension}/100`, W - M, yy + 1, { size: 8.5, color: MUTED, align: 'right' });
    chips(s.swatches, M, yy + 18, 420, 58, { role: true, size: 7 });
    pdf.paragraph(s.reason, M + 440, yy + 18, inner - 440, { size: 8.5, color: '#3f3f46', maxLines: 6 });
    pdf.paragraph(`${l.lighting}: ${s.lighting}`, M + 440, yy + 94, inner - 440, { size: 8, bold: true, maxLines: 2 });
    pdf.paragraph(facts(s.metrics).join(' · '), M + 440, yy + 118, inner - 440, { size: 7.5, color: MUTED, maxLines: 2 });
    pdf.paragraph(`«${s.quote}»`, M, yy + 130, 420, { size: 8, color: FAINT, maxLines: 2 });
    pdf.rect(M, yy + 158, inner, 0.6, { fill: LINE });
  });

  // ── referencias ──
  images.forEach((ref, i) => {
    if (i % 6 === 0) open(l.refs);
    const col = i % 3, row = Math.floor((i % 6) / 3), w = (inner - 32) / 3, x = M + col * (w + 16), yy = 70 + row * 252;
    const k = Math.min(w / ref.jpeg.w, 180 / ref.jpeg.h);
    pdf.image(ref.jpeg, x, yy, ref.jpeg.w * k, ref.jpeg.h * k);
    bar(ref.colors, x, yy + 188, w, 20); pdf.paragraph(ref.name, x, yy + 214, w, { size: 8.5, bold: true, maxLines: 1 });
    pdf.text(ref.colors.slice(0, 5).map((c) => c.hex.toUpperCase()).join('  '), x, yy + 227, { size: 7, color: MUTED });
  });
  return pdf.build();
}
