/**
 * generate-article-illustrations-pdf.ts — Article Illustrations PDF
 *
 * Generates a minimalist white PDF with:
 *   Cover page  — title, author, 8-axis bar chart, color palette, mood keywords
 *   Image pages — one per illustration, full-bleed image + caption bar
 *   Back page   — filmlink.pigeonposse.com branding
 *
 * Style: MINIMALIST WHITE — no full-page dark fills.
 */

import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import { ensureJpeg } from '@/lib/utils/ensure-jpeg';
import type { ArticleAnalysis } from '@/lib/services/article-illustration-analyzer';
import { materialize } from '@/lib/pipeline/generation-phase';

// ── Page dimensions ────────────────────────────────────────────────────────────

const PAGE_SIZES: Record<string, [number, number]> = {
  'a4-portrait':  [595.28, 841.89],
  'a4-landscape': [841.89, 595.28],
  'a5-portrait':  [419.53, 595.28],
  'a5-landscape': [595.28, 419.53],
};

// ── Palette ───────────────────────────────────────────────────────────────────

const C = {
  ink:     '#1a1a1a',
  dark:    '#333333',
  mid:     '#52525b',
  light:   '#999999',
  border:  '#e4e4e7',
  surface: '#f8f8f8',
  white:   '#ffffff',
  accent:  '#4f46e5', // indigo accent for bars
  barDim:  '#e5e7eb',
};

const AXIS_COLORS = ['#7c3aed', '#2563eb', '#0891b2', '#059669', '#d97706', '#ec4899', '#84cc16', '#f97316'];

// ── Logo path ─────────────────────────────────────────────────────────────────

const logoPath = assetPath('logo-full.png');

// ── Helpers ───────────────────────────────────────────────────────────────────

function pipeToFile(doc: PDFKit.PDFDocument, path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = createWriteStream(path);
    doc.pipe(s);
    s.on('finish', resolve);
    s.on('error', reject);
    doc.on('error', reject);
  });
}

function hex2rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  if (h.length !== 6) return [0, 0, 0];
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function addPage(doc: PDFKit.PDFDocument, w: number, h: number) {
  doc.addPage({ size: [w, h], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
}

async function fetchImageBuffer(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

// ── Cover page ────────────────────────────────────────────────────────────────

function drawCover(
  doc: PDFKit.PDFDocument,
  analysis: ArticleAnalysis,
  w: number,
  h: number,
) {
  const ML = 40;
  const bodyW = w - ML * 2;

  // White background
  doc.rect(0, 0, w, h).fillColor(C.white).fill();

  let y = 36;

  // Logo
  try {
    if (existsSync(logoPath)) {
      doc.image(logoPath, ML, y, { width: 100 });
    }
  } catch { /* skip if logo missing */ }

  // "Article Illustration" label
  doc.font('Helvetica').fontSize(7).fillColor(C.light)
     .text('ARTICLE ILLUSTRATION', ML, y + 26, { characterSpacing: 1.5, lineBreak: false });

  y = 90;

  // Article title
  const titleFontSize = Math.max(14, Math.min(28, Math.floor(450 / Math.max(1, analysis.title.length / 2))));
  doc.font('Helvetica-Bold').fontSize(titleFontSize).fillColor(C.ink)
     .text(analysis.title, ML, y, { width: bodyW, lineBreak: true });

  y = (doc.y as number) + 8;

  // Author + type
  doc.font('Helvetica').fontSize(9).fillColor(C.mid)
     .text(`${analysis.author}  ·  ${analysis.article_type}`, ML, y, { width: bodyW });

  y = (doc.y as number) + 6;

  // Dominant tone + subject
  doc.font('Helvetica').fontSize(8).fillColor(C.light)
     .text(`${analysis.dominant_tone}  ·  ${analysis.central_subject}`, ML, y, { width: bodyW });

  y = (doc.y as number) + 20;

  // Horizontal rule
  doc.moveTo(ML, y).lineTo(ML + bodyW, y).strokeColor(C.border).lineWidth(0.5).stroke();
  y += 16;

  // 8-axis bar chart title
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.light)
     .text('ILLUSTRATION AXES', ML, y, { characterSpacing: 1.4, lineBreak: false });
  y += 16;

  const axesList = [
    { key: 'emotional_load'    as const, label: 'Emotional Load' },
    { key: 'narrative_load'    as const, label: 'Narrative Load' },
    { key: 'conceptual_load'   as const, label: 'Conceptual Load' },
    { key: 'visual_load'       as const, label: 'Visual Load' },
    { key: 'informative_load'  as const, label: 'Informative Load' },
    { key: 'angle_originality' as const, label: 'Angle Originality' },
    { key: 'symbolic_potential'as const, label: 'Symbolic Potential' },
    { key: 'rhythm_structure'  as const, label: 'Rhythm & Structure' },
  ];

  const BAR_H   = 8;
  const BAR_GAP = 22;
  const LABEL_W = 120;
  const BAR_MAX = bodyW - LABEL_W - 50;

  axesList.forEach((ax, i) => {
    const axData = analysis.axes[ax.key];
    const score  = axData?.score ?? 0;
    const weight = axData?.weight ?? 0;
    const color  = AXIS_COLORS[i] ?? C.accent;

    doc.font('Helvetica').fontSize(8).fillColor(C.mid)
       .text(ax.label, ML, y + 1, { width: LABEL_W, lineBreak: false });

    const barX = ML + LABEL_W;
    doc.roundedRect(barX, y, BAR_MAX, BAR_H, 2).fillColor(C.barDim).fill();
    const fillW = Math.max(0, Math.min(1, score / 100)) * BAR_MAX;
    if (fillW > 0) {
      doc.roundedRect(barX, y, fillW, BAR_H, 2).fillColor(color).fill();
    }

    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.mid)
       .text(`${score}  (${weight}%)`, barX + BAR_MAX + 6, y + 1, { lineBreak: false });

    y += BAR_GAP;
  });

  y += 8;

  // Horizontal rule
  doc.moveTo(ML, y).lineTo(ML + bodyW, y).strokeColor(C.border).lineWidth(0.5).stroke();
  y += 16;

  // Color palette swatches
  if (analysis.color_palette && analysis.color_palette.length > 0) {
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.light)
       .text('COLOR PALETTE', ML, y, { characterSpacing: 1.4, lineBreak: false });
    y += 14;

    let sx = ML;
    analysis.color_palette.forEach(hexColor => {
      try {
        const [r, g, b] = hex2rgb(hexColor);
        doc.circle(sx + 8, y + 8, 8).fillColor([r, g, b]).fill();
        doc.font('Helvetica').fontSize(6.5).fillColor(C.light)
           .text(hexColor, sx, y + 20, { lineBreak: false });
        sx += 32;
      } catch { /* skip invalid hex */ }
    });
    y += 40;
  }

  // Mood keywords as chips
  if (analysis.mood_keywords && analysis.mood_keywords.length > 0) {
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.light)
       .text('MOOD', ML, y, { characterSpacing: 1.4, lineBreak: false });
    y += 14;

    let kx = ML;
    analysis.mood_keywords.forEach(kw => {
      const kwW = doc.widthOfString(kw) + 12;
      if (kx + kwW > ML + bodyW) { kx = ML; y += 20; }
      doc.roundedRect(kx, y, kwW, 16, 3).strokeColor(C.border).lineWidth(0.5).stroke();
      doc.font('Helvetica').fontSize(8).fillColor(C.mid)
         .text(kw, kx + 6, y + 4, { lineBreak: false });
      kx += kwW + 6;
    });
  }

  // Footer brand
  doc.font('Helvetica').fontSize(7.5).fillColor(C.light)
     .text('filmlink.pigeonposse.com', ML, h - 28, { width: bodyW, align: 'center' });
}

// ── Image page ────────────────────────────────────────────────────────────────

async function drawIllustrationPage(
  doc: PDFKit.PDFDocument,
  imageUrl: string,
  caption: string,
  w: number,
  h: number,
) {
  const MARGIN = 24;
  const CAPTION_H = 32;
  const imgH = h - MARGIN * 2 - CAPTION_H;
  const imgW = w - MARGIN * 2;

  // White background
  doc.rect(0, 0, w, h).fillColor(C.white).fill();

  // Try to draw the image
  let drew = false;
  if (imageUrl) {
    const rawBuf = await fetchImageBuffer(imageUrl);
    const buf    = rawBuf ? await ensureJpeg(rawBuf).catch(() => null) : null;
    if (buf) {
      try {
        doc.image(buf, MARGIN, MARGIN, {
          width:  imgW,
          height: imgH,
          cover:  [imgW, imgH],
        });
        drew = true;
      } catch {
        // fall through to placeholder
      }
    }
  }

  if (!drew) {
    doc.rect(MARGIN, MARGIN, imgW, imgH).fillColor(C.surface).fill();
    doc.rect(MARGIN, MARGIN, imgW, imgH).strokeColor(C.border).lineWidth(0.5).stroke();
    doc.font('Helvetica').fontSize(10).fillColor(C.light)
       .text('Image unavailable', MARGIN, MARGIN + imgH / 2 - 6, {
         width: imgW, align: 'center', lineBreak: false,
       });
  }

  // Caption bar
  const captionY = MARGIN + imgH + 8;
  doc.font('Helvetica').fontSize(8).fillColor(C.mid)
     .text(caption, MARGIN, captionY, { width: imgW, align: 'center', lineBreak: false, ellipsis: true });
}

// ── Back cover ────────────────────────────────────────────────────────────────

function drawBackCover(doc: PDFKit.PDFDocument, w: number, h: number) {
  doc.rect(0, 0, w, h).fillColor(C.white).fill();
  doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink)
     .text('filmlink.pigeonposse.com', 0, h / 2 - 12, { width: w, align: 'center', lineBreak: false });
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function generateArticleIllustrationsPdf(
  analysis: ArticleAnalysis,
  imageUrls: string[],
  pageSize: string,
  outputDir: string,
  outputName?: string,
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  analysis = materialize(analysis);
  mkdirSync(outputDir, { recursive: true });

  const [w, h] = PAGE_SIZES[pageSize] ?? PAGE_SIZES['a4-portrait'];
  const filename = outputName ?? `article-illustrations.pdf`;
  const outputPath = join(outputDir, filename);

  const doc = new PDFDocument({
    size: [w, h],
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    info: {
      Title:   analysis.title || 'Article Illustrations',
      Author:  analysis.author || 'filmlink',
      Creator: 'filmlink Article Illustration Engine',
    },
    autoFirstPage: false,
  });

  const done = pipeToFile(doc, outputPath);

  // Cover
  addPage(doc, w, h);
  drawCover(doc, analysis, w, h);

  // Illustration pages
  for (let i = 0; i < imageUrls.length; i++) {
    const rec = analysis.illustration_recommendations[i];
    const caption = rec
      ? `${rec.type}  ·  ${rec.style}`
      : `Illustration ${i + 1}`;

    addPage(doc, w, h);
    await drawIllustrationPage(doc, imageUrls[i], caption, w, h);
  }

  // Back cover
  addPage(doc, w, h);
  drawBackCover(doc, w, h);

  doc.end();
  await done;

  return outputPath;
}
