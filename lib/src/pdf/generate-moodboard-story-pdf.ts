/**
 * generate-moodboard-story-pdf.ts — editorial PDF for "Moodboard to Story".
 * Same minimalist flowing layout as the other reports: cover, synopsis &
 * premise, characters, world, three-act structure, and the moodboard map that
 * ties every uploaded image to what it became.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { MoodboardStory } from '@/lib/lenses/narrative/moodboard-story';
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

export async function generateMoodboardStoryPdf(story: MoodboardStory, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  story = materialize(story);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-moodboardstory.pdf`);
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
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('STORY FROM A MOODBOARD', PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });
  y += 120;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(story.title || 'Untitled Story', MARGIN, y, { width: CW }); y = doc.y + 10;
  if (story.logline) { doc.fontSize(13).font('Helvetica-Oblique').fillColor(GRAY).text(story.logline, MARGIN, y, { width: CW }); y = doc.y + 14; }
  doc.fontSize(10).font('Helvetica').fillColor(GRAY).text(story.genre ?? '', MARGIN, y, { width: CW }); y = doc.y + 14;
  y = divider(doc, y); y += 14;
  if (story.taglines?.length) y = bullets(doc, 'Taglines', story.taglines, y);
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('A complete story bible grown from your images. Generated by filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── Premise & synopsis ───────────────────────────────────────────────────────
  y = section('Premise & synopsis', 'The story your images tell');
  y = lblPara(doc, 'Premise', story.premise ?? '', y);
  y = label(doc, 'Synopsis', y);
  y = para(doc, story.synopsis ?? '', y, 11);
  y = lblPara(doc, 'Tone', story.tone ?? '', y);
  y = bullets(doc, 'Themes', story.themes ?? [], y);

  // ── Characters ───────────────────────────────────────────────────────────────
  y = section('Characters', 'Who lives in this story');
  for (const c of story.characters ?? []) {
    y = heading(doc, `${c.name} — ${c.role}`, y, 12);
    y = lblPara(doc, 'Who they are', c.description, y);
    y = lblPara(doc, 'Arc', c.arc, y);
    y = lblPara(doc, 'From images', c.from_images, y);
    y += 4;
  }

  // ── World ────────────────────────────────────────────────────────────────────
  y = section('The world', 'Where the story lives');
  y = para(doc, story.world?.summary ?? '', y);
  for (const p of story.world?.places ?? []) y = lblPara(doc, p.name, p.description, y);
  y = lblPara(doc, 'How this world works', story.world?.rules ?? '', y);

  // ── Structure ────────────────────────────────────────────────────────────────
  y = section('Three-act structure', 'The plot, beat by beat');
  y = para(doc, story.structure?.overview ?? '', y);
  for (const b of story.structure?.beats ?? []) {
    y = heading(doc, `${b.act} · ${b.title}`, y, 12);
    y = lblPara(doc, 'What happens', b.what_happens, y);
    y = lblPara(doc, 'Emotional beat', b.emotional_beat, y);
    if (b.from_image) y = lblPara(doc, 'Grew from image', b.from_image, y);
    y += 4;
  }

  // ── Moodboard map ────────────────────────────────────────────────────────────
  y = section('Moodboard map', 'Where each of your images landed');
  for (const m of story.moodboard_map ?? []) y = lblPara(doc, m.filename, m.became, y);
  y = heading(doc, 'Image readings', y, 12);
  for (const s of story.seeds ?? []) {
    y = lblPara(doc, `${s.filename}${s.caption ? ` · "${s.caption}"` : ''}`, s.reading, y);
    if (s.symbol) y = lblPara(doc, 'Symbolic charge', s.symbol, y);
    y += 2;
  }
  y = heading(doc, 'Note', y, 11);
  y = para(doc, story.closing_note ?? '', y, 9.5, GRAY);

  doc.end();
  await done;
  return out;
}
