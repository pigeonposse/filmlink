/**
 * generate-film-dossier-pdf.ts — 35-40 page editorial PDF for the film dossier.
 *
 * Same minimalist, flowing layout as the screenplay-deep report: no boxes, no
 * charts, clean A4 with generous margins. Each of the nine sections opens on its
 * own page so the report reads like a real dossier de venta.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { FilmDossier } from '@/lib/lenses/cinema/film-dossier';
import { materialize } from '@/lib/pipeline/generation-phase';

const INK = '#1A1A1A', DARK = '#333', GRAY = '#666', LIGHT = '#999', RULE = '#E5E5E5';
const PW = 595.28, PH = 841.89, MARGIN = 56, MTOP = 70, MBOT = 64, CW = PW - MARGIN * 2;
const CB = PH - MBOT;

function pipe(doc: PDFKit.PDFDocument, p: string): Promise<void> {
  return new Promise((res, rej) => { const s = createWriteStream(p); doc.pipe(s); s.on('finish', res); s.on('error', rej); doc.on('error', rej); });
}
function ensure(d: PDFKit.PDFDocument, y: number, need = 60): number { return y + need > CB ? (d.addPage(), MTOP) : y; }
function divider(d: PDFKit.PDFDocument, y: number): number { d.rect(MARGIN, y, CW, 0.4).fill(RULE); return y + 1; }
function label(d: PDFKit.PDFDocument, t: string, y: number): number {
  y = ensure(d, y, 22); d.fontSize(7).font('Helvetica').fillColor(LIGHT).text(t.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1.3 }); return d.y + 5;
}
function para(d: PDFKit.PDFDocument, t: string, y: number, size = 10.5, color = DARK): number {
  if (!t) return y; d.fontSize(size).font('Helvetica'); const h = d.heightOfString(t, { width: CW, lineGap: 3 });
  y = ensure(d, y, Math.min(h, 120) + 8); d.fillColor(color).text(t, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 }); return d.y + 9;
}
function lblPara(d: PDFKit.PDFDocument, l: string, t: string, y: number): number {
  if (!t) return y; d.fontSize(9.5).font('Helvetica'); const h = d.heightOfString(t, { width: CW, lineGap: 2.5 });
  y = ensure(d, y, Math.min(h, 90) + 18); d.fontSize(6.5).font('Helvetica-Bold').fillColor(LIGHT).text(l.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1 });
  y = d.y + 3; d.fontSize(9.5).font('Helvetica').fillColor(DARK).text(t, MARGIN, y, { width: CW, align: 'justify', lineGap: 2.5 }); return d.y + 8;
}
function bullet(d: PDFKit.PDFDocument, t: string, y: number): number {
  if (!t) return y; d.fontSize(9.5).font('Helvetica'); const h = d.heightOfString(t, { width: CW - 16, lineGap: 2.5 });
  y = ensure(d, y, h + 7); d.fillColor(GRAY).text('—', MARGIN, y, { width: 12 }); d.fillColor(DARK).text(t, MARGIN + 16, y, { width: CW - 16, align: 'justify', lineGap: 2.5 }); return d.y + 6;
}
function bullets(d: PDFKit.PDFDocument, l: string, items: string[], y: number): number {
  if (!items?.length) return y; y = label(d, l, y); for (const it of items) y = bullet(d, it, y); return y + 6;
}
function heading(d: PDFKit.PDFDocument, t: string, y: number, size = 13): number {
  if (!t) return y; d.fontSize(size).font('Helvetica-Bold'); const h = d.heightOfString(t, { width: CW });
  y = ensure(d, y, h + 64); d.fillColor(INK).text(t, MARGIN, y, { width: CW }); return d.y + 4;
}

export async function generateFilmDossierPdf(dossier: FilmDossier, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  dossier = materialize(dossier);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-dossier.pdf`);
  const logo = (() => { const a = assetPath('logo-full.png'); const b = assetPath('logo-full.png'); return existsSync(a) ? a : b; })();

  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const done = pipe(doc, out);
  const stamp = () => doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('FILMLINK', PW - MARGIN - 180, 30, { width: 180, align: 'right', characterSpacing: 0.8 });
  const section = (title: string, sub?: string): number => {
    doc.addPage(); stamp(); let y = MTOP;
    doc.fontSize(21).font('Helvetica-Bold').fillColor(INK).text(title, MARGIN, y, { width: CW }); y = doc.y + 3;
    if (sub) { doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text(sub, MARGIN, y, { width: CW }); y = doc.y; }
    y += 10; y = divider(doc, y); return y + 14;
  };

  // ── COVER ────────────────────────────────────────────────────────────────────
  doc.addPage(); let y = MTOP;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), MARGIN, y, { height: 26 }); } catch { /* */ } }
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('DOSSIER DE PROYECTO', PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });
  y += 120;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(dossier.title || 'Dossier de Proyecto', MARGIN, y, { width: CW }); y = doc.y + 12;
  if (dossier.tagline_hero) { doc.fontSize(13).font('Helvetica-Oblique').fillColor(GRAY).text(`"${dossier.tagline_hero}"`, MARGIN, y, { width: CW }); y = doc.y + 26; }
  y = divider(doc, y); y += 14;
  if (dossier.loglines?.[0]?.text) { y = label(doc, 'Logline', y); y = para(doc, dossier.loglines[0].text, y, 12); }
  y += 40;
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('Informe profesional de desarrollo — material base para tu dossier de venta. Generado por filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── a) LOGLINE ────────────────────────────────────────────────────────────────
  y = section('Logline', 'Tres enfoques de una misma historia');
  dossier.loglines?.forEach((l, i) => {
    y = heading(doc, `Logline ${i + 1}`, y, 12);
    y = para(doc, l.text, y, 11, INK);
    y = lblPara(doc, 'Por qué funciona', l.angle, y);
    y += 4;
  });

  // ── b) SINOPSIS ───────────────────────────────────────────────────────────────
  y = section('Sinopsis', 'Corta y tratamiento largo');
  y = heading(doc, 'Sinopsis corta', y, 12);
  y = para(doc, dossier.synopsis_short, y, 10.5);
  y = heading(doc, 'Tratamiento (sinopsis larga)', y, 12);
  y = para(doc, dossier.synopsis_long, y, 10.5);

  // ── c) PROFUNDIDAD NARRATIVA Y TEMÁTICA ─────────────────────────────────────────
  y = section('Profundidad narrativa y temática', 'Escaleta de beats · temas universales y subtexto');
  y = heading(doc, 'Beat sheet', y, 12);
  dossier.beat_sheet?.forEach((b) => {
    y = lblPara(doc, `${b.beat}${b.page ? ` · ${b.page}` : ''}`, b.description, y);
  });
  y = heading(doc, 'Temas universales y subtexto', y, 12);
  dossier.themes?.forEach((t) => {
    y = heading(doc, t.theme, y, 10.5);
    y = lblPara(doc, 'Cómo aparece', t.how_it_appears, y);
    y = lblPara(doc, 'Subtexto', t.subtext, y);
  });

  // ── d) NOTA DE INTENCIÓN DEL DIRECTOR ────────────────────────────────────────────
  y = section('Nota de intención del director', 'El porqué del proyecto');
  y = para(doc, dossier.directors_note, y, 11, DARK);

  // ── e) PERSONAJES ─────────────────────────────────────────────────────────────
  y = section('Descripción de personajes', 'Perfiles, arcos y casting ideal');
  dossier.characters?.forEach((c) => {
    y = heading(doc, `${c.name}${c.role ? `  ·  ${c.role}` : ''}`, y, 12.5);
    if (c.one_line) { doc.fontSize(9.5).font('Helvetica-Oblique').fillColor(GRAY); const h = doc.heightOfString(c.one_line, { width: CW }); y = ensure(doc, y, h + 6); doc.text(c.one_line, MARGIN, y, { width: CW }); y = doc.y + 6; }
    y = lblPara(doc, 'Psicología', c.psychology, y);
    y = lblPara(doc, 'Motivación', c.motivation, y);
    y = lblPara(doc, 'Arco', c.arc, y);
    y = lblPara(doc, 'Casting ideal', c.ideal_casting, y);
    y += 6;
  });

  // ── f) PROPUESTA VISUAL Y SONORA ─────────────────────────────────────────────────
  y = section('Propuesta visual y sonora', 'Moodboard · look & feel');
  y = heading(doc, 'Películas de referencia', y, 12);
  y = label(doc, '20 títulos afines y la influencia que tomamos de cada uno', y);
  dossier.similar_films?.forEach((f) => {
    y = bullet(doc, `${f.title}${f.year ? ` (${f.year})` : ''} — ${f.influence}`, y);
  });
  y += 4;
  y = heading(doc, 'Paleta cromática', y, 12);
  if (dossier.palette?.colours?.length) y = lblPara(doc, 'Colores', dossier.palette.colours.join(' · '), y);
  y = lblPara(doc, 'Descripción', dossier.palette?.description ?? '', y);
  y = lblPara(doc, 'Justificación', dossier.palette?.rationale ?? '', y);
  y = heading(doc, 'Estilo de cámara e iluminación', y, 12);
  y = lblPara(doc, 'Cámara', dossier.camera_style, y);
  y = lblPara(doc, 'Iluminación', dossier.lighting, y);
  y = lblPara(doc, 'Diseño de producción', dossier.production_design, y);
  y = lblPara(doc, 'Sonido y música', dossier.sound_music, y);

  // ── g) FORMATO Y FICHA TÉCNICA ────────────────────────────────────────────────
  y = section('Formato y ficha técnica', 'Los datos duros del proyecto');
  const ts = dossier.tech_sheet;
  if (ts) {
    y = lblPara(doc, 'Género', ts.genre, y);
    y = lblPara(doc, 'Subgénero', ts.subgenre, y);
    y = lblPara(doc, 'Formato', ts.format, y);
    y = lblPara(doc, 'Duración estimada', ts.runtime, y);
    y = lblPara(doc, 'Idioma', ts.language, y);
    y = lblPara(doc, 'Localizaciones', ts.locations, y);
    y = lblPara(doc, 'Formato de grabación', ts.shooting_format, y);
    y = lblPara(doc, 'Relación de aspecto', ts.aspect_ratio, y);
  }

  // ── h) PÚBLICO OBJETIVO Y MERCADO ─────────────────────────────────────────────────
  y = section('Público objetivo y mercado', 'Target & benchmarking');
  y = heading(doc, 'Público objetivo', y, 12);
  y = para(doc, dossier.target_audience, y, 10.5);
  y = heading(doc, 'Referencias comerciales de éxito', y, 12);
  dossier.market_benchmarks?.forEach((m) => {
    y = lblPara(doc, m.title, m.why, y);
  });

  // ── i) ELEMENTOS COMERCIALES Y DE VENTA ──────────────────────────────────────────
  y = section('Elementos comerciales y de venta', 'Gancho · taglines · festivales y distribución');
  y = heading(doc, 'Propuesta única de venta (USP)', y, 12);
  y = para(doc, dossier.usp, y, 11, INK);
  y = bullets(doc, 'Taglines', dossier.taglines ?? [], y);
  y = heading(doc, 'Estrategia de festivales', y, 12);
  y = para(doc, dossier.festival_strategy, y, 10.5);
  y = heading(doc, 'Estrategia de distribución', y, 12);
  y = para(doc, dossier.distribution_strategy, y, 10.5);

  doc.end();
  await done;
  return out;
}
