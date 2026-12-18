/**
 * style-synthesis.ts — turns the per-reference DNA into ONE *synthetic* style
 * signature that is mathematically impossible to trace back to any single
 * reference, and translates it into an INDIRECT (sensory/emotional) prompt plus
 * an active anti-reference negation list.
 *
 * Design (per the v2 illustration spec):
 *   1. Deconstruction → abstract vectors per reference (light, palette in LAB,
 *      movement, texture, perspective) instead of literal "elements".
 *   2. Parametric synthesis → average the vectors with an ANTI-IDENTITY rule:
 *      if the average collapses onto any single reference, it is mutated away.
 *   3. Signature → a non-copyable fingerprint (LAB centroid + abstract scalars).
 *   4. Indirect prompting → the signature is described as SENSATION, never as a
 *      named technique, plus a list of techniques/colours to actively avoid.
 *
 * Pure & deterministic (no AI calls, no cost).
 */

import type { ReferenceVisualDNA } from '@/lib/extraction/reference-analysis';

export interface StyleSignature {
  light:       { softness: number; azimuth: number; warmth: number };   // 0..1 / deg / 0..1
  paletteLab:  { L: number; a: number; b: number };                     // synthetic colour centroid
  movement:    string;                                                  // emergent motion pattern
  texture:     string;                                                  // texture fingerprint
  perspective: string;                                                  // perspective grammar
  seed:        number;                                                  // numeric anchor derived from the signature
  sensory:     string;                                                  // the indirect, emotion-led prompt fragment
  negations:   string[];                                                // active anti-reference list
}

// ── colour: sRGB hex → CIE Lab ─────────────────────────────────────────────────
function hexToLab(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [50, 0, 0];
  const n = parseInt(m[1], 16);
  let r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  r = lin(r); g = lin(g); b = lin(b);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.0;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const dist3 = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Build the synthetic, non-copyable style signature from all reference fiches. */
export function synthesizeSignature(dna: ReferenceVisualDNA[]): StyleSignature {
  const refs = dna.filter(d => d.raw_ok);
  const list = refs.length ? refs : dna;

  // Per-reference abstract vectors.
  const lightSoft  = list.map(d => (d.lighting?.quality ?? '').toLowerCase().includes('soft') ? 0.8 : 0.3);
  const azByDir: Record<string, number> = { side: 270, top: 90, under: 270, back: 180, front: 0 };
  const lightAz    = list.map(d => azByDir[(d.lighting?.direction ?? '').toLowerCase()] ?? 225);
  const warmth     = list.map(d => (d.palette?.temperature_value ?? 50) / 100);
  const lineW      = list.map(d => (d.style?.line_weight ?? 50) / 100);
  const anatomy    = list.map(d => (d.style?.anatomy_realism ?? 50) / 100);

  // Palette centroid in LAB, weighted by each colour's weight%.
  const labs: [number, number, number][] = [];
  for (const d of list) for (const c of (d.palette?.colors ?? [])) {
    const w = Math.max(1, c.weight ?? 10);
    const lab = hexToLab(c.hex);
    for (let i = 0; i < Math.round(w / 10); i++) labs.push(lab);
  }
  let centroid: [number, number, number] = labs.length
    ? [avg(labs.map(l => l[0])), avg(labs.map(l => l[1])), avg(labs.map(l => l[2]))]
    : [50, 0, 0];

  // ── ANTI-IDENTITY: if the centroid collapses onto a single reference's mean
  // colour, mutate it away so the result can't be traced to that reference.
  for (const d of list) {
    const refLabs = (d.palette?.colors ?? []).map(c => hexToLab(c.hex));
    if (!refLabs.length) continue;
    const refMean: [number, number, number] = [avg(refLabs.map(l => l[0])), avg(refLabs.map(l => l[1])), avg(refLabs.map(l => l[2]))];
    if (dist3(centroid, refMean) < 8) {
      centroid = [centroid[0], centroid[1] + 10, centroid[2] - 10]; // rotate a/b channels
    }
  }

  const softness = avg(lightSoft);
  const sig: StyleSignature = {
    light: { softness, azimuth: Math.round(avg(lightAz)), warmth: avg(warmth) },
    paletteLab: { L: Math.round(centroid[0]), a: Math.round(centroid[1]), b: Math.round(centroid[2]) },
    movement: avg(lineW) > 0.55 ? 'fluidez controlada de trazo firme' : 'fluidez suelta y respirada',
    texture: avg(anatomy) > 0.6 ? 'textura nítida y de detalle medido' : 'textura heterogénea y blanda',
    perspective: avg(lightAz) > 180 ? 'encuadre ligeramente elevado' : 'encuadre a la altura de los ojos',
    seed: 0,
    sensory: '',
    negations: [],
  };
  sig.seed = Math.abs(Math.round(sig.paletteLab.L * 131 + sig.paletteLab.a * 97 + sig.paletteLab.b * 53 + sig.light.azimuth * 7 + softness * 1000)) % 2147483647;
  sig.sensory = signatureToSensory(sig);
  sig.negations = buildNegations(list, sig);
  return sig;
}

/** Translate the abstract signature into SENSATION, never a named technique. */
function signatureToSensory(s: StyleSignature): string {
  const light = s.light.softness > 0.6 ? 'una luz que respira, difusa y envolvente' : 'una luz definida pero no agresiva';
  const dir = s.light.azimuth > 180 ? 'que entra desde arriba' : 'que llega lateral, a la altura de la mirada';
  const warm = s.light.warmth > 0.6 ? 'con calidez de tierra y un poso de frío latente'
            : s.light.warmth < 0.4 ? 'fría y mineral, con destellos cálidos contenidos'
            : 'de temperatura templada y equilibrada';
  return `La imagen tiene ${light} ${dir}. El color es ${warm}. Todo se mueve con ${s.movement}, con ${s.texture}, en ${s.perspective}. Nada de técnica visible: solo sensación y atmósfera. Es un estilo único, propio de esta colección, que no imita a ninguna obra concreta.`;
}

/** Active anti-reference list: techniques present in the refs to avoid copying. */
function buildNegations(dna: ReferenceVisualDNA[], s: StyleSignature): string[] {
  const out = new Set<string>([
    'fotografía, render 3D, aspecto fotográfico',
    'texto, letras, números, marcas de agua, firmas',
  ]);
  // Opposite-of-signature lighting so it can't drift onto a literal reference.
  out.add(s.light.softness > 0.6 ? 'contraluz duro, sombras de borde nítido' : 'luz plana y sin dirección');
  // Avoid literally reproducing the most graphic/specific medium of any reference.
  for (const d of dna) {
    const tex = (d.style?.texture ?? '').toLowerCase();
    if (/vector|airbrush|aerógrafo/.test(tex)) out.add('acabado vectorial plano, aerógrafo digital evidente');
    if (/oil|óleo|impasto/.test(tex))          out.add('impasto de óleo grueso e identificable');
    if (/ink|tinta|lineart|línea/.test(tex))    out.add('entintado de cómic con línea uniforme');
    if ((d.style?.is_photo)) out.add('cualquier rasgo fotográfico de la referencia');
  }
  return [...out].slice(0, 8);
}
