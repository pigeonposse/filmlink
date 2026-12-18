/**
 * body.js — ata el cuerpo de Anny (anny.js) al esqueleto de GenFilms: lleva sus brazos y piernas a la
 * postura neutra sin deformar su anatomía y reúne sus pesos en las 13 articulaciones animadas.
 */
import { BONE } from './skeleton.js';

/** Orden de las articulaciones que mueven la malla. */
export const SEGMENTS = ['pelvis', 'spine', 'neck', 'uarmL', 'farmL', 'uarmR', 'farmR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];

export function parseObj(text) {
  const verts = [], groups = new Map();
  let faces = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('v ')) { const p = line.split(/\s+/); verts.push([+p[1], +p[2], +p[3]]); }
    else if (line.startsWith('g ')) { const name = line.slice(2).trim(); faces = groups.get(name) ?? groups.set(name, []).get(name); }
    else if (line.startsWith('f ')) faces?.push(line.slice(2).trim().split(/\s+/).map((t) => parseInt(t, 10) - 1));
  }
  return { verts, groups };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
const mean = (list) => mul(list.reduce(add, [0, 0, 0]), 1 / list.length);

/** Lleva el tramo a→b del cuerpo al tramo A→B del esqueleto: gira y estira solo a lo largo. */
function fit(a, b, A, B) {
  const from = unit(sub(b, a)), to = unit(sub(B, A)), len = Math.hypot(...sub(b, a)), LEN = Math.hypot(...sub(B, A));
  const axis = cross(from, to), c = dot(from, to);
  const turn = (v) => add(add(mul(v, c), cross(axis, v)), mul(axis, dot(axis, v) / (1 + c)));   // Rodrigues
  return (v) => {
    const d = sub(v, a), along = dot(d, from), across = sub(d, mul(from, along));
    const stretched = along < 0 ? along : along <= len ? along * LEN / len : LEN + (along - len);
    const r = turn(across);
    return add(A, add(mul(to, stretched), r));
  };
}

/** Lleva un cuerpo en forma común a las medidas y la postura del esqueleto de GenFilms. */
export function buildBody(source, female = false) {
  const { verts, faces, share, joints: J } = source;
  const ids = [...new Set(faces.flat())];
  const Y = { hips: BONE.hip - BONE.hipDrop, neck: BONE.hip + BONE.spineAt + BONE.neckAt, shoulder: BONE.hip + BONE.spineAt + BONE.shoulderAt };
  const mhHips = mean([J.hipL, J.hipR]), mhNeck = J.neck;
  const torso = fit(mhHips, mhNeck, [0, Y.hips, 0], [0, Y.neck, BONE.neckZ]);
  // cuello y cabeza solo se trasladan: conservan sus proporciones
  const toHead = (v) => add(sub(v, mhNeck), [0, Y.neck, BONE.neckZ]);
  const map = { pelvis: torso, spine: torso, neck: toHead, head: toHead };
  for (const [s, k] of [['L', 1], ['R', -1]]) {
    const sx = k * BONE.shoulderX * (female ? 0.93 : 1), hx = k * BONE.hipX, hipY = Y.hips;
    const elbow = [sx, Y.shoulder - BONE.upperArm, 0], knee = [hx, hipY - BONE.thigh, 0], ankle = [hx, hipY - BONE.thigh - BONE.shin, 0];
    const wrist = J[`wrist${s}`], foot = J[`ankle${s}`];
    map[`uarm${s}`] = fit(J[`shoulder${s}`], J[`elbow${s}`], [sx, Y.shoulder, 0], elbow);
    map[`farm${s}`] = fit(J[`elbow${s}`], wrist, elbow, [sx, elbow[1] - BONE.foreArm, 0]);
    map[`thigh${s}`] = fit(J[`hip${s}`], J[`knee${s}`], [hx, hipY, 0], knee);
    map[`shin${s}`] = fit(J[`knee${s}`], foot, knee, ankle);
    // el pie solo se traslada; la planta queda en el suelo
    map[`foot${s}`] = (v) => [v[0] - foot[0] + hx, v[1] * ankle[1] / foot[1], v[2] - foot[2]];
  }

  const index = new Map(ids.map((id, k) => [id, k]));
  const positions = new Float32Array(ids.length * 3), skinIndex = new Uint16Array(ids.length * 4), skinWeight = new Float32Array(ids.length * 4), region = [];
  const bone = (seg) => SEGMENTS.indexOf(seg === 'head' ? 'neck' : seg);
  const lists = ids.map((id) => { const list = [...share[id]].sort((a, b) => b[1] - a[1]); return list.length ? list : [['head', 1]]; });
  ids.forEach((id, k) => {
    const list = lists[k], total = list.reduce((s, [, w]) => s + w, 0);
    let p = [0, 0, 0];
    for (const [seg, w] of list) p = add(p, mul(map[seg](verts[id]), w / total));
    positions.set(p, k * 3);
    const byBone = new Map();
    for (const [seg, w] of list) byBone.set(bone(seg), (byBone.get(bone(seg)) ?? 0) + w);
    const four = [...byBone].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = four.reduce((s, [, w]) => s + w, 0);
    four.forEach(([b, w], n) => { skinIndex[k * 4 + n] = b; skinWeight[k * 4 + n] = w / sum; });
    region.push(source.kind.get(id) ?? 'skin');
  });
  const morphs = {};
  for (const [name, delta] of Object.entries(source.morphs)) {
    const out = new Float32Array(ids.length * 3);
    ids.forEach((id, k) => {
      const d = [delta[id * 3], delta[id * 3 + 1], delta[id * 3 + 2]];
      if (!d[0] && !d[1] && !d[2]) return;
      const list = lists[k], total = list.reduce((s, [, w]) => s + w, 0), to = add(verts[id], d);
      for (const [seg, w] of list) { const m = sub(map[seg](to), map[seg](verts[id])); for (let a = 0; a < 3; a++) out[k * 3 + a] += m[a] * w / total; }
    });
    morphs[name] = out;
  }
  const indices = [];
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) indices.push(index.get(f[0]), index.get(f[i]), index.get(f[i + 1]));
  const eyes = source.eyes.map((e) => ({ centre: toHead(e.centre), radius: e.radius }));
  return { positions, indices, skinIndex, skinWeight, region, eyes, morphs, count: ids.length };
}
