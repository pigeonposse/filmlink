/**
 * image-features.ts — deterministic, in-process visual feature extraction.
 *
 * The "ColorThief + OpenCV + ExifTool" tier of the understanding pipeline, done
 * natively in Node with `sharp` — no GPU, no API, no cost. It reads real signal
 * OFF THE PIXELS (palette, luminance/contrast, edge/texture density, compositional
 * weight, technical metadata) so downstream conditioning is grounded in what the
 * image actually IS, not a guessed description.
 *
 * Nothing here reproduces the image: it produces MEASUREMENTS about it.
 */

import sharp from 'sharp';

export interface ColorSwatch {
  hex: string;
  rgb: [number, number, number];
  weight: number;   // 0-100, share of the frame this cluster covers
}

export interface LuminanceStats {
  mean: number;     // 0-255 average brightness
  std: number;      // spread → global contrast
  low: number;      // 0-1 share of shadow pixels (<85)
  mid: number;      // 0-1 share of midtones (85-170)
  high: number;     // 0-1 share of highlights (>170)
  key: 'low-key' | 'high-key' | 'balanced';
}

export interface CompositionStats {
  /** 9 rule-of-thirds cells, each 0-1 relative visual energy (edge density). */
  thirds: number[];
  focus: 'centered' | 'left' | 'right' | 'upper' | 'lower' | 'balanced';
}

export interface ImageFeatures {
  width: number;
  height: number;
  aspect: number;                 // width / height
  orientation: 'portrait' | 'landscape' | 'square';
  palette: ColorSwatch[];
  temperature: number;            // 0 (cool) … 100 (warm), from palette
  saturation: number;             // 0 (grey) … 100 (vivid), mean chroma
  luminance: LuminanceStats;
  edgeDensity: number;            // 0-100 texture/detail proxy (Laplacian energy)
  composition: CompositionStats;
  technical: {                    // sharp-level "EXIF-lite"
    format?: string;
    space?: string;
    hasAlpha?: boolean;
    density?: number;
    hasExif: boolean;
  };
}

const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** Tiny k-means over a downsampled pixel set → dominant palette (ColorThief-equivalent). */
function kmeansPalette(pixels: number[][], k = 6, iters = 8): ColorSwatch[] {
  if (pixels.length === 0) return [];
  const K = Math.min(k, pixels.length);
  // Deterministic seeding: spread initial centroids across the sample.
  const centroids: number[][] = Array.from({ length: K }, (_, i) =>
    pixels[Math.floor((i / K) * pixels.length)].slice());
  const assign = new Array(pixels.length).fill(0);

  for (let it = 0; it < iters; it++) {
    for (let p = 0; p < pixels.length; p++) {
      let best = 0, bestD = Infinity;
      for (let c = 0; c < K; c++) {
        const dr = pixels[p][0] - centroids[c][0];
        const dg = pixels[p][1] - centroids[c][1];
        const db = pixels[p][2] - centroids[c][2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bestD) { bestD = d; best = c; }
      }
      assign[p] = best;
    }
    const sums = Array.from({ length: K }, () => [0, 0, 0, 0]);
    for (let p = 0; p < pixels.length; p++) {
      const c = assign[p];
      sums[c][0] += pixels[p][0]; sums[c][1] += pixels[p][1]; sums[c][2] += pixels[p][2]; sums[c][3]++;
    }
    for (let c = 0; c < K; c++) if (sums[c][3] > 0) {
      centroids[c] = [sums[c][0] / sums[c][3], sums[c][1] / sums[c][3], sums[c][2] / sums[c][3]];
    }
  }

  const counts = new Array(K).fill(0);
  for (const a of assign) counts[a]++;
  const total = pixels.length || 1;
  return centroids
    .map((c, i) => ({
      rgb: [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])] as [number, number, number],
      hex: toHex(c[0], c[1], c[2]),
      weight: Math.round((counts[i] / total) * 100),
    }))
    .filter(s => s.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

/** Warmth from a palette: red-vs-blue balance weighted by cluster share. */
function paletteTemperature(palette: ColorSwatch[]): number {
  let warm = 0, tot = 0;
  for (const s of palette) {
    const [r, , b] = s.rgb;
    warm += ((r - b) / 255) * s.weight;   // +1 fully warm, -1 fully cool
    tot += s.weight;
  }
  const norm = tot ? warm / tot : 0;        // -1 … 1
  return Math.round((norm + 1) * 50);       // 0 … 100
}

function paletteSaturation(palette: ColorSwatch[]): number {
  let sat = 0, tot = 0;
  for (const s of palette) {
    const [r, g, b] = s.rgb;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const chroma = mx === 0 ? 0 : (mx - mn) / mx;
    sat += chroma * s.weight; tot += s.weight;
  }
  return Math.round((tot ? sat / tot : 0) * 100);
}

export async function extractImageFeatures(input: Buffer): Promise<ImageFeatures> {
  const img = sharp(input, { failOn: 'none' });
  const meta = await img.metadata();
  const width = meta.width ?? 0, height = meta.height ?? 0;
  const aspect = height ? width / height : 1;

  // Downsample to ≤96px on the long side for a fast, representative pixel sample.
  const SAMPLE = 96;
  const { data, info } = await img
    .clone()
    .resize(SAMPLE, SAMPLE, { fit: 'inside' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const px: number[][] = [];
  const lum: number[] = [];
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    px.push([r, g, b]);
    lum.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
  }

  const palette = kmeansPalette(px, 6);

  // Luminance distribution → key & contrast.
  const mean = lum.reduce((a, v) => a + v, 0) / (lum.length || 1);
  const variance = lum.reduce((a, v) => a + (v - mean) ** 2, 0) / (lum.length || 1);
  const std = Math.sqrt(variance);
  let low = 0, mid = 0, high = 0;
  for (const v of lum) { if (v < 85) low++; else if (v < 170) mid++; else high++; }
  const n = lum.length || 1;
  low /= n; mid /= n; high /= n;
  const key: LuminanceStats['key'] = mean < 100 ? 'low-key' : mean > 165 ? 'high-key' : 'balanced';

  // Edge/texture density via a Laplacian convolution → mean absolute response.
  const edge = await img
    .clone()
    .greyscale()
    .resize(SAMPLE, SAMPLE, { fit: 'inside' })
    .convolve({ width: 3, height: 3, kernel: [0, 1, 0, 1, -4, 1, 0, 1, 0] })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let edgeSum = 0;
  for (let i = 0; i < edge.data.length; i++) edgeSum += Math.abs(edge.data[i] - 128);
  const edgeDensity = Math.min(100, Math.round((edgeSum / (edge.data.length || 1)) / 1.28));

  // Composition: 3×3 grid of edge energy → where the visual weight sits.
  const gw = edge.info.width, gh = edge.info.height;
  const cells = new Array(9).fill(0);
  const counts = new Array(9).fill(0);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const cell = Math.min(2, Math.floor((x / gw) * 3)) + Math.min(2, Math.floor((y / gh) * 3)) * 3;
      cells[cell] += Math.abs(edge.data[y * gw + x] - 128);
      counts[cell]++;
    }
  }
  const thirds = cells.map((s, i) => (counts[i] ? s / counts[i] : 0));
  const tmax = Math.max(...thirds, 1);
  const thirdsNorm = thirds.map(v => Math.round((v / tmax) * 100) / 100);
  const colEnergy = [0, 1, 2].map(c => thirdsNorm[c] + thirdsNorm[c + 3] + thirdsNorm[c + 6]);
  const rowEnergy = [0, 1, 2].map(r => thirdsNorm[r * 3] + thirdsNorm[r * 3 + 1] + thirdsNorm[r * 3 + 2]);
  const focus: CompositionStats['focus'] =
    thirdsNorm[4] >= Math.max(...thirdsNorm) * 0.95 ? 'centered'
    : colEnergy[0] > colEnergy[2] * 1.3 ? 'left'
    : colEnergy[2] > colEnergy[0] * 1.3 ? 'right'
    : rowEnergy[0] > rowEnergy[2] * 1.3 ? 'upper'
    : rowEnergy[2] > rowEnergy[0] * 1.3 ? 'lower'
    : 'balanced';

  return {
    width, height, aspect,
    orientation: aspect > 1.1 ? 'landscape' : aspect < 0.9 ? 'portrait' : 'square',
    palette,
    temperature: paletteTemperature(palette),
    saturation: paletteSaturation(palette),
    luminance: { mean: Math.round(mean), std: Math.round(std), low: +low.toFixed(2), mid: +mid.toFixed(2), high: +high.toFixed(2), key },
    edgeDensity,
    composition: { thirds: thirdsNorm, focus },
    technical: {
      format: meta.format,
      space: meta.space,
      hasAlpha: meta.hasAlpha,
      density: meta.density,
      hasExif: !!meta.exif,
    },
  };
}
