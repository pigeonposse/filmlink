/**
 * novel-pdf-assembler.ts — Illustrated Novel PDF Builder
 *
 * Produces a professionally formatted book PDF:
 *
 *   ┌─────────────────┐
 *   │   Title page    │
 *   ├─────────────────┤
 *   │  Text p.1–p.N   │  ← prose, book typography
 *   ├─────────────────┤
 *   │  Illustration   │  ← full-page art at the right story beat
 *   │  (full bleed)   │
 *   ├─────────────────┤
 *   │  Text continues │
 *   │       ...       │
 *   └─────────────────┘
 *
 * Format: US Trade (6 × 9 in / 432 × 648 pt) — standard novel trim size.
 * Illustrations are placed at the estimated page position of each beat,
 * proportionally mapped from the segment index to the actual PDF page count.
 *
 * Images are fetched from provider CDN and embedded as buffers so the
 * PDF is fully self-contained (no external URLs).
 */

import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { ensureJpeg } from '@/lib/utils/ensure-jpeg';
import type { FinalIllustration } from './illustration-types';

// ── Book dimensions ────────────────────────────────────────────────────────────

const PAGE_W   = 432;   // 6 in × 72 pt/in
const PAGE_H   = 648;   // 9 in × 72 pt/in
const MARGIN_X = 54;    // 0.75 in
const MARGIN_Y = 72;    // 1 in
const TEXT_W   = PAGE_W - MARGIN_X * 2;
const TEXT_H   = PAGE_H - MARGIN_Y * 2;

// Typography
const BODY_FONT   = 'Times-Roman';
const BODY_BOLD   = 'Times-Bold';
const BODY_SIZE   = 11;
const LINE_GAP    = 5;   // extra leading beyond font size
const WORDS_PER_PDF_PAGE = 220;  // approximate for 6×9 at 11pt

// ── Helpers ────────────────────────────────────────────────────────────────────

function pipeToFile(doc: PDFKit.PDFDocument, filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const stream = createWriteStream(filePath);
    doc.pipe(stream);
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);
  });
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

/** Splits a long text into chunks of ~WORDS_PER_PDF_PAGE words each. */
function splitIntoPages(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const pages: string[] = [];
  for (let i = 0; i < words.length; i += WORDS_PER_PDF_PAGE) {
    pages.push(words.slice(i, i + WORDS_PER_PDF_PAGE).join(' '));
  }
  return pages.length > 0 ? pages : [''];
}

/** Returns how far a page index is through the text (0-1). */
function pageProgress(pageIdx: number, totalPages: number): number {
  return totalPages <= 1 ? 0 : pageIdx / (totalPages - 1);
}

// ── Title page ─────────────────────────────────────────────────────────────────

/** Resolves the brand logo path (lives in src/lib/pdf), from dist or src. */
function resolveLogoPath(): string | null {
  try {
    const here = assetPath('logo-full.png');
    if (existsSync(here)) return here;
  } catch { /* import.meta.url not a file URL — fall through */ }
  const alt = assetPath('logo-full.png');
  return existsSync(alt) ? alt : null;
}

function drawTitlePage(
  doc:   PDFKit.PDFDocument,
  title: string,
  genre: string,
  illustrationCount: number
): void {
  // Dark decorative band at top
  doc.rect(0, 0, PAGE_W, 8).fill('#1a1a2e');

  // Brand logo — top-centred on the cover
  const logoPath = resolveLogoPath();
  if (logoPath) {
    try {
      const logoW = 120;
      doc.image(readFileSync(logoPath), (PAGE_W - logoW) / 2, 28, { width: logoW });
    } catch { /* never let a logo failure break the PDF */ }
  }

  // Title
  doc.font(BODY_BOLD)
     .fontSize(28)
     .fillColor('#1a1a2e')
     .text(title, MARGIN_X, PAGE_H * 0.28, {
       width: TEXT_W,
       align: 'center',
     });

  // Subtitle line
  doc.font(BODY_FONT)
     .fontSize(12)
     .fillColor('#555555')
     .text(`${genre.replace(/_/g, ' ')} · ${illustrationCount} illustrations`, MARGIN_X, PAGE_H * 0.40, {
       width: TEXT_W,
       align: 'center',
     });

  // Decorative divider
  const divY = PAGE_H * 0.46;
  doc.moveTo(MARGIN_X + TEXT_W * 0.3, divY)
     .lineTo(MARGIN_X + TEXT_W * 0.7, divY)
     .strokeColor('#1a1a2e')
     .lineWidth(0.5)
     .stroke();

  // Footer
  doc.font(BODY_FONT)
     .fontSize(9)
     .fillColor('#aaaaaa')
     .text('Generated with filmlink', MARGIN_X, PAGE_H - MARGIN_Y, {
       width: TEXT_W,
       align: 'center',
     });

  // Bottom band
  doc.rect(0, PAGE_H - 8, PAGE_W, 8).fill('#1a1a2e');
}

// ── Text page ──────────────────────────────────────────────────────────────────

/** Bottom limit (y) past which body text must move to a continuation page. */
const TEXT_BOTTOM_LIMIT = PAGE_H - MARGIN_Y - 20;

/** Draws the per-page chrome (header page number, hairline footer, %). */
function drawPageChrome(
  doc:       PDFKit.PDFDocument,
  pageNum:   number,
  totalText: number,
): void {
  // Running header (page number)
  doc.font(BODY_FONT)
     .fontSize(8)
     .fillColor('#aaaaaa')
     .text(String(pageNum), MARGIN_X, MARGIN_Y * 0.5, {
       width: TEXT_W,
       align: pageNum % 2 === 0 ? 'left' : 'right',
     });

  // Hairline footer
  doc.moveTo(MARGIN_X, PAGE_H - MARGIN_Y + 16)
     .lineTo(MARGIN_X + TEXT_W, PAGE_H - MARGIN_Y + 16)
     .strokeColor('#dddddd')
     .lineWidth(0.3)
     .stroke();

  // Progress indicator (subtle) every 10 pages
  if (pageNum % 10 === 0) {
    const pct = Math.round((pageNum / totalText) * 100);
    doc.font(BODY_FONT)
       .fontSize(7)
       .fillColor('#cccccc')
       .text(`${pct}%`, MARGIN_X, PAGE_H - MARGIN_Y + 20, {
         width: TEXT_W,
         align: 'center',
       });
  }
}

/**
 * Renders one text chunk. If the prose overflows a single page, it flows onto
 * continuation pages instead of silently dropping paragraphs (an earlier
 * `break` discarded any overflow, which could lose real story text).
 *
 * Returns the number of EXTRA continuation pages added beyond the first, so the
 * caller can keep its running page counter in sync.
 */
function drawTextPage(
  doc:       PDFKit.PDFDocument,
  text:      string,
  pageNum:   number,
  totalText: number
): number {
  let extraPages = 0;
  let currentPageNum = pageNum;

  drawPageChrome(doc, currentPageNum, totalText);

  // Body text — indent first line of each paragraph
  const paragraphs = text.split(/\n+/).filter(p => p.trim());
  let yPos = MARGIN_Y;

  doc.font(BODY_FONT).fontSize(BODY_SIZE);

  for (const para of paragraphs) {
    const cleaned = para.trim();

    // Measure how tall this paragraph will be at the body column width.
    const paraHeight = doc.heightOfString(cleaned, {
      width:   TEXT_W,
      align:   'justify',
      lineGap: LINE_GAP,
      indent:  20,
    });

    // If it won't fit and we're not already at the top of a fresh page,
    // start a continuation page so nothing is dropped.
    if (yPos + paraHeight > TEXT_BOTTOM_LIMIT && yPos > MARGIN_Y) {
      doc.addPage({ size: [PAGE_W, PAGE_H], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
      extraPages++;
      currentPageNum++;
      drawPageChrome(doc, currentPageNum, totalText);
      yPos = MARGIN_Y;
    }

    doc.font(BODY_FONT)
       .fontSize(BODY_SIZE)
       .fillColor('#1a1a1a')
       .text(cleaned, MARGIN_X, yPos, {
         width:   TEXT_W,
         align:   'justify',
         lineGap: LINE_GAP,
         indent:  20,
       });

    yPos = (doc.y as number) + 8;
  }

  return extraPages;
}

// ── Illustration page ──────────────────────────────────────────────────────────

async function drawIllustrationPage(
  doc:         PDFKit.PDFDocument,
  imgBuffer:   Buffer,
  illustration: FinalIllustration
): Promise<void> {
  // Full-bleed image (with small margin for elegance)
  const imgMargin = 18;
  const imgW      = PAGE_W - imgMargin * 2;
  const imgH      = PAGE_H - imgMargin * 2 - 36;  // 36pt reserved for caption

  try {
    const safeBuf = await ensureJpeg(imgBuffer).catch(() => imgBuffer);
    doc.image(safeBuf, imgMargin, imgMargin, {
      width:  imgW,
      height: imgH,
      cover:  [imgW, imgH],
    });
  } catch {
    // Fallback: grey placeholder if image embed fails
    doc.rect(imgMargin, imgMargin, imgW, imgH)
       .fill('#eeeeee');
    doc.font(BODY_FONT)
       .fontSize(10)
       .fillColor('#999999')
       .text('[Illustration]', imgMargin, imgMargin + imgH / 2, {
         width: imgW,
         align: 'center',
       });
  }

  // Caption bar at bottom
  const captionY = PAGE_H - imgMargin - 30;
  doc.rect(imgMargin, captionY, imgW, 28)
     .fill('rgba(0,0,0,0.55)');

  const caption = `p. ${illustration.pageReference}  ·  ${
    illustration.sceneDescription.slice(0, 90)
  }${illustration.sceneDescription.length > 90 ? '…' : ''}`;

  doc.font(BODY_FONT)
     .fontSize(7.5)
     .fillColor('#eeeeee')
     .text(caption, imgMargin + 8, captionY + 9, {
       width: imgW - 16,
       align: 'left',
     });
}

// ── Main assembler ─────────────────────────────────────────────────────────────

export interface AssemblerOptions {
  manuscriptText:    string;
  title:             string;
  genre:             string;
  illustrations:     FinalIllustration[];
  outputDir:         string;
  /** Filename without extension. Defaults to "<title>-illustrated". */
  outputName?:       string;
}

/**
 * Assembles a full illustrated novel PDF.
 * Returns the absolute path of the written file.
 *
 * Long operation — fetches each illustration image from provider CDN.
 * Call inside a background job (never in a synchronous request handler).
 */
export async function assembleIllustratedNovel(
  opts: AssemblerOptions,
  onProgress?: (step: string, pct: number) => void
): Promise<string> {
  const {
    manuscriptText,
    title,
    genre,
    illustrations,
    outputDir,
    outputName,
  } = opts;

  mkdirSync(outputDir, { recursive: true });

  const safeName   = (outputName ?? `${title.slice(0, 40)}-illustrated`)
    .replace(/[^a-z0-9_-]/gi, '-')
    .toLowerCase();
  const outputPath = join(outputDir, `${safeName}.pdf`);

  // ── 1. Pre-fetch all illustration images ─────────────────────────────────
  onProgress?.('Descargando ilustraciones…', 5);

  const imageBuffers = new Map<number, Buffer>();  // illustration.index → buffer

  for (let i = 0; i < illustrations.length; i++) {
    const ill = illustrations[i];
    const buf = await fetchImageBuffer(ill.imageUrl);
    if (buf) imageBuffers.set(ill.index, buf);
    const pct = 5 + Math.round(((i + 1) / illustrations.length) * 30);
    onProgress?.(`Procesando ilustración ${i + 1}/${illustrations.length}…`, pct);
  }

  // ── 2. Split text into ~220-word chunks ───────────────────────────────────
  const textPages  = splitIntoPages(manuscriptText);
  const totalTextPages = textPages.length;

  // ── 3. Map each illustration to a text-page insertion point ──────────────
  //   estimatedPage (novel pages) → proportional text-page index
  const maxNovelPage = Math.max(...illustrations.map(i => i.pageReference), 1);

  const insertionMap = new Map<number, FinalIllustration[]>();  // textPageIdx → illustrations

  for (const ill of illustrations) {
    const targetIdx = Math.round(
      (ill.pageReference / maxNovelPage) * (totalTextPages - 1)
    );
    const clamped = Math.max(0, Math.min(totalTextPages - 1, targetIdx));
    const existing = insertionMap.get(clamped) ?? [];
    existing.push(ill);
    insertionMap.set(clamped, existing);
  }

  // ── 4. Build PDF ──────────────────────────────────────────────────────────
  onProgress?.('Maquetando libro…', 38);

  const doc = new PDFDocument({
    size:    [PAGE_W, PAGE_H],
    margins: { top: MARGIN_Y, bottom: MARGIN_Y, left: MARGIN_X, right: MARGIN_X },
    info: {
      Title:    title,
      Author:   'filmlink',
      Subject:  `${genre} illustrated novel`,
      Creator:  'filmlink Illustration Engine',
    },
    autoFirstPage: false,
  });

  const done = pipeToFile(doc, outputPath);

  // Title page
  doc.addPage({ size: [PAGE_W, PAGE_H], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  drawTitlePage(doc, title, genre, illustrations.length);

  // Text + illustrations interleaved
  let pdfPageNum = 1;

  for (let i = 0; i < totalTextPages; i++) {
    // Text page (may flow onto continuation pages for long chunks)
    doc.addPage({ size: [PAGE_W, PAGE_H], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    const extraPages = drawTextPage(doc, textPages[i], pdfPageNum, totalTextPages);
    pdfPageNum += 1 + extraPages;

    // Illustration page(s) inserted after this text page
    const illsHere = insertionMap.get(i) ?? [];
    for (const ill of illsHere) {
      const buf = imageBuffers.get(ill.index);
      if (!buf) continue;

      doc.addPage({ size: [PAGE_W, PAGE_H], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
      await drawIllustrationPage(doc, buf, ill);
    }

    const pct = 38 + Math.round(((i + 1) / totalTextPages) * 58);
    onProgress?.(`Maquetando página ${i + 1}/${totalTextPages}…`, pct);
  }

  doc.end();
  await done;

  onProgress?.('PDF listo', 100);
  return outputPath;
}
