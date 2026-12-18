/**
 * speech-bubble-overlay.ts — Motor de Superposición de Bocadillos
 *
 * Descarga una imagen de panel renderizada (URL del proveedor),
 * genera un SVG de tamaño completo con todos los bocadillos posicionados,
 * y lo superpone usando Sharp para producir el panel final con texto.
 *
 * Shapes implementadas por tipo:
 *  normal / off_panel / fancy / asymmetrical → oval suave + cola triangular
 *  loud / angry                              → forma dentada/estrella + cola ancha
 *  whisper / weak                            → oval pequeño con borde discontinuo
 *  thinking                                  → nube (5 círculos) + puntos de cola
 *  evil                                      → rectángulo negro + cola angular
 *  scared                                    → oval con borde irregular/rojo
 *  robot                                     → rectángulo cuadrado + cola escalonada
 *
 * Typography: Classic Comic font (loaded from public/fonts/)
 * Placement:  Rule of Thirds engine (SpeechBubbleComposer)
 */

import sharp from 'sharp';
import type { BubbleSpec, BubblePosition } from './speech-bubble-engine';
import { SpeechBubbleComposer, inferShotType } from './rule-of-thirds-engine';
import type { CompositionInput } from './rule-of-thirds-engine';
import { buildSvgFontFace, COMIC_FONT_FAMILY } from './comic-font-data';

// ── Font ──────────────────────────────────────────────────────────────────────
//
// Classic Comic font is embedded as base64 in comic-font-data.ts (build-time
// embedded — no filesystem access needed at runtime, works on Vercel/edge).

/** Font family string for SVG text elements */
const FONT_FAMILY = COMIC_FONT_FAMILY;

// ── Panel dimensions by aspect ratio ─────────────────────────────────────────

const PANEL_DIMS: Record<string, { w: number; h: number }> = {
  '3:4':  { w: 768,  h: 1024 },
  '16:9': { w: 1344, h: 768  },
  '1:1':  { w: 1024, h: 1024 },
};

// ── Text wrapping ─────────────────────────────────────────────────────────────

function wrapText(text: string, maxChars = 36): string[] {
  const words  = text.split(/\s+/);
  const lines: string[] = [];
  let   current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ── Position → pixel coordinates (legacy fallback) ───────────────────────────

function positionToPixels(
  position: BubblePosition,
  panelW:   number,
  panelH:   number,
  bW:       number,
  bH:       number,
): { cx: number; cy: number; tailX: number; tailY: number } {
  const margin = 12;
  const half_bW = bW / 2;
  const half_bH = bH / 2;

  const COORDS: Record<BubblePosition, [number, number]> = {
    'top-left':      [margin + half_bW,                    margin + half_bH],
    'top-right':     [panelW - margin - half_bW,           margin + half_bH],
    'top-center':    [panelW / 2,                          margin + half_bH],
    'bottom-left':   [margin + half_bW,                    panelH - margin - half_bH],
    'bottom-right':  [panelW - margin - half_bW,           panelH - margin - half_bH],
    'bottom-center': [panelW / 2,                          panelH - margin - half_bH],
  };

  const [cx, cy] = COORDS[position];

  // Tail points toward center of panel (where characters usually are)
  const tailX = cx + (panelW / 2 - cx) * 0.5;
  const tailY = cy + (panelH / 2 - cy) * 0.5;

  return { cx, cy, tailX, tailY };
}

// ── Rule-of-thirds placement ──────────────────────────────────────────────────

/**
 * Uses SpeechBubbleComposer to assign pixel coords to every bubble
 * based on shot type + dialogue type + text length.
 *
 * Returns parallel array of pixel placements for each BubbleSpec.
 */
function applyRuleOfThirds(
  bubbles:    BubbleSpec[],
  panelW:     number,
  panelH:     number,
  perspective = '',
  cameraAngle = '',
): Array<{ cx: number; cy: number; tailX: number; tailY: number; bW: number; bH: number }> {
  const shotType = inferShotType(perspective, cameraAngle);
  const composer = new SpeechBubbleComposer(panelW, panelH);

  const inputs: CompositionInput[] = bubbles.map(b => ({
    text:       b.text,
    bubbleType: b.bubbleType,
    emotion:    '',
    speaker:    b.speaker,
  }));

  const placed = composer.compose(shotType, inputs);

  return bubbles.map((b, i) => {
    if (i < placed.length) {
      const p = placed[i];
      return { cx: p.cx, cy: p.cy, tailX: p.tailX, tailY: p.tailY, bW: p.bubbleW, bH: p.bubbleH };
    }
    // Fallback to legacy if composer ran out of placements
    const lines = wrapText(b.text, 36);
    const bH = Math.max(40, lines.length * 18 + 28);
    const bW = Math.min(panelW * 0.44, Math.max(100, Math.max(...lines.map(l => l.length)) * (b.fontSize * 0.65) + 32));
    const coords = positionToPixels(b.position, panelW, panelH, bW, bH);
    return { ...coords, bW, bH };
  });
}

// ── SVG shape generators ──────────────────────────────────────────────────────

function svgText(
  lines:    string[],
  cx:       number,
  cy:       number,
  fontSize: number,
  lineH:    number,
  color:    string,
  bold:     boolean,
): string {
  const startY  = cy - ((lines.length - 1) * lineH) / 2;
  const weight  = bold ? 'bold' : 'normal';
  const tspans  = lines.map((l, i) =>
    `<tspan x="${cx}" dy="${i === 0 ? 0 : lineH}">${escapeXml(l)}</tspan>`
  ).join('');

  return `<text x="${cx}" y="${startY}" text-anchor="middle" dominant-baseline="central"
    font-family="${FONT_FAMILY}"
    font-size="${fontSize}" font-weight="${weight}" fill="${color}"
    style="text-rendering:optimizeLegibility">${tspans}</text>`;
}

// Normal oval + triangular tail
function svgNormal(
  cx: number, cy: number, rx: number, ry: number,
  tailX: number, tailY: number,
  fill: string, stroke: string, strokeW: number, dash: string,
): string {
  const t = 10; // tail base half-width
  const angle = Math.atan2(tailY - cy, tailX - cx);
  const perp  = angle + Math.PI / 2;
  const p1x   = cx + t * Math.cos(perp);
  const p1y   = cy + t * Math.sin(perp);
  const p2x   = cx - t * Math.cos(perp);
  const p2y   = cy - t * Math.sin(perp);
  const da    = dash !== 'none' ? `stroke-dasharray="${dash}"` : '';

  return `
    <polygon points="${p1x},${p1y} ${tailX},${tailY} ${p2x},${p2y}"
      fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" stroke-linejoin="round" ${da}/>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"
      fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" ${da}/>`;
}

// Loud: spiky / star burst shape
function svgLoud(
  cx: number, cy: number, rx: number, ry: number,
  tailX: number, tailY: number,
  fill: string, stroke: string,
): string {
  const spikes = 12;
  const outerX = rx + 10;
  const outerY = ry + 10;
  const points: string[] = [];

  for (let i = 0; i < spikes * 2; i++) {
    const angle   = (i * Math.PI) / spikes - Math.PI / 2;
    const rX      = i % 2 === 0 ? outerX : rx * 0.78;
    const rY      = i % 2 === 0 ? outerY : ry * 0.78;
    points.push(`${cx + rX * Math.cos(angle)},${cy + rY * Math.sin(angle)}`);
  }

  const t = 14;
  const angle2 = Math.atan2(tailY - cy, tailX - cx);
  const perp   = angle2 + Math.PI / 2;
  const p1x = cx + t * Math.cos(perp);
  const p1y = cy + t * Math.sin(perp);
  const p2x = cx - t * Math.cos(perp);
  const p2y = cy - t * Math.sin(perp);

  return `
    <polygon points="${p1x},${p1y} ${tailX},${tailY} ${p2x},${p2y}"
      fill="${fill}" stroke="${stroke}" stroke-width="4" stroke-linejoin="round"/>
    <polygon points="${points.join(' ')}"
      fill="${fill}" stroke="${stroke}" stroke-width="3"/>`;
}

// Thinking: cloud shape (5 circles) + 3 dots trail
function svgThinking(
  cx: number, cy: number, rx: number, ry: number,
  tailX: number, tailY: number,
  fill: string, stroke: string,
): string {
  const circles = [
    { dx: -rx * 0.55, dy: ry * 0.25, r: rx * 0.40 },
    { dx: -rx * 0.20, dy: -ry * 0.25, r: rx * 0.50 },
    { dx:  rx * 0.25, dy: -ry * 0.35, r: rx * 0.45 },
    { dx:  rx * 0.60, dy: -ry * 0.10, r: rx * 0.38 },
    { dx:  rx * 0.30, dy:  ry * 0.30, r: rx * 0.35 },
  ];

  const circleSvg = circles.map(c =>
    `<circle cx="${cx + c.dx}" cy="${cy + c.dy}" r="${c.r}"
      fill="${fill}" stroke="${stroke}" stroke-width="2"/>`
  ).join('');

  // Dot trail toward tail
  const dx = (tailX - cx) / 4;
  const dy = (tailY - cy) / 4;
  const dots = [1, 2, 3].map(i =>
    `<circle cx="${cx + dx * i}" cy="${cy + dy * i}" r="${5 - i}"
      fill="${stroke}" opacity="0.6"/>`
  ).join('');

  return circleSvg + dots;
}

// Evil: dark rectangle + angular tail
function svgEvil(
  cx: number, cy: number, rx: number, ry: number,
  tailX: number, tailY: number,
  fill: string, stroke: string,
): string {
  const x = cx - rx;
  const y = cy - ry;
  const t = 14;
  const angle = Math.atan2(tailY - cy, tailX - cx);
  const perp  = angle + Math.PI / 2;
  const p1x = cx + t * Math.cos(perp);
  const p1y = cy + t * Math.sin(perp);
  const p2x = cx - t * Math.cos(perp);
  const p2y = cy - t * Math.sin(perp);

  return `
    <polygon points="${p1x},${p1y} ${tailX},${tailY} ${p2x},${p2y}"
      fill="${fill}" stroke="${stroke}" stroke-width="3"/>
    <rect x="${x}" y="${y}" width="${rx * 2}" height="${ry * 2}"
      fill="${fill}" stroke="${stroke}" stroke-width="3"/>`;
}

// Robot: rectangle with stepped/mechanical tail
function svgRobot(
  cx: number, cy: number, rx: number, ry: number,
  tailX: number, tailY: number,
  fill: string, stroke: string,
): string {
  const x    = cx - rx;
  const y    = cy - ry;
  const midX = (cx + tailX) / 2;
  // Stepped path: go horizontally then vertically
  const tailPath = `M ${cx},${cy + ry} L ${cx},${cy + ry + 10} L ${midX},${cy + ry + 10} L ${tailX},${tailY}`;

  return `
    <path d="${tailPath}" fill="none" stroke="${stroke}" stroke-width="3" stroke-linejoin="miter"/>
    <rect x="${x}" y="${y}" width="${rx * 2}" height="${ry * 2}"
      rx="4" ry="4" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
}

// Composite ("siamese"): 2–3 ovals joined by a pinched neck, sharing ONE tail.
function svgComposite(
  cx: number, cy: number, rx: number, ry: number,
  tailX: number, tailY: number,
  fill: string, stroke: string, strokeW: number, dash: string,
  segments: string[], fontSize: number, lineH: number, textColor: string, bold: boolean,
): string {
  const da = dash !== 'none' ? `stroke-dasharray="${dash}"` : '';
  const wrapped = segments.map(s => wrapText(s, 24));
  const subRx   = rx;
  const subRys  = wrapped.map(ls => Math.max(26, (ls.length * lineH) / 2 + 16));
  const overlap = Math.min(...subRys) * 0.42;            // how much consecutive ovals fuse

  // Stack centres top→bottom, overlapping, then recentre the group on cy.
  const centres: number[] = [];
  let y = 0;
  for (let i = 0; i < subRys.length; i++) { centres.push(y + subRys[i]); y += 2 * subRys[i] - overlap; }
  const groupH = y + overlap;
  const shift  = cy - groupH / 2;
  for (let i = 0; i < centres.length; i++) centres[i] += shift;

  const lastY = centres[centres.length - 1] + subRys[subRys.length - 1] - 4;

  let svg = '';
  // 1) shared tail FIRST (so oval bodies draw over its base → clean join)
  const t = 11;
  svg += `<polygon points="${cx - t},${lastY} ${tailX},${tailY} ${cx + t},${lastY}"
    fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" stroke-linejoin="round"/>`;

  // 2) the oval bodies (fill + stroke)
  for (let i = 0; i < centres.length; i++) {
    svg += `<ellipse cx="${cx}" cy="${centres[i]}" rx="${subRx}" ry="${subRys[i]}"
      fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" ${da}/>`;
  }

  // 3) pinched neck at each junction: cover the inner arcs, redraw side outline
  for (let i = 0; i < centres.length - 1; i++) {
    const bottomA = centres[i] + subRys[i];           // bottom of upper oval
    const topB    = centres[i + 1] - subRys[i + 1];   // top of lower oval
    const neckW   = subRx * 0.5;
    const top     = Math.min(bottomA, topB);
    const bot     = Math.max(bottomA, topB);
    // erase inner strokes inside the neck (fill-only)
    svg += `<rect x="${cx - neckW}" y="${top - 2}" width="${neckW * 2}" height="${bot - top + 4}" fill="${fill}"/>`;
    // redraw the two side edges so the silhouette stays closed
    svg += `<path d="M ${cx - neckW},${top} L ${cx - neckW},${bot}" stroke="${stroke}" stroke-width="${strokeW}" fill="none" ${da}/>`;
    svg += `<path d="M ${cx + neckW},${top} L ${cx + neckW},${bot}" stroke="${stroke}" stroke-width="${strokeW}" fill="none" ${da}/>`;
  }

  // 4) text per joined balloon
  for (let i = 0; i < centres.length; i++) {
    svg += svgText(wrapped[i], cx, centres[i], fontSize, lineH, textColor, bold);
  }
  return svg;
}

// ── Full bubble SVG element ───────────────────────────────────────────────────

interface BubbleCoords {
  cx: number; cy: number;
  tailX: number; tailY: number;
  bW: number; bH: number;
}

function buildBubbleSvg(
  spec:   BubbleSpec,
  coords: BubbleCoords,
): string {
  const { cx, cy, tailX, tailY, bW, bH } = coords;

  const lines   = wrapText(spec.text, spec.bubbleType === 'loud' ? 28 : 36);
  const lineH   = spec.bubbleType === 'loud' ? 22 : (spec.bubbleType === 'whisper' ? 15 : 18);
  const rx      = bW / 2;
  const ry      = bH / 2;

  const fill    = spec.fillColor;
  const stroke  = spec.bubbleType === 'evil' ? '#cc0000' : '#1a1a1a';
  const strokeW = spec.bubbleType === 'loud' || spec.bubbleType === 'angry' ? 3.5 : 2;
  const dash    = spec.strokeStyle.includes('dashed') || ['whisper','weak','off_panel','thinking'].includes(spec.bubbleType)
    ? '6,3'
    : 'none';
  const bold    = spec.fontWeight === 'bold';

  // Composite ("siamese") balloons — joined ovals for long / split dialogue.
  if (spec.composite && spec.composite.length > 1 &&
      !['thinking', 'evil', 'robot'].includes(spec.bubbleType)) {
    const shape = svgComposite(
      cx, cy, rx, ry, tailX, tailY, fill, stroke, strokeW, dash,
      spec.composite, spec.fontSize, lineH, spec.textColor, bold,
    );
    return `<g opacity="0.96">${shape}</g>`;
  }

  let shape = '';
  switch (spec.bubbleType) {
    case 'loud':
    case 'angry':
      shape = svgLoud(cx, cy, rx, ry, tailX, tailY, fill, stroke);
      break;
    case 'thinking':
      shape = svgThinking(cx, cy, rx, ry, tailX, tailY, fill, stroke);
      break;
    case 'evil':
      shape = svgEvil(cx, cy, rx, ry, tailX, tailY, fill, stroke);
      break;
    case 'robot':
      shape = svgRobot(cx, cy, rx, ry, tailX, tailY, fill, stroke);
      break;
    default:
      shape = svgNormal(cx, cy, rx, ry, tailX, tailY, fill, stroke, strokeW, dash);
      break;
  }

  const text = svgText(lines, cx, cy, spec.fontSize, lineH, spec.textColor, bold);

  return `<g opacity="0.96">${shape}${text}</g>`;
}

// ── Public: overlay all bubbles onto a panel ──────────────────────────────────

export interface OverlayOptions {
  aspectRatio?:  string;   // '3:4' | '16:9' | '1:1'
  perspective?:  string;   // PanelSpec.perspective → shot type inference
  cameraAngle?:  string;   // PanelSpec.cameraAngle → shot type inference
}

/**
 * Downloads a panel image, overlays all speech bubbles using Rule of Thirds
 * placement, and returns the composited image as a Buffer (PNG).
 *
 * @param panelUrl  rendered image URL
 * @param bubbles   BubbleSpec[] from the PageBreakdownEngine
 * @param options   OverlayOptions (aspectRatio, perspective, cameraAngle)
 */
export async function overlayBubblesOnPanel(
  panelUrl: string,
  bubbles:  BubbleSpec[],
  options:  OverlayOptions | string = '3:4',  // string for backward-compat
): Promise<Buffer> {
  // Normalize options
  const opts: OverlayOptions = typeof options === 'string'
    ? { aspectRatio: options }
    : options;

  if (bubbles.length === 0) {
    // No bubbles — return the original image as buffer
    const res = await fetch(panelUrl);
    return Buffer.from(await res.arrayBuffer());
  }

  const dims   = PANEL_DIMS[opts.aspectRatio ?? '3:4'] ?? PANEL_DIMS['3:4'];
  const panelW = dims.w;
  const panelH = dims.h;

  // Download and resize to canonical panel dimensions
  const imageRes = await fetch(panelUrl);
  const imageBuffer = Buffer.from(await imageRes.arrayBuffer());

  const baseImage = await sharp(imageBuffer)
    .resize(panelW, panelH, { fit: 'cover' })
    .toBuffer();

  // ── Compute Rule of Thirds placements ────────────────────────────────────
  const placements = applyRuleOfThirds(
    bubbles, panelW, panelH,
    opts.perspective  ?? '',
    opts.cameraAngle  ?? '',
  );

  // Build SVG overlay (full panel size, transparent background)
  const bubbleSvgs = bubbles.map((b, i) => buildBubbleSvg(b, placements[i])).join('\n');
  const fontDefs   = buildSvgFontFace();

  const svgOverlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelW}" height="${panelH}">
    <defs>
      ${fontDefs}
      <filter id="shadow" x="-5%" y="-5%" width="110%" height="110%">
        <feDropShadow dx="1" dy="1" stdDeviation="2" flood-color="#00000055"/>
      </filter>
    </defs>
    <g filter="url(#shadow)">
      ${bubbleSvgs}
    </g>
  </svg>`;

  // Composite SVG onto image
  const result = await sharp(baseImage)
    .composite([{ input: Buffer.from(svgOverlay), top: 0, left: 0 }])
    .png()
    .toBuffer();

  return result;
}

export interface PanelOverlayContext {
  perspective?: string;
  cameraAngle?: string;
}

/**
 * Batch overlay: processes all panels, applying bubbles and Rule of Thirds
 * positioning. Accepts optional per-panel shot context.
 *
 * @param panelUrls    Array of image URLs in story order
 * @param bubbleMap    panelIndex → BubbleSpec[]
 * @param aspectRatio  '3:4' | '16:9' | '1:1'
 * @param panelContext Optional map of panelIndex → { perspective, cameraAngle }
 * @param onProgress   Progress callback
 */
export async function overlayAllPanels(
  panelUrls:    string[],
  bubbleMap:    Map<number, BubbleSpec[]>,
  aspectRatio   = '3:4',
  panelContext?: Map<number, PanelOverlayContext>,
  onProgress?:  (idx: number, total: number) => void,
): Promise<Buffer[]> {
  const results: Buffer[] = [];

  for (let i = 0; i < panelUrls.length; i++) {
    const bubbles = bubbleMap.get(i) ?? [];
    const ctx     = panelContext?.get(i) ?? {};
    const buf = await overlayBubblesOnPanel(panelUrls[i], bubbles, {
      aspectRatio,
      perspective: ctx.perspective,
      cameraAngle: ctx.cameraAngle,
    });
    results.push(buf);
    onProgress?.(i, panelUrls.length);
  }

  return results;
}
