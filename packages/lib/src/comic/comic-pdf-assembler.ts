/**
 * comic-pdf-assembler.ts — Ensamblador PDF del Cómic
 *
 * Recibe los buffers de imagen de cada panel (ya con bocadillos superpuestos)
 * y los organiza en un PDF profesional con la cuadrícula correspondiente al tier.
 *
 * Layouts por tier:
 *  comic        → 4 viñetas/página (2×2), portada simple generada
 *  comic_cover  → 4 viñetas/página (2×2) + portada de alta calidad (Flux Dev)
 *  kit          → 6 viñetas/página (2×3) + portada + índice de personajes + créditos
 *
 * Output: Buffer con el PDF listo para descargar / subir a almacenamiento.
 *
 * Nota: PDFKit opera en modo streaming. Usamos un stream de escritura en memoria
 * (PassThrough + Promise) para obtener el Buffer final.
 */

// Use regular pdfkit (not standalone) — we're server-side and need native Node.js
// Buffer support so that Buffer.isBuffer() works correctly with panel image buffers.
// pdfkit is in serverExternalPackages so it won't be webpack-bundled.
// eslint-disable-next-line @typescript-eslint/no-require-imports
import PDFDocument from 'pdfkit';
import { PassThrough }      from 'stream';
import { ensureJpeg }       from '@/lib/utils/ensure-jpeg';
import { layoutPage, polygonCentroid }     from './creative-layout';
import type { CreativePanelInput, LayoutArchetype, Point } from './creative-layout';
import type { PageDirection }               from './art-director';

// ── Types ─────────────────────────────────────────────────────────────────────

export type ComicTier = 'comic' | 'comic_cover' | 'kit';

export interface ComicMetadata {
  title:       string;
  author:      string;
  genre:       string;
  language:    string;
  totalPanels: number;
  tier:        ComicTier;
  /** Character names + visual snippets (for the kit character index) */
  characters?: { name: string; description: string }[];
  /** Cover image buffer (from Flux Dev, optional) */
  coverBuffer?: Buffer;
}

interface GridConfig {
  cols:        number;
  rows:        number;
  panelsPerPage: number;
  gutter:      number;   // px between panels
  margin:      number;   // page margin
}

// ── Page size: comic book format (6.625" × 10.25" @ 72 DPI) ──────────────────

const COMIC_W = 477;  // 6.625" × 72
const COMIC_H = 738;  // 10.25" × 72

// ── Grid configs per tier ─────────────────────────────────────────────────────

const GRID: Record<ComicTier, GridConfig> = {
  comic:       { cols: 2, rows: 2, panelsPerPage: 4, gutter: 8,  margin: 24 },
  comic_cover: { cols: 2, rows: 2, panelsPerPage: 4, gutter: 8,  margin: 24 },
  kit:         { cols: 2, rows: 3, panelsPerPage: 6, gutter: 6,  margin: 20 },
};

// ── Image normaliser ──────────────────────────────────────────────────────────

// ── Stream helper ─────────────────────────────────────────────────────────────

function docToBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const pass = new PassThrough();
    doc.pipe(pass);
    pass.on('data', chunk => chunks.push(chunk));
    pass.on('end',  () => resolve(Buffer.concat(chunks)));
    pass.on('error', reject);
    doc.end();
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function drawPanel(
  doc:    PDFKit.PDFDocument,
  buffer: Buffer,
  x:      number,
  y:      number,
  w:      number,
  h:      number,
): Promise<void> {
  const imgBuf = await ensureJpeg(buffer);
  // Panel border
  doc.save()
     .rect(x, y, w, h)
     .clip()
     .image(imgBuf, x, y, { width: w, height: h, cover: [w, h] })
     .restore();

  // Thin gutter border
  doc.rect(x, y, w, h)
     .lineWidth(0.75)
     .strokeColor('#111111')
     .stroke();
}

function drawCoverPage(doc: PDFKit.PDFDocument, meta: ComicMetadata, coverBuf?: Buffer): void {
  if (coverBuf) {
    doc.image(coverBuf, 0, 0, { width: COMIC_W, height: COMIC_H, cover: [COMIC_W, COMIC_H] });
    // Overlay: dark gradient at bottom for title
    doc.save()
       .rect(0, COMIC_H * 0.72, COMIC_W, COMIC_H * 0.28)
       .fillOpacity(0.72)
       .fillColor('#000000')
       .fill()
       .restore();
  } else {
    // Fallback: solid dark cover
    doc.rect(0, 0, COMIC_W, COMIC_H)
       .fillColor('#111111')
       .fill();
  }

  // Title
  doc.fillColor('#ffffff')
     .font('Helvetica-Bold')
     .fontSize(28)
     .text(meta.title.toUpperCase(), 24, COMIC_H * 0.76, { width: COMIC_W - 48, align: 'center' });

  // Subtitle: genre
  doc.fontSize(12)
     .fillColor('#cccccc')
     .text(meta.genre.toUpperCase(), 24, COMIC_H * 0.84, { width: COMIC_W - 48, align: 'center' });

  // Author
  doc.fontSize(10)
     .fillColor('#aaaaaa')
     .text(`by ${meta.author}`, 24, COMIC_H * 0.90, { width: COMIC_W - 48, align: 'center' });
}

function drawCharacterIndex(
  doc:        PDFKit.PDFDocument,
  characters: { name: string; description: string }[],
): void {
  doc.addPage();

  // Header
  doc.rect(0, 0, COMIC_W, 60)
     .fillColor('#1a1a1a')
     .fill();

  doc.fillColor('#ffffff')
     .font('Helvetica-Bold')
     .fontSize(18)
     .text('CHARACTER PROFILES', 0, 20, { width: COMIC_W, align: 'center' });

  let y = 80;
  const lineH = 36;

  doc.font('Helvetica-Bold')
     .fontSize(10)
     .fillColor('#333333');

  for (const char of characters) {
    if (y > COMIC_H - 60) break;  // prevent overflow

    // Character name pill
    doc.roundedRect(24, y, COMIC_W - 48, lineH - 4, 4)
       .fillColor('#f5f5f5')
       .fill();

    doc.fillColor('#1a1a1a')
       .font('Helvetica-Bold')
       .fontSize(11)
       .text(char.name, 32, y + 6, { width: 130 });

    doc.fillColor('#555555')
       .font('Helvetica')
       .fontSize(9)
       .text(char.description, 170, y + 7, { width: COMIC_W - 200 });

    y += lineH;
  }
}

function drawCreditsPage(doc: PDFKit.PDFDocument, meta: ComicMetadata): void {
  doc.addPage();

  doc.rect(0, 0, COMIC_W, COMIC_H).fillColor('#fafafa').fill();

  const cx = COMIC_W / 2;

  doc.fillColor('#1a1a1a')
     .font('Helvetica-Bold')
     .fontSize(22)
     .text(meta.title, 24, 80, { width: COMIC_W - 48, align: 'center' });

  doc.moveTo(60, 120).lineTo(COMIC_W - 60, 120).strokeColor('#cccccc').lineWidth(1).stroke();

  const items: [string, string][] = [
    ['Story',    meta.title],
    ['Author',   meta.author],
    ['Genre',    meta.genre.charAt(0).toUpperCase() + meta.genre.slice(1)],
    ['Language', meta.language],
    ['Panels',   String(meta.totalPanels)],
    ['Tier',     meta.tier.toUpperCase()],
    ['Created',  new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long' })],
    ['Engine',   'Filmlink Comic Engine v2'],
  ];

  let y = 150;
  for (const [label, value] of items) {
    doc.fillColor('#888888').font('Helvetica').fontSize(9).text(label.toUpperCase(), 60, y);
    doc.fillColor('#1a1a1a').font('Helvetica-Bold').fontSize(11).text(value, 160, y - 1);
    y += 28;
  }

  // Footer
  doc.fillColor('#aaaaaa')
     .font('Helvetica')
     .fontSize(8)
     .text('Generated by Filmlink — filmlink.pigeonposse.com', 0, COMIC_H - 40, { width: COMIC_W, align: 'center' });
}

// ── Dynamic panel sizing ──────────────────────────────────────────────────────

type PanelSizeClass = 'splash' | 'half' | 'standard' | 'small';

function scoreToPanelSize(score: number): PanelSizeClass {
  if (score >= 0.88) return 'splash';
  if (score >= 0.68) return 'half';
  if (score >= 0.42) return 'standard';
  return 'small';
}

interface LayoutSlot {
  x: number; y: number;
  w: number; h: number;
}

/**
 * Computes panel layout slots for a PDF page using dynamic sizing.
 *
 * Rules (single PDF page = COMIC_W × COMIC_H):
 *  splash   → full page (one panel, one PDF page)
 *  half     → 50% of page height, full width — max 2 per page
 *  standard → 2-column grid (same as fixed 2×2) — max 4 per page
 *  small    → 3-column × 2-row grid — max 6 per page (transitions)
 *
 * Mixed panels on the same page are supported: if a page starts with a
 * 'half' followed by two 'standard', all three are drawn on one page.
 */
function computePageSlots(
  panels:  Array<{ sizeClass: PanelSizeClass }>,
  m:       number,
  g:       number,
): LayoutSlot[][] {
  const pages: LayoutSlot[][] = [];
  let i = 0;

  while (i < panels.length) {
    const p = panels[i];

    if (p.sizeClass === 'splash') {
      // Full page — one panel only
      pages.push([{ x: 0, y: 0, w: COMIC_W, h: COMIC_H }]);
      i++;
      continue;
    }

    if (p.sizeClass === 'half') {
      const halfH = Math.floor((COMIC_H - m * 2 - g) / 2);
      const fullW = COMIC_W - m * 2;
      const slots: LayoutSlot[] = [
        { x: m, y: m, w: fullW, h: halfH },
      ];
      if (i + 1 < panels.length && panels[i + 1].sizeClass !== 'splash') {
        // Second panel fills the bottom half (same height) — a clean 2-stack.
        slots.push({ x: m, y: m + halfH + g, w: fullW, h: halfH });
        i += 2;
      } else {
        i++;
      }
      pages.push(slots);
      continue;
    }

    // standard or small: try to fill a page with a 2×2 or 2×3 grid
    const colCount = p.sizeClass === 'small' ? 3 : 2;
    const rowCount = p.sizeClass === 'small' ? 3 : 2;
    const maxOnPage = colCount * rowCount;

    const cW = Math.floor((COMIC_W - m * 2 - g * (colCount - 1)) / colCount);
    const rH = Math.floor((COMIC_H - m * 2 - g * (rowCount - 1)) / rowCount);

    const slots: LayoutSlot[] = [];
    for (let row = 0; row < rowCount && slots.length < maxOnPage && i + slots.length < panels.length; row++) {
      for (let col = 0; col < colCount && slots.length < maxOnPage && i + slots.length < panels.length; col++) {
        if (panels[i + slots.length].sizeClass === 'splash') break;
        slots.push({
          x: m + col * (cW + g),
          y: m + row * (rH + g),
          w: cW,
          h: rH,
        });
      }
    }

    pages.push(slots);
    i += slots.length;
  }

  return pages;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Narrative score for each panel — drives dynamic sizing.
 * Scores come from SegmentScores.sceneImpact (0-1) passed alongside panel buffers.
 */
export interface PanelScore {
  /** Combined narrative score (0-1). Drives splash/half/standard/small sizing. */
  score: number;
  /** Whether this panel is explicitly a splash page (NCA decided isSplashPage=true) */
  isSplash?: boolean;
}

/**
 * Assembles all panel buffers into a publication-ready comic PDF.
 * Supports dynamic panel sizing based on narrative scores.
 *
 * @param panelBuffers  Array of image Buffers in story order (with bubbles overlaid)
 * @param meta          Metadata about the comic
 * @param panelScores   Optional narrative scores per panel — enables dynamic sizing
 * @returns             PDF as Buffer, ready for download or cloud storage
 */
export async function assembleComicPDF(
  panelBuffers: Buffer[],
  meta:         ComicMetadata,
  panelScores?: PanelScore[],
): Promise<Buffer> {
  const grid = GRID[meta.tier];

  const doc = new PDFDocument({
    size:    [COMIC_W, COMIC_H],
    margin:  0,
    info: {
      Title:    meta.title,
      Author:   meta.author,
      Subject:  `${meta.genre} comic`,
      Creator:  'Filmlink Comic Engine',
    },
  });

  // ── Cover page ──────────────────────────────────────────────────────────────
  drawCoverPage(doc, meta, meta.coverBuffer);

  // ── Dynamic vs fixed layout ─────────────────────────────────────────────────
  const useDynamic = !!panelScores && panelScores.length === panelBuffers.length;
  const m = grid.margin;
  const g = grid.gutter;

  if (useDynamic) {
    // Build size class array from scores
    const panelMeta = panelBuffers.map((_, idx) => {
      const ps = panelScores![idx];
      const sizeClass: PanelSizeClass = ps.isSplash ? 'splash' : scoreToPanelSize(ps.score);
      return { sizeClass };
    });

    const pages = computePageSlots(panelMeta, m, g);
    let panelIdx = 0;

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      doc.addPage();

      // Page number
      doc.fillColor('#888888').font('Helvetica').fontSize(8)
         .text(String(pageIdx + 1), COMIC_W - 30, COMIC_H - 18);

      for (const slot of pages[pageIdx]) {
        if (panelIdx >= panelBuffers.length) break;
        await drawPanel(doc, panelBuffers[panelIdx], slot.x, slot.y, slot.w, slot.h);

        // Visual size indicator for splash/half panels (subtle gutter label)
        const sc = panelMeta[panelIdx]?.sizeClass;
        if (sc === 'splash' || sc === 'half') {
          doc.fillColor('#00000018')
             .rect(slot.x, slot.y + slot.h - 18, slot.w, 18)
             .fill();
        }

        panelIdx++;
      }
    }
  } else {
    // ── Fixed grid (original behavior) ─────────────────────────────────────
    const cW = Math.floor((COMIC_W - m * 2 - g * (grid.cols - 1)) / grid.cols);
    const rH = Math.floor((COMIC_H - m * 2 - g * (grid.rows - 1)) / grid.rows);
    let panelIdx = 0;

    while (panelIdx < panelBuffers.length) {
      doc.addPage();
      const pageNum = Math.ceil((panelIdx + 1) / grid.panelsPerPage);
      doc.fillColor('#888888').font('Helvetica').fontSize(8)
         .text(String(pageNum), COMIC_W - 30, COMIC_H - 18);

      for (let row = 0; row < grid.rows; row++) {
        for (let col = 0; col < grid.cols; col++) {
          if (panelIdx >= panelBuffers.length) break;
          await drawPanel(doc, panelBuffers[panelIdx], m + col * (cW + g), m + row * (rH + g), cW, rH);
          panelIdx++;
        }
      }
    }
  }

  // ── Kit extras ──────────────────────────────────────────────────────────────
  if (meta.tier === 'kit') {
    if (meta.characters && meta.characters.length > 0) {
      drawCharacterIndex(doc, meta.characters);
    }
    drawCreditsPage(doc, meta);
  }

  return docToBuffer(doc);
}

/**
 * Estimates the page count for a given panel count and tier.
 */
export function estimatePageCount(panelCount: number, tier: ComicTier): number {
  const grid = GRID[tier];
  return 1 + Math.ceil(panelCount / grid.panelsPerPage);   // 1 = cover
}

// ── Layout preview (free verification — no image generation) ────────────────────

/**
 * Renders the comic PAGE LAYOUT GEOMETRY using placeholder boxes instead of real
 * panel art. This lets us see and iterate the panel grids / splash / half / mixed
 * layouts WITHOUT spending a cent on image generation. Each box is labelled with
 * its panel index and size class. Used by /api/dev/comic-preview.
 *
 * @param sizeClasses  Ordered size class per panel (splash|half|standard|small)
 * @param tier         Which tier's margins/gutters to use
 */
export async function previewComicLayout(
  sizeClasses: PanelSizeClass[],
  tier: ComicTier = 'comic',
): Promise<Buffer> {
  const grid = GRID[tier];
  const panels = sizeClasses.map(sc => ({ sizeClass: sc }));
  const pages  = computePageSlots(panels, grid.margin, grid.gutter);

  const doc    = new PDFDocument({ size: [COMIC_W, COMIC_H], margin: 0 });
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  doc.pipe(stream);
  stream.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve, reject) => {
    stream.on('end', resolve);
    stream.on('error', reject);
  });

  const SHADE: Record<PanelSizeClass, string> = {
    splash: '#d6d6d6', half: '#e2e2e2', standard: '#ededed', small: '#f4f4f4',
  };

  let panelIdx = 0;
  pages.forEach((slots, pageNo) => {
    if (pageNo > 0) doc.addPage({ size: [COMIC_W, COMIC_H], margin: 0 });
    doc.rect(0, 0, COMIC_W, COMIC_H).fill('#ffffff');
    slots.forEach(s => {
      const sc = panels[panelIdx]?.sizeClass ?? 'standard';
      doc.rect(s.x, s.y, s.w, s.h).fill(SHADE[sc]);
      doc.rect(s.x, s.y, s.w, s.h).lineWidth(1.5).stroke('#111111');
      doc.fillColor('#333333').font('Helvetica-Bold').fontSize(11)
        .text(`#${panelIdx + 1} · ${sc}`, s.x + 6, s.y + 6, { lineBreak: false });
      panelIdx++;
    });
    doc.fillColor('#9a9a9a').font('Helvetica').fontSize(8)
      .text(`page ${pageNo + 1}`, COMIC_W - 48, COMIC_H - 16, { lineBreak: false });
  });

  doc.end();
  await done;
  return Buffer.concat(chunks);
}

/**
 * Free preview of the ART DIRECTOR: renders one page per PageDirection using the
 * directed archetype/weights/tension/focal, and prints the label + rationale so
 * we can SEE what the director decided for each scene — no image generation.
 */
export async function previewDirected(
  pages: Array<{ label: string; direction: PageDirection }>,
  tier: ComicTier = 'comic',
): Promise<Buffer> {
  const grid   = GRID[tier];
  const doc    = new PDFDocument({ size: [COMIC_W, COMIC_H], margin: 0 });
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  doc.pipe(stream);
  stream.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve, reject) => {
    stream.on('end', resolve);
    stream.on('error', reject);
  });

  const SHADE = { hero: '#d2d2d2', large: '#e0e0e0', medium: '#ececec', small: '#f5f5f5' } as const;
  const trace = (pts: Point[]) => {
    doc.moveTo(pts[0][0], pts[0][1]);
    pts.slice(1).forEach(p => doc.lineTo(p[0], p[1]));
    doc.closePath();
  };

  pages.forEach(({ label, direction }, pageNo) => {
    if (pageNo > 0) doc.addPage({ size: [COMIC_W, COMIC_H], margin: 0 });
    doc.rect(0, 0, COMIC_W, COMIC_H).fill('#ffffff');

    const panels = direction.weights.map(w => ({ weight: w }));
    const slots  = layoutPage(panels, {
      width: COMIC_W, height: COMIC_H, margin: grid.margin, gutter: grid.gutter,
      tension: direction.tension, archetype: direction.archetype, focal: direction.focal,
      band: direction.band, floatCount: direction.floatCount,
    });

    slots.forEach((s, drawOrder) => {
      const shade = direction.archetype === 'fan'
        ? (drawOrder % 2 === 0 ? '#e6e6e6' : '#f2f2f2')
        : SHADE[s.sizeLabel];
      trace(s.points); doc.fillColor(shade).fill();
      if (s.overlay) { trace(s.points); doc.lineWidth(4).strokeColor('#ffffff').stroke(); }
      trace(s.points); doc.lineWidth(s.overlay ? 2 : 1.6).strokeColor('#111111').stroke();
      const [cx, cy] = polygonCentroid(s.points);
      doc.fillColor('#444444').font('Helvetica-Bold').fontSize(9)
        .text(`#${s.panelIndex + 1} · ${s.sizeLabel}`, cx - 40, cy - 5, { width: 80, align: 'center', lineBreak: false });
    });

    // Header card with the director's decision + rationale.
    const hH = 52;
    doc.rect(0, 0, COMIC_W, hH).fill('#111111');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11)
      .text(`${pageNo + 1}. ${label}  —  ${direction.archetype.toUpperCase()} · ${direction.panelCount} viñetas`, 14, 9, { width: COMIC_W - 28, lineBreak: false });
    doc.fillColor('#cfcfcf').font('Helvetica').fontSize(7.5)
      .text(direction.rationale, 14, 26, { width: COMIC_W - 28, lineGap: 1 });
  });

  doc.end();
  await done;
  return Buffer.concat(chunks);
}

/**
 * Free preview of the WEIGHT-DRIVEN CREATIVE layout (angled gutters, variable
 * row/column sizes). Each page is an array of per-panel weights; `tension` tilts
 * the gutters. Placeholder boxes only — no image generation. See /api/dev/comic-preview?creative=1
 */
export async function previewCreativeLayout(
  pages: CreativePanelInput[][],
  tier: ComicTier = 'comic',
  tension = 0.5,
  archetype: LayoutArchetype = 'flow',
  focal: 'center' | 'bottom' | 'top-left' = 'center',
): Promise<Buffer> {
  const grid   = GRID[tier];
  const doc    = new PDFDocument({ size: [COMIC_W, COMIC_H], margin: 0 });
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  doc.pipe(stream);
  stream.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve, reject) => {
    stream.on('end', resolve);
    stream.on('error', reject);
  });

  const SHADE = { hero: '#d2d2d2', large: '#e0e0e0', medium: '#ececec', small: '#f5f5f5' } as const;
  const trace = (pts: Point[]) => {
    doc.moveTo(pts[0][0], pts[0][1]);
    pts.slice(1).forEach(p => doc.lineTo(p[0], p[1]));
    doc.closePath();
  };

  pages.forEach((panels, pageNo) => {
    if (pageNo > 0) doc.addPage({ size: [COMIC_W, COMIC_H], margin: 0 });
    doc.rect(0, 0, COMIC_W, COMIC_H).fill('#ffffff');

    const slots = layoutPage(panels, {
      width: COMIC_W, height: COMIC_H, margin: grid.margin, gutter: grid.gutter,
      tension, archetype, focal,
    });

    slots.forEach((s, drawOrder) => {
      // For fan pages, shade wedges alternately so they read apart.
      const shade = archetype === 'fan'
        ? (drawOrder % 2 === 0 ? '#e6e6e6' : '#f2f2f2')
        : SHADE[s.sizeLabel];

      trace(s.points); doc.fillColor(shade).fill();
      if (s.overlay) { trace(s.points); doc.lineWidth(4).strokeColor('#ffffff').stroke(); } // white keyline
      trace(s.points); doc.lineWidth(s.overlay ? 2 : 1.6).strokeColor('#111111').stroke();

      const [cx, cy] = polygonCentroid(s.points);
      const w = panels[s.panelIndex]?.weight ?? 0;
      doc.fillColor('#2c2c2c').font('Helvetica-Bold').fontSize(9.5)
        .text(`#${s.panelIndex + 1} · ${s.sizeLabel}${w ? ` · w${w.toFixed(2)}` : ''}`, cx - 50, cy - 6, { width: 100, align: 'center', lineBreak: false });
    });

    doc.fillColor('#9a9a9a').font('Helvetica').fontSize(8)
      .text(`page ${pageNo + 1} · ${archetype} · tension ${tension.toFixed(2)}`, COMIC_W - 170, COMIC_H - 16, { lineBreak: false });
  });

  doc.end();
  await done;
  return Buffer.concat(chunks);
}
