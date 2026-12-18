/**
 * illustration-deliverable.ts — assemble the generated A3 illustrations into the
 * client deliverable: a print-ready PDF (one full-bleed A3 illustration per page)
 * plus the individual high-res images saved to disk.
 */

import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import type { IllustrationResult } from './world-illustrator';
import { zipStore } from '@/lib/utils/zip';

const WORDS_PER_PAGE = 250;

export interface ChapterSpan { title: string; words: number }

export interface NamedPackage {
  path: string;         // file written to disk (zip or single jpg)
  downloadName: string; // friendly filename for Content-Disposition
  count: number;
  isZip: boolean;
  names: string[];      // the per-illustration filenames
}

/** Remove characters illegal in filenames (keeps the em dash — it is legal). */
function safeName(s: string): string {
  return s.replace(/[/\\:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
}

/**
 * Package the generated illustrations as the client deliverable the author asked
 * for: image files named by their place in the book — `chapter001—Pags45-46.jpg`
 * — so they drop straight into a layout program. More than one image ⇒ a ZIP;
 * a single image ⇒ that JPEG on its own. No PDF: the author already has the text.
 *
 * Page numbers are ESTIMATES (position in the work × estimated page count); the
 * final pagination is the author's, so the name is a placement guide.
 */
export function packageNamedIllustrations(
  results: IllustrationResult[],
  opts: { jobId: string; outputDir: string; chapters?: ChapterSpan[]; totalWords?: number },
): NamedPackage {
  mkdirSync(opts.outputDir, { recursive: true });
  const ok = results.filter(r => r.printBuffer && r.printBuffer.length > 0);
  const n = ok.length;

  const chapters = opts.chapters ?? [];
  const totalWords = opts.totalWords ?? chapters.reduce((a, c) => a + c.words, 0);
  const totalPages = Math.max(1, Math.round(totalWords / WORDS_PER_PAGE));

  // Cumulative word offset at the START of each chapter → maps a word position
  // to the chapter it falls in.
  const cum: number[] = [];
  let acc = 0;
  for (const c of chapters) { cum.push(acc); acc += Math.max(1, c.words); }
  const chapterForWord = (w: number): number => {
    if (chapters.length === 0) return 0;
    let ch = 0;
    for (let i = 0; i < cum.length; i++) if (w >= cum[i]) ch = i; else break;
    return ch + 1; // 1-based
  };

  const used = new Set<string>();
  const named = ok.map((r, i) => {
    // The REAL, weight-selected position of this moment in the work (0..1). Only
    // if a result somehow lacks it do we fall back to narrative order.
    const position = typeof r.brief.position === 'number' ? r.brief.position : (i + 0.5) / n;
    const page = Math.min(totalPages, Math.max(1, Math.round(position * totalPages)));
    const pageRange = `Pags${page}-${page + 1}`;
    const base = chapters.length
      ? `chapter${String(chapterForWord(position * totalWords)).padStart(3, '0')}—${pageRange}`
      : pageRange;
    // Guarantee uniqueness if two illustrations land on the same page.
    let name = `${base}.jpg`, k = 2;
    while (used.has(name)) { name = `${base}_${k++}.jpg`; }
    used.add(name);
    return { name: safeName(name), data: r.printBuffer as Buffer };
  });

  if (n === 1) {
    const path = join(opts.outputDir, `${opts.jobId}-illustration.jpg`);
    writeFileSync(path, named[0].data);
    return { path, downloadName: named[0].name, count: 1, isZip: false, names: named.map(x => x.name) };
  }

  const zip = zipStore(named);
  const path = join(opts.outputDir, `${opts.jobId}-illustrations.zip`);
  writeFileSync(path, zip);
  return { path, downloadName: 'ilustraciones.zip', count: n, isZip: true, names: named.map(x => x.name) };
}

// A3 in PDF points (1pt = 1/72in): 297×420mm → 841.89 × 1190.55 pt.
const A3_W = 841.89;
const A3_H = 1190.55;

export interface DeliverableOutput {
  pdfPath: string;
  imageFiles: string[];
  count: number;
}

/**
 * Save each A3 illustration as a file and build a one-illustration-per-page PDF.
 * `idBase` is used for filenames (e.g. the jobId so /api/download finds it).
 */
export async function assembleIllustrations(
  results: IllustrationResult[],
  title: string,
  outputDir: string,
  idBase: string,
): Promise<DeliverableOutput> {
  mkdirSync(outputDir, { recursive: true });
  const ok = results.filter(r => r.printBuffer && r.printBuffer.length > 0);

  // Save individual images.
  const imageFiles: string[] = [];
  ok.forEach((r, i) => {
    const fp = join(outputDir, `${idBase}-illus-${i + 1}.jpg`);
    writeFileSync(fp, r.printBuffer as Buffer);
    imageFiles.push(fp);
  });

  // Build the PDF (A3 pages, full-bleed image, small caption).
  const pdfPath = join(outputDir, `${idBase}-analysis.pdf`);
  const doc = new PDFDocument({ size: [A3_W, A3_H], margin: 0, autoFirstPage: false });
  await new Promise<void>((resolve, reject) => {
    const stream = createWriteStream(pdfPath);
    doc.pipe(stream);
    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);

    // Cover
    doc.addPage();
    doc.rect(0, 0, A3_W, A3_H).fill('#FFFFFF');
    doc.fontSize(34).font('Helvetica-Bold').fillColor('#1A1A1A')
       .text(title || 'Ilustraciones', 60, A3_H / 2 - 60, { width: A3_W - 120, align: 'center' });
    doc.fontSize(12).font('Helvetica').fillColor('#666')
       .text(`${ok.length} ilustraciones · A3 · 300 DPI`, 60, A3_H / 2, { width: A3_W - 120, align: 'center' });
    doc.fontSize(9).font('Helvetica').fillColor('#999')
       .text('filmlink.pigeonposse.com', 60, A3_H - 70, { width: A3_W - 120, align: 'center' });

    for (const r of ok) {
      doc.addPage();
      try {
        doc.image(r.printBuffer as Buffer, 0, 0, { width: A3_W, height: A3_H }); // full-bleed
      } catch {
        doc.rect(0, 0, A3_W, A3_H).fill('#F0F0F0');
      }
      // caption strip
      doc.rect(0, A3_H - 46, A3_W, 46).fill('#FFFFFF');
      doc.fontSize(11).font('Helvetica').fillColor('#333')
         .text(r.brief.title, 40, A3_H - 32, { width: A3_W - 80 });
    }

    doc.end();
  });

  return { pdfPath, imageFiles, count: ok.length };
}
