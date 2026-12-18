/**
 * generate-proofread-pdf.ts — Style-Preserving Proofreading PDF
 *
 * Pages:
 *   Cover      — title, summary stats, language
 *   Style DNA  — the author's detected voice profile
 *   Corrections — categorised list of all corrections made
 *   Corrected manuscript — the full proofread text
 */

import { assetPath } from '@/lib/assets';
import PDFDocument   from 'pdfkit';
import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import type { ProofreadResult } from '@/lib/services/style-proofreader';
import { materialize } from '@/lib/pipeline/generation-phase';

// ── Palette ───────────────────────────────────────────────────────────────────
const INK   = '#1A1A1A';
const DARK  = '#333333';
const GRAY  = '#666666';
const LIGHT = '#999999';
const RULE  = '#E5E5E5';
const BG    = '#F7F7F7';
const WHITE = '#FFFFFF';
const GREEN = '#166534';
const RED   = '#991B1B';
const REDBG = '#FEF2F2';

// ── A4 ────────────────────────────────────────────────────────────────────────
const PW     = 595.28;
const PH     = 841.89;
const MARGIN = 52;
const CW     = PW - MARGIN * 2;

// ── Logo ──────────────────────────────────────────────────────────────────────
const __dir        = dirname(new URL(import.meta.url).pathname);
const logoFullPath = join(__dir, 'logo-full.png');
const logoFullAlt  = assetPath('logo-full.png');
const logoFull     = existsSync(logoFullPath) ? logoFullPath : (existsSync(logoFullAlt) ? logoFullAlt : null);

// ── Helpers ───────────────────────────────────────────────────────────────────

function pipeToFile(doc: PDFKit.PDFDocument, path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = createWriteStream(path);
    doc.pipe(s);
    s.on('finish', resolve);
    s.on('error',  reject);
    doc.on('error', reject);
  });
}

function labelTag(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
     .text(text.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1.6 });
  return doc.y + 6;
}

function rule(doc: PDFKit.PDFDocument, y: number): void {
  doc.rect(MARGIN, y, CW, 0.75).fill(RULE);
}

function bulletItem(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.rect(MARGIN, y + 6, 3, 3).fill(INK);
  doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
     .text(text, MARGIN + 10, y, { width: CW - 10, lineGap: 2 });
  return doc.y + 6;
}

function pageHeader(doc: PDFKit.PDFDocument, title: string, subtitle?: string): number {
  doc.rect(0, 0, PW, 1).fill(RULE);
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
     .text('FILMLINK', MARGIN, 16, { width: CW, align: 'right', characterSpacing: 1 });
  const y = MARGIN + 4;
  doc.fontSize(22).font('Helvetica-Bold').fillColor(INK).text(title, MARGIN, y, { width: CW });
  let ny = doc.y;
  if (subtitle) {
    doc.fontSize(9).font('Helvetica').fillColor(GRAY).text(subtitle, MARGIN, ny + 2, { width: CW });
    ny = doc.y;
  }
  return ny + 14;
}

const TYPE_LABELS: Record<string, string> = {
  spelling:    'Spelling',
  grammar:     'Grammar',
  punctuation: 'Punctuation',
  agreement:   'Agreement',
  consistency: 'Consistency',
};

// ── Red-correction spans over the corrected manuscript ────────────────────────

/** Find non-overlapping ranges in `text` matching each correction's corrected fragment. */
function buildRedRanges(text: string, corrections: { corrected: string }[]): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (const c of corrections) {
    const frag = (c.corrected ?? '').trim();
    if (frag.length < 1 || frag.length > 200) continue;
    let idx = text.indexOf(frag);
    while (idx !== -1) {
      const overlaps = ranges.some(([s, e]) => !(idx + frag.length <= s || idx >= e));
      if (!overlaps) break;
      idx = text.indexOf(frag, idx + 1);
    }
    if (idx !== -1) ranges.push([idx, idx + frag.length]);
  }
  return ranges.sort((a, b) => a[0] - b[0]);
}

/** Split a paragraph (global offset paraStart) into coloured spans using red ranges. */
function sliceSpans(paraText: string, paraStart: number, ranges: Array<[number, number]>): { text: string; red: boolean }[] {
  const paraEnd = paraStart + paraText.length;
  const local = ranges
    .map(([s, e]) => [Math.max(s, paraStart), Math.min(e, paraEnd)] as [number, number])
    .filter(([s, e]) => e > s)
    .map(([s, e]) => [s - paraStart, e - paraStart] as [number, number]);
  if (local.length === 0) return [{ text: paraText, red: false }];
  const spans: { text: string; red: boolean }[] = [];
  let cur = 0;
  for (const [s, e] of local) {
    if (s > cur) spans.push({ text: paraText.slice(cur, s), red: false });
    spans.push({ text: paraText.slice(s, e), red: true });
    cur = e;
  }
  if (cur < paraText.length) spans.push({ text: paraText.slice(cur), red: false });
  return spans;
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function generateProofreadPdf(
  result:     ProofreadResult,
  title:      string,
  outputDir:  string,
  outputName?: string,
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  result = materialize(result);
  mkdirSync(outputDir, { recursive: true });
  const name       = outputName ?? `proofread-${Date.now()}`;
  const outputPath = join(outputDir, `${name}.pdf`);

  const doc  = new PDFDocument({ size: 'A4', autoFirstPage: true });
  const done = pipeToFile(doc, outputPath);

  // ═══════════════════════════════════════════════════════════
  // PAGE 1 — COVER (full white, professional)
  // ═══════════════════════════════════════════════════════════
  doc.rect(0, 0, PW, 2).fill(INK);

  // Logo — top-left, prominent
  if (logoFull) {
    try { doc.image(readFileSync(logoFull), MARGIN, 22, { height: 32 }); } catch { /* */ }
  } else {
    doc.fontSize(14).font('Helvetica-Bold').fillColor(INK).text('filmlink.pigeonposse.com', MARGIN, 26);
  }

  // Report type — top-right
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
     .text('STYLE-PRESERVING PROOFREADING', 0, 28, { width: PW - MARGIN, align: 'right', characterSpacing: 1.5 });

  // Separator
  doc.rect(MARGIN, 72, CW, 0.75).fill(INK);

  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK)
     .text(title || 'Proofread Manuscript', MARGIN, 88, { width: CW });
  let cy = doc.y + 16;

  doc.rect(MARGIN, cy, 3, 28).fill(INK);
  doc.fontSize(9).font('Helvetica').fillColor(GRAY)
     .text(result.summary, MARGIN + 14, cy + 6, { width: CW - 14 });
  cy = doc.y + 24;

  // Stat tiles
  const tiles = [
    { lbl: 'Language',   val: result.language },
    { lbl: 'Words',      val: result.word_count.toLocaleString() },
    { lbl: 'Corrections', val: String(result.corrections.length) },
  ];
  const tileW = Math.floor(CW / tiles.length);
  tiles.forEach((tile, i) => {
    const tx = MARGIN + i * tileW;
    doc.rect(tx, cy, tileW - 8, 52).fill(BG);
    doc.fontSize(20).font('Helvetica-Bold').fillColor(INK)
       .text(tile.val, tx + 10, cy + 8, { width: tileW - 28 });
    doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
       .text(tile.lbl.toUpperCase(), tx + 10, cy + 34, { characterSpacing: 1.2, width: tileW - 28 });
  });
  cy += 72;

  // ═══════════════════════════════════════════════════════════
  // CORRECTED MANUSCRIPT — the author's work, fully corrected (changes in red)
  // ═══════════════════════════════════════════════════════════
  doc.addPage();
  let y = pageHeader(doc, 'Manuscrito Corregido', 'Tu obra completa, corregida y elevada a su género — los cambios en rojo, tu voz intacta');

  // Legend
  doc.fontSize(8).font('Helvetica').fillColor(GRAY).text('Texto original en negro · ', MARGIN, y, { continued: true });
  doc.fillColor(RED).font('Helvetica-Bold').text('correcciones en rojo', { continued: false });
  y = doc.y + 12;

  const fullText  = result.corrected_text;
  const redRanges = buildRedRanges(fullText, result.corrections);

  // Walk paragraphs keeping global offsets so red ranges map correctly.
  const parts = fullText.split(/(\n\n+)/);
  let offset = 0;
  for (const part of parts) {
    if (/^\n\n+$/.test(part)) { offset += part.length; continue; }
    if (!part.trim()) { offset += part.length; continue; }

    const paraH = doc.fontSize(10).heightOfString(part.trim(), { width: CW, lineGap: 3 }) + 6;
    if (y + paraH > PH - MARGIN) {
      doc.addPage();
      doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
         .text('FILMLINK — Manuscrito Corregido', MARGIN, 18, { width: CW, align: 'right' });
      y = MARGIN + 28;
    }

    const spans = sliceSpans(part, offset, redRanges);
    doc.fontSize(10);
    spans.forEach((sp, i) => {
      const isLast = i === spans.length - 1;
      doc.font(sp.red ? 'Helvetica-Bold' : 'Helvetica').fillColor(sp.red ? RED : INK);
      if (i === 0) doc.text(sp.text, MARGIN, y, { width: CW, lineGap: 3, align: 'left', continued: !isLast });
      else         doc.text(sp.text, { width: CW, lineGap: 3, align: 'left', continued: !isLast });
    });
    y = doc.y + 10;
    offset += part.length;
  }

  // ═══════════════════════════════════════════════════════════
  // BACK COVER
  // ═══════════════════════════════════════════════════════════
  doc.addPage();
  doc.rect(0, 0, PW, PH).fill(WHITE);
  doc.rect(0, 0, PW, 0.75).fill(RULE);

  if (logoFull) {
    try { doc.image(readFileSync(logoFull), PW / 2 - 60, PH / 2 - 80, { width: 120 }); } catch { /* */ }
  }
  doc.fontSize(11).font('Helvetica').fillColor(GRAY)
     .text('Your voice. Corrected.', 0, PH / 2 + 60, { width: PW, align: 'center' });
  doc.fontSize(9).font('Helvetica').fillColor(LIGHT)
     .text('filmlink.pigeonposse.com', 0, PH / 2 + 82, { width: PW, align: 'center' });
  doc.rect(0, PH - 0.75, PW, 0.75).fill(RULE);

  doc.end();
  await done;
  return outputPath;
}
