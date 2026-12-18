/**
 * skeleton.js — el esqueleto del maniquí como números puros. La vista 3D, la cámara y el apoyo de
 * los pies usan las mismas medidas, así que lo que se calcula es lo que se ve.
 */
// medidas medidas sobre el cuerpo adulto de Anny, a 1,84 m
export const BONE = { hip: 0.95, spineAt: 0.06, neckAt: 0.565, neckZ: 0, headAt: 0.165, headR: 0.12, chestAt: 0.34, shoulderX: 0.192, shoulderAt: 0.455, upperArm: 0.272, foreArm: 0.268, hipX: 0.11, hipDrop: 0.01, thigh: 0.43, shin: 0.44, footZ: 0.05, sole: 0.07 };

const rx = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a); return [x, y * c - z * s, y * s + z * c]; };
const ry = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c + z * s, y, -x * s + z * c]; };
const rz = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c, z]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
// mismo orden que three.js: 'YXZ' para tronco y cabeza, 'XYZ' para extremidades
const yxz = (v, x, y, z) => ry(rx(rz(v, z), x), y);
const xyz = (v, x, z = 0, y = 0) => rx(ry(rz(v, z), y), x);

/** El tobillo mantiene la planta paralela al suelo mientras el pie puede apoyar. */
export const ankle = (pitch, hip, knee) => Math.abs(pitch) > 0.75 ? 0 : Math.max(-1.0, Math.min(0.9, -(pitch + hip + knee)));

/** Articulaciones en coordenadas del mundo para un actor en (x, z), girado `yaw`, con la pose `p`. */
export function joints({ x, z, yaw, pose: p, size = 1, narrow = 1 }) {
  const world = (v) => add(ry([v[0] * size, v[1] * size, v[2] * size], yaw), [x, 0, z]);
  const root = [0, BONE.hip + p.y, 0];
  const body = (v) => add(root, yxz(v, p.pitch, 0, p.roll));
  const spine = (v) => body(add([0, BONE.spineAt, 0], yxz(v, p.spine, p.twist, 0)));
  const neck = (v) => spine(add([0, BONE.neckAt, BONE.neckZ], yxz(v, p.head, p.headYaw, 0)));
  const leg = (side, hx, hz, knee) => {
    const hip = [side * BONE.hipX, -BONE.hipDrop, 0];
    const kn = (v) => add(hip, xyz(add([0, -BONE.thigh, 0], xyz(v, knee)), hx, hz));
    const a = ankle(p.pitch, hx, knee), foot = (z) => body(kn(add([0, -BONE.shin, 0], rx([0, 0, z], a))));
    return [body(hip), body(kn([0, 0, 0])), foot(BONE.footZ), foot(BONE.footZ + 0.1)];
  };
  const arm = (side, sx, sz, elbow, sy = 0) => {
    const sh = [side * BONE.shoulderX * narrow, BONE.shoulderAt, 0];
    const el = (v) => add(sh, xyz(add([0, -BONE.upperArm, 0], xyz(v, elbow)), sx, sz, sy));
    return [spine(sh), spine(el([0, 0, 0])), spine(el([0, -BONE.foreArm, 0]))];
  };
  const L = leg(1, p.hipL, p.hipLz, p.knL), R = leg(-1, p.hipR, p.hipRz, p.knR);
  const aL = arm(1, p.shL, p.shLz, p.elL, p.shLy), aR = arm(-1, p.shR, p.shRz, p.elR, p.shRy);
  const j = {
    hips: body([0, 0, 0]), chest: spine([0, BONE.chestAt, 0]), neck: spine([0, BONE.neckAt, 0]),
    head: neck([0, BONE.headAt, 0.065]), headTop: neck([0, BONE.headAt + BONE.headR, 0.06]), eyes: neck([0, BONE.headAt - 0.012, 0.135]), mouth: neck([0, BONE.headAt - 0.08, 0.14]), chin: neck([0, BONE.headAt - 0.125, 0.128]),
    shoulderL: aL[0], elbowL: aL[1], handL: aL[2], shoulderR: aR[0], elbowR: aR[1], handR: aR[2],
    kneeL: L[1], footL: L[2], toeL: L[3], kneeR: R[1], footR: R[2], toeR: R[3],
    // puntos para los volúmenes del tronco y la cabeza
    hipL: L[0], hipR: R[0], chestFront: spine([0, BONE.chestAt, 0.035]), breast: spine([0, BONE.chestAt + 0.13, 0.015]), ribL: spine([0.08, BONE.chestAt + 0.07, 0.03]), ribR: spine([-0.08, BONE.chestAt + 0.07, 0.03]),
    skull: neck([0, BONE.headAt + 0.015, 0.045]), face: neck([0, BONE.headAt - 0.05, 0.075]),
  };
  for (const k in j) j[k] = world(j[k]);
  return j;
}

/** Altura que hay que sumar para que el cuerpo apoye en el suelo (ni flota ni se hunde). */
export function groundOffset(pose, lying) {
  const j = joints({ x: 0, z: 0, yaw: 0, pose });
  if (lying) return Math.max(...Object.entries({ hips: 0.14, head: BONE.headR, chest: 0.12, footL: 0.05, footR: 0.05, handL: 0.05, handR: 0.05 }).map(([k, r]) => r - j[k][1]));
  const low = Math.min(j.footL[1] - BONE.sole, j.footR[1] - BONE.sole, j.toeL[1] - BONE.sole, j.toeR[1] - BONE.sole, j.kneeL[1] - 0.06, j.kneeR[1] - 0.06);
  return -low;
}


/** Cambios de base entre el mundo y el tronco de un actor: lo que necesita el brazo para resolverse. */
export function torsoFrame({ x, z, yaw, pose: p, size = 1 }) {
  const root = [0, BONE.hip + p.y, 0], less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unyxz = (v, a, b, c) => rz(rx(ry(v, -b), -a), -c);
  return {
    toWorld: (v) => { const w = add(root, yxz(add([0, BONE.spineAt, 0], yxz(v, p.spine, p.twist, 0)), p.pitch, 0, p.roll)); return add(ry([w[0] * size, w[1] * size, w[2] * size], yaw), [x, 0, z]); },
    toLocal: (w) => { const v = ry(less(w, [x, 0, z]), -yaw).map((c) => c / size); return unyxz(less(unyxz(less(v, root), p.pitch, 0, p.roll), [0, BONE.spineAt, 0]), p.spine, p.twist, 0); },
  };
}
