/**
 * wardrobe.js — la ropa sobre el cuerpo de Anny: cada prenda es una segunda superficie tomada de la
 * propia malla (mismos pesos, así que se mueve con ella), separada de la piel y alisada para que no
 * copie la anatomía. La piel que queda debajo no se dibuja. La falda es un tubo ajustado a su medida.
 */
import { BONE } from './skeleton.js';
import { SEGMENTS } from './body.js';

const NECK = BONE.hip + BONE.spineAt + BONE.neckAt, SHOULDER = BONE.hip + BONE.spineAt + BONE.shoulderAt;
const ELBOW = SHOULDER - BONE.upperArm, WRIST = ELBOW - BONE.foreArm, HIP = BONE.hip - BONE.hipDrop, KNEE = HIP - BONE.thigh, ANKLE = KNEE - BONE.shin;
const arm = (s) => /^(uarm|farm)/.test(s), leg = (s) => /^(thigh|shin)/.test(s), trunk = (s) => s === 'pelvis' || s === 'spine';
/** Escote: más bajo por delante. */
const collar = (x, y, z, front, back) => y < NECK - (z > 0.02 ? front - Math.min(front - back, Math.abs(x) * 0.6) : back);

/** Prendas de cada atuendo: de dentro afuera. `covers(segmento, x, y, z)`. */
const trousers = { tone: 'bottom', gap: 0.007, smooth: 24, covers: (s, x, y) => (leg(s) && y > ANKLE + 0.02) || (trunk(s) && y < HIP + 0.13) };
const shoes = { tone: 'shoe', gap: 0.007, smooth: 60, flat: true, covers: (s, x, y) => s.startsWith('foot') || (s.startsWith('shin') && y < ANKLE + 0.035) };
const top = (tone, gap, front, sleeve) => ({ tone, gap, smooth: 30, covers: (s, x, y, z) => (trunk(s) && y > HIP + 0.04 && collar(x, y, z, front, 0.035)) || (arm(s) && y > sleeve) || (s === 'neck' && collar(x, y, z, front, 0.035)) });
export const OUTFITS = {
  suit: [trousers, top('shirt', 0.006, 0.045, WRIST + 0.015), { ...top('top', 0.015, 0.14, WRIST + 0.025), smooth: 45 }, shoes],
  shirt: [trousers, top('top', 0.009, 0.07, WRIST + 0.02), shoes],
  tshirt: [trousers, top('top', 0.009, 0.06, ELBOW + 0.1), shoes],
  dress: [{ tone: 'top', gap: 0.005, smooth: 20, covers: (s, x, y) => s.startsWith('thigh') && y > KNEE + 0.06 }, top('top', 0.008, 0.13, SHOULDER - 0.1), { skirt: KNEE - 0.04, tone: 'top' }, shoes],
  skirt: [{ tone: 'bottom', gap: 0.005, smooth: 20, covers: (s, x, y) => s.startsWith('thigh') && y > KNEE + 0.06 }, top('top', 0.009, 0.07, ELBOW + 0.08), { skirt: KNEE - 0.02, tone: 'bottom' }, shoes],
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function normalsOf(positions, indices) {
  const n = new Float32Array(positions.length), at = (i) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  for (let i = 0; i < indices.length; i += 3) {
    const a = at(indices[i]), f = cross(sub(at(indices[i + 1]), a), sub(at(indices[i + 2]), a));
    for (let k = 0; k < 3; k++) for (let m = 0; m < 3; m++) n[indices[i + k] * 3 + m] += f[m];
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

export function dress(body, outfit = 'shirt') {
  const layers = OUTFITS[outfit] ?? OUTFITS.shirt, P = body.positions, N = normalsOf(P, body.indices);
  const segment = Array.from({ length: body.count }, (_, i) => SEGMENTS[body.skinIndex[i * 4]]);
  const positions = Array.from(P), skinIndex = Array.from(body.skinIndex), skinWeight = Array.from(body.skinWeight), region = [...body.region], source = Array.from({ length: body.count }, (_, i) => i);
  const indices = [], hidden = new Set();
  for (const layer of layers) {
    if (layer.skirt !== undefined) continue;
    const inside = Array.from({ length: body.count }, (_, i) => body.region[i] === 'skin' && layer.covers(segment[i], P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
    const faces = [];
    for (let i = 0; i < body.indices.length; i += 3) { const f = [body.indices[i], body.indices[i + 1], body.indices[i + 2]]; if (f.every((v) => inside[v])) faces.push(f); }
    const near = new Map(), edges = new Map();
    for (const f of faces) for (let k = 0; k < 3; k++) {
      const a = f[k], b = f[(k + 1) % 3];
      for (const [u, v] of [[a, b], [b, a]]) (near.get(u) ?? near.set(u, new Set()).get(u)).add(v);
      const key = a < b ? `${a},${b}` : `${b},${a}`; edges.set(key, (edges.get(key) ?? 0) + 1);
    }
    const rim = new Map();
    for (const [key, n] of edges) if (n === 1) { const [a, b] = key.split(',').map(Number); for (const [u, v] of [[a, b], [b, a]]) (rim.get(u) ?? rim.set(u, []).get(u)).push(v); }
    const ids = [...near.keys()];
    let now = new Map(ids.map((i) => [i, [0, 1, 2].map((a) => P[i * 3 + a] + N[i * 3 + a] * layer.gap)]));
    // Taubin: alisa sin encoger; el borde se alisa solo consigo mismo (dobladillos limpios)
    for (let pass = 0; pass < layer.smooth * 2; pass++) {
      const k = layer.flat ? 0.6 : pass % 2 ? -0.53 : 0.5, next = new Map();
      for (const i of ids) {
        const list = rim.get(i) ?? [...near.get(i)], here = now.get(i);
        next.set(i, here.map((c, a) => c + (list.reduce((s, j) => s + now.get(j)[a], 0) / list.length - c) * k));
      }
      now = next;
    }
    const at = new Map();
    for (const i of ids) {
      const q = now.get(i), out = (q[0] - P[i * 3]) * N[i * 3] + (q[1] - P[i * 3 + 1]) * N[i * 3 + 1] + (q[2] - P[i * 3 + 2]) * N[i * 3 + 2];
      if (out < layer.gap * 0.8) for (let a = 0; a < 3; a++) q[a] += N[i * 3 + a] * (layer.gap * 0.8 - out);
      if (layer.flat) q[1] = Math.max(0.001, q[1]);
      at.set(i, source.length);
      source.push(i); positions.push(...q); region.push(layer.tone);
      for (let a = 0; a < 4; a++) { skinIndex.push(body.skinIndex[i * 4 + a]); skinWeight.push(body.skinWeight[i * 4 + a]); }
      if (!rim.has(i)) hidden.add(i);
    }
    for (const f of faces) indices.push(at.get(f[0]), at.get(f[1]), at.get(f[2]));
  }
  const bare = [];
  for (let i = 0; i < body.indices.length; i += 3) { const f = [body.indices[i], body.indices[i + 1], body.indices[i + 2]]; if (!f.every((v) => hidden.has(v))) bare.push(...f); }
  indices.unshift(...bare);

  // la falda: anillos de la cintura al bajo, tan anchos como el cuerpo a cada altura
  const skirt = layers.find((l) => l.skirt !== undefined);
  if (skirt) {
    const waist = HIP + 0.13, rows = 18, around = 48, first = source.length, wide = new Array(around).fill(0);
    const torso = Array.from({ length: body.count }, (_, i) => i).filter((i) => body.region[i] === 'skin' && (trunk(segment[i]) || segment[i].startsWith('thigh')));
    const centre = torso.filter((i) => Math.abs(P[i * 3 + 1] - HIP - 0.05) < 0.04).reduce((s, i, _, all) => s + P[i * 3 + 2] / all.length, 0);
    for (let r = 0; r <= rows; r++) {
      const y = waist + (skirt.skirt - waist) * r / rows, slice = torso.filter((i) => Math.abs(P[i * 3 + 1] - y) < 0.03);
      for (let k = 0; k < around; k++) {
        const t = k / around * Math.PI * 2, dx = Math.sin(t), dz = Math.cos(t);
        let reach = 0;
        for (const i of slice) reach = Math.max(reach, P[i * 3] * dx + (P[i * 3 + 2] - centre) * dz);
        wide[k] = Math.max(reach + 0.014, wide[k] + (r > 6 ? 0.002 : 0));
        const x = dx * wide[k], z = centre + dz * wide[k];
        positions.push(x, y, z); region.push(skirt.tone); source.push(-1);
        // arriba cuelga de la pelvis; abajo sigue al muslo de su lado
        const down = Math.min(1, Math.max(0, (HIP + 0.04 - y) / 0.17)), left = Math.min(1, Math.max(0, 0.5 + x / 0.16));
        skinIndex.push(SEGMENTS.indexOf('pelvis'), SEGMENTS.indexOf('thighL'), SEGMENTS.indexOf('thighR'), 0);
        skinWeight.push(1 - down, down * left, down * (1 - left), 0);
      }
    }
    for (let r = 0; r < rows; r++) for (let k = 0; k < around; k++) {
      const a = first + r * around + k, b = first + r * around + (k + 1) % around, c = a + around, d = b + around;
      indices.push(a, c, b, b, c, d);
    }
  }
  const morphs = {};
  for (const [name, delta] of Object.entries(body.morphs)) {
    const out = new Float32Array(source.length * 3);
    source.forEach((i, k) => { if (i >= 0) for (let a = 0; a < 3; a++) out[k * 3 + a] = delta[i * 3 + a]; });
    morphs[name] = out;
  }
  return { ...body, positions: Float32Array.from(positions), indices, skinIndex: Uint16Array.from(skinIndex), skinWeight: Float32Array.from(skinWeight), region, morphs, count: source.length };
}
