/**
 * generate-adaptation-pdf.ts — Novel↔Screenplay Adaptation PDF
 *
 * Pages:
 *   Cover      — title, mode, stats
 *   Analysis   — synopsis, characters, act breakdown
 *   Full document — the complete adapted screenplay or novel
 */

import { assetPath } from '@/lib/assets';
import PDFDocument   from 'pdfkit';
import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import type { AdaptationResult } from '@/lib/services/screenplay-adapter';
import { materialize } from '@/lib/pipeline/generation-phase';

// ── Palette ───────────────────────────────────────────────────────────────────
const INK   = '#1A1A1A';
const DARK  = '#333333';
const GRAY  = '#666666';
const LIGHT = '#999999';
const RULE  = '#E5E5E5';
const BG    = '#F7F7F7';
const WHITE = '#FFFFFF';

// ── A4 ────────────────────────────────────────────────────────────────────────
const PW     = 595.28;
const PH     = 841.89;
const MARGIN = 52;
const CW     = PW - MARGIN * 2;

// ── Screenplay columns (industry-standard, Courier monospace) ─────────────────
// Scene heading + action span the full text block; character cue is centred over
// the dialogue column; dialogue sits in a narrower centred column.
const SCRIPT_L  = 72;                          // left of the text block
const SCRIPT_W  = PW - SCRIPT_L - 64;          // full action/heading width
const DIAL_L    = SCRIPT_L + Math.floor(SCRIPT_W * 0.20);  // dialogue column left
const DIAL_W    = Math.floor(SCRIPT_W * 0.58);            // dialogue column width
const PAREN_L   = SCRIPT_L + Math.floor(SCRIPT_W * 0.28);  // parenthetical left
const CHAR_L    = SCRIPT_L + Math.floor(SCRIPT_W * 0.34);  // character-cue block left
const CHAR_W    = Math.floor(SCRIPT_W * 0.40);            // character-cue block (centred text)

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

function bulletItem(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.rect(MARGIN, y + 6, 3, 3).fill(INK);
  doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
     .text(text, MARGIN + 10, y, { width: CW - 10, lineGap: 2 });
  return doc.y + 6;
}

// ── Screenplay line renderer ───────────────────────────────────────────────────

function renderScriptLine(
  doc: PDFKit.PDFDocument,
  line: string,
  y: number,
  st: { inDialogue: boolean },
): number {
  const trimmed = line.trim();
  if (!trimmed) { st.inDialogue = false; return y + 8; }   // blank line ends a dialogue block

  // Detect line type by convention
  const isSlugline   = /^(\d+[A-Z]?\.?\s+)?(INT\.|EXT\.|INT\/EXT\.|I\/E\.|INT |EXT )/i.test(trimmed);
  const isTransition = /^(CUT TO:|SMASH CUT:|FADE TO:|FADE OUT\.?|FADE IN:|DISSOLVE TO:|MATCH CUT:)$/i.test(trimmed);
  const isCharacter  = /^[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ\s\d.'’-]+(\s*\((V\.O\.|O\.S\.|O\.C\.|CONT'D|cont'd)\))?$/.test(trimmed)
                        && trimmed.length < 40 && !isSlugline && !isTransition;
  const isParenthetical = trimmed.startsWith('(') && trimmed.endsWith(')');

  if (y > PH - MARGIN - 20) {
    doc.addPage();
    doc.fontSize(8).font('Courier').fillColor(LIGHT).text('cont.', PW - 84, 24);
    y = MARGIN + 10;
  }

  if (isSlugline) {
    st.inDialogue = false;
    y += 10;
    doc.fontSize(10.5).font('Courier-Bold').fillColor(INK)
       .text(trimmed.toUpperCase(), SCRIPT_L, y, { width: SCRIPT_W });
    return doc.y + 6;
  }
  if (isTransition) {
    st.inDialogue = false;
    doc.fontSize(10.5).font('Courier').fillColor(DARK)
       .text(trimmed.toUpperCase(), SCRIPT_L, y, { width: SCRIPT_W, align: 'right' });
    return doc.y + 8;
  }
  if (isCharacter) {
    st.inDialogue = true;
    y += 6;
    // Character cue — CENTRED over the dialogue column.
    doc.fontSize(10.5).font('Courier-Bold').fillColor(INK)
       .text(trimmed.toUpperCase(), CHAR_L, y, { width: CHAR_W, align: 'center' });
    return doc.y + 1;
  }
  if (isParenthetical) {
    doc.fontSize(10).font('Courier-Oblique').fillColor(GRAY)
       .text(trimmed, PAREN_L, y, { width: DIAL_W });
    return doc.y + 1;
  }

  if (st.inDialogue) {
    // Dialogue — narrower CENTRED column under the character cue.
    doc.fontSize(10.5).font('Courier').fillColor(INK)
       .text(trimmed, DIAL_L, y, { width: DIAL_W, lineGap: 1 });
    return doc.y + 2;
  }

  // Action line — full width, present tense.
  doc.fontSize(10.5).font('Courier').fillColor(DARK)
     .text(trimmed, SCRIPT_L, y, { width: SCRIPT_W, lineGap: 1 });
  return doc.y + 4;
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function generateAdaptationPdf(
  result:     AdaptationResult,
  outputDir:  string,
  outputName?: string,
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  result = materialize(result);
  mkdirSync(outputDir, { recursive: true });
  const name       = outputName ?? `adaptation-${Date.now()}`;
  const outputPath = join(outputDir, `${name}.pdf`);

  const doc  = new PDFDocument({ size: 'A4', autoFirstPage: true });
  const done = pipeToFile(doc, outputPath);
  const an   = result.analysis;
  const isScript = result.mode === 'novel-to-screenplay';

  // ═══════════════════════════════════════════════════════════
  // TITLE PAGE — clean, the artifact only (no analysis preamble)
  // ═══════════════════════════════════════════════════════════
  doc.rect(0, 0, PW, 4).fill(INK);
  if (logoFull) {
    try { doc.image(readFileSync(logoFull), PW / 2 - 55, PH / 2 - 150, { width: 110 }); } catch { /* */ }
  }
  doc.fontSize(26).font('Courier-Bold').fillColor(INK)
     .text((an.title || 'Adaptation').toUpperCase(), 0, PH / 2 - 50, { width: PW, align: 'center' });
  doc.fontSize(11).font('Courier').fillColor(GRAY)
     .text(isScript ? 'Guion cinematográfico' : 'Novela', 0, PH / 2 - 8, { width: PW, align: 'center' });
  doc.fontSize(9).font('Courier').fillColor(LIGHT)
     .text('filmlink.pigeonposse.com', 0, PH / 2 + 30, { width: PW, align: 'center' });

  let y = MARGIN;

  // ═══════════════════════════════════════════════════════════
  // THE ARTIFACT — screenplay or novel, nothing else
  // ═══════════════════════════════════════════════════════════
  if (isScript) {
    doc.addPage();
    y = MARGIN;
    const st = { inDialogue: false };
    const lines = result.adapted_text.split('\n');
    for (const line of lines) {
      if (y > PH - MARGIN - 10) { doc.addPage(); y = MARGIN; }
      y = renderScriptLine(doc, line, y, st);
    }

  } else {
    // ── Novel format (chapters + narrative prose, markdown-aware) ────────────
    doc.addPage();
    y = MARGIN + 10;

    // The generated novel often uses light markdown (## Capítulo 1, ## Acto I,
    // # TITLE, ---, **bold**). Normalise it so the PDF reads as a real book.
    const stripMd = (s: string) => s.replace(/^#{1,6}\s*/, '').replace(/\*\*/g, '').replace(/^\s*[-—*]{3,}\s*$/, '').trim();
    const chapterRe = /^(Cap[íi]tulo|Chapter|Chapitre|Kapitel)\s+[\dIVXLCMÍ]+/i;
    const actRe     = /^(Acto|Act|Acte|Parte|Part|Libro|Book)\s+[\dIVXLCMÍ]+/i;

    const rawParas = result.adapted_text.split(/\n{2,}/).flatMap(block => {
      const m = block.match(new RegExp(`^\\s*#{0,6}\\s*(${chapterRe.source.slice(1)}[^\\n]*)`, 'i'));
      if (m && block.trim() !== m[0].trim()) return [m[0].trim(), block.slice(m[0].length).trim()];
      return [block];
    });

    const isChapterHead = (s: string) => chapterRe.test(stripMd(s)) && stripMd(s).length < 80;
    const isActHead     = (s: string) => actRe.test(stripMd(s)) && stripMd(s).length < 60;

    for (const rawPara of rawParas) {
      const para = stripMd(rawPara);
      if (!para.trim()) continue;
      // Drop the markdown cover lines / dividers (we already have a title page).
      if (/^#/.test(rawPara.trim()) && (para.toUpperCase() === para) && para.split(/\s+/).length <= 4 && !isChapterHead(para) && !isActHead(para)) continue;
      if (/^a novel$/i.test(para)) continue;

      if (isActHead(para)) {
        if (y > MARGIN + 40) { doc.addPage(); }
        y = MARGIN + 90;
        doc.fontSize(9).font('Helvetica').fillColor(LIGHT).text('· · ·', 0, y, { width: PW, align: 'center' });
        y = doc.y + 14;
        doc.fontSize(15).font('Helvetica-Bold').fillColor(GRAY).text(para.toUpperCase(), 0, y, { width: PW, align: 'center', characterSpacing: 2 });
        y = doc.y + 24;
        continue;
      }

      if (isChapterHead(para)) {
        // Each chapter starts on a fresh page, heading centred — a real novel.
        if (y > MARGIN + 40) { doc.addPage(); }
        y = MARGIN + 120;
        doc.fontSize(20).font('Helvetica-Bold').fillColor(INK)
           .text(para, 0, y, { width: PW, align: 'center' });
        y = doc.y + 10;
        doc.rect(PW / 2 - 24, y, 48, 1.5).fill(INK);
        y += 30;
        continue;
      }

      const paraH = doc.fontSize(11.5).font('Times-Roman').heightOfString(para.trim(), { width: CW, lineGap: 4 }) + 8;
      if (y + paraH > PH - MARGIN) {
        doc.addPage();
        doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
           .text('FILMLINK', MARGIN, 18, { width: CW, align: 'right' });
        y = MARGIN + 28;
      }
      doc.fontSize(11.5).font('Times-Roman').fillColor(INK)
         .text(para.trim(), MARGIN, y, { width: CW, lineGap: 4, align: 'justify' });
      y = doc.y + 10;
    }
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
  const tagline = isScript ? 'Your story. On screen.' : 'Your screenplay. In prose.';
  doc.fontSize(11).font('Helvetica').fillColor(GRAY)
     .text(tagline, 0, PH / 2 + 60, { width: PW, align: 'center' });
  doc.fontSize(9).font('Helvetica').fillColor(LIGHT)
     .text('filmlink.pigeonposse.com', 0, PH / 2 + 82, { width: PW, align: 'center' });
  doc.rect(0, PH - 0.75, PW, 0.75).fill(RULE);

  doc.end();
  await done;
  return outputPath;
}
