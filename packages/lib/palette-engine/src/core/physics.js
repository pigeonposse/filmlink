/**
 * physics.js — las manos no atraviesan nada y los objetos se cogen de verdad. Cada brazo se resuelve
 * hacia un punto del mundo (cinemática inversa), la mesa y los muebles son sólidos, y la copa está
 * donde está la mano que la sostiene o sobre la mesa.
 */
import { BONE, joints, torsoFrame } from './skeleton.js';
import { RADIUS, capsules, intoBox, intoCapsule, lerp3, pushOut } from './volumes.js';

export const TABLE = { w: 0.82, d: 0.86, top: 0.76 };
export const PALM = 0.075;                     // de la muñeca al centro de la palma
/** Por dónde se coge cada objeto: a qué altura y a qué distancia queda la palma de su base. */
export const GRIPS = { glass: [0.042, 0.088], mug: [0.048, 0.045], bottle: [0.042, 0.1], phone: [0.014, 0.06], book: [0.02, 0.04], paper: [0.012, 0.03], knife: [0.012, 0.03], key: [0.012, 0.015] };
const REST_Y = TABLE.top + 0.048;
const SIDE = { L: 1, R: -1 };

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => t * t * (3 - 2 * t);
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const rx = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a); return [x, y * c - z * s, y * s + z * c]; };
const ry = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c + z * s, y, -x * s + z * c]; };
const rz = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c, z]; };
const unYXZ = (v, x, y, z) => rz(rx(ry(v, -y), -x), -z);

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a, spare = [0, 0, 1]) => { const n = Math.hypot(...a); return n > 1e-6 ? times(a, 1 / n) : spare; };
/** Giros del codo alrededor del eje hombro–mano, del más natural al más forzado. */
const SWIVEL = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.5, -1.5, 2.1, -2.1, 2.7, -2.7, Math.PI];

/**
 * Brazo de dos huesos que lleva la palma a `target`. El codo puede girar alrededor del eje
 * hombro–mano: se elige la postura más natural que no atraviese nada. `hit` mide el choque.
 */
export function solveArm(state, side, target, hit = null) {
  const s = SIDE[side], frame = torsoFrame(state);
  const shoulder = [s * BONE.shoulderX * (state.narrow ?? 1), BONE.shoulderAt, 0];
  const v = sub(frame.toLocal(target), shoulder);
  const a = BONE.upperArm, b = BONE.foreArm + PALM, len = Math.hypot(...v) || 1e-6, d = clamp(len, Math.abs(a - b) + 0.04, a + b - 0.004);
  const n = times(v, 1 / len), t = times(n, d);
  const along = (a * a - b * b + d * d) / (2 * d), radius = Math.sqrt(Math.max(0, a * a - along * along));
  // el codo cae hacia abajo, afuera y atrás
  const hint = [s * 0.45, -1, -0.3], e1 = unit(sub(hint, times(n, dot(hint, n))), [s, 0, 0]), e2 = times(cross(n, e1), s);
  let best = null;
  for (const phi of SWIVEL) {
    const elbow = add(times(n, along), add(times(e1, radius * Math.cos(phi)), times(e2, radius * Math.sin(phi))));
    const cost = (hit ? hit(frame.toWorld(add(shoulder, elbow)), frame.toWorld(add(shoulder, t))) : 0) + Math.abs(phi) * 0.003;
    if (!best || cost < best.cost) best = { elbow, cost };
    if (!hit || cost - Math.abs(phi) * 0.003 < 0.004) break;
  }
  const u = unit(best.elbow), f = unit(sub(t, best.elbow));
  const bend = Math.acos(clamp(dot(u, f), -1, 1));
  const Z = unit(sub(f, times(u, dot(f, u))), unit(sub([0, 0, 1], times(u, u[2])))), Y = times(u, -1), X = cross(Y, Z);
  // matriz [X Y Z] → ángulos de Euler XYZ, los del hombro
  return { x: Math.atan2(-Z[1], Z[2]), y: Math.asin(clamp(Z[0], -1, 1)), z: Math.atan2(-Y[0], X[0]), el: -bend };
}
const write = (pose, side, q) => { pose[`sh${side}`] = q.x; pose[`sh${side}y`] = q.y; pose[`sh${side}z`] = q.z; pose[`el${side}`] = q.el; };

/** Centro de la palma en el mundo. */
export function palm(j, side) {
  const wrist = j[`hand${side}`], elbow = j[`elbow${side}`], d = sub(wrist, elbow), n = Math.hypot(...d) || 1;
  return add(wrist, d.map((c) => c / n * PALM));
}

/** El sitio de cada comensal: delante, a su derecha, y dónde apoya su copa. */
export function seatFrame([x, z, yaw]) {
  const fwd = [Math.sin(yaw), 0, Math.cos(yaw)], right = [-Math.cos(yaw), 0, Math.sin(yaw)];
  const at = (f, r, y) => [x + fwd[0] * f + right[0] * r, y, z + fwd[2] * f + right[2] * r];
  return { fwd, right, at, glass: at(0.47, 0.17, TABLE.top) };
}

/** Lo que cambia en la copa al acabar un bloque. */
export function glassAfter(glass, actions) {
  let { level, held } = glass;
  for (const a of actions) {
    if (a === 'drink') { level = Math.max(0.06, level - 0.14); held = false; }
    else if (a === 'finish') { level = 0; held = true; }
    else if (a === 'setdown') held = false;
    else if (a === 'refill') level = 0.75;
    else if (a === 'swirl') held = false;
    else if (a === 'take' || a === 'read' || a === 'phone') held = true;
    // para levantarse, empuñar un arma o llevarse la mano a la herida hay que soltar lo que se tiene
    else if (a === 'aim' || a === 'cock' || a === 'rise' || a === 'clutch' || a === 'lookhand') held = false;
  }
  return { level: Math.round(level * 100) / 100, held };
}

/** Recorrido por puntos clave [[momento, punto]…]. */
function path(p, keys) {
  let i = 0;
  while (i < keys.length - 2 && p > keys[i + 1][0]) i++;
  const [t0, a] = keys[i], [t1, b] = keys[i + 1];
  return mix(a, b, ease(clamp((p - t0) / (t1 - t0))));
}

/** Adónde va cada mano durante una acción. null = la lleva la animación del cuerpo. */
function targets(id, p, t, state, j, frame, holding) {
  const fwd = [Math.sin(state.yaw), 0, Math.cos(state.yaw)], right = [-Math.cos(state.yaw), 0, Math.sin(state.yaw)];
  const near = (from, f, r, y) => [from[0] + fwd[0] * f + right[0] * r, from[1] + y, from[2] + fwd[2] * f + right[2] * r];
  const out = { L: null, R: null, under: false, cup: false };
  let grasp = null, rest = null;
  const [side0, up0] = GRIPS[state.item] ?? GRIPS.glass;
  if (frame && state.item) {
    grasp = add(frame.glass, [frame.right[0] * side0, up0, frame.right[2] * side0]);
  }
  if (state.seated) {
    rest = { L: frame.at(0.42, -0.15, REST_Y), R: frame.at(0.42, 0.17, REST_Y) };
    out.L = rest.L; out.R = holding && grasp ? grasp : rest.R; out.cup = holding && !!grasp;
  } else if (holding) {                                       // de pie, lo que se lleva va a media altura
    grasp = near(j.chest, 0.26, 0.17, -0.16); out.R = grasp; out.cup = true;
  }
  const mouth = near(j.mouth, 0.035, 0.05, -0.065);
  if ((id === 'drink' || id === 'finish') && grasp) {
    const end = id === 'finish' || !rest ? grasp : rest.R;
    out.R = path(p, [[0, holding || !rest ? grasp : rest.R], [0.2, grasp], [0.42, mouth], [0.64, mouth], [0.86, grasp], [1, end]]);
    out.cup = p >= 0.2 && (p <= 0.86 || id === 'finish');
  } else if (id === 'take') {
    // la mano va hasta el objeto y lo levanta
    const where = grasp ?? near(j.hips, 0.34, 0.16, -0.05), up = near(j.chest, 0.27, 0.16, -0.12);
    out.R = path(p, [[0, rest?.R ?? palm(j, 'R')], [0.42, where], [0.9, up], [1, up]]); out.cup = p >= 0.42;
  } else if (id === 'read') {
    const k = ease(clamp(p * 2.5));
    out.R = mix(grasp ?? palm(j, 'R'), near(j.eyes, 0.34, 0.07, -0.24), k); out.L = mix(rest?.L ?? palm(j, 'L'), near(j.eyes, 0.34, -0.09, -0.25), k); out.cup = true;
  } else if (id === 'phone') {
    const ear = near(j.eyes, -0.03, 0.1, -0.07);
    out.R = mix(grasp ?? palm(j, 'R'), ear, ease(clamp(p * 2.5))); out.cup = true;
  } else if (id === 'setdown' && frame && state.seated && grasp) {
    out.R = path(p, [[0, grasp], [0.45, grasp], [0.9, rest.R]]); out.cup = p < 0.45;
  } else if (id === 'swirl' && grasp) {
    const k = ease(clamp(p * 3));
    out.R = add(grasp, [Math.cos(t * 4.2) * 0.022 * k, 0.012 * k, Math.sin(t * 4.2) * 0.022 * k]); out.cup = true;
  } else if (id === 'talk' && rest) {
    const k = Math.sin(clamp(p) * Math.PI), side = holding ? 'L' : 'R', s = holding ? -1 : 1;
    out[side] = add(rest[side], [frame.fwd[0] * 0.02 * Math.sin(t * 2.3) + frame.right[0] * s * 0.04 * k, (0.09 + 0.05 * Math.sin(t * 3.2)) * k, frame.fwd[2] * 0.02 * Math.sin(t * 2.3) + frame.right[2] * s * 0.04 * k]);
  } else if (id === 'clutch') {
    const belly = near(mix(j.hips, j.chest, 0.4), 0.17, -0.02, 0);
    out.L = mix(rest?.L ?? palm(j, 'L'), belly, ease(clamp(p * 2.2)));
  } else if (id === 'lookhand') {
    const belly = near(mix(j.hips, j.chest, 0.4), 0.17, -0.02, 0);
    out.L = mix(belly, near(j.eyes, 0.29, -0.08, -0.17), ease(clamp(p * 1.8)));
  } else if (id === 'aim') {
    const k = ease(clamp(p * 2.5));
    // sentado a la mesa el arma se empuña por debajo, sin que se vea venir
    if (state.seated && frame) { out.R = mix(rest.R, frame.at(0.36, 0.14, 0.64), k); out.under = true; }
    else out.R = mix(palm(j, 'R'), near(j.shoulderR, 0.57, -0.06, -0.05), k);
  } else if (id === 'cock') {
    const slide = Math.sin(clamp((p - 0.35) / 0.3) * Math.PI) * 0.07;
    out.R = near(j.chest, 0.3, 0.06, -0.06); out.L = near(j.chest, 0.3 - slide, -0.01, -0.02);
  }
  return out;
}

/** Resuelve un brazo contra los muebles y contra el propio cuerpo. */
function place(state, side, target, boxes, held) {
  const body = capsules(joints(state), state.size ?? 1, state.build).filter((c) => c.name === 'torso' || c.name === 'head' || c.name === 'hips' || c.name === `thigh${side}`);
  const size = state.size ?? 1, reach = (BONE.upperArm + BONE.foreArm + PALM) * size;
  const near = boxes.filter((b) => Math.hypot(b.x - state.x, b.z - state.z) < reach + 0.4 + Math.hypot(b.hx, b.hz));
  const radius = (held ? 0.05 : 0.04) * size;
  const q = pushOut(target, radius, near, body.map((c) => ({ ...c, r: c.name === 'head' ? c.r * 0.82 : c.r * 0.9 })));
  const hit = (elbow, hand) => {
    const j = joints(state), shoulder = j[`shoulder${side}`], wrist = lerp3(elbow, hand, BONE.foreArm / (BONE.foreArm + PALM));
    const upper = { a: lerp3(shoulder, elbow, 0.45), b: elbow, r: RADIUS.uarm * size }, fore = { a: elbow, b: wrist, r: RADIUS.farm * size * 0.92 };
    let cost = 0;
    for (const box of near) cost += Math.max(0, intoBox(upper, box)) + Math.max(0, intoBox(fore, box));
    for (const c of body) cost += Math.max(0, intoCapsule(fore, c) - 0.015) + 0.5 * Math.max(0, intoCapsule(upper, c) - 0.04);
    return cost;
  };
  write(state.pose, side, solveArm(state, side, q, hit));
  return q;
}

/**
 * Resuelve las manos de un actor en el instante dado. Escribe en `state.pose` y devuelve
 * `state.grip` (cuánto se cierra cada mano) y `state.glass` (dónde está su copa).
 */
export function applyHands(actor, state, { id, previous, local, slot, t }) {
  const duration = slot * actor.actions.length;
  const frame = actor.table ? seatFrame(actor.table.seat) : null;
  state.item = actor.glass ? actor.glass.type ?? 'glass' : null;
  state.seated = !!frame && state.pose.hipL < -1.1 && Math.hypot(state.x - actor.table.seat[0], state.z - actor.table.seat[1]) < 0.15;
  const armed = actor.props?.includes('gun');
  let holding = !!actor.glass?.held && !armed;
  for (let k = 0; k < actor.actions.indexOf(id); k++) holding = glassAfter({ level: 0, held: holding }, [actor.actions[k]]).held;
  const j = joints(state), p = clamp(local / slot);
  const now = targets(id, p, t, state, j, frame, holding);
  if (armed) now.cup = false;
  const blend = ease(clamp(local / 0.35));
  const before = previous && blend < 1 ? targets(previous, 1, t, state, j, frame, holding) : null;
  const solids = solidsOf(actor, t, duration);
  const hands = {};
  for (const side of ['L', 'R']) {
    let target = now[side];
    if (before && (before[side] || target)) target = mix(before[side] ?? palm(j, side), target ?? palm(j, side), blend);
    target ??= palm(j, side);
    const solid = place(state, side, target, solids, side === 'R' && (now.cup || actor.props?.includes('gun')));
    hands[side] = solid;
  }
  state.grip = { L: 0.12, R: now.cup ? 0.62 : actor.props?.includes('gun') ? 1 : 0.12 };
  if (actor.glass) {
    let { level } = actor.glass;
    for (let k = 0; k < actor.actions.indexOf(id); k++) level = glassAfter({ level, held: false }, [actor.actions[k]]).level;
    const after = glassAfter({ level, held: false }, [id]).level;
    if (after !== level) level += (after - level) * ease(clamp((p - 0.42) / 0.22));
    const R = palm(joints(state), 'R');
    const [side, up] = GRIPS[state.item], right = [-Math.cos(state.yaw), 0, Math.sin(state.yaw)];
    const home = frame?.glass ?? null, lift = now.cup ? [R[0] - right[0] * side, R[1] - up, R[2] - right[2] * side] : home;
    // al llevarla a la boca la copa se inclina
    // en la mano o sobre la mesa; al llevar una bebida a la boca, se inclina
    const drinking = ['glass', 'mug', 'bottle'].includes(state.item) && (id === 'drink' || id === 'finish');
    state.glass = lift && { type: state.item, pos: lift[1] < TABLE.top && frame ? [lift[0], TABLE.top, lift[2]] : lift, level, held: now.cup, tilt: drinking ? clamp((lift[1] - TABLE.top - 0.18) / 0.2) * 0.75 : 0, yaw: state.yaw };
  }
  return state;
}

/** Cuánto retira la silla quien se levanta de la mesa (m). */
export const CHAIR_PUSH = 0.5;
export function chairShift(actor, t, duration) {
  if (actor.arriving) {                  // la silla espera retirada y se arrima al sentarse
    const slot = duration / actor.actions.length, from = actor.actions.indexOf('sit') * slot;
    return CHAIR_PUSH * (1 - ease(clamp((t - from) / (slot * 0.75))));
  }
  return actor.chair ? CHAIR_PUSH : actor.table && actor.actions.includes('rise') ? CHAIR_PUSH * ease(clamp(t / 0.55)) : 0;
}
/** Los muebles al alcance de un actor en el instante t (su silla, donde esté en ese momento). */
export function solidsOf(actor, t, duration) {
  const shift = chairShift(actor, t, duration), seat = actor.table?.seat;
  return (actor.solids ?? []).map((b) => (b.chair && seat && Math.hypot(b.x - seat[0], b.z - seat[1]) < 0.5 ? { ...b, x: b.x - Math.sin(seat[2]) * shift, z: b.z - Math.cos(seat[2]) * shift, own: true } : b));
}
