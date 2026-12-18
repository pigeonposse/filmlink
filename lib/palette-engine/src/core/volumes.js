/**
 * volumes.js — todo ocupa sitio. Los cuerpos son cápsulas con los grosores medidos sobre la malla de
 * Anny vestida; muebles y decorado son cajas orientadas. Con esto se resuelven los brazos, se trazan
 * las rutas y se miden (en metros) las interpenetraciones.
 */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp3 = (a, b, k) => add(a, mul(sub(b, a), k));

/** Grosores (m) de cada parte, con la ropa. */
export const RADIUS = { torso: 0.132, side: 0.09, hips: 0.105, head: 0.098, uarm: 0.052, farm: 0.042, hand: 0.032, thigh: 0.086, shin: 0.056, foot: 0.045 };
const BULK = { thin: 0.9, normal: 1, strong: 1.06, heavy: 1.16 };

/** Cápsulas de un cuerpo a partir de sus articulaciones. */
export function capsules(j, size = 1, build = 'normal') {
  const k = size * (BULK[build] ?? 1), c = (name, a, b, r) => ({ name, a, b, r: r * k });
  return [
    c('torso', j.hips, j.chestFront, RADIUS.torso), c('torso', j.chestFront, j.breast, RADIUS.torso), c('torso', j.ribL, j.ribR, RADIUS.side),
    c('hips', j.hipL, j.hipR, RADIUS.hips), c('head', j.skull, j.face, RADIUS.head),
    ...['L', 'R'].flatMap((s) => [
      c(`uarm${s}`, j[`shoulder${s}`], j[`elbow${s}`], RADIUS.uarm), c(`farm${s}`, j[`elbow${s}`], j[`hand${s}`], RADIUS.farm),
      c(`hand${s}`, j[`hand${s}`], lerp3(j[`elbow${s}`], j[`hand${s}`], 1.5), RADIUS.hand),
      c(`thigh${s}`, j[`hip${s}`], j[`knee${s}`], RADIUS.thigh), c(`shin${s}`, j[`knee${s}`], j[`foot${s}`], RADIUS.shin), c(`foot${s}`, j[`foot${s}`], j[`toe${s}`], RADIUS.foot),
    ]),
  ];
}

/** Pieza del decorado → caja orientada [x, y, z, medio ancho, medio alto, medio fondo, giro]. */
export const boxOf = (p) => {
  const round = p.shape === 'cylinder' || p.shape === 'cone' ? 0.45 : p.shape === 'sphere' ? 0.4 : 0.5;
  return { x: p.x, y: p.y, z: p.z, hx: p.w * round, hy: p.h / 2, hz: p.d * round, yaw: p.ry ?? 0 };
};
/** Las piezas con las que se puede chocar (ni suelo, ni paredes, ni adornos diminutos). */
export const isSolid = (p) => p.shape !== 'volume' && !p.floor && !p.noShadow && p.h > 0.009 && p.y + p.h / 2 > 0.04 && Math.max(p.w, p.d) > 0.025;

/** Distancia con signo de un punto a una caja (negativa dentro) y hacia dónde se sale antes. */
export function boxDistance(q, b) {
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), dx = q[0] - b.x, dz = q[2] - b.z;
  const l = [dx * c - dz * s, q[1] - b.y, dx * s + dz * c], h = [b.hx, b.hy, b.hz];
  const out = l.map((v, i) => Math.max(Math.abs(v) - h[i], 0)), far = Math.hypot(...out);
  let d, n;
  if (far > 0) { d = far; n = l.map((v, i) => out[i] * Math.sign(v) / far); }
  else {
    const depth = l.map((v, i) => h[i] - Math.abs(v));
    // de un tablero se sale por arriba, salvo que ya se esté claramente debajo
    let axis = depth.indexOf(Math.min(...depth));
    if (b.hy < 0.05 && l[1] > -0.012) { axis = 1; d = -(h[1] - l[1]); n = [0, 1, 0]; }
    else { d = -depth[axis]; n = [0, 0, 0]; n[axis] = Math.sign(l[axis]) || 1; }
  }
  return { d, n: [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c] };
}

/** Cuánto se mete una cápsula en una caja (m, ≤0 si no la toca). */
export function intoBox(cap, b) {
  const len = Math.hypot(...sub(cap.b, cap.a)), n = Math.max(2, Math.ceil(len / 0.03));
  if (Math.hypot(cap.a[0] - b.x, cap.a[1] - b.y, cap.a[2] - b.z) > len + cap.r + Math.hypot(b.hx, b.hy, b.hz) + 0.01) return -1;
  let worst = -1;
  for (let i = 0; i <= n; i++) worst = Math.max(worst, cap.r - boxDistance(lerp3(cap.a, cap.b, i / n), b).d);
  return worst;
}
export function closest(q, cap) {
  const ab = sub(cap.b, cap.a), t = clamp(dot(sub(q, cap.a), ab) / (dot(ab, ab) || 1), 0, 1);
  return add(cap.a, mul(ab, t));
}
/** Cuánto se meten dos cápsulas entre sí. */
export function intoCapsule(p, q) {
  const n = Math.max(2, Math.ceil(Math.hypot(...sub(p.b, p.a)) / 0.035));
  let worst = -1;
  for (let i = 0; i <= n; i++) { const x = lerp3(p.a, p.b, i / n); worst = Math.max(worst, p.r + q.r - Math.hypot(...sub(x, closest(x, q)))); }
  return worst;
}
/** Saca una esfera de radio r de las cajas y de las cápsulas dadas. */
export function pushOut(point, r, boxes, bodies = []) {
  let q = point;
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    for (const b of boxes) {
      if (Math.hypot(q[0] - b.x, q[1] - b.y, q[2] - b.z) > r + Math.hypot(b.hx, b.hy, b.hz)) continue;
      const { d, n } = boxDistance(q, b);
      if (d < r - 0.002) { q = add(q, mul(n, r - d)); moved = true; }
    }
    for (const cap of bodies) {
      const on = closest(q, cap), away = sub(q, on), d = Math.hypot(...away), need = r + cap.r;
      if (d < need - 0.002) { q = add(on, mul(d > 1e-5 ? mul(away, 1 / d) : [0, 0, 1], need)); moved = true; }
    }
    if (!moved) break;
  }
  return q;
}
