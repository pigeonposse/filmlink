/**
 * reference-similarity.ts — Stage 2: measure how the references agree.
 *
 * Deterministic (no AI). Given the rich visual DNA of every reference, it scores
 * how similar they are dimension by dimension, finds the colours/traits they
 * SHARE (the consensus the world should be built on) and flags where they
 * diverge (outliers). The cohesion score tells how unified the reference set is.
 */

import type { ReferenceVisualDNA, PaletteColor } from './reference-analysis';

export interface PairSimilarity {
  a: number;            // image index
  b: number;            // image index
  score: number;        // 0-100 overall similarity
  agreements: string[]; // dimensions where they clearly agree
}

export interface ReferenceConsensus {
  cohesion: number;                 // 0-100 — how unified the whole reference set is
  dominant_temperature: string;     // warm / cool / neutral (weighted average)
  avg_saturation: number;           // 0-100
  avg_line_weight: number;          // 0-100 (painterly ↔ lineart)
  avg_anatomy_realism: number;      // 0-100
  avg_light_hardness: number;       // 0-100
  shared_palette: PaletteColor[];   // colours present across ≥2 references (merged)
  common_setting_type: string;      // most frequent era/tech setting
  common_harmony: string;           // most frequent palette harmony
  style_note: string;               // human-readable read of style agreement
  divergences: string[];            // where the references disagree
  pairwise: PairSimilarity[];
}

// ── colour maths ──────────────────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function colorDist(a: string, b: string): number {
  const ra = hexToRgb(a), rb = hexToRgb(b);
  if (!ra || !rb) return Infinity;
  return Math.sqrt((ra[0]-rb[0])**2 + (ra[1]-rb[1])**2 + (ra[2]-rb[2])**2);
}
const COLOR_MATCH = 70; // RGB euclidean threshold for "same" colour

// ── small helpers ─────────────────────────────────────────────────────────────

function numAgree(a: number, b: number): number { return 1 - Math.min(1, Math.abs(a - b) / 100); }
function avg(xs: number[]): number { return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0; }
function mode(xs: string[]): string {
  const c: Record<string, number> = {};
  let best = '', bestN = 0;
  for (const x of xs.map(s => (s || '').trim().toLowerCase()).filter(Boolean)) {
    c[x] = (c[x] ?? 0) + 1;
    if (c[x] > bestN) { bestN = c[x]; best = x; }
  }
  return best;
}
function paletteOverlap(a: PaletteColor[], b: PaletteColor[]): number {
  if (!a.length || !b.length) return 0;
  let matched = 0;
  for (const ca of a) if (b.some(cb => colorDist(ca.hex, cb.hex) <= COLOR_MATCH)) matched++;
  return matched / a.length;
}

// ── main ──────────────────────────────────────────────────────────────────────

export function compareReferences(dna: ReferenceVisualDNA[]): ReferenceConsensus {
  const valid = dna.filter(d => d.raw_ok);
  const n = valid.length;

  const pairwise: PairSimilarity[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const A = valid[i], B = valid[j];
      const dims: { name: string; score: number }[] = [
        { name: 'temperatura', score: numAgree(A.palette.temperature_value, B.palette.temperature_value) },
        { name: 'saturación',  score: numAgree(A.palette.saturation_level, B.palette.saturation_level) },
        { name: 'línea',       score: numAgree(A.style.line_weight, B.style.line_weight) },
        { name: 'anatomía',    score: numAgree(A.style.anatomy_realism, B.style.anatomy_realism) },
        { name: 'luz',         score: numAgree(A.lighting.hardness, B.lighting.hardness) },
        { name: 'paleta',      score: paletteOverlap(A.palette.colors, B.palette.colors) },
        { name: 'armonía',     score: A.palette.harmony && A.palette.harmony.toLowerCase() === B.palette.harmony.toLowerCase() ? 1 : 0 },
        { name: 'mundo',       score: A.era_tech.setting_type && A.era_tech.setting_type.toLowerCase() === B.era_tech.setting_type.toLowerCase() ? 1 : 0 },
        { name: 'acabado',     score: A.style.finish && A.style.finish.toLowerCase() === B.style.finish.toLowerCase() ? 1 : 0 },
      ];
      const score = Math.round(avg(dims.map(d => d.score)) * 100);
      const agreements = dims.filter(d => d.score >= 0.75).map(d => d.name);
      pairwise.push({ a: A.index, b: B.index, score, agreements });
    }
  }

  // Shared palette: cluster colours appearing in ≥2 references.
  const allColors = valid.flatMap(d => d.palette.colors);
  const clusters: { rep: PaletteColor; count: number; weightSum: number }[] = [];
  for (const c of allColors) {
    const hit = clusters.find(cl => colorDist(cl.rep.hex, c.hex) <= COLOR_MATCH);
    if (hit) { hit.count++; hit.weightSum += c.weight ?? 0; }
    else clusters.push({ rep: c, count: 1, weightSum: c.weight ?? 0 });
  }
  const shared_palette = clusters
    .filter(cl => cl.count >= 2)
    .sort((a, b) => b.weightSum - a.weightSum)
    .slice(0, 6)
    .map(cl => ({ hex: cl.rep.hex, name: cl.rep.name, weight: Math.round(cl.weightSum / cl.count) }));

  const tempVal = avg(valid.map(d => d.palette.temperature_value));
  const dominant_temperature = tempVal >= 60 ? 'cálida' : tempVal <= 40 ? 'fría' : 'neutra';

  // Divergences: dimensions with high spread.
  const divergences: string[] = [];
  const spread = (xs: number[]) => xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  if (spread(valid.map(d => d.style.line_weight))     > 50) divergences.push('tratamiento de línea (pictórico vs lineart) muy dispar');
  if (spread(valid.map(d => d.style.anatomy_realism)) > 50) divergences.push('realismo anatómico muy dispar entre referencias');
  if (spread(valid.map(d => d.palette.temperature_value)) > 50) divergences.push('temperatura de color dispar (mezcla cálida/fría)');
  const settings = new Set(valid.map(d => (d.era_tech.setting_type || '').toLowerCase()).filter(Boolean));
  if (settings.size > 1) divergences.push(`mundos distintos entre referencias: ${[...settings].join(', ')}`);

  const cohesion = pairwise.length ? Math.round(avg(pairwise.map(p => p.score))) : 100;
  const avg_line = Math.round(avg(valid.map(d => d.style.line_weight)));
  const style_note = `${avg_line >= 60 ? 'predominio de lineart gráfico' : avg_line <= 35 ? 'predominio pictórico (poca o ninguna línea)' : 'mezcla de línea y pintura'}; cohesión global ${cohesion}/100`;

  return {
    cohesion,
    dominant_temperature,
    avg_saturation:      Math.round(avg(valid.map(d => d.palette.saturation_level))),
    avg_line_weight:     avg_line,
    avg_anatomy_realism: Math.round(avg(valid.map(d => d.style.anatomy_realism))),
    avg_light_hardness:  Math.round(avg(valid.map(d => d.lighting.hardness))),
    shared_palette,
    common_setting_type: mode(valid.map(d => d.era_tech.setting_type)),
    common_harmony:      mode(valid.map(d => d.palette.harmony)),
    style_note,
    divergences,
    pairwise,
  };
}
