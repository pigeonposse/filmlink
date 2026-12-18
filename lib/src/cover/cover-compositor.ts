/**
 * cover-compositor.ts — Ensamblador de Portada con Sharp
 *
 * Ensambla las tres superficies de la portada en una imagen wraparound:
 *
 *  ┌──────────────────────────────────────────────────────────────────┐
 *  │   BACK COVER   │   SPINE   │         FRONT COVER                 │
 *  │  (contraportada│  (lomo)   │      (diseño 100% generado por IA)  │
 *  │   + sinopsis)  │           │   título + autor dentro del prompt  │
 *  └──────────────────────────────────────────────────────────────────┘
 *
 * El front cover NO tiene overlay SVG: Seedream-4.5 genera el diseño completo
 * incluyendo título, autor y tipografía como parte de la ilustración.
 *
 * Back cover: overlay SVG ligero con sinopsis (fuentes del sistema).
 * Spine: SVG con color sólido + texto rotado (fuentes del sistema).
 *
 * Output: PNG Buffer at 300 DPI (print-ready)
 */

import sharp  from 'sharp';
import type { NovelCoverAnalysis, BookDimensions, CoverGenerationResult } from './cover-types';

// ── DPI and pixel calculation ─────────────────────────────────────────────────

const DPI = 300;  // Print-ready resolution

function inToPx(inches: number): number {
  return Math.round(inches * DPI);
}

// ── Typography personality → SVG font description (system fonts only) ─────────

const FONT_CSS: Record<string, string> = {
  classic_serif:   `font-family="Georgia, 'Times New Roman', serif" font-style="normal"`,
  bold_display:    `font-family="Arial, Helvetica, sans-serif" font-weight="900" font-style="italic"`,
  elegant_script:  `font-family="Georgia, 'Times New Roman', serif" font-style="italic"`,
  modern_sans:     `font-family="Arial, Helvetica, sans-serif" font-weight="300" font-style="normal"`,
  distressed:      `font-family="Arial, Helvetica, sans-serif" font-weight="700" font-style="italic"`,
  handwritten:     `font-family="Georgia, 'Times New Roman', serif" font-style="italic"`,
  art_deco:        `font-family="Arial, Helvetica, sans-serif" font-weight="600" letter-spacing="0.15em"`,
  fantasy_ornate:  `font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-style="italic"`,
};

function fontAttr(personality: string): string {
  return FONT_CSS[personality] ?? FONT_CSS.classic_serif;
}

function escXml(s: string): string {
  return s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Text wrapping for synopsis ────────────────────────────────────────────────

function wrapLines(text: string, maxChars = 55): string[] {
  const words  = text.split(/\s+/);
  const lines: string[] = [];
  let   cur    = '';
  for (const w of words) {
    const candidate = cur ? `${cur} ${w}` : w;
    if (candidate.length <= maxChars) { cur = candidate; }
    else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ── Back cover SVG overlay ────────────────────────────────────────────────────
// NOTE: Front cover has NO SVG overlay — Seedream-4.5 generates the complete design
// including title, author name and all typography as an integrated AI composition.

function buildBackOverlaySvg(
  analysis:       NovelCoverAnalysis,
  synopsis:       string,
  backW:          number,
  backH:          number,
): string {
  const { typography: ty, colorPalette: cp } = analysis;
  const synFont    = fontAttr(ty.synopsisPersonality);
  const synSize    = Math.round(ty.synopsisSizePt * (DPI / 72));
  const lineH      = Math.round(synSize * 1.55);

  const padding    = Math.round(backW * 0.08);
  const textW      = backW - padding * 2;
  const charsPerLine = Math.floor(textW / (synSize * 0.52));
  const lines      = wrapLines(synopsis, Math.max(30, charsPerLine));

  // Synopsis starts at 25% height (leaves room for decorative top)
  const synStartY  = Math.round(backH * 0.22);

  const synTspans = lines.map((l, i) =>
    `<tspan x="${padding}" dy="${i === 0 ? 0 : lineH}">${escXml(l)}</tspan>`
  ).join('');

  // Semi-transparent overlay box behind synopsis for readability
  const boxH       = lines.length * lineH + 40;
  const boxY       = synStartY - 24;

  // Genre badge at top
  const genreBadge = `
    <rect x="${padding}" y="${Math.round(backH * 0.08)}" rx="8" ry="8"
      width="${Math.round(analysis.genre.length * synSize * 0.7 + 32)}" height="${synSize + 20}"
      fill="${cp.accent}" opacity="0.9"/>
    <text x="${padding + 16}" y="${Math.round(backH * 0.08) + synSize + 4}"
      font-family="Arial, Helvetica, sans-serif" font-size="${synSize}"
      font-weight="bold" fill="${cp.primary}">${escXml(analysis.genre.toUpperCase())}</text>`;

  // Author section
  const authorSection = `
    <text x="${padding}" y="${backH - Math.round(backH * 0.12)}"
      font-family="Arial, Helvetica, sans-serif" font-size="${Math.round(synSize * 1.4)}"
      font-weight="bold" fill="${cp.accent}">${escXml(analysis.author)}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${backW}" height="${backH}">
    <!-- Synopsis box -->
    <rect x="${padding - 12}" y="${boxY}" width="${textW + 24}" height="${boxH}"
      fill="${cp.primary}" opacity="0.72" rx="4"/>
    <!-- Synopsis text -->
    <text y="${synStartY}" ${synFont} font-size="${synSize}"
      fill="${ty.synopsisColor}" line-height="${lineH}">${synTspans}</text>
    ${genreBadge}
    ${authorSection}
  </svg>`;
}

// ── Spine SVG overlay ─────────────────────────────────────────────────────────

function buildSpineSvg(
  analysis:  NovelCoverAnalysis,
  spineW:    number,
  spineH:    number,
): string {
  const { colorPalette: cp } = analysis;

  // Spine: solid background + rotated title + rotated author (system fonts)
  const spineFontSize   = Math.min(spineW * 0.6, Math.round(24 * (DPI / 72)));
  const authorFontSize  = Math.round(spineFontSize * 0.55);

  const titleRotated = `
    <text
      x="${spineW / 2}" y="${spineH * 0.35}"
      text-anchor="middle"
      font-family="Georgia, 'Times New Roman', serif"
      font-size="${spineFontSize}"
      font-weight="bold"
      fill="${cp.accent}"
      transform="rotate(-90, ${spineW / 2}, ${spineH * 0.35})"
    >${escXml(analysis.title)}</text>`;

  const authorRotated = `
    <text
      x="${spineW / 2}" y="${spineH * 0.72}"
      text-anchor="middle"
      font-family="Arial, Helvetica, sans-serif"
      font-size="${authorFontSize}"
      fill="${cp.text}"
      transform="rotate(-90, ${spineW / 2}, ${spineH * 0.72})"
    >${escXml(analysis.author)}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${spineW}" height="${spineH}">
    <rect width="${spineW}" height="${spineH}" fill="${cp.secondary}"/>
    <rect x="2" y="0" width="2" height="${spineH}" fill="${cp.accent}" opacity="0.5"/>
    <rect x="${spineW - 4}" y="0" width="2" height="${spineH}" fill="${cp.accent}" opacity="0.5"/>
    ${titleRotated}
    ${authorRotated}
  </svg>`;
}

// ── Download helpers ──────────────────────────────────────────────────────────

async function fetchBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Image fetch failed: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Assembles the complete wraparound cover from rendered images + analysis.
 *
 * @param frontImageUrl  Flux-rendered front cover illustration URL
 * @param backImageUrl   Flux-rendered back cover background URL
 * @param analysis       Cover analysis (typography, palette, text content)
 * @param dims           Book dimensions
 * @param customSynopsis User-provided synopsis (overrides auto-synopsis if present)
 * @returns              CoverGenerationResult with all surface buffers
 */
export async function assembleCover(
  frontImageUrl:  string,
  backImageUrl:   string,
  analysis:       NovelCoverAnalysis,
  dims:           BookDimensions,
  customSynopsis?: string,
): Promise<CoverGenerationResult> {
  const synopsis = (customSynopsis ?? analysis.autoSynopsis).trim() || `A ${analysis.genre} story by ${analysis.author}.`;

  // ── Pixel dimensions ─────────────────────────────────────────────────────
  const frontW  = inToPx(dims.widthIn);
  const frontH  = inToPx(dims.heightIn);
  const backW   = frontW;                          // same as front
  const backH   = frontH;
  const spineW  = inToPx(dims.spineWidthIn);
  const spineH  = frontH;
  const totalW  = backW + spineW + frontW;
  const bleed   = inToPx(0.125);

  // ── Download Flux-rendered images ────────────────────────────────────────
  const [frontRaw, backRaw] = await Promise.all([
    fetchBuffer(frontImageUrl),
    fetchBuffer(backImageUrl),
  ]);

  // Resize to exact panel dimensions
  const frontImg = await sharp(frontRaw).resize(frontW, frontH, { fit: 'cover' }).png().toBuffer();
  const backImg  = await sharp(backRaw).resize(backW, backH, { fit: 'cover' }).png().toBuffer();

  // ── Front cover: Seedream-4.5 AI design — NO SVG overlay ─────────────────
  // The AI generates the complete design including title, author name and all
  // typography as an integrated composition. We use the image as-is.
  const frontBuffer = frontImg;

  // ── Back cover: background + synopsis text ───────────────────────────────
  const backOverlaySvg = buildBackOverlaySvg(analysis, synopsis, backW, backH);
  const backBuffer = await sharp(backImg)
    .composite([{ input: Buffer.from(backOverlaySvg), top: 0, left: 0 }])
    .png()
    .toBuffer();

  // ── Spine: solid color + rotated text ────────────────────────────────────
  const spineSvg    = buildSpineSvg(analysis, spineW, spineH);
  const spineBuffer = await sharp(Buffer.from(spineSvg))
    .png()
    .toBuffer();

  // ── Wraparound assembly ──────────────────────────────────────────────────
  // Layout: [back | spine | front] left to right
  const wraparound = await sharp({
    create: { width: totalW, height: frontH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } },
  })
    .composite([
      { input: backBuffer,  left: 0,              top: 0 },
      { input: spineBuffer, left: backW,           top: 0 },
      { input: frontBuffer, left: backW + spineW,  top: 0 },
    ])
    .png()
    .toBuffer();

  return {
    wraparoundBuffer:  wraparound,
    frontCoverBuffer:  frontBuffer,
    backCoverBuffer:   backBuffer,
    spineBuffer,
    analysis,
    dimensions: {
      totalWidth:  totalW,
      height:      frontH,
      frontWidth:  frontW,
      spineWidth:  spineW,
      backWidth:   backW,
    },
    prompts: { front: '', back: '' },  // populated by generator
  };
}
