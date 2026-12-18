/**
 * generate-dossier-pro-pdf.ts — the REAL, laid-out film dossier.
 *
 * Where the Data Generator returns the raw material, this composes a finished,
 * customised dossier de venta: the author's logo, their own images per section,
 * a moodboard grid, chosen page/title/accent colours, orientation, and rounded
 * or square image corners. Template-driven so the layout is consistent and
 * professional; the FilmDossier content fills it.
 */

import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync } from 'fs';
import { join } from 'path';
import type { FilmDossier } from '@/lib/lenses/cinema/film-dossier';
import { materialize } from '@/lib/pipeline/generation-phase';

export type DossierOrientation = 'portrait' | 'landscape';
export type DossierStyle = 'editorial' | 'bold' | 'cinematic';

export interface DossierProImage { data: Buffer }

export interface DossierProOptions {
  orientation: DossierOrientation;
  style: DossierStyle;
  /** Hex colours chosen by the author. */
  colors: { page: string; title: string; accent: string };
  /** Rounded image corners when true. */
  roundedImages: boolean;
  /** The author's logo (PNG/JPG), shown on the cover and footer. */
  logo?: Buffer;
  /** A hero/cover image behind the title (full-bleed). */
  cover?: Buffer;
  /** Cover footer line the author can set — creators, year, production co. */
  coverFooter?: string;
  /** Images per section id (logline, synopsis, characters, moodboard, …). */
  sectionImages?: Record<string, DossierProImage[]>;
  /** Images for the dedicated moodboard grid. */
  moodboard?: Buffer[];
  /** Language of the section headers ('es' | 'en'). Content language comes from
   *  the dossier itself; this only localises the structural labels. */
  lang?: string;
}

/** Canonical dossier sections — the id is used for per-section images. */
export const DOSSIER_SECTIONS: { id: string; en: string; es: string }[] = [
  { id: 'logline',        en: 'Logline',              es: 'Logline' },
  { id: 'synopsis',       en: 'Synopsis',             es: 'Sinopsis' },
  { id: 'narrative',      en: 'Narrative & theme',    es: 'Narrativa y tema' },
  { id: 'characters',     en: 'Characters',           es: 'Personajes' },
  { id: 'visual',         en: 'Visual & sound',       es: 'Propuesta visual y sonora' },
  { id: 'tech',           en: 'Technical sheet',      es: 'Ficha técnica' },
  { id: 'market',         en: 'Target & market',      es: 'Público y mercado' },
  { id: 'sales',          en: 'Commercial & sales',   es: 'Comercial y ventas' },
  { id: 'directors_note', en: "Director's note",      es: 'Nota del director' },
];

const STYLE_FONT: Record<DossierStyle, { title: string; body: string }> = {
  editorial: { title: 'Helvetica-Bold', body: 'Helvetica' },
  bold:      { title: 'Helvetica-Bold', body: 'Helvetica' },
  cinematic: { title: 'Times-Bold',     body: 'Times-Roman' },
};

/** Readable ink for text on a coloured page. */
function readableInk(pageHex: string): string {
  const h = pageHex.replace('#', '');
  const r = parseInt(h.slice(0, 2) || 'ff', 16), g = parseInt(h.slice(2, 4) || 'ff', 16), b = parseInt(h.slice(4, 6) || 'ff', 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? '#1A1A1A' : '#F5F5F5';
}

export async function generateDossierProPdf(
  dossier: FilmDossier,
  opts: DossierProOptions,
  filename: string,
  outputDir: string,
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  dossier = materialize(dossier);
  mkdirSync(outputDir, { recursive: true });
  const path = join(outputDir, `${filename}-dossier.pdf`);

  const PW = opts.orientation === 'landscape' ? 841.89 : 595.28;
  const PH = opts.orientation === 'landscape' ? 595.28 : 841.89;
  const M = 54, CW = PW - M * 2, CB = PH - 60;
  const font = STYLE_FONT[opts.style] ?? STYLE_FONT.editorial;
  const ink = readableInk(opts.colors.page);
  const muted = ink === '#1A1A1A' ? '#666' : '#B8B8B8';

  const doc = new PDFDocument({ size: [PW, PH], margin: 0, autoFirstPage: false });
  const done = new Promise<void>((res, rej) => {
    const s = createWriteStream(path); doc.pipe(s); s.on('finish', res); s.on('error', rej); doc.on('error', rej);
  });

  // Paint the page background on every new page.
  const paintBg = () => { if (opts.colors.page.toLowerCase() !== '#ffffff') doc.save().rect(0, 0, PW, PH).fill(opts.colors.page).restore(); };
  const newPage = () => { doc.addPage(); paintBg(); };

  // Content pages carry a discreet centred page number (the cover does not).
  let pageNum = 0;
  const stampFooter = () => {
    pageNum++;
    doc.save();
    doc.rect(PW / 2 - 9, PH - 40, 18, 0.4).fill(muted);
    doc.font(font.body).fontSize(8).fillColor(muted).text(String(pageNum), M, PH - 33, { width: CW, align: 'center' });
    doc.restore();
  };
  const contentPage = () => { newPage(); stampFooter(); };

  // Rounded/square image inside a box, cover-fit, fail-soft.
  const drawImage = (buf: Buffer, x: number, y: number, w: number, h: number) => {
    try {
      doc.save();
      if (opts.roundedImages) doc.roundedRect(x, y, w, h, Math.min(w, h) * 0.06).clip();
      else doc.rect(x, y, w, h).clip();
      doc.image(buf, x, y, { cover: [w, h], align: 'center', valign: 'center' });
      doc.restore();
    } catch { doc.restore(); doc.save().rect(x, y, w, h).fill('#EDEDED').restore(); }
  };

  const ensure = (y: number, need = 80): number => (y + need > CB ? (contentPage(), 64) : y);

  // ── Cover ──────────────────────────────────────────────────────────────────
  // Professional composition: full-bleed image with a legibility scrim, the logo
  // CENTERED with generous breathing room, the title and tagline centred in the
  // lower third, and an optional credits footer. No corner-stamped clutter.
  newPage();
  if (opts.cover) {
    drawImage(opts.cover, 0, 0, PW, PH);                       // full bleed
    // Vertical scrim so light cover text stays readable over any image.
    const scrim = doc.linearGradient(0, PH * 0.35, 0, PH);
    scrim.stop(0, opts.colors.page, 0).stop(1, opts.colors.page, 0.9);
    doc.save().rect(0, 0, PW, PH).fill(scrim).restore();
    // A soft top scrim for the logo too.
    const top = doc.linearGradient(0, 0, 0, PH * 0.22);
    top.stop(0, opts.colors.page, 0.55).stop(1, opts.colors.page, 0);
    doc.save().rect(0, 0, PW, PH * 0.22).fill(top).restore();
  }
  // Logo — centred, with air. Fit inside a generous box near the top.
  if (opts.logo) {
    try { doc.image(opts.logo, M, 54, { fit: [CW, 54], align: 'center', valign: 'center' }); } catch { /* */ }
  }
  // Title block, centred, lower third (or centre of a plain cover).
  const titleY = opts.cover ? PH * 0.60 : PH * 0.38;
  doc.font(font.title).fontSize(opts.orientation === 'landscape' ? 44 : 36).fillColor(opts.colors.title)
    .text((dossier.title || 'Dossier de Proyecto').toUpperCase(), M, titleY, { width: CW, align: 'center', characterSpacing: 1 });
  let cy = doc.y + 16;
  // Centred accent rule between title and tagline.
  doc.save().rect(PW / 2 - 24, cy, 48, 2.5).fill(opts.colors.accent).restore();
  cy += 18;
  if (dossier.tagline_hero) {
    doc.font(font.body).fontSize(13.5).fillColor(opts.colors.accent)
      .text(`"${dossier.tagline_hero}"`, M, cy, { width: CW, align: 'center' });
  }
  // Credits footer — centred, small, well below the tagline.
  if (opts.coverFooter) {
    doc.font(font.body).fontSize(9).fillColor(muted)
      .text(opts.coverFooter, M, PH - 62, { width: CW, align: 'center', lineGap: 2 });
  }

  // ── Section helper ───────────────────────────────────────────────────────────
  const sectionTitle = (title: string, sub?: string): number => {
    contentPage(); let y = 64;
    doc.save().rect(M, y + 2, 30, 4).fill(opts.colors.accent).restore();
    doc.font(font.title).fontSize(opts.orientation === 'landscape' ? 26 : 22).fillColor(opts.colors.title)
      .text(title, M, y + 12, { width: CW });
    y = doc.y + 4;
    if (sub) { doc.font(font.body).fontSize(9.5).fillColor(muted).text(sub, M, y, { width: CW }); y = doc.y; }
    return y + 14;
  };
  const para = (t: string, y: number, size = 10.5): number => {
    if (!t) return y;
    doc.font(font.body).fontSize(size).fillColor(ink);
    const h = doc.heightOfString(t, { width: CW, lineGap: 3 });
    y = ensure(y, Math.min(h, 140) + 8);
    doc.text(t, M, y, { width: CW, align: 'justify', lineGap: 3 });
    return doc.y + 10;
  };
  // Place a section's author images in a row.
  const sectionImgs = (id: string, y: number): number => {
    const imgs = opts.sectionImages?.[id] ?? [];
    if (imgs.length === 0) return y;
    const gap = 12, cols = Math.min(imgs.length, opts.orientation === 'landscape' ? 3 : 2);
    const w = (CW - gap * (cols - 1)) / cols, h = w * 0.62;
    y = ensure(y, h + 14);
    imgs.slice(0, cols).forEach((im, i) => drawImage(im.data, M + i * (w + gap), y, w, h));
    return y + h + 16;
  };

  // ── Sections (all nine, filled, each with optional author images) ────────────
  const es = (opts.lang ?? 'es').toLowerCase().startsWith('es');
  const H = (id: string) => { const s = DOSSIER_SECTIONS.find(x => x.id === id)!; return es ? s.es : s.en; };
  const T = (en: string, esT: string) => (es ? esT : en);
  const heading = (t: string, y: number): number => {
    y = ensure(y, 40);
    doc.font(font.title).fontSize(13).fillColor(opts.colors.title).text(t, M, y, { width: CW });
    return doc.y + 4;
  };

  // a) Logline
  let y = sectionTitle(H('logline'), T('Three angles on one story', 'Tres enfoques de una misma historia'));
  y = sectionImgs('logline', y);
  for (const l of dossier.loglines ?? []) { y = para(l.text, y, 12); y = para(l.angle, y, 9.5); }

  // b) Synopsis
  y = sectionTitle(H('synopsis'), T('Short & full treatment', 'Corta y tratamiento largo'));
  y = sectionImgs('synopsis', y);
  y = para(dossier.synopsis_short, y, 11.5);
  y = para(dossier.synopsis_long, y);

  // c) Narrative depth & theme
  y = sectionTitle(H('narrative'), T('Beat sheet · themes & subtext', 'Escaleta · temas y subtexto'));
  y = sectionImgs('narrative', y);
  for (const b of dossier.beat_sheet ?? []) {
    y = heading(`${b.beat}${b.page ? `  ·  ${b.page}` : ''}`, y);
    y = para(b.description, y, 9.5);
  }
  for (const th of dossier.themes ?? []) { y = heading(th.theme, y); y = para(th.how_it_appears, y, 9.5); y = para(th.subtext, y, 9); }

  // e) Characters
  y = sectionTitle(H('characters'));
  y = sectionImgs('characters', y);
  for (const c of dossier.characters ?? []) {
    y = heading(`${c.name} — ${c.role}`, y);
    y = para(c.one_line, y, 10); y = para(c.arc, y, 9.5);
  }

  // f) Visual & sound proposal
  y = sectionTitle(H('visual'), T('Moodboard · look & feel', 'Moodboard · look & feel'));
  y = sectionImgs('visual', y);
  y = para(dossier.palette?.description ?? '', y);
  const cols = (dossier.palette?.colours ?? []).slice(0, 6);
  if (cols.length) {
    const sw = 60, gap = 10; y = ensure(y, 44);
    cols.forEach((name, i) => {
      const x = M + i * (sw + gap);
      doc.save().roundedRect(x, y, sw, 24, 4).fill(opts.colors.accent).restore();
      doc.font(font.body).fontSize(7).fillColor(ink).text(String(name).slice(0, 12), x, y + 30, { width: sw, align: 'center' });
    });
    y += 52;
  }
  y = para(dossier.camera_style, y, 9.5);
  y = para(dossier.lighting, y, 9.5);
  y = para(dossier.production_design, y, 9.5);
  y = para(dossier.sound_music, y, 9.5);

  // g) Technical sheet
  const ts = dossier.tech_sheet;
  if (ts) {
    y = sectionTitle(H('tech'));
    const rows: [string, string][] = [
      [T('Genre', 'Género'), `${ts.genre}${ts.subgenre ? ` / ${ts.subgenre}` : ''}`],
      [T('Runtime', 'Duración'), ts.runtime], [T('Format', 'Formato'), ts.format],
      [T('Language', 'Idioma'), ts.language], [T('Locations', 'Localizaciones'), ts.locations],
      [T('Shooting format', 'Formato de rodaje'), ts.shooting_format], [T('Aspect ratio', 'Relación de aspecto'), ts.aspect_ratio],
    ];
    for (const [k, v] of rows) {
      if (!v) continue;
      y = ensure(y, 20);
      doc.font(font.body).fontSize(8).fillColor(muted).text(k.toUpperCase(), M, y, { width: 150, characterSpacing: 0.6 });
      doc.font(font.body).fontSize(10).fillColor(ink).text(v, M + 155, y, { width: CW - 155 });
      y = doc.y + 6;
    }
  }

  // h) Target & market
  y = sectionTitle(H('market'));
  y = sectionImgs('market', y);
  y = para(dossier.target_audience, y);
  for (const b of dossier.market_benchmarks ?? []) { y = heading(b.title, y); y = para(b.why, y, 9.5); }

  // i) Commercial & sales
  y = sectionTitle(H('sales'));
  y = sectionImgs('sales', y);
  y = para(dossier.usp, y, 11);
  for (const t of (dossier.taglines ?? []).slice(0, 10)) y = para(`“${t}”`, y, 10);
  y = para(dossier.festival_strategy, y, 9.5);
  y = para(dossier.distribution_strategy, y, 9.5);

  // ── Moodboard grid page ──────────────────────────────────────────────────────
  if (opts.moodboard && opts.moodboard.length) {
    sectionTitle('Moodboard');
    const cols2 = opts.orientation === 'landscape' ? 4 : 3, gap = 10;
    const w = (CW - gap * (cols2 - 1)) / cols2, h = w;
    let gx = M, gy = 110, count = 0;
    for (const im of opts.moodboard) {
      if (count > 0 && count % cols2 === 0) { gx = M; gy += h + gap; }
      if (gy + h > CB) { contentPage(); gx = M; gy = 64; }
      drawImage(im, gx, gy, w, h);
      gx += w + gap; count++;
    }
  }

  // Director's note closes it.
  if (dossier.directors_note) { y = sectionTitle(H('directors_note')); y = sectionImgs('directors_note', y); para(dossier.directors_note, y, 11); }

  doc.end();
  await done;
  return path;
}
