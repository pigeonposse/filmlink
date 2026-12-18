/**
 * anny.js — el cuerpo humano es Anny (naver/anny): la malla base de MakeHuman moldeada con sus formas
 * por sexo, edad y complexión, y sus 52 expresiones faciales (nombres de ARKit). Datos CC0.
 * El empaquetado lo hace scripts/pack_anny.py.
 */
import { parseObj } from './body.js';

export const HEIGHT = 1.84;                       // altura del esqueleto; la de cada persona la pone su escala
const GROUPS = { body: 'skin', 'helper-l-eye': 'eye', 'helper-r-eye': 'eye', 'helper-upper-teeth': 'teeth', 'helper-lower-teeth': 'teeth', 'helper-tongue': 'tongue' };

/** Lee lo que se descarga una sola vez: malla, esqueleto, pesos y las formas de Anny. */
export function loadAnny({ obj, rig, weights, index, bin }) {
  const mesh = typeof obj === 'string' ? parseObj(obj) : obj;
  const view = new DataView(bin.buffer ?? bin, bin.byteOffset ?? 0, bin.byteLength);
  const read = ({ offset, count }) => {
    const out = new Float32Array(mesh.verts.length * 3);
    for (let j = 0; j < count; j++) {
      const i = view.getUint16(offset + j * 2, true);
      for (let a = 0; a < 3; a++) out[i * 3 + a] = view.getInt16(offset + count * 2 + (j * 3 + a) * 2, true) / index.scale;
    }
    return out;
  };
  const faces = Object.fromEntries(Object.entries(index.faces).map(([name, e]) => [name, read(e)]));
  return { mesh, rig: rig.bones ?? rig, weights: weights.weights, index, read, faces };
}

const mean = (list) => [0, 1, 2].map((a) => list.reduce((s, p) => s + p[a], 0) / list.length);

/** Una persona concreta, en la forma común que ata body.js al esqueleto. */
export function annySource(data, { female = false, age = 'young', build = 'normal' } = {}) {
  const { mesh, rig, weights } = data;
  const delta = data.read(data.index.bodies[`${female ? 'female' : 'male'}-${age}-${build}`]);
  const moved = mesh.verts.map((v, i) => [v[0] + delta[i * 3], v[1] + delta[i * 3 + 1], v[2] + delta[i * 3 + 2]]);
  let floor = Infinity, top = -Infinity;
  for (const f of mesh.groups.get('body')) for (const i of f) { floor = Math.min(floor, moved[i][1]); top = Math.max(top, moved[i][1]); }
  const scale = HEIGHT / (top - floor);
  const verts = moved.map((v) => [v[0] * scale, (v[1] - floor) * scale, v[2] * scale]);

  const cube = (name) => mean([...new Set(mesh.groups.get(name).flat())].map((i) => verts[i]));
  const point = (spec) => spec.strategy === 'CUBE' ? cube(spec.cube_name) : spec.strategy === 'MEAN' ? mean(spec.vertex_indices.map((i) => verts[i])) : verts[spec.vertex_index];
  const head = (n) => point(rig[n].head);

  const share = verts.map(() => new Map());
  for (const [bone, list] of Object.entries(weights)) {
    const seg = segmentOf(bone);
    for (const [i, w] of list) if (share[i]) share[i].set(seg, (share[i].get(seg) ?? 0) + w);
  }
  const faces = [], kind = new Map();
  for (const [group, material] of Object.entries(GROUPS)) for (const f of mesh.groups.get(group)) {
    faces.push(f);
    for (const i of f) { kind.set(i, material); if (material !== 'skin') share[i] = new Map([['head', 1]]); }
  }

  const joints = { neck: head('neck01'), headPivot: head('head') };
  for (const s of ['L', 'R']) Object.assign(joints, {
    [`shoulder${s}`]: head(`upperarm01.${s}`), [`elbow${s}`]: head(`lowerarm01.${s}`), [`wrist${s}`]: head(`wrist.${s}`),
    [`hip${s}`]: head(`upperleg01.${s}`), [`knee${s}`]: head(`lowerleg01.${s}`), [`ankle${s}`]: head(`foot.${s}`),
  });
  // cada ojo: centro del globo y radio, para colocar el iris sobre su superficie
  const eyes = ['l', 'r'].map((s) => {
    const points = [...new Set(mesh.groups.get(`helper-${s}-eye`).flat())].map((i) => verts[i]), centre = mean(points);
    return { centre, radius: Math.max(...points.map((p) => p[2])) - centre[2] };
  });
  const morphs = Object.fromEntries(Object.entries(data.faces).map(([n, d]) => [n, d.map((x) => x * scale)]));
  for (const s of ['L', 'R']) morphs[`grip${s}`] = grip(verts, weights, head, s);
  return { verts, faces, kind, share, joints, eyes, morphs };
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const n = Math.hypot(...a) || 1; return a.map((c) => c / n); };
/** Giro de v alrededor de un eje que pasa por `at` (Rodrigues). */
function turn(v, at, axis, angle) {
  const d = minus(v, at), c = Math.cos(angle), s = Math.sin(angle), x = cross(axis, d), k = (axis[0] * d[0] + axis[1] * d[1] + axis[2] * d[2]) * (1 - c);
  return [0, 1, 2].map((i) => at[i] + d[i] * c + x[i] * s + axis[i] * k);
}
/** Forma «mano cerrada»: cada falange gira sobre su articulación hacia la palma. */
function grip(verts, weights, head, s) {
  const out = new Float32Array(verts.length * 3), moved = new Map();
  const along = norm(minus(head(`finger3-1.${s}`), head(`wrist.${s}`))), across = norm(minus(head(`finger5-1.${s}`), head(`finger2-1.${s}`)));
  let palm = norm(cross(along, across));
  if (palm[0] * (s === 'L' ? 1 : -1) > 0) palm = palm.map((c) => -c);      // la palma mira hacia el cuerpo
  for (let f = 1; f <= 5; f++) {
    const direction = norm(minus(head(`finger${f}-3.${s}`), head(`finger${f}-1.${s}`)));
    const axis = norm(cross(direction, palm)), angles = f === 1 ? [0.25, 0.45, 0.55] : [1.05, 1.2, 0.8];
    for (let k = 3; k >= 1; k--) {                                          // de la punta a la base
      const share = new Map();
      for (let n = k; n <= 3; n++) for (const [i, w] of weights[`finger${f}-${n}.${s}`] ?? []) share.set(i, Math.min(1, (share.get(i) ?? 0) + w));
      const at = head(`finger${f}-${k}.${s}`);
      for (const [i, w] of share) if (verts[i]) moved.set(i, turn(moved.get(i) ?? verts[i], at, axis, angles[k - 1] * w));
    }
  }
  for (const [i, p] of moved) for (let a = 0; a < 3; a++) out[i * 3 + a] = p[a] - verts[i][a];
  return out;
}

/** Huesos de MakeHuman → las 13 articulaciones que mueve la animación (más la cabeza). */
export function segmentOf(bone) {
  const side = bone.endsWith('.R') ? 'R' : 'L', b = bone.replace(/\.[LR]$/, '');
  if (/^(root|pelvis|spine05)/.test(b)) return 'pelvis';
  if (/^(spine|breast|clavicle|shoulder)/.test(b)) return 'spine';
  if (/^upperarm/.test(b)) return `uarm${side}`;
  if (/^(lowerarm|wrist|finger|metacarpal)/.test(b)) return `farm${side}`;
  if (/^upperleg/.test(b)) return `thigh${side}`;
  if (/^lowerleg/.test(b)) return `shin${side}`;
  if (/^(foot|toe)/.test(b)) return `foot${side}`;
  if (/^neck/.test(b)) return 'neck';
  return 'head';
}
