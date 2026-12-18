/**
 * comic-page-compositor.ts — The NEW comic page engine.
 *
 * Replaces the old "one big multi-panel image cut into a fixed grid" approach.
 *
 * Flow per page:
 *   1. Each panel is its OWN image, rendered to fit its slot.
 *   2. We CLIP each panel image into its art-director polygon slot (cover-fit) →
 *      real dynamic layouts (splash, diagonals, compound), real gutters.
 *   3. Speech bubbles are drawn LAST, as TRUE VECTOR (PDFKit + the embedded
 *      Classic Comic font), inside each panel's safe zone — so they are crisp and
 *      can NEVER be cropped by the panel fit.
 *
 * `previewComposedPage()` renders SYNTHETIC panels + bubbles so the whole engine
 * is verifiable with zero image generation.
 */

import { PassThrough } from 'stream';
import { CLASSIC_COMIC_REGULAR, CLASSIC_COMIC_BOLD, CLASSIC_COMIC_BOLD_ITALIC } from './comic-font-data';
import { layoutPage, polygonCentroid } from './creative-layout';
import type { CreativePanelInput, LayoutArchetype, Point, PolySlot } from './creative-layout';

// eslint-disable-next-line @typescript-eslint/no-require-imports
import PDFDocument from 'pdfkit';

const COMIC_FONT   = 'ClassicComic';        // regular lettering
const COMIC_BOLD   = 'ClassicComicBold';    // shouts / emphasis
const COMIC_ITALIC = 'ClassicComicItalic';  // thought, whisper, radio, non-English, titles…

/** Registers the comic lettering family on a fresh doc. */
function registerComicFonts(doc: PDFKit.PDFDocument) {
  doc.registerFont(COMIC_FONT,   Buffer.from(CLASSIC_COMIC_REGULAR, 'base64'));
  doc.registerFont(COMIC_BOLD,   Buffer.from(CLASSIC_COMIC_BOLD, 'base64'));
  doc.registerFont(COMIC_ITALIC, Buffer.from(CLASSIC_COMIC_BOLD_ITALIC, 'base64'));
}

/**
 * Comic lettering text rules (Nate Piekos / Blambot):
 * uppercase; no spaces around ellipses or double-dashes; collapse "- -" → "--".
 */
function normalizeLettering(text: string): string {
  return text.toUpperCase()
    .replace(/\s*\.\s*\.\s*\.\s*/g, '…')   // "... " / ". . ." → "…"
    .replace(/…\s+/g, '…').replace(/\s+…/g, '…')
    .replace(/\s*-\s*-\s*/g, '--')          // "- -" → "--"
    .replace(/--\s+/g, '--').replace(/\s+--/g, '--')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export type BubbleKind =
  | 'speech' | 'whisper' | 'shout' | 'scream' | 'thinking' | 'evil' | 'weak' | 'off' | 'caption' | 'radio'
  // legacy aliases
  | 'normal' | 'loud';

export type TailDir = 'down' | 'up' | 'left' | 'right' | 'none';

export interface PanelBubble {
  text: string;
  kind?: BubbleKind;
  /** Tail direction (toward the speaker). Default inferred from position. */
  tail?: TailDir;
  /** 0..1 position inside the panel's bounding box (where the bubble sits). */
  ax?: number;  // default 0.5
  ay?: number;  // default 0.18 (upper area, classic)
}

export interface ComicPanel {
  /** Rendered panel image (JPEG/PNG buffer). Omit for a synthetic placeholder. */
  image?: Buffer;
  weight: number;
  bubbles?: PanelBubble[];
}

export interface ComposePageOptions {
  width: number;
  height: number;
  margin: number;
  gutter: number;
  archetype?: LayoutArchetype;
  focal?: 'center' | 'bottom' | 'top-left';
  band?: 'fan' | 'flow' | 'none';
  floatCount?: number;
  tension?: number;
}

// ── geometry helpers ────────────────────────────────────────────────────────────

function bbox(pts: Point[]): { x: number; y: number; w: number; h: number } {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function tracePath(doc: PDFKit.PDFDocument, pts: Point[]) {
  doc.moveTo(pts[0][0], pts[0][1]);
  pts.slice(1).forEach(p => doc.lineTo(p[0], p[1]));
  doc.closePath();
}

// ── synthetic panel content (for free verification) ─────────────────────────────

function drawSyntheticPanel(doc: PDFKit.PDFDocument, b: { x: number; y: number; w: number; h: number }, idx: number) {
  const shades = ['#cfd8dc', '#bcaaa4', '#b0bec5', '#a5d6a7', '#ce93d8', '#90caf9', '#ffcc80', '#ef9a9a'];
  doc.rect(b.x, b.y, b.w, b.h).fill(shades[idx % shades.length]);
  // a "horizon" + a "character" circle to fake a scene
  doc.rect(b.x, b.y + b.h * 0.62, b.w, b.h * 0.38).fill('#00000018');
  const r = Math.min(b.w, b.h) * 0.16;
  doc.circle(b.x + b.w * 0.5, b.y + b.h * 0.55, r).fill('#00000033');
  doc.fillColor('#00000066').font('Helvetica-Bold').fontSize(Math.max(10, r * 0.7))
    .text(String(idx + 1), b.x, b.y + b.h * 0.5 - r * 0.4, { width: b.w, align: 'center', lineBreak: false });
}

// ── vector speech bubbles (Classic Comic font) ──────────────────────────────────

// Canonical per-kind lettering + shape style (mirrors the studio reference sheet).
interface BubbleStyle {
  fontSize: number; fill: string; stroke: string; strokeW: number; textColor: string;
  dash?: [number, number];
  shape: 'oval' | 'rect' | 'burst' | 'cloud' | 'wavy';
  /** Lettering weight — italics carry meaning (thought/whisper/radio/etc.). */
  font: 'regular' | 'bold' | 'italic';
}
function styleFor(kind: BubbleKind): BubbleStyle {
  switch (kind) {
    case 'whisper':  return { fontSize: 8.5, fill: '#ffffff', stroke: '#666666', strokeW: 0.9, textColor: '#555555', dash: [4, 3], shape: 'oval',  font: 'italic' };
    case 'loud':
    case 'shout':    return { fontSize: 13,  fill: '#fffdf0', stroke: '#141414', strokeW: 1.4, textColor: '#141414', shape: 'burst', font: 'bold' };
    case 'scream':   return { fontSize: 15,  fill: '#ffffff', stroke: '#141414', strokeW: 1.5, textColor: '#cc1111', shape: 'burst', font: 'bold' };
    case 'thinking': return { fontSize: 10,  fill: '#fbfbfb', stroke: '#333333', strokeW: 1.0, textColor: '#222222', shape: 'cloud', font: 'italic' };
    case 'radio':    return { fontSize: 10,  fill: '#ffffff', stroke: '#141414', strokeW: 1.1, textColor: '#141414', shape: 'burst', font: 'italic' };
    case 'evil':     return { fontSize: 11,  fill: '#141414', stroke: '#000000', strokeW: 1.2, textColor: '#ff3030', shape: 'oval',  font: 'bold' };
    case 'weak':     return { fontSize: 9,   fill: '#fafafa', stroke: '#9a9a9a', strokeW: 0.8, textColor: '#666666', dash: [3, 3], shape: 'wavy', font: 'italic' };
    case 'off':      return { fontSize: 10,  fill: '#f8f8f8', stroke: '#333333', strokeW: 1.1, textColor: '#222222', dash: [6, 3], shape: 'oval',  font: 'italic' };
    case 'caption':  return { fontSize: 9.5, fill: '#fdf3d6', stroke: '#5d4037', strokeW: 1.0, textColor: '#3e2723', shape: 'rect',  font: 'italic' };
    default:         return { fontSize: 10,  fill: '#ffffff', stroke: '#141414', strokeW: 1.1, textColor: '#141414', shape: 'oval',  font: 'regular' };
  }
}
function fontName(f: BubbleStyle['font']): string {
  return f === 'bold' ? COMIC_BOLD : f === 'italic' ? COMIC_ITALIC : COMIC_FONT;
}

/** Fits all-caps comic lettering to a roughly balanced block; returns block size. */
function fitText(doc: PDFKit.PDFDocument, text: string, fontSize: number, font: string, lineGap: number): { wrapW: number; textH: number } {
  doc.font(font).fontSize(fontSize);
  const longestWord = Math.max(...text.split(/\s+/).map(w => doc.widthOfString(w)), 10);
  const oneLine = doc.widthOfString(text);
  let wrapW = Math.max(44, Math.min(168, Math.sqrt(oneLine * fontSize * 1.7)));
  wrapW = Math.max(wrapW, longestWord + 3);      // never split a single word
  const textH = doc.heightOfString(text, { width: wrapW, lineGap });
  return { wrapW, textH };
}

// outline point generators
function burstPts(cx: number, cy: number, rx: number, ry: number, spikes = 16): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i < spikes * 2; i++) {
    const t = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const jitter = 1 + 0.05 * Math.sin(i * 2.3);
    const rr = (i % 2 === 0 ? 1.2 : 0.8) * jitter;
    pts.push([cx + Math.cos(t) * rx * rr, cy + Math.sin(t) * ry * rr]);
  }
  return pts;
}

/**
 * ONE closed outline that merges the balloon body with its tail — so the whole
 * shape is filled+stroked a SINGLE time. No internal seams, no double lines, the
 * stroke never cuts across the fill. (The fix the studio reference calls for.)
 * Tail base width is consistent and the tip is blunt (never a needle).
 */
function bubbleOutline(cx: number, cy: number, rx: number, ry: number, dir: TailDir, amp: number, freq: number, tipLen: number): Point[] {
  const edge = (ang: number): Point => {
    const m = 1 + amp * Math.cos(freq * ang);
    return [cx + Math.cos(ang) * rx * m, cy + Math.sin(ang) * ry * m];
  };
  if (dir === 'none' || tipLen <= 0) {
    const pts: Point[] = [];
    for (let i = 0; i < 80; i++) pts.push(edge((i / 80) * Math.PI * 2));
    return pts;
  }
  const baseAngle = dir === 'down' ? Math.PI / 2 : dir === 'up' ? -Math.PI / 2 : dir === 'right' ? 0 : Math.PI;
  const open = 0.24;                                  // half angular width of the tail mouth
  const a0 = baseAngle + open;
  const a1End = baseAngle - open + Math.PI * 2;       // sweep the LONG way (avoid the mouth)
  const steps = 74;
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) pts.push(edge(a0 + (i / steps) * (a1End - a0)));

  // tail: from the a1 edge → blunt tip → back toward a0 edge
  const ux = Math.cos(baseAngle), uy = Math.sin(baseAngle);
  const px = -uy, py = ux;                            // perpendicular
  const rEdge = (dir === 'down' || dir === 'up') ? ry : rx;
  const bx = cx + ux * rEdge, by = cy + uy * rEdge;
  const lean = 6, th = 2.6;                           // sideways lean + blunt half-width
  const tcx = bx + ux * tipLen + px * lean;
  const tcy = by + uy * tipLen + py * lean;
  pts.push([tcx - px * th, tcy - py * th], [tcx + px * th, tcy + py * th]);
  return pts;
}

/** Dashed straight tail for off-panel balloons (points off toward the edge). */
function drawDashedTail(doc: PDFKit.PDFDocument, cx: number, cy: number, rx: number, ry: number, dir: TailDir, stroke: string) {
  if (dir === 'none') return;
  const len = Math.min(rx, ry) * 0.6 + 16;
  const ux = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
  const uy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
  const rEdge = (dir === 'down' || dir === 'up') ? ry : rx;
  const sx = cx + ux * rEdge, sy = cy + uy * rEdge;
  doc.dash(4, { space: 3 }).moveTo(sx, sy).lineTo(sx + ux * len, sy + uy * len).lineWidth(1.2).strokeColor(stroke).stroke().undash();
}

function drawBubble(doc: PDFKit.PDFDocument, cx: number, cy: number, raw: string, kind: BubbleKind, tail: TailDir) {
  const text = normalizeLettering(raw);
  const st = styleFor(kind);
  const font = fontName(st.font);
  const lg = -st.fontSize * 0.3;                       // tight leading (≈1/3 of default)
  const { wrapW, textH } = fitText(doc, text, st.fontSize, font, lg);
  const padX = kind === 'caption' ? 11 : 15;
  const padY = kind === 'caption' ? 8 : 11;
  const rx = wrapW / 2 + padX;
  const ry = textH / 2 + padY;
  const tipLen = Math.min(rx, ry) * 0.7 + 14;

  doc.lineWidth(st.strokeW);
  if (st.dash) doc.dash(st.dash[0], { space: st.dash[1] });

  // ── Single merged outline → fill+stroke ONCE (no seams / double lines) ──
  if (st.shape === 'rect') {
    doc.rect(cx - rx, cy - ry, rx * 2, ry * 2).fillAndStroke(st.fill, st.stroke);
  } else if (st.shape === 'burst') {
    tracePath(doc, burstPts(cx, cy, rx, ry)); doc.fillAndStroke(st.fill, st.stroke);
  } else if (st.shape === 'cloud') {
    tracePath(doc, bubbleOutline(cx, cy, rx, ry, 'none', 0.11, 9, 0)); doc.fillAndStroke(st.fill, st.stroke);
    doc.circle(cx + rx * 0.18, cy + ry + 7, 3).fillAndStroke(st.fill, st.stroke);   // thought trail
    doc.circle(cx + rx * 0.32, cy + ry + 14, 1.8).fillAndStroke(st.fill, st.stroke);
  } else {
    const amp  = st.shape === 'wavy' ? 0.05 : 0.02;
    const freq = st.shape === 'wavy' ? 16   : 3;
    const dir  = kind === 'off' ? 'none' : tail;       // off uses a dashed line tail instead
    tracePath(doc, bubbleOutline(cx, cy, rx, ry, dir, amp, freq, tipLen));
    doc.fillAndStroke(st.fill, st.stroke);
  }
  doc.undash();

  if (kind === 'off') drawDashedTail(doc, cx, cy, rx, ry, tail, st.stroke);

  // Lettering (centred, all caps, semantic font, tight leading). Never clipped.
  doc.fillColor(st.textColor).font(font).fontSize(st.fontSize)
    .text(text, cx - wrapW / 2, cy - textH / 2, { width: wrapW, align: 'center', lineGap: lg });
}

// ── Compose one page ────────────────────────────────────────────────────────────

function composePageOnDoc(doc: PDFKit.PDFDocument, panels: ComicPanel[], opts: ComposePageOptions) {
  const inputs: CreativePanelInput[] = panels.map(p => ({ weight: p.weight }));
  const slots: PolySlot[] = layoutPage(inputs, {
    width: opts.width, height: opts.height, margin: opts.margin, gutter: opts.gutter,
    tension: opts.tension ?? 0.4, archetype: opts.archetype, focal: opts.focal,
    band: opts.band, floatCount: opts.floatCount,
  });

  doc.rect(0, 0, opts.width, opts.height).fill('#ffffff');

  // 1) panels clipped into their polygons
  slots.forEach((slot, drawOrder) => {
    const panel = panels[slot.panelIndex];
    const b = bbox(slot.points);
    doc.save();
    tracePath(doc, slot.points);
    doc.clip();
    if (panel?.image) {
      doc.image(panel.image, b.x, b.y, { cover: [b.w, b.h], align: 'center', valign: 'center' });
    } else {
      drawSyntheticPanel(doc, b, slot.panelIndex);
    }
    doc.restore();
    // gutter / border (white keyline for overlays so they pop off the bg)
    if (slot.overlay) { tracePath(doc, slot.points); doc.lineWidth(4).strokeColor('#ffffff').stroke(); }
    tracePath(doc, slot.points); doc.lineWidth(slot.overlay ? 2.4 : 2).strokeColor('#141414').stroke();
    void drawOrder;
  });

  // 2) vector bubbles LAST, inside each panel's safe zone → never cropped
  slots.forEach(slot => {
    const panel = panels[slot.panelIndex];
    if (!panel?.bubbles?.length) return;
    const b = bbox(slot.points);
    panel.bubbles.forEach((bub, i) => {
      const ax = bub.ax ?? (0.32 + 0.36 * ((i + 1) % 2));
      const ay = bub.ay ?? 0.2;
      const tail: TailDir = bub.tail ?? (ay < 0.5 ? 'down' : 'up');
      drawBubble(doc, b.x + b.w * ax, b.y + b.h * ay, bub.text, bub.kind ?? 'speech', tail);
    });
  });

  void polygonCentroid; // (kept for future label use)
}

// ── Public: render a multi-page comic from panel images ─────────────────────────

export async function composeComicPdf(
  pages: Array<{ panels: ComicPanel[]; opts: ComposePageOptions }>,
): Promise<Buffer> {
  const first = pages[0]?.opts;
  const doc = new PDFDocument({ size: [first?.width ?? 477, first?.height ?? 738], margin: 0, autoFirstPage: false });
  registerComicFonts(doc);

  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  doc.pipe(stream);
  stream.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((res, rej) => { stream.on('end', res); stream.on('error', rej); });

  pages.forEach(({ panels, opts }) => {
    doc.addPage({ size: [opts.width, opts.height], margin: 0 });
    composePageOnDoc(doc, panels, opts);
  });

  doc.end();
  await done;
  return Buffer.concat(chunks);
}

/** Free verification: synthetic panels + vector bubbles, no image generation. */
export function previewComposedPage(
  pages: Array<{ panels: ComicPanel[]; opts: ComposePageOptions }>,
): Promise<Buffer> {
  return composeComicPdf(pages);
}

/** A reference sheet of every bubble kind (mirrors the studio "ficha"). */
export async function previewBubbleSheet(): Promise<Buffer> {
  const W = 600, H = 780;
  const doc = new PDFDocument({ size: [W, H], margin: 0, autoFirstPage: false });
  registerComicFonts(doc);
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  doc.pipe(stream);
  stream.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((res, rej) => { stream.on('end', res); stream.on('error', rej); });

  doc.addPage({ size: [W, H], margin: 0 });
  doc.rect(0, 0, W, H).fill('#ffffff');
  doc.fillColor('#111111').font(COMIC_FONT).fontSize(22).text('SPEECH BUBBLES', 0, 26, { width: W, align: 'center' });

  const items: Array<[BubbleKind, string, string]> = [
    ['speech',   'Habla normal.',        'SPEECH'],
    ['whisper',  'en voz baja…',         'WHISPER'],
    ['shout',    '¡Cuidado!',            'SHOUT'],
    ['scream',   '¡No!',                 'SCREAM (rojo)'],
    ['thinking', 'quizá ya es tarde…',   'THINKING'],
    ['evil',     'Te encontraré.',       'EVIL/BAD'],
    ['weak',     'no... puedo...',       'WEAK/FADE'],
    ['off',      '¡Eh, aquí!',           'OFF-PANEL'],
    ['radio',    'Aquí base, cambio.',   'RADIO (itálica)'],
    ['caption',  'Más tarde, esa noche.','CAPTION'],
  ];
  const cols = 2;
  const top = 74;
  const cellW = W / cols;
  const cellH = (H - top - 20) / Math.ceil(items.length / cols);
  items.forEach(([kind, text, label], i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const cx = col * cellW + cellW * 0.40;
    const cy = top + row * cellH + cellH * 0.45;
    drawBubble(doc, cx, cy, text, kind, 'down');
    doc.fillColor('#888888').font('Helvetica-Bold').fontSize(9)
      .text(label, col * cellW + cellW * 0.66, cy - 5, { width: cellW * 0.32, lineBreak: false });
  });

  doc.end();
  await done;
  return Buffer.concat(chunks);
}
