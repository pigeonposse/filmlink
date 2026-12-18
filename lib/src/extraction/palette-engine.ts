/**
 * palette-engine.ts — professional chromatic system for the illustration world.
 *
 * Turns reference images into a complete PRODUCTION palette, the way a comic
 * colour team would:
 *   1. Extract real seed colours per image via weighted K-Means on the pixels.
 *   2. Work in HSV (the artists' language: Hue / Saturation / Value).
 *   3. Assign the 60-30-10 roles (dominant / secondary / accent).
 *   4. Extrapolate, per base colour: comic SHADOW (cool, toward blue),
 *      comic LIGHT (warm), and ACTION COMPLEMENTARY (180°).
 *   5. Editorial neutrals: a temperature-tinted rich-black ink + bone-white paper.
 *   6. Across all references, weighted by the novel, build ONE master palette and
 *      expand it into the full production palette for every illustration.
 *
 * Deterministic — NO AI, NO cost. Uses sharp to read pixels.
 */

import sharp from 'sharp';

export interface RGB { r: number; g: number; b: number } // 0-255
export interface Swatch {
  hex: string;
  rgb: RGB;
  hsv: [number, number, number]; // h,s,v in 0..1
  weight: number;                // 0-100 prominence (area share)
}
export interface SeedExtrapolation {
  base: Swatch;
  shadow: Swatch;        // comic shadow (cool)
  light: Swatch;         // comic light (warm)
  complementary: Swatch; // action contrast (180°)
}
export interface RoledPalette {  // 60-30-10
  dominant: Swatch;      // 60% — atmosphere / background
  secondary: Swatch;     // 30% — characters / architecture
  accent: Swatch;        // 10% — focal spark
}
export interface ProductionPalette {
  temperature: 'warm' | 'cool' | 'neutral';
  roles: RoledPalette;
  bases: SeedExtrapolation[];
  neutrals: { ink: Swatch; paper: Swatch };
}

// ── colour conversions ────────────────────────────────────────────────────────

function clamp01(x: number): number { return Math.min(1, Math.max(0, x)); }

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6; if (h < 0) h += 1;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}
function hsvToRgb(h: number, s: number, v: number): RGB {
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  let r = 0, g = 0, b = 0;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    case 5: r = v; g = p; b = q; break;
  }
  return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
}
function toHex({ r, g, b }: RGB): string {
  return '#' + [r, g, b].map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
}
function swatchFromHsv(h: number, s: number, v: number, weight = 0): Swatch {
  const rgb = hsvToRgb((h % 1 + 1) % 1, clamp01(s), clamp01(v));
  return { hex: toHex(rgb), rgb, hsv: [(h % 1 + 1) % 1, clamp01(s), clamp01(v)], weight };
}
function swatchFromRgb(rgb: RGB, weight = 0): Swatch {
  return { hex: toHex(rgb), rgb, hsv: rgbToHsv(rgb.r, rgb.g, rgb.b), weight };
}

/** Circular hue interpolation toward `target` by amount t (shortest path). */
function lerpHue(h: number, target: number, t: number): number {
  let d = ((target - h + 0.5) % 1) - 0.5;
  if (d < -0.5) d += 1;
  return (h + d * t + 1) % 1;
}
const HUE_BLUE = 0.62;  // comic shadow target
const HUE_WARM = 0.10;  // comic light target (orange/yellow)

function rgbDist(a: RGB, b: RGB): number {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

// ── Step 1: weighted K-Means seed extraction ──────────────────────────────────

export async function extractSeeds(image: Buffer, k = 5): Promise<Swatch[]> {
  const { data, info } = await sharp(image)
    .resize(160, 160, { fit: 'fill' })
    .toColourspace('srgb')   // force RGB so grayscale references decode correctly
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const ch = info.channels;
  const pts: RGB[] = [];
  for (let i = 0; i + ch - 1 < data.length; i += ch) {
    // ch may be 1 (grayscale slipped through) — repeat the single value.
    const r = data[i], g = ch >= 2 ? data[i + 1] : r, b = ch >= 3 ? data[i + 2] : r;
    pts.push({ r, g, b });
  }
  if (pts.length === 0) return [];

  // deterministic init: evenly spaced samples
  let centroids: RGB[] = Array.from({ length: k }, (_, i) => pts[Math.floor((i + 0.5) / k * pts.length)]);
  const assign = new Array(pts.length).fill(0);

  for (let iter = 0; iter < 12; iter++) {
    // assign
    for (let i = 0; i < pts.length; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = rgbDist(pts[i], centroids[c]);
        if (d < bd) { bd = d; best = c; }
      }
      assign[i] = best;
    }
    // recompute
    const sum = Array.from({ length: k }, () => ({ r: 0, g: 0, b: 0, n: 0 }));
    for (let i = 0; i < pts.length; i++) {
      const a = sum[assign[i]];
      a.r += pts[i].r; a.g += pts[i].g; a.b += pts[i].b; a.n++;
    }
    centroids = sum.map((a, idx) => a.n ? { r: a.r / a.n, g: a.g / a.n, b: a.b / a.n } : centroids[idx]);
  }

  const counts = new Array(k).fill(0);
  for (const a of assign) counts[a]++;
  const total = pts.length;
  return centroids
    .map((c, i) => swatchFromRgb({ r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) }, Math.round(counts[i] / total * 100)))
    .filter(s => s.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

// ── Step 3: 60-30-10 roles ────────────────────────────────────────────────────

export function assignRoles(seeds: Swatch[]): RoledPalette {
  const sorted = [...seeds].sort((a, b) => b.weight - a.weight);
  const dominant = sorted[0] ?? swatchFromHsv(HUE_BLUE, 0.4, 0.3, 60);
  const secondary = sorted[1] ?? swatchFromHsv(0.08, 0.5, 0.6, 30);
  // accent = the most saturated of the smaller clusters (the "spark")
  const rest = sorted.slice(2);
  const accent = (rest.length ? [...rest].sort((a, b) => b.hsv[1] - a.hsv[1])[0] : sorted[sorted.length - 1])
    ?? swatchFromHsv(0.0, 0.9, 0.9, 10);
  return { dominant, secondary, accent };
}

// ── Step 4: per-seed extrapolation (comic colour theory) ──────────────────────

export function extrapolateSeed(base: Swatch): SeedExtrapolation {
  const [h, s, v] = base.hsv;
  return {
    base,
    // comic SHADOW: hue toward blue, +saturation, −value (alive, not muddy black)
    shadow:        swatchFromHsv(lerpHue(h, HUE_BLUE, 0.18), Math.min(s * 1.3, 1), Math.max(v * 0.5, 0.12)),
    // comic LIGHT: hue toward warm, −saturation, +value
    light:         swatchFromHsv(lerpHue(h, HUE_WARM, 0.15), Math.max(s * 0.7, 0.08), Math.min(v * 1.3 + 0.04, 1)),
    // action COMPLEMENTARY: 180°, slightly boosted for impact
    complementary: swatchFromHsv((h + 0.5) % 1, Math.min(s * 1.1, 1), v),
  };
}

// ── Step 5: editorial neutrals ────────────────────────────────────────────────

function editorialNeutrals(globalHue: number, temperature: 'warm' | 'cool' | 'neutral'): { ink: Swatch; paper: Swatch } {
  // rich black tinted by the work's temperature (organic, never pure 0,0,0)
  const inkHue = temperature === 'warm' ? HUE_WARM : temperature === 'cool' ? HUE_BLUE : globalHue;
  const ink = swatchFromHsv(inkHue, 0.28, 0.09, 0);
  // bone / editorial white (never nuclear screen white)
  const paperHue = temperature === 'warm' ? HUE_WARM : HUE_BLUE;
  const paper = swatchFromHsv(paperHue, 0.04, 0.97, 0);
  return { ink, paper };
}

function temperatureOf(seeds: Swatch[]): 'warm' | 'cool' | 'neutral' {
  // weight warmth by area: warm hues ~[ -0.08 .. 0.18 ] (reds/oranges/yellows)
  let warm = 0, cool = 0;
  for (const s of seeds) {
    const h = s.hsv[0];
    const isWarm = h < 0.18 || h > 0.92;
    const isCool = h > 0.45 && h < 0.75;
    if (isWarm) warm += s.weight;
    else if (isCool) cool += s.weight;
  }
  if (warm > cool * 1.3) return 'warm';
  if (cool > warm * 1.3) return 'cool';
  return 'neutral';
}

// ── Per-image production palette ───────────────────────────────────────────────

export async function referenceProductionPalette(image: Buffer, k = 5): Promise<ProductionPalette> {
  const seeds = await extractSeeds(image, k);
  return assembleProduction(seeds);
}

function assembleProduction(seeds: Swatch[], biasTemperature?: 'warm' | 'cool' | 'neutral'): ProductionPalette {
  const temperature = biasTemperature ?? temperatureOf(seeds);
  const roles = assignRoles(seeds);
  const bases = seeds.slice(0, 5).map(extrapolateSeed);
  const neutrals = editorialNeutrals(roles.dominant.hsv[0], temperature);
  return { temperature, roles, bases, neutrals };
}

// ── Step 6: master palette across references, weighted by the novel ───────────

export interface NovelPaletteHint {
  /** Desired overall temperature implied by the work's tone (optional). */
  temperature?: 'warm' | 'cool' | 'neutral';
}

export interface ReferenceSeeds { seeds: Swatch[]; relevance: number } // relevance 0..1

/**
 * Merge the seeds of every reference (each weighted by its relevance and the
 * novel hint), then build ONE master 60-30-10 palette and expand it into the
 * full production palette used for every illustration.
 */
export function buildMasterPalette(perRef: ReferenceSeeds[], hint: NovelPaletteHint = {}): ProductionPalette {
  // pool with combined weights
  type Acc = { rgb: RGB; weight: number; n: number };
  const clusters: Acc[] = [];
  const MERGE = 60; // RGB distance to treat as the same colour
  for (const ref of perRef) {
    for (const s of ref.seeds) {
      let w = s.weight * (ref.relevance || 1);
      // novel temperature bias: boost colours matching the desired temperature
      if (hint.temperature) {
        const h = s.hsv[0];
        const isWarm = h < 0.18 || h > 0.92;
        const isCool = h > 0.45 && h < 0.75;
        if ((hint.temperature === 'warm' && isWarm) || (hint.temperature === 'cool' && isCool)) w *= 1.4;
      }
      const hit = clusters.find(c => rgbDist(c.rgb, s.rgb) <= MERGE);
      if (hit) {
        const tot = hit.weight + w;
        hit.rgb = {
          r: (hit.rgb.r * hit.weight + s.rgb.r * w) / tot,
          g: (hit.rgb.g * hit.weight + s.rgb.g * w) / tot,
          b: (hit.rgb.b * hit.weight + s.rgb.b * w) / tot,
        };
        hit.weight = tot; hit.n++;
      } else {
        clusters.push({ rgb: { ...s.rgb }, weight: w, n: 1 });
      }
    }
  }
  const totalW = clusters.reduce((s, c) => s + c.weight, 0) || 1;
  const masterSeeds = clusters
    .map(c => swatchFromRgb({ r: Math.round(c.rgb.r), g: Math.round(c.rgb.g), b: Math.round(c.rgb.b) }, Math.round(c.weight / totalW * 100)))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 6);

  return assembleProduction(masterSeeds, hint.temperature);
}
