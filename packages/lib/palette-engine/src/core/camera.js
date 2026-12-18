/**
 * camera.js — encuadre calculado, no estimado. Para cada plano:
 *  1. define qué partes del cuerpo deben quedar dónde en pantalla (aire sobre la cabeza, corte por
 *     pecho o cintura, ojos en el tercio superior, aire hacia donde mira);
 *  2. resuelve distancia y puntería para que se cumpla exactamente;
 *  3. prueba varios emplazamientos y elige el que no atraviesa paredes ni muebles ni deja que
 *     nadie tape al protagonista, respetando el eje de 180°;
 *  4. mide el resultado, para poder avisar si un plano no queda limpio.
 */
import { actorAt, ease } from './anim.js';
import { joints } from './skeleton.js';
import { stageOf, obstacles } from './sets.js';
import { LEVEL_DROP } from './cinema.js';

const { sin, cos, tan, atan, atan2, hypot, abs, min, max, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => mul(a, 1 / (hypot(...a) || 1));
const mean = (list) => mul(list.reduce(add, [0, 0, 0]), 1 / list.length);

/** Objetivo por tamaño de plano (grados verticales a 16:9). */
export const LENS_FOV = { auto: null, fisheye: 80, wide: 54, normal: 40, tele: 24 };
const PART_FOV = { eyes: 20, mouth: 20, hand: 28, object: 30 };
const AUTO_FOV = { extreme: 24, close: 28, mediumClose: 32, medium: 38, mediumLong: 40, full: 42, wide: 50 };
const SIDE_ANGLE = { front: 0, frontLeft: 0.62, left: PI / 2, backLeft: PI - 0.55, back: PI, backRight: PI + 0.55, right: -PI / 2, frontRight: -0.62 };
const ELEVATION = { eye: 0.03, low: -0.24, high: 0.42, top: 1.38 };
/** y en pantalla (−1 abajo, +1 arriba) del tope de la cabeza y del punto de corte inferior */
const FRAME = {
  extreme:     { top: 1.18, bottom: -0.86, low: (j) => j.chin },
  // en los planos cercanos mandan los ojos: caen en el tercio superior
  close:       { top: 0.78, bottom: -1.0,  eyes: 0.30, low: (j) => add(j.neck, [0, -0.14, 0]) },
  mediumClose: { top: 0.76, bottom: -1.0,  eyes: 0.36, low: (j) => j.chest },
  medium:      { top: 0.76, bottom: -1.0,  eyes: 0.44, low: (j) => add(j.hips, [0, -0.04, 0]) },
  mediumLong:  { top: 0.76, bottom: -1.0,  low: (j) => add(mean([j.kneeL, j.kneeR]), [0, -0.05, 0]) },
  full:        { top: 0.72, bottom: -0.80, low: null },
  wide:        { top: 0.30, bottom: -0.58, low: null },
};
export const SAMPLES = Array.from({ length: 13 }, (_, i) => i / 12);

export function project(cam, point, aspect) {
  const f = unit(sub(cam.target, cam.pos)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f), d = sub(point, cam.pos), z = dot(d, f), th = tan(cam.fov * PI / 360);
  return { x: dot(d, r) / (z * th * aspect), y: dot(d, u) / (z * th), z };
}

const isFocus = (actor, focus) => String(focus).split('|').some((f) => actor.key === f || actor.cast === f);

function context(block, scene) {
  const cache = new Map();
  const statesAt = (t) => {
    let s = cache.get(t);
    if (!s) { s = block.actors.map((a) => { const state = actorAt(a, block.duration, t); return { actor: a, state, j: joints(state) }; }); if (cache.size > 64) cache.clear(); cache.set(t, s); }
    return s;
  };
  const seated = block.actors.filter((a) => a.seated);
  const boxes = obstacles(scene).filter((b) => !seated.some((a) => Math.hypot(b.x - a.to[0], b.z - a.to[1]) < 0.3));
  return { block, scene, stage: stageOf(scene), boxes, statesAt };
}

/** Punto del cuerpo al que mira un inserto. */
function detailPoint(s, part) {
  if (part === 'eyes') return s.j.eyes;
  if (part === 'mouth') return s.j.mouth;
  return s.actor.actions.includes('clutch') || s.actor.actions.includes('lookhand') ? s.j.handL : s.j.handR;
}

/** Los puntos que mandan en el encuadre, suavizados para que la cámara no tiemble con cada paso. */
function anchors(ctx, t, size) {
  const { block } = ctx, rule = FRAME[size], part = block.camera.part;
  if (part) {                                            // inserto: ojos, boca, mano u objeto
    const around = [-0.1, 0, 0.1].map((o) => ctx.statesAt(clamp(t + o, 0, block.duration)));
    const find = (states) => states.find((x) => isFocus(x.actor, block.camera.focus)) ?? states[0];
    const s = find(around[1]), at = part === 'object' && block.camera.point ? block.camera.point : mean(around.map((a) => detailPoint(find(a), part)));
    const [up, down] = { eyes: [0.042, 0.048], mouth: [0.042, 0.042], hand: [0.15, 0.15], object: [0.17, 0.17] }[part] ?? [0.17, 0.17];
    const top = add(at, [0, up, 0]), low = add(at, [0, -down, 0]);
    return { detail: true, top, low, head: at, side: [at], tops: [top], group: false, subject: s };
  }
  const around = [-0.28, -0.14, 0, 0.14, 0.28].map((o) => ctx.statesAt(clamp(t + o, 0, block.duration)));
  const pick = around.map((states) => {
    const subjects = states.filter((s) => isFocus(s.actor, block.camera.focus));
    const list = subjects.length ? subjects : [states[0]];
    const tops = list.map((s) => s.j.headTop);
    const lows = list.map((s) => rule.low ? rule.low(s.j) : [s.j.hips[0], max(0, min(s.j.footL[1], s.j.footR[1], s.j.hips[1] - 0.1) - 0.04), s.j.hips[2]]);
    const heads = list.map((s) => s.j.head), eyes = list.map((s) => s.j.eyes);
    const side = list.flatMap((s) => size === 'full' || size === 'wide' ? [s.j.shoulderL, s.j.shoulderR, s.j.footL, s.j.footR, s.j.handL, s.j.handR] : [s.j.shoulderL, s.j.shoulderR]);
    const must = list.length === 1 ? MUST[size].map((k) => list[0].j[k]) : null;
    return { must, eyes: list.length === 1 ? eyes[0] : null, top: tops.reduce((a, b) => (b[1] > a[1] ? b : a)), low: lows.reduce((a, b) => (b[1] < a[1] ? b : a)), head: mean(heads), side, tops, group: list.length > 1, subject: list[0] };
  });
  const middle = pick[2];
  return { ...middle, eyes: middle.eyes ? mean(pick.map((p) => p.eyes)) : null, top: mean(pick.map((p) => p.top)), low: mean(pick.map((p) => p.low)), head: mean(pick.map((p) => p.head)) };
}

/** Desde un acimut y una elevación, coloca la cámara para que `top` y `low` caigan donde toca. */
function frame(a, size, azimuth, elevation, fov, aspect, headX, zoom = 1, level = null) {
  let cam = place(a, size, azimuth, elevation, fov, aspect, headX, zoom);
  if (level === null || a.detail) return cam;
  // la cámara se sitúa a la altura pedida y el encuadre se vuelve a resolver desde ahí
  const wanted = level === 'ground' ? 0.22 : (a.eyes ?? a.head)[1] - LEVEL_DROP[level];
  for (let i = 0; i < 3; i++) {
    const rise = clamp((wanted - cam.target[1]) / max(0.3, cam.dist), -0.55, 0.55);
    cam = place(a, size, azimuth, Math.asin(rise), fov, aspect, headX, zoom);
  }
  return cam;
}
function place(a, size, azimuth, elevation, fov, aspect, headX, zoom = 1) {
  const rule = a.detail ? { top: 0.82, bottom: -0.82 } : FRAME[size], th = tan(fov * PI / 360);
  const f = unit([-sin(azimuth) * cos(elevation), -sin(elevation), -cos(azimuth) * cos(elevation)]);
  const r = unit(cross(f, [0, 1, 0])), u = cross(r, f);
  const lo = a.low, hi = a.top;
  let aim = mean([hi, lo]);
  const height = max(0.18, hypot(...sub(hi, lo)));
  let dist = height / (th * (rule.top - rule.bottom)) * 1.0;
  let cam;
  for (let i = 0; i < 9; i++) {
    cam = { pos: sub(aim, mul(f, dist)), target: aim, fov };
    const T = project(cam, hi, aspect), B = project(cam, lo, aspect), H = project(cam, a.head, aspect);
    // en cenital la altura apenas se ve: manda la huella en el suelo
    const span = elevation > 1 ? max(0.5, abs(T.y - B.y)) : max(0.02, T.y - B.y);
    const E = rule.eyes != null && a.eyes && elevation < 1 ? project(cam, a.eyes, aspect) : null;
    const widest = max(0, ...a.side.map((p) => project(cam, p, aspect).x)) - min(0, ...a.side.map((p) => project(cam, p, aspect).x));
    // en cenital manda el ancho: lo que se ve es la planta
    let k = elevation > 1 ? max(widest, abs(T.y - B.y)) / 0.9 : E ? max(0.02, E.y - B.y) / (rule.eyes - rule.bottom) : span / (rule.top - rule.bottom);
    if (size === 'full' || size === 'wide') k = max(k, widest / 1.5);            // nada se sale por los lados
    else if (a.group) k = max(k, widest / 1.7);
    else if (a.must) { const edge = max(...a.must.map((p) => abs(project(cam, p, aspect).x))); if (edge > 0.93) k = max(k, edge / 0.93); }
    dist = clamp(dist * clamp(k, 0.5, 2), a.detail ? 0.26 : 0.35, 40);
    const midY = E ? (E.y + B.y) / 2 : (T.y + B.y) / 2, wantY = E ? (rule.eyes + rule.bottom) / 2 : (rule.top + rule.bottom) / 2, midZ = E ? (E.z + B.z) / 2 : (T.z + B.z) / 2;
    aim = add(aim, mul(u, (midY - wantY) * th * midZ));
    aim = add(aim, mul(r, (H.x - headX) * th * aspect * H.z));
  }
  dist *= zoom;
  return { pos: sub(aim, mul(f, dist)), target: aim, fov, dist };
}

/** Trozo de recta cámara→punto que choca con una caja. */
function hitsBox(from, to, b, pad = 0) {
  let t0 = 0.04, t1 = 0.94;
  const lo = [b.x - b.w / 2 - pad, 0, b.z - b.d / 2 - pad], hi = [b.x + b.w / 2 + pad, b.h + pad, b.z + b.d / 2 + pad];
  for (let i = 0; i < 3; i++) {
    const d = to[i] - from[i];
    if (abs(d) < 1e-6) { if (from[i] < lo[i] || from[i] > hi[i]) return false; continue; }
    let a = (lo[i] - from[i]) / d, c = (hi[i] - from[i]) / d; if (a > c) [a, c] = [c, a];
    t0 = max(t0, a); t1 = min(t1, c); if (t0 > t1) return false;
  }
  return true;
}
/** Distancia mínima entre la línea de visión y el eje de un cuerpo. */
function hitsBody(from, to, s, radius) {
  for (let i = 1; i < 24; i++) {
    const k = i / 26, p = add(from, mul(sub(to, from), k));
    for (const [a, b, r] of [[s.j.head, s.j.neck, 0.13], [s.j.neck, s.j.hips, 0.19], [s.j.hips, s.j.footL, 0.1], [s.j.hips, s.j.footR, 0.1]]) {
      const ab = sub(b, a), q = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1), 0, 1);
      if (hypot(...sub(p, add(a, mul(ab, q)))) < r * radius) return true;
    }
  }
  return false;
}

/** Lo que cada tamaño de plano promete enseñar del protagonista. Si falta algo, el plano está mal. */
const MUST = {
  extreme: ['eyes', 'chin'], close: ['headTop', 'eyes', 'chin', 'neck'], mediumClose: ['headTop', 'chin', 'chest'],
  medium: ['headTop', 'chest', 'hips', 'shoulderL', 'shoulderR'],
  mediumLong: ['headTop', 'chest', 'hips', 'shoulderL', 'shoulderR'],
  full: ['headTop', 'chest', 'hips', 'kneeL', 'kneeR', 'footL', 'footR', 'handL', 'handR'],
  wide: ['headTop', 'hips', 'footL', 'footR'],
};

/** Defectos de un encuadre en un instante. Lista vacía = plano limpio. */
export function inspect(ctx, cam, t, aspect) {
  const { block, stage, boxes } = ctx, c = block.camera, states = ctx.statesAt(t), issues = [];
  const subjects = states.filter((s) => isFocus(s.actor, c.focus)), list = subjects.length ? subjects : [states[0]];
  const pov = c.move === 'pov';
  if (stage.indoor && (abs(cam.pos[0]) > stage.halfW - 0.07 || cam.pos[2] > stage.near + 1.95 || cam.pos[2] < stage.far + 0.05 || cam.pos[1] > stage.height - 0.05)) issues.push('wall');
  if (cam.pos[1] < 0.12) issues.push('floor');
  if (boxes.some((b) => cam.pos[1] < b.h + 0.1 && abs(cam.pos[0] - b.x) < b.w / 2 + 0.1 && abs(cam.pos[2] - b.z) < b.d / 2 + 0.1)) issues.push('furniture');
  if (c.part === 'establish') return issues;
  if (c.part) {                                          // en un inserto el detalle se ve entero y sin nada delante
    const at = c.part === 'object' && c.point ? c.point : detailPoint(list[0], c.part);
    if (states.some((o) => hypot(cam.pos[0] - o.j.head[0], cam.pos[1] - o.j.head[1], cam.pos[2] - o.j.head[2]) < 0.2 || hypot(cam.pos[0] - o.j.chest[0], cam.pos[1] - o.j.chest[1], cam.pos[2] - o.j.chest[2]) < 0.24)) issues.push('inside');
    const q = project(cam, at, aspect);
    if (q.z < 0.05 || abs(q.x) > 0.85 || abs(q.y) > 0.85) issues.push('framing');
    if (states.some((o) => !list.includes(o) && hitsBody(cam.pos, at, o, 1.1)) || (c.part === 'hand' && boxes.some((b) => hitsBox(cam.pos, at, b)))) issues.push('occluded');
    // los ojos y la boca solo existen de frente
    if (c.part === 'eyes' || c.part === 'mouth') { const s = list[0], fwd = unit(sub(s.j.eyes, s.j.head)), to = unit(sub(cam.pos, s.j.eyes)); if (fwd[0] * to[0] + fwd[2] * to[2] < 0.12) issues.push('occluded'); }
    return issues;
  }
  if (pov) return issues;
  // sobre el hombro: el hombro del otro tiene que verse en primer término, a un lado y sin tapar
  if (c.move === 'overShoulder' && ctx.partner) {
    const other = states.find((s) => s.actor.key === ctx.partner);
    if (other) {
      const near = ['shoulderL', 'shoulderR', 'neck', 'head'].map((k) => project(cam, other.j[k], aspect)).filter((q) => q.z > 0.12);
      if (!near.some((q) => abs(q.x) > 0.3 && abs(q.x) < 1.08 && q.y < 0.7 && q.y > -1.05)) issues.push('shoulder');
    }
  }
  for (const s of states) if (hypot(cam.pos[0] - s.j.chest[0], cam.pos[2] - s.j.chest[2]) < 0.4 && abs(cam.pos[1] - s.j.chest[1]) < 0.7) { issues.push('inside'); break; }
  let seen = 0, framed = 0, hidden = 0;
  for (const s of list) {
    const H = project(cam, s.j.head, aspect), T = project(cam, s.j.headTop, aspect);
    if (H.z > 0.1 && abs(H.x) < 0.9 && H.y < 0.92 && H.y > -0.8) framed++;
    if (c.size !== 'extreme' && T.y > 0.985) issues.push('headroom');
    const targets = c.size === 'full' || c.size === 'wide' ? [s.j.head, s.j.chest, s.j.hips] : [s.j.head, s.j.chest];
    for (const p of targets) {
      seen++;
      const blockedBody = states.some((o) => o !== s && !(list.length > 1 && list.includes(o)) && !(c.move === 'overShoulder' && o.actor.key === ctx.partner && p !== s.j.head) && hitsBody(cam.pos, p, o, 1));
      if (blockedBody || boxes.some((b) => hitsBox(cam.pos, p, b))) hidden++;
    }
  }
  if (framed < Math.ceil(list.length * (list.length > 1 ? 0.8 : 1))) issues.push('framing');
  if (c.angle !== 'top') {
    // en un plano de dos o de grupo, cada uno debe entrar al menos con cabeza y hombros enteros
    const need = list.length > 1 && c.size !== 'full' && c.size !== 'wide' ? ['headTop', 'chin'] : MUST[c.size];
    const cut = list.some((s) => need.some((k) => { const q = project(cam, s.j[k], aspect); return q.z < 0.05 || abs(q.x) > 0.985 || q.y > 0.99 || q.y < -0.99; }));
    if (cut) issues.push('cut');
  }
  if (hidden > seen * (list.length > 1 ? 0.3 : 0.15)) issues.push('occluded');
  // un extra pegado al objetivo se come el cuadro
  if (c.move !== 'overShoulder') {
    const depth = project(cam, list[0].j.head, aspect).z;
    for (const o of states) {
      if (list.includes(o)) continue;
      const q = project(cam, o.j.chest, aspect);
      if (q.z > 0 && q.z < depth * 0.55 && abs(q.x) < 1.15 && abs(q.y) < 1.4) { issues.push('foreground'); break; }
    }
  }
  return [...new Set(issues)];
}

const COST = { shoulder: 45, cut: 65, wall: 60, floor: 60, inside: 80, furniture: 50, framing: 70, occluded: 45, headroom: 25, foreground: 20 };
const OFFSETS = [0, 0.26, -0.26, 0.52, -0.52, 0.85, -0.85, 1.25, -1.25, 1.75, -1.75, 2.4, -2.4, PI];

/** Interlocutor de un plano sobre el hombro: la persona más cercana al protagonista. */
function partnerOf(ctx) {
  const states = ctx.statesAt(0), c = ctx.block.camera;
  const me = states.find((s) => isFocus(s.actor, c.focus)) ?? states[0];
  return states.filter((s) => s !== me && !isFocus(s.actor, c.focus))
    .map((s) => ({ s, d: hypot(s.state.x - me.state.x, s.state.z - me.state.z) }))
    .filter((o) => o.d < 7 && o.d > 0.5).sort((a, b) => a.d - b.d)[0]?.s ?? null;
}

/** Cámara del plan elegido en el instante `t`. */
function shoot(ctx, plan, t, aspect) {
  const { block, stage } = ctx, c = block.camera, p = ease(clamp(t / block.duration, 0, 1));
  const vertical = aspect < 1, baseFov = LENS_FOV[c.lens] ?? PART_FOV[c.part] ?? AUTO_FOV[c.size];
  if (c.part === 'establish') {
    // situación: desde lo alto de una esquina, el lugar entero antes de acercarse a nadie
    const focal = ctx.scene.table ?? { x: 0, z: stage.near - Math.min(9, stage.depth * 0.55) };
    // desde el lado abierto de la sala: con la mesa en un rincón, la cámara se queda cerca de él
    const side = focal.x < -0.5 ? 1 : -1;
    const corner = stage.indoor
      ? ctx.scene.table ? [focal.x + side * min(3.4, stage.halfW * 0.8), min(2.5, stage.height * 0.8), min(stage.near + 1.2, focal.z + 3.9)] : [stage.halfW * 0.78, stage.height * 0.8, min(stage.near + 1.2, focal.z + 6)]
      : [stage.halfW * 0.55, c.level === 'aerial' ? 13 : 4.2, focal.z + 11];
    const target = [focal.x - 0.3, 0.85, focal.z - 0.4], pos = add(target, mul(sub(corner, target), lerp(1, 0.78, p)));
    return { pos, target, fov: vertical ? 66 : 54, roll: 0 };
  }
  let fov = vertical ? min(70, baseFov * 1.22) : baseFov;
  const a = anchors(ctx, t, c.size);

  if (c.move === 'pov') {
    const s = a.subject, other = plan.partner && ctx.statesAt(t).find((x) => x.actor.key === plan.partner);
    const fwd = [sin(s.state.yaw), 0, cos(s.state.yaw)], pos = add(s.j.eyes, mul(fwd, 0.04));
    return { pos, target: other ? other.j.head : add(pos, add(mul(fwd, 4), [0, -0.25, 0])), fov: 58, roll: 0, hide: s.actor.key };
  }
  if (c.move === 'overShoulder' && plan.partner && !c.part && !c.fade) {
    const other = ctx.statesAt(t).find((x) => x.actor.key === plan.partner), head = a.head;
    const line = unit([other.j.head[0] - head[0], 0, other.j.head[2] - head[2]]), right = [line[2], 0, -line[0]];
    const pos = add(other.j.head, add(mul(line, plan.back), add(mul(right, plan.lateral), [0, plan.lift, 0])));
    const depth = hypot(...sub(head, pos)), span = hypot(...sub(a.top, a.low)), rule = FRAME[c.size === 'wide' || c.size === 'full' ? 'medium' : c.size];
    const f2 = clamp(2 * atan(span * (plan.wide ?? 1) / (rule.top - rule.bottom) / depth) * 180 / PI, 18, 62);
    const cam = { pos, target: head, fov: f2, roll: 0 };
    const th = tan(f2 * PI / 360);
    for (let i = 0; i < 5; i++) {
      const fw = unit(sub(cam.target, pos)), r = unit(cross(fw, [0, 1, 0])), u = cross(r, fw), H = project(cam, head, aspect), T = project(cam, a.top, aspect);
      cam.target = add(cam.target, add(mul(r, (H.x - plan.headX) * th * aspect * H.z), mul(u, (T.y - rule.top) * th * T.z)));
    }
    return cam;
  }

  let azimuth = plan.azimuth, elevation = ELEVATION[c.angle], zoom = plan.zoom;
  const tracking = ['follow', 'lead', 'trackSide', 'handheld'].includes(c.move);
  if (c.move === 'orbit') azimuth += lerp(-0.32, 0.32, p);
  if (c.move === 'crane') elevation = lerp(-0.08, 0.5, p);
  if (c.move === 'dollyIn') zoom *= lerp(1.28, 1.0, p);
  if (c.move === 'dollyOut') zoom *= lerp(1.0, 1.38, p);

  const level = c.angle === 'eye' && c.move !== 'crane' ? c.level ?? 'eye' : null;
  if (c.move === 'zoomIn') fov *= lerp(1.14, 0.94, p);          // zoom: cambia la focal, no el sitio
  let cam = frame(a, c.size, azimuth, elevation, c.move === 'zoomIn' ? fov / lerp(1.14, 0.94, p) : fov, aspect, plan.headX, zoom, level);
  if (c.move === 'zoomIn') cam = { ...cam, fov };
  if (!tracking && !['orbit', 'dollyIn', 'dollyOut', 'crane', 'zoomIn'].includes(c.move)) {
    // cámara plantada: no se desplaza, solo gira para seguir al actor
    const base = frame(anchors(ctx, plan.anchorTime, c.size), c.size, azimuth, elevation, fov, aspect, plan.headX, zoom, level);
    const aim = frame(a, c.size, azimuth, elevation, fov, aspect, plan.headX, zoom, level);
    const swing = c.move === 'pan' ? lerp(-0.9, 0.9, p) : 0;
    cam = { pos: base.pos, target: add(aim.target, mul(unit(cross(sub(aim.target, base.pos), [0, 1, 0])), swing)), fov };
    // si el actor se acerca o se aleja, el objetivo compensa para mantener el tamaño
    const was = hypot(...sub(base.target, base.pos)), now = hypot(...sub(aim.target, base.pos)), ref = hypot(...sub(aim.target, aim.pos));
    const k = clamp(ref / max(0.3, now), 0.45, 1.8);
    cam.fov = clamp(2 * atan(tan(fov * PI / 360) * k) * 180 / PI, 14, 75);
    if (!(was > 0)) cam.fov = fov;
  }
  // en interiores, si la pared obliga a acercarse, se abre el objetivo y se conserva el encuadre
  if (stage.indoor) {
    const wanted = hypot(...sub(cam.pos, cam.target)), q = [...cam.pos];
    let k = 1;
    const limit = (axis, lo, hi) => { const d = cam.pos[axis] - cam.target[axis]; if (cam.pos[axis] > hi && d > 0) k = min(k, (hi - cam.target[axis]) / d); if (cam.pos[axis] < lo && d < 0) k = min(k, (lo - cam.target[axis]) / d); };
    limit(0, -stage.halfW + 0.12, stage.halfW - 0.12); limit(2, stage.far + 0.15, stage.near + 1.85); limit(1, 0.2, stage.height - 0.12);
    if (k < 0.999) {
      k = max(k, 0.12);
      for (let i = 0; i < 3; i++) q[i] = cam.target[i] + (cam.pos[i] - cam.target[i]) * k;
      cam = { ...cam, pos: q, fov: clamp(2 * atan(tan(cam.fov * PI / 360) * wanted / max(0.2, wanted * k)) * 180 / PI, cam.fov, 78) };
    }
  } else cam.pos = [cam.pos[0], max(0.16, cam.pos[1]), cam.pos[2]];

  if (c.move === 'handheld') {
    cam.pos = add(cam.pos, [sin(t * 7.3) * 0.012 + sin(t * 3.1) * 0.016, sin(t * 8.9) * 0.01, 0]);
    cam.target = add(cam.target, [sin(t * 5.7) * 0.012, sin(t * 6.4) * 0.012, 0]);
  }
  cam.roll = (c.move === 'handheld' ? sin(t * 4.2) * 0.008 : 0) + (c.dutch ?? 0);
  return cam;
}

/** Busca el emplazamiento más limpio. */
function solve(ctx, aspect, axisSide) {
  const { block } = ctx, c = block.camera, T = block.duration;
  const first = ctx.statesAt(0), mine = first.filter((s) => isFocus(s.actor, c.focus)), me = mine[0] ?? first[0];
  const group = mine.length > 1, couple = mine.length === 2 && String(c.focus).includes('|');
  const partner = partnerOf(ctx);
  ctx.partner = partner?.actor.key;
  const score = (plan, penalty) => {
    let cost = penalty; const found = new Set();
    for (const k of SAMPLES) {
      const cam = shoot(ctx, plan, T * k, aspect);
      for (const i of inspect(ctx, cam, T * k, aspect)) { cost += COST[i]; found.add(i); }
      const base = LENS_FOV[c.lens] ?? AUTO_FOV[c.size];
      if (c.move !== 'overShoulder' && c.move !== 'pov') cost += max(0, cam.fov - base * (aspect < 1 ? 1.22 : 1) - 8) * 0.5;   // evitar angulares forzados
    }
    return { plan, cost, issues: [...found] };
  };
  let best = null;
  const consider = (plan, penalty) => { const s = score(plan, penalty); if (!best || s.cost < best.cost) best = s; return s.cost; };

  if (c.move === 'pov') return score({ partner: partner?.actor.key }, 0);
  if (c.move === 'overShoulder' && partner) {
    // eje de 180°: la cámara se queda siempre del mismo lado de la línea entre los dos
    const dx = partner.state.x - me.state.x, dz = partner.state.z - me.state.z;
    const keep = (axisSide.x ?? (me.state.x > 0 ? -1 : 1));
    // sentados a lo ancho: la cámara se queda en el lado cercano (+z)
    const side = ctx.scene.table ? -Math.sign(dx || 1) : Math.sign(keep * (abs(dz) > 0.2 ? Math.sign(dz) : 1)) || 1;
    for (const [flip, extra] of [[1, 0], [-1, 40]]) for (const wide of [1, 1.3, 1.6]) for (const back of [0.75, 1.05, 1.5, 0.55]) for (const lateral of [0.3, 0.42, 0.62]) for (const lift of [0.12, 0.28, 0]) {
      const s = side * flip;
      if (consider({ partner: partner.actor.key, wide, back, lateral: lateral * s, lift: lift + (c.angle === 'high' ? 0.5 : c.angle === 'low' ? -0.45 : 0), headX: s > 0 ? -0.2 : 0.2 }, extra + (wide - 1) * 6 + abs(back - 0.75) * 3 + abs(lateral - 0.42) * 3 + abs(lift - 0.12) * 2) < 1) return best;
    }
    if (best.cost < 40) return best;
    ctx.block = { ...block, camera: { ...c, move: 'static', side: 'frontLeft' } };             // sin hombro limpio: plano simple
    const alt = solve(ctx, aspect, axisSide);
    ctx.block = block;
    return { ...alt, as: 'static' };
  }

  // si el actor se desplaza, la referencia de lado es hacia dónde va
  const dx = me.actor.to[0] - me.actor.from[0], dz = me.actor.to[1] - me.actor.from[1];
  const heading = group ? 0 : hypot(dx, dz) > 0.4 ? atan2(dx, dz) : me.actor.actions.includes('turn') ? me.actor.yaw : me.state.yaw;
  let side = SIDE_ANGLE[c.side] ?? 0;
  if (c.move === 'follow' && cos(side) > 0) side = PI;
  if (c.move === 'lead' && cos(side) < 0) side = 0;
  if (c.move === 'trackSide' && abs(sin(side)) < 0.8) side = PI / 2;
  if (group) side = me.state.x <= 0 ? 0.42 : -0.42;
  let wanted = heading + side;
  if (c.part === 'object') wanted = me.state.x > 0 ? -0.35 : 0.35;     // el objeto se mira desde la sala, no desde quien está sentado
  if (couple) {                                          // dos personas: la cámara se pone de perfil a la línea que las une
    const dx = mine[1].state.x - mine[0].state.x, dz = mine[1].state.z - mine[0].state.z;
    wanted = atan2(-dz, dx); if (cos(wanted) < 0) wanted += PI;
  }
  // aire hacia donde mira o avanza
  const lead = (az) => { const rightX = [cos(az), -sin(az)]; const facing = sin(heading) * rightX[0] + cos(heading) * rightX[1]; return group || c.size === 'wide' ? 0 : abs(facing) > 0.35 ? -Math.sign(facing) * 0.22 : 0; };
  const times = [0, T / 2];
  for (const off of OFFSETS) {
    for (const [zoom, zc] of [[1, 0], [0.8, 5], [1.25, 6]]) {
      for (const anchorTime of ['static', 'pan'].includes(c.move) ? times : [0]) {
        const azimuth = wanted + off, cost = consider({ azimuth, zoom, anchorTime, headX: c.part ? 0 : lead(azimuth), partner: partner?.actor.key }, abs(off) * 9 + zc + (anchorTime ? 1 : 0));
        if (cost < 1) return best;
      }
    }
    if (best.cost < abs(off) * 9 + 3) break;
  }
  return best;
}

/** Alternativas, de más cercana a la intención a la más segura, cuando un plano no queda limpio. */
function* rescues(camera) {
  const order = ['extreme', 'close', 'mediumClose', 'medium', 'mediumLong', 'full', 'wide'], at = order.indexOf(camera.size);
  const sizes = camera.part ? [] : [camera.size, ...order.slice(at + 1), ...order.slice(0, at).reverse()];
  const base = { ...camera, part: undefined, point: undefined };
  // un inserto se prueba primero desde otros lados; si no hay manera, primer plano
  if (camera.part && camera.part !== 'establish') for (const side of ['front', 'frontLeft', 'frontRight']) for (const angle of ['eye', 'high', 'low']) yield { ...camera, side, angle, move: 'static' };
  if (camera.part) for (const side of ['frontLeft', 'frontRight', 'front']) yield { ...base, size: 'close', move: 'static', angle: 'eye', side };
  for (const size of sizes) for (const [move, angle] of [['static', camera.angle === 'top' ? 'high' : camera.angle], ['static', 'eye'], ['static', 'high']])
    for (const side of [camera.side, 'frontLeft', 'frontRight', 'backLeft']) yield { ...base, size, move, angle, side };
}

const headOf = (ctx, key, t) => { const s = ctx.statesAt(t); return (s.find((x) => x.actor.key === key) ?? s[0]).j.head; };
/** Cámara a mano: un encuadre, o dos (inicio y final); si sigue a alguien, se desplaza con su cabeza. */
function manualCamera(ctx, m) {
  return (t) => {
    const T = ctx.block.duration, p = m.b ? ease(clamp(t / T, 0, 1)) : 0, to = m.b ?? m.a;
    const mixed = (k) => m.a[k].map((v, i) => lerp(v, to[k][i], p));
    const move = m.follow ? sub(headOf(ctx, m.follow, clamp(t, 0, T)), headOf(ctx, m.follow, 0)) : [0, 0, 0];
    return { pos: add(mixed('pos'), move), target: add(mixed('target'), move), fov: lerp(m.a.fov, to.fov, p), roll: lerp(m.a.roll ?? 0, to.roll ?? 0, p) };
  };
}

/**
 * Dirección de fotografía de un bloque: resuelve una vez y devuelve `at(t)`.
 * `report.issues` vacío significa que el plano pasa las comprobaciones.
 */
export function director(block, scene, aspect = 16 / 9, axisSide = {}) {
  // un encuadre hecho a mano manda: no se corrige ni se sustituye
  if (block.camera.manual) {
    const ctx = context(block, scene), at = manualCamera(ctx, block.camera.manual);
    return { at, report: { issues: [], manual: true, move: block.camera.move, size: block.camera.size, angle: block.camera.angle, changed: false, camera: block.camera }, ctx };
  }
  const attempt = (camera) => {
    const ctx = context(camera === block.camera ? block : { ...block, camera }, scene);
    const best = solve(ctx, aspect, axisSide);
    const used = best.as ? { ...ctx, block: { ...ctx.block, camera: { ...ctx.block.camera, move: best.as, side: 'frontLeft' } } } : ctx;
    // verificación densa: nueve instantes, no solo los cinco de la búsqueda
    const issues = new Set(best.issues);
    for (let k = 0; k <= 8 && !issues.size; k++) { const t = block.duration * k / 8; for (const i of inspect(used, shoot(used, best.plan, t, aspect), t, aspect)) issues.add(i); }
    return { used, plan: best.plan, issues: [...issues], cost: [...issues].reduce((s, i) => s + COST[i], 0) };
  };
  // si el plano pedido no sale limpio, el sistema cambia de plano por su cuenta
  let chosen = attempt(block.camera), tries = 0;
  if (chosen.issues.length) for (const alt of rescues(block.camera)) {
    const next = attempt(alt);
    if (next.cost < chosen.cost) chosen = next;
    if (!chosen.issues.length || ++tries > 50) break;
  }
  const { used, plan } = chosen, c = used.block.camera;
  return {
    at: (t) => shoot(used, plan, clamp(t, 0, block.duration), aspect),
    report: { issues: chosen.issues, move: c.move, size: c.size, angle: c.angle, changed: c.size !== block.camera.size, camera: c },
    ctx: used,
  };
}

export const ISSUE_ES = { shoulder: 'falta el hombro en primer término', cut: 'una parte del cuerpo queda cortada', wall: 'la cámara toca una pared', floor: 'la cámara toca el suelo', furniture: 'la cámara choca con un mueble', inside: 'la cámara está dentro de un personaje', framing: 'el protagonista se sale del cuadro', occluded: 'algo tapa al protagonista', headroom: 'cabeza cortada', foreground: 'un extra invade el primer término' };
