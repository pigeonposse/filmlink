/**
 * generate-book-launch-pdf.ts — sales & marketing dossier for the "Book Launch
 * Campaigner". Same minimalist editorial layout as the other reports: cover,
 * positioning, store assets, ad campaigns, launch timeline.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { BookLaunchDossier } from '@/lib/lenses/narrative/book-launch';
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

export async function generateBookLaunchPdf(dx: BookLaunchDossier, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  dx = materialize(dx);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-booklaunch.pdf`);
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
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('BOOK LAUNCH CAMPAIGN', PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });
  y += 120;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(dx.title || 'Book Launch Campaign', MARGIN, y, { width: CW }); y = doc.y + 10;
  if (dx.positioning?.usp) { doc.fontSize(13).font('Helvetica-Oblique').fillColor(GRAY).text(dx.positioning.usp, MARGIN, y, { width: CW }); y = doc.y + 14; }
  doc.fontSize(10).font('Helvetica').fillColor(GRAY).text(dx.genre ?? '', MARGIN, y, { width: CW }); y = doc.y + 14;
  y = divider(doc, y); y += 14;
  y = lblPara(doc, 'The winning angle', dx.positioning?.winning_angle ?? '', y);
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('Positioning, store assets and ad campaigns. Generated by filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── Positioning ──────────────────────────────────────────────────────────────
  const p = dx.positioning;
  y = section('Market positioning', 'Where your book wins, and against whom');
  y = lblPara(doc, 'Precise genre & shelf', p?.genre_precise ?? '', y);
  y = lblPara(doc, 'Unique selling hook', p?.usp ?? '', y);
  y = lblPara(doc, 'Reader persona', p?.reader_persona ?? '', y);
  y = heading(doc, 'Comparable titles', y, 12);
  for (const c of p?.comps ?? []) y = lblPara(doc, `${c.title} — ${c.author}`, c.why, y);
  y = bullets(doc, 'What 5-star readers reward', p?.five_star_wants ?? [], y);
  y = bullets(doc, 'What 1-star readers punish (avoid)', p?.one_star_hates ?? [], y);

  // ── Store assets ─────────────────────────────────────────────────────────────
  const a = dx.assets;
  y = section('Store listing assets', 'Ready to paste into your store');
  y = label(doc, 'Book description (blurb)', y);
  y = para(doc, a?.blurb ?? '', y, 11);
  y = lblPara(doc, 'Short pitch', a?.short_pitch ?? '', y);
  y = bullets(doc, 'Taglines', a?.taglines ?? [], y);
  y = bullets(doc, 'Keywords', a?.keywords ?? [], y);
  y = bullets(doc, 'Recommended categories', a?.categories ?? [], y);

  // ── Campaigns ────────────────────────────────────────────────────────────────
  const c = dx.campaigns;
  y = section('Ad campaigns', 'Copy, hooks and targeting');
  y = heading(doc, 'Amazon Ads', y, 12);
  for (const ad of c?.amazon_ads ?? []) {
    y = lblPara(doc, ad.headline, ad.body, y);
    if (ad.note) y = lblPara(doc, 'Why it works', ad.note, y);
    y += 2;
  }
  y = heading(doc, 'Social hooks (TikTok / Reels / Shorts)', y, 12);
  for (const h of c?.social_hooks ?? []) {
    y = lblPara(doc, `${h.platform} · hook`, h.hook, y);
    y = lblPara(doc, 'Caption', h.caption, y);
    y += 2;
  }
  y = heading(doc, 'Audience targeting', y, 12);
  for (const au of c?.audiences ?? []) y = lblPara(doc, au.label, `${au.who} — ${au.why}`, y);
  y = bullets(doc, 'Comp authors to target', c?.comp_authors ?? [], y);

  // ── Launch timeline ──────────────────────────────────────────────────────────
  y = section('Launch timeline', 'What to do, and when');
  for (const t of c?.launch_timeline ?? []) {
    y = heading(doc, `${t.phase} · ${t.when}`, y, 12);
    for (const act of t.actions ?? []) y = bullet(doc, act, y);
    y += 4;
  }
  y = heading(doc, 'Note', y, 11);
  y = para(doc, dx.note ?? '', y, 9.5, GRAY);

  doc.end();
  await done;
  return out;
}
