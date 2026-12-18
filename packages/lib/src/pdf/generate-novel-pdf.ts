/**
 * generate-novel-pdf.ts — Novel PDF Generator
 *
 * Produces a professional book-quality PDF for the generated novel.
 * Format: US Trade 6×9 in (432×648 pt) — standard novel trim size.
 *
 * Structure:
 *   Page 1   — Title page (title, author style, genre)
 *   Page 2   — Story Bible card (synopsis, theme, characters)
 *   Pages 3+ — Chapters (chapter header + body prose)
 *   Last     — Colophon (word count, style info, generated with filmlink)
 */

import { assetPath } from '@/lib/assets';
import PDFDocument     from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { GeneratedNovel, NovelChapter } from '@/lib/novel/novel-generator';
import { BEATS, beatsByAct }               from '@/lib/novel/beat-structure';
import { materialize } from '@/lib/pipeline/generation-phase';

// ── Dimensions ────────────────────────────────────────────────────────────────

const PAGE_W   = 432;   // 6 in
const PAGE_H   = 648;   // 9 in
const MARGIN_X = 54;    // 0.75 in
const MARGIN_Y = 72;    // 1 in
const TEXT_W   = PAGE_W - MARGIN_X * 2;

const BODY_FONT    = 'Times-Roman';
const BODY_BOLD    = 'Times-Bold';
const BODY_ITALIC  = 'Times-Italic';
const BODY_SIZE    = 11;
const LINE_GAP     = 5;
const PARA_GAP     = 10;

// ── Helper ─────────────────────────────────────────────────────────────────────

function pipeToFile(doc: PDFKit.PDFDocument, path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = createWriteStream(path);
    doc.pipe(s);
    s.on('finish', resolve);
    s.on('error', reject);
    doc.on('error', reject);
  });
}

function newPage(doc: PDFKit.PDFDocument): void {
  doc.addPage({ size: [PAGE_W, PAGE_H], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
}

// ── Title page ─────────────────────────────────────────────────────────────────

/** Resolves the brand logo path, working both from compiled dist and src. */
function resolveLogoPath(): string | null {
  try {
    const here = assetPath('logo-full.png');
    if (existsSync(here)) return here;
  } catch { /* import.meta.url not a file URL — fall through */ }
  const alt = assetPath('logo-full.png');
  return existsSync(alt) ? alt : null;
}

function drawTitlePage(doc: PDFKit.PDFDocument, novel: GeneratedNovel): void {
  // Header band
  doc.rect(0, 0, PAGE_W, 10).fill('#1a1a2e');

  // Brand logo — top-centred on the cover
  const logoPath = resolveLogoPath();
  if (logoPath) {
    try {
      const logoW = 120;
      doc.image(readFileSync(logoPath), (PAGE_W - logoW) / 2, 30, { width: logoW });
    } catch { /* never let a logo failure break the PDF */ }
  }

  // Genre tag
  doc.font(BODY_FONT)
     .fontSize(9)
     .fillColor('#8888aa')
     .text(novel.genre.replace(/_/g, ' ').toUpperCase(), MARGIN_X, 80, {
       width: TEXT_W, align: 'center',
     });

  // Title
  doc.font(BODY_BOLD)
     .fontSize(32)
     .fillColor('#1a1a2e')
     .text(novel.title, MARGIN_X, PAGE_H * 0.25, {
       width: TEXT_W, align: 'center', lineGap: 6,
     });

  // Divider
  const divY = (doc.y as number) + 24;
  doc.moveTo(MARGIN_X + TEXT_W * 0.35, divY)
     .lineTo(MARGIN_X + TEXT_W * 0.65, divY)
     .strokeColor('#1a1a2e').lineWidth(0.5).stroke();

  // Author style credit
  doc.font(BODY_ITALIC)
     .fontSize(10)
     .fillColor('#444444')
     .text(
       `Estilo narrativo: ${novel.authorStyle.author}`,
       MARGIN_X, divY + 18, { width: TEXT_W, align: 'center' }
     );

  doc.font(BODY_FONT)
     .fontSize(9)
     .fillColor('#888888')
     .text(
       `${novel.authorStyle.style} · ${novel.authorStyle.nationality}`,
       MARGIN_X, (doc.y as number) + 4, { width: TEXT_W, align: 'center' }
     );

  // Stats footer
  doc.font(BODY_FONT)
     .fontSize(8)
     .fillColor('#bbbbbb')
     .text(
       `${novel.wordCount.toLocaleString()} palabras · ~${novel.pageEstimate} páginas · ${novel.chapters.length} capítulos`,
       MARGIN_X, PAGE_H - MARGIN_Y + 8, { width: TEXT_W, align: 'center' }
     );

  // Bottom band
  doc.rect(0, PAGE_H - 10, PAGE_W, 10).fill('#1a1a2e');
}

// ── Story Bible card ───────────────────────────────────────────────────────────

function drawStoryBiblePage(doc: PDFKit.PDFDocument, novel: GeneratedNovel): void {
  let y = MARGIN_Y;

  const section = (label: string) => {
    doc.font(BODY_BOLD)
       .fontSize(8)
       .fillColor('#888888')
       .text(label.toUpperCase(), MARGIN_X, y, { width: TEXT_W });
    y = (doc.y as number) + 4;
    doc.moveTo(MARGIN_X, y).lineTo(MARGIN_X + TEXT_W, y)
       .strokeColor('#dddddd').lineWidth(0.3).stroke();
    y += 8;
  };

  const body = (text: string, gap = PARA_GAP) => {
    doc.font(BODY_FONT)
       .fontSize(BODY_SIZE)
       .fillColor('#222222')
       .text(text, MARGIN_X, y, { width: TEXT_W, align: 'justify', lineGap: LINE_GAP });
    y = (doc.y as number) + gap;
  };

  // Page title
  doc.font(BODY_BOLD).fontSize(14).fillColor('#1a1a2e')
     .text('Historia', MARGIN_X, y, { width: TEXT_W });
  y = (doc.y as number) + 20;

  section('Sinopsis');
  body(novel.outline.synopsis);

  section('Tema central');
  body(novel.outline.theme);

  section('Personajes');
  for (const ch of novel.outline.characters.slice(0, 6)) {
    doc.font(BODY_BOLD).fontSize(BODY_SIZE).fillColor('#1a1a2e')
       .text(`${ch.name} (${ch.role})`, MARGIN_X, y, { width: TEXT_W });
    y = (doc.y as number) + 2;
    doc.font(BODY_ITALIC).fontSize(9).fillColor('#555555')
       .text(ch.arc, MARGIN_X + 10, y, { width: TEXT_W - 10 });
    y = (doc.y as number) + 8;
  }

  y += 10;
  section('Estilo narrativo aplicado');
  body(
    `${novel.authorStyle.author} — ${novel.authorStyle.description} ` +
    `Técnicas: ${novel.authorStyle.commonTechniques.slice(0, 4).join(', ')}. ` +
    `Cierre: ${novel.authorStyle.endingStyle}.`
  );
}

// ── Beat architecture page ─────────────────────────────────────────────────────

const ACT_COLORS: Record<number, string> = {
  1: '#2d4a7a',   // deep blue — Act 1
  2: '#5a2d7a',   // deep purple — Act 2
  3: '#1a5c3a',   // deep green — Act 3
};

const ACT_LABELS_ES: Record<number, string> = {
  1: 'ACTO I — Mundo Ordinario',
  2: 'ACTO II — Mundo Extraordinario',
  3: 'ACTO III — Resolución',
};

function drawBeatArchitecturePage(doc: PDFKit.PDFDocument, novel: GeneratedNovel): void {
  let y = MARGIN_Y - 16;

  // Page header
  doc.font(BODY_BOLD).fontSize(13).fillColor('#1a1a2e')
     .text('Arquitectura Narrativa', MARGIN_X, y, { width: TEXT_W, align: 'center' });
  y = (doc.y as number) + 4;

  doc.font(BODY_ITALIC).fontSize(8).fillColor('#888888')
     .text('Save the Cat® — 15 Beats  ·  Blake Snyder', MARGIN_X, y, {
       width: TEXT_W, align: 'center',
     });
  y = (doc.y as number) + 4;

  // Full-width intensity graph strip
  const graphH = 14;
  const graphY = y;
  for (const beat of BEATS) {
    const x = MARGIN_X + (beat.pageStart / 110) * TEXT_W;
    const w = ((beat.pageEnd - beat.pageStart) / 110) * TEXT_W;
    // intensity → opacity via gray fill
    const gray = Math.round(255 - beat.ncaIntensity * 180);
    const hex  = gray.toString(16).padStart(2, '0');
    doc.rect(x, graphY, w, graphH).fill(`#${hex}${hex}${hex}`);
    // act color top stripe
    doc.rect(x, graphY, w, 2).fill(ACT_COLORS[beat.act]);
  }
  y = graphY + graphH + 10;

  // Beats by act
  const groups = beatsByAct();
  for (const { act, beats } of groups) {
    if (y > PAGE_H - MARGIN_Y - 60) break; // safety guard

    // Act header
    const actColor = ACT_COLORS[act];
    doc.rect(MARGIN_X, y, TEXT_W, 13).fill(actColor);
    doc.font(BODY_BOLD).fontSize(7).fillColor('#ffffff')
       .text(ACT_LABELS_ES[act], MARGIN_X + 6, y + 3, { width: TEXT_W - 12 });
    y += 17;

    for (const beat of beats) {
      if (y > PAGE_H - MARGIN_Y - 20) break;

      const beatOutline = novel.outline.beats?.find(b => b.beatId === beat.id);
      const beatTitle   = beatOutline?.title ?? beat.nameEs;

      // Intensity bar (background track)
      const barW    = 50;
      const barH    = 4;
      const barX    = MARGIN_X + TEXT_W - barW - 4;
      const barY    = y + 3;
      doc.rect(barX, barY, barW, barH).fill('#eeeeee');
      doc.rect(barX, barY, Math.round(beat.ncaIntensity * barW), barH)
         .fill(actColor);

      // Beat number tag
      doc.font(BODY_BOLD).fontSize(7).fillColor(actColor)
         .text(`${beat.id}`, MARGIN_X, y, { width: 12, align: 'right' });

      // Beat name (Spanish) + beat name (English)
      doc.font(BODY_BOLD).fontSize(7).fillColor('#333333')
         .text(beat.nameEs, MARGIN_X + 16, y, { width: 88 });

      // Story-specific title from outline
      doc.font(BODY_ITALIC).fontSize(7).fillColor('#555555')
         .text(`"${beatTitle}"`, MARGIN_X + 108, y, {
           width: TEXT_W - 108 - barW - 14,
           ellipsis: true,
         });

      y += 11;
    }
    y += 4;
  }

  // Footer note
  doc.font(BODY_FONT).fontSize(7).fillColor('#bbbbbb')
     .text(
       `Estilo: ${novel.authorStyle.author}  ·  Género: ${novel.genre.replace(/_/g, ' ')}  ·  Blend: ${Math.round((novel.authorStyle.characterFocus) * 100)}%`,
       MARGIN_X, PAGE_H - MARGIN_Y + 10,
       { width: TEXT_W, align: 'center' }
     );
}

// ── Chapter header ─────────────────────────────────────────────────────────────

function drawChapterHeader(
  doc: PDFKit.PDFDocument,
  chapter: NovelChapter
): void {
  const actLabels: Record<string, string> = {
    Act1: 'PRIMER ACTO', Act2: 'SEGUNDO ACTO', Act3: 'TERCER ACTO',
  };

  // Act label
  doc.font(BODY_FONT)
     .fontSize(7)
     .fillColor('#aaaaaa')
     .text(actLabels[chapter.act] ?? chapter.act, MARGIN_X, MARGIN_Y, {
       width: TEXT_W, align: 'center',
     });

  // Beat label (if present) — e.g. "BEAT 4 · CATALYST"
  if (chapter.beatId != null && chapter.beatName) {
    doc.font(BODY_FONT)
       .fontSize(6)
       .fillColor('#bbbbbb')
       .text(
         `BEAT ${chapter.beatId}  ·  ${chapter.beatName.toUpperCase()}`,
         MARGIN_X, (doc.y as number) + 4,
         { width: TEXT_W, align: 'center' },
       );
  }

  // Chapter title
  doc.font(BODY_ITALIC)
     .fontSize(16)
     .fillColor('#1a1a2e')
     .text(chapter.title, MARGIN_X, (doc.y as number) + 8, {
       width: TEXT_W, align: 'center', lineGap: 4,
     });

  // Pacing dot row (visual intensity indicator)
  const dotCount   = 5;
  const filled     = Math.round(chapter.pacing * dotCount);
  const dotY       = (doc.y as number) + 12;
  const dotSpacing = 10;
  const startX     = PAGE_W / 2 - (dotCount * dotSpacing) / 2;

  for (let d = 0; d < dotCount; d++) {
    doc.circle(startX + d * dotSpacing, dotY, 2)
       .fill(d < filled ? '#1a1a2e' : '#dddddd');
  }

  // Divider
  const lineY = dotY + 12;
  doc.moveTo(MARGIN_X + TEXT_W * 0.3, lineY)
     .lineTo(MARGIN_X + TEXT_W * 0.7, lineY)
     .strokeColor('#cccccc').lineWidth(0.4).stroke();
}

// ── Body text ─────────────────────────────────────────────────────────────────

function drawChapterBody(
  doc:     PDFKit.PDFDocument,
  content: string,
  pageNum: number
): void {
  const paragraphs = content.split(/\n{2,}/).filter(p => p.trim().length > 0);

  const startY = (doc.y as number) + 20;
  let first = true;

  for (const para of paragraphs) {
    const trimmed = para.replace(/\n/g, ' ').trim();
    if (!trimmed) continue;

    // Section break (***) becomes a visual divider
    if (/^\*{3,}$/.test(trimmed)) {
      const y = (doc.y as number) + 8;
      doc.font(BODY_FONT).fontSize(12).fillColor('#888888')
         .text('* * *', MARGIN_X, y, { width: TEXT_W, align: 'center' });
      first = true;
      continue;
    }

    doc.font(BODY_FONT)
       .fontSize(BODY_SIZE)
       .fillColor('#1a1a1a')
       .text(trimmed, MARGIN_X, first ? startY : (doc.y as number) + PARA_GAP, {
         width:   TEXT_W,
         align:   'justify',
         lineGap: LINE_GAP,
         indent:  first ? 0 : 20,
       });

    first = false;
  }

  // Running page number in footer
  doc.font(BODY_FONT).fontSize(8).fillColor('#bbbbbb')
     .text(String(pageNum), MARGIN_X, PAGE_H - 40, {
       width: TEXT_W,
       align: pageNum % 2 === 0 ? 'left' : 'right',
     });
}

// ── Original manuscript separator ─────────────────────────────────────────────

function drawOriginalManuscriptSeparator(
  doc:   PDFKit.PDFDocument,
  novel: GeneratedNovel,
): void {
  // Subtle top band
  doc.rect(0, 0, PAGE_W, 6).fill('#2d4a2d');

  const midY = PAGE_H * 0.42;

  doc.font(BODY_FONT).fontSize(8).fillColor('#888888')
     .text('✍️  TU MANUSCRITO ORIGINAL', MARGIN_X, midY - 30, {
       width: TEXT_W, align: 'center',
     });

  doc.font(BODY_BOLD).fontSize(22).fillColor('#1a1a2e')
     .text(novel.title, MARGIN_X, midY - 8, {
       width: TEXT_W, align: 'center', lineGap: 4,
     });

  const originalWords = (novel.originalText ?? '').split(/\s+/).filter(Boolean).length;
  doc.font(BODY_ITALIC).fontSize(9).fillColor('#666666')
     .text(
       `${originalWords.toLocaleString()} palabras · ${novel.detectedStyle?.genre?.replace(/_/g, ' ') ?? novel.genre}`,
       MARGIN_X, (doc.y as number) + 10,
       { width: TEXT_W, align: 'center' },
     );

  // Detected style note
  if (novel.detectedStyle?.closestAuthor) {
    doc.font(BODY_FONT).fontSize(8).fillColor('#999999')
       .text(
         `Estilo detectado: ${novel.detectedStyle.closestAuthor}`,
         MARGIN_X, (doc.y as number) + 8,
         { width: TEXT_W, align: 'center' },
       );
  }

  doc.rect(0, PAGE_H - 6, PAGE_W, 6).fill('#2d4a2d');
}

// ── AI continuation separator ─────────────────────────────────────────────────

function drawContinuationSeparator(
  doc:   PDFKit.PDFDocument,
  novel: GeneratedNovel,
): void {
  doc.rect(0, 0, PAGE_W, 6).fill('#1a1a2e');

  const midY = PAGE_H * 0.42;

  doc.font(BODY_FONT).fontSize(8).fillColor('#8888aa')
     .text('✦  CONTINUACIÓN GENERADA CON IA', MARGIN_X, midY - 30, {
       width: TEXT_W, align: 'center',
     });

  doc.font(BODY_BOLD).fontSize(18).fillColor('#1a1a2e')
     .text(novel.title, MARGIN_X, midY - 8, {
       width: TEXT_W, align: 'center', lineGap: 4,
     });

  doc.font(BODY_ITALIC).fontSize(9).fillColor('#555555')
     .text(
       `${novel.wordCount.toLocaleString()} palabras nuevas · ${novel.chapters.length} beats · estilo ${novel.authorStyle.author}`,
       MARGIN_X, (doc.y as number) + 10,
       { width: TEXT_W, align: 'center' },
     );

  doc.font(BODY_FONT).fontSize(7).fillColor('#aaaaaa')
     .text(
       `Blend IA: ${Math.round((novel.detectedStyle ? 0.2 : 0.7) * 100)}% influencia de ${novel.authorStyle.author}`,
       MARGIN_X, (doc.y as number) + 10,
       { width: TEXT_W, align: 'center' },
     );

  doc.rect(0, PAGE_H - 6, PAGE_W, 6).fill('#1a1a2e');
}

// ── Colophon ──────────────────────────────────────────────────────────────────

function drawColophon(doc: PDFKit.PDFDocument, novel: GeneratedNovel): void {
  doc.rect(0, 0, PAGE_W, PAGE_H).fill('#1a1a2e');

  doc.font(BODY_FONT).fontSize(9).fillColor('#8888aa')
     .text('GENERADO CON', MARGIN_X, PAGE_H * 0.35, {
       width: TEXT_W, align: 'center',
     });

  doc.font(BODY_BOLD).fontSize(18).fillColor('#ffffff')
     .text('filmlink', MARGIN_X, (doc.y as number) + 8, {
       width: TEXT_W, align: 'center',
     });

  doc.font(BODY_FONT).fontSize(8).fillColor('#666699')
     .text(
       `Motor narrativo: ${novel.authorStyle.author} × ${novel.genre.replace(/_/g, ' ')} · ${novel.wordCount.toLocaleString()} palabras`,
       MARGIN_X, (doc.y as number) + 16, { width: TEXT_W, align: 'center' }
     );
}

// ── Main export ────────────────────────────────────────────────────────────────

/**
 * Generates the full novel PDF.
 * Returns the absolute path of the written file.
 */
export async function generateNovelPdf(
  novel:      GeneratedNovel,
  outputDir:  string,
  outputName: string   // without extension, e.g. "<jobId>-novel"
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  novel = materialize(novel);
  mkdirSync(outputDir, { recursive: true });

  const safe = outputName.replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
  const path = join(outputDir, `${safe}.pdf`);

  const doc = new PDFDocument({
    size:    [PAGE_W, PAGE_H],
    margins: { top: MARGIN_Y, bottom: MARGIN_Y, left: MARGIN_X, right: MARGIN_X },
    info: {
      Title:   novel.title,
      Author:  `filmlink × ${novel.authorStyle.author}`,
      Subject: `${novel.genre} novel`,
      Creator: 'filmlink Novel Engine',
    },
    autoFirstPage: false,
  });

  const done = pipeToFile(doc, path);

  // ── Title page ──────────────────────────────────────────────────────────
  newPage(doc);
  drawTitlePage(doc, novel);

  // ── Story Bible ─────────────────────────────────────────────────────────
  newPage(doc);
  drawStoryBiblePage(doc, novel);

  // ── Beat Architecture ────────────────────────────────────────────────────
  newPage(doc);
  drawBeatArchitecturePage(doc, novel);

  // ── Original manuscript (continuation mode only) ─────────────────────────
  let pageNum = 1;

  if (novel.isContinuation && novel.originalText) {
    newPage(doc);
    drawOriginalManuscriptSeparator(doc, novel);
    drawChapterBody(doc, novel.originalText, pageNum);
    pageNum++;

    // AI continuation divider
    newPage(doc);
    drawContinuationSeparator(doc, novel);
  }

  // ── Chapters (AI-generated beats) ────────────────────────────────────────
  for (const chapter of novel.chapters) {
    newPage(doc);
    drawChapterHeader(doc, chapter);
    drawChapterBody(doc, chapter.content, pageNum);
    pageNum++;
  }

  // ── Colophon ─────────────────────────────────────────────────────────────
  newPage(doc);
  drawColophon(doc, novel);

  doc.end();
  await done;

  return path;
}
