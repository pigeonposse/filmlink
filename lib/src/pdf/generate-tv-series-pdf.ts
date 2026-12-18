/**
 * generate-tv-series-pdf.ts — editorial PDF for the "Generate a TV series"
 * bible. Same minimalist flowing layout as the sequel/world reports. Cover +
 * synopses + concept + characters, then ~3 pages per episode (synopsis,
 * escaleta, character acts), closing with the reference concepts.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { TvSeriesBible } from '@/lib/lenses/cinema/tv-series';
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

export async function generateTvSeriesPdf(bible: TvSeriesBible, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  bible = materialize(bible);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-tvseries.pdf`);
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
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('TV SERIES BIBLE', PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });
  y += 120;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(bible.title || 'TV Series', MARGIN, y, { width: CW }); y = doc.y + 12;
  if (bible.taglines?.[0]) { doc.fontSize(13).font('Helvetica-Oblique').fillColor(GRAY).text(bible.taglines[0], MARGIN, y, { width: CW }); y = doc.y + 18; }
  doc.fontSize(10).font('Helvetica').fillColor(GRAY).text(`${bible.genre} · ${bible.format}`, MARGIN, y, { width: CW }); y = doc.y + 14;
  y = divider(doc, y); y += 14;
  y = label(doc, 'Short synopsis', y);
  y = para(doc, bible.synopsis_short ?? '', y, 11);
  if (bible.taglines?.length > 1) y = bullets(doc, 'Taglines', bible.taglines.slice(1), y);
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('Complete season bible: synopses, concept, characters, per-episode beat sheets and references. Generated by filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── Sinopsis larga ───────────────────────────────────────────────────────────
  y = section('Long synopsis', 'The full season, act by act — ending included');
  y = para(doc, bible.synopsis_long ?? '', y);

  // ── Concepto de la serie ─────────────────────────────────────────────────────
  y = section('Series concept', 'The engine that generates episodes');
  y = lblPara(doc, 'Premise engine', bible.concept?.premise_engine ?? '', y);
  y = lblPara(doc, 'Tone', bible.concept?.tone ?? '', y);
  y = lblPara(doc, 'The world', bible.concept?.world ?? '', y);
  y = bullets(doc, 'Season themes', bible.concept?.themes ?? [], y);

  // ── Personajes y sus tramas ──────────────────────────────────────────────────
  y = section('Characters and their threads', 'Season-long arcs');
  for (const c of bible.characters ?? []) {
    y = heading(doc, `${c.name} — ${c.role}`, y, 12);
    y = lblPara(doc, 'Who they are', c.description, y);
    y = lblPara(doc, 'Their season thread', c.season_thread, y);
    y += 4;
  }

  // ── Episodios (≈3 hojas por episodio) ────────────────────────────────────────
  for (const ep of bible.episodes ?? []) {
    // Hoja 1: sinopsis del episodio
    y = section(`Episode ${ep.number} — ${ep.title}`, 'Episode synopsis');
    y = para(doc, ep.synopsis ?? '', y, 11);
    y = lblPara(doc, ep.number === (bible.episodes?.length ?? 0) ? 'Season close' : 'Ending hook', ep.ending_hook ?? '', y);

    // Hoja 2: escaleta
    y = section(`Episode ${ep.number} — Beat sheet`, 'Everything that happens, in order, with threads and characters');
    (ep.beats ?? []).forEach((bt, i) => {
      y = bullet(doc, `${i + 1}. ${bt.beat}`, y);
      const meta = [bt.thread, bt.characters?.length ? bt.characters.join(', ') : ''].filter(Boolean).join(' · ');
      if (meta) {
        doc.fontSize(8.5).font('Helvetica-Oblique');
        const h = doc.heightOfString(meta, { width: CW - 32, lineGap: 2 });
        y = ensure(doc, y, h + 6);
        doc.fillColor(GRAY).text(meta, MARGIN + 32, y, { width: CW - 32, lineGap: 2 });
        y = doc.y + 6;
      }
    });

    // Hoja 3: personajes y sus actos en el episodio
    y = section(`Episode ${ep.number} — Characters in the episode`, 'What each one does and how their thread moves');
    for (const ca of ep.character_acts ?? []) y = lblPara(doc, ca.name, ca.acts, y);
  }

  // ── Conceptos de referencia ──────────────────────────────────────────────────
  y = section('Reference concepts', 'Films, series and music for the ambience');
  y = heading(doc, 'Films', y, 12);
  for (const r of bible.references?.films ?? [])  y = lblPara(doc, r.title, r.why, y);
  y = heading(doc, 'Series', y, 12);
  for (const r of bible.references?.series ?? []) y = lblPara(doc, r.title, r.why, y);
  y = heading(doc, 'Music', y, 12);
  for (const r of bible.references?.music ?? [])  y = lblPara(doc, r.title, r.why, y);

  doc.end();
  await done;
  return out;
}
