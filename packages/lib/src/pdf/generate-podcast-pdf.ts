/**
 * generate-podcast-pdf.ts — 40-60 page podcast bible PDF. Same editorial layout
 * as the other reports: cover, strategy & branding, master run-sheet, then a
 * per-episode production sheet (titles, hook, run-sheet, verified-facts annex
 * with real links, show notes, clip planner) and a closing note.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { PodcastBible, RunSheetBlock } from '@/lib/lenses/cinema/podcast';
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
function runsheet(d: PDFKit.PDFDocument, blocks: RunSheetBlock[] | undefined, y: number): number {
  for (const b of blocks ?? []) y = lblPara(d, `${b.time} · ${b.segment}`, b.detail, y);
  return y;
}

export async function generatePodcastPdf(bible: PodcastBible, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  bible = materialize(bible);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-podcastbible.pdf`);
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
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('PODCAST BIBLE', PW - MARGIN - 200, y + 6, { width: 200, align: 'right', characterSpacing: 1 });
  y += 120;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(bible.title || 'Podcast Bible', MARGIN, y, { width: CW }); y = doc.y + 12;
  doc.fontSize(10).font('Helvetica').fillColor(GRAY).text(bible.format ?? '', MARGIN, y, { width: CW }); y = doc.y + 14;
  y = divider(doc, y); y += 14;
  y = lblPara(doc, 'Listener persona', bible.strategy?.listener_persona ?? '', y);
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('Strategy, run-sheet, per-episode sheets and a verified-facts annex. Generated by filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── Block 1: strategy ────────────────────────────────────────────────────────
  const s = bible.strategy;
  y = section('Show strategy & branding', 'Who it is for, and how it stands out');
  y = lblPara(doc, 'Listener persona', s?.listener_persona ?? '', y);
  y = lblPara(doc, 'Differentiation', s?.differentiation ?? '', y);
  y = lblPara(doc, 'Voice & tone guide', s?.voice_tone_guide ?? '', y);
  y = lblPara(doc, 'Music & SFX', s?.music_sfx ?? '', y);

  // ── Block 2: master run-sheet ────────────────────────────────────────────────
  y = section('The master run-sheet', 'The minute-by-minute template of a standard episode');
  y = runsheet(doc, bible.master_run_sheet, y);

  // ── Block 3: per-episode sheets ──────────────────────────────────────────────
  for (const ep of bible.episodes ?? []) {
    y = section(`Episode ${ep.number}`, 'Production sheet');
    y = bullets(doc, 'Title options (SEO)', ep.titles ?? [], y);
    y = lblPara(doc, 'Opening hook (first 40 seconds)', ep.opening_hook ?? '', y);
    y = heading(doc, 'Run-sheet', y, 12);
    y = runsheet(doc, ep.run_sheet, y);

    y = heading(doc, 'Fact-checking annex — verified sources', y, 12);
    if (!ep.verified_facts?.length) {
      y = para(doc, 'No open-source facts retrieved for this episode\'s topics — verify manually before recording.', y, 9.5, GRAY);
    } else {
      for (const f of ep.verified_facts) {
        y = lblPara(doc, `${f.source} · ${f.title}`, f.fact, y);
        y = lblPara(doc, 'Source', f.url, y);
        y += 2;
      }
    }

    y = lblPara(doc, 'Show notes (ready to paste)', ep.show_notes ?? '', y);
    y = heading(doc, 'Micro-content / clip planner', y, 12);
    for (const c of ep.clip_moments ?? []) y = lblPara(doc, c.moment, c.caption, y);
  }

  // ── Note ─────────────────────────────────────────────────────────────────────
  y = section('Note', 'On the verified-facts annex');
  y = para(doc, bible.note ?? '', y, 9.5, GRAY);

  doc.end();
  await done;
  return out;
}
