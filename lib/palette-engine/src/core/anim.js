/**
 * anim.js — movimiento procedural: dado un actor y un instante, su posición y su pose. La emoción
 * cambia el lenguaje corporal. Función pura: la misma entrada da el mismo fotograma.
 */
import { BONE, groundOffset } from './skeleton.js';
import { applyHands } from './physics.js';
import { along, lengthOf } from './path.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const angle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const { sin, cos, abs, max, PI } = Math;

/** Ángulos en radianes. X negativo en cadera/hombro = hacia delante. */
export const REST = { y: 0, pitch: 0, roll: 0, spine: 0, twist: 0, head: 0, headYaw: 0,
  shL: 0, shR: 0, shLz: 0.1, shRz: -0.1, shLy: 0, shRy: 0, elL: -0.15, elR: -0.15, hipL: 0, hipR: 0, hipLz: 0, hipRz: 0, knL: 0, knR: 0 };

const CROUCH = { spine: 0.5, head: -0.3, hipL: -1.9, hipR: -1.5, knL: 2.3, knR: 2.4, shL: -0.75, shR: -0.35, elL: -0.7, elR: -0.8 };
const SIT = { y: -0.43, hipL: -1.55, hipR: -1.55, knL: 1.55, knR: 1.55, shL: -0.35, shR: -0.35, elL: -0.7, elR: -0.7 };
const LIE = { pitch: -1.52, shL: 0.1, shR: -0.1, shLz: 0.35, shRz: -0.35, knL: 0.15, hipL: -0.08 };
const HELD = { sit: SIT, lie: LIE, crouch: CROUCH };

const POSES = {
  idle: (t, p, s) => ({ spine: sin(t * 1.6 + s) * 0.012, headYaw: sin(t * 0.5 + s * 3) * 0.08, shL: sin(t * 1.2 + s) * 0.025, shR: -sin(t * 1.2 + s) * 0.025 }),
  walk: (t, p, s) => gait(t * 6.0 + s, 0.46, 0.65, 0.36, 0.05),
  run:  (t, p, s) => gait(t * 9.5 + s, 0.85, 1.45, 0.9, 0.24, -1.35),
  crouch: (t, p) => blend(REST, CROUCH, ease(clamp(p * 1.8))),
  rise:   (t, p) => blend(CROUCH, REST, ease(clamp(p * 1.4))),
  sit:    (t, p) => blend(REST, SIT, ease(clamp(p * 1.8))),
  lie:    () => LIE,
  fall:   (t, p) => blend({ shL: -1.6, shR: -1.4, spine: -0.3 }, LIE, ease(clamp(p * 1.5))),
  jump:   (t, p) => {
    const air = clamp((p - 0.25) / 0.5), up = sin(air * PI);
    const squat = p < 0.25 ? sin(p / 0.25 * PI / 2) : p > 0.75 ? sin((1 - p) / 0.25 * PI / 2) : 0;
    return { air: up * 0.55, hipL: -squat * 0.8 - up * 0.8, hipR: -squat * 0.8 - up * 0.2, knL: squat * 1.4 + up * 1.3, knR: squat * 1.4 + up * 0.6, shL: -up * 2.1 + squat * 0.6, shR: -up * 1.5 + squat * 0.6, spine: squat * 0.35 };
  },
  fight: (t) => { const a = max(0, sin(t * 9)), b = max(0, -sin(t * 9)); return { twist: sin(t * 9) * 0.3, spine: 0.15, shL: -0.8 - a * 0.8, elL: -1.9 + a * 1.8, shR: -0.8 - b * 0.8, elR: -1.9 + b * 1.8, hipL: -0.35, knL: 0.4, hipR: 0.2, knR: 0.25 }; },
  wave:  (t, p) => ({ shRz: -2.45 * ease(clamp(p * 3)), elR: -0.6 + sin(t * 9) * 0.45, headYaw: 0.08 }),
  point: (t, p) => ({ shR: -1.5 * ease(clamp(p * 2.5)), elR: -0.03, head: -0.04 }),
  reach: (t, p) => { const k = sin(clamp(p * 1.2) * PI * 0.75); return { shR: -1.2 * k, elR: -0.3, spine: 0.18 * k, head: 0.12 * k }; },
  dance: (t) => ({ twist: sin(t * 2.5) * 0.45, roll: sin(t * 5) * 0.06, shL: -1.2 + sin(t * 5) * 0.85, shR: -1.2 - sin(t * 5) * 0.85, shLz: 0.45, shRz: -0.45, elL: -1, elR: -1, hipL: -max(0, sin(t * 5)) * 0.45, knL: max(0, sin(t * 5)) * 0.75, hipR: -max(0, -sin(t * 5)) * 0.45, knR: max(0, -sin(t * 5)) * 0.75 }),
  cry:   (t, p) => { const k = ease(clamp(p * 2)); return { head: 0.2 * k, spine: 0.14 * k + sin(t * 8) * 0.02, shL: -0.85 * k, shR: -0.85 * k, elL: -2.2 * k, elR: -2.2 * k, shLz: -0.16 * k, shRz: 0.16 * k }; },
  turn:  (t, p) => gait(t * 5, 0.16 * sin(p * PI), 0.22, 0.1, 0),
  look:  (t, p) => ({ headYaw: sin(clamp(p) * PI * 1.5) * 0.4, head: -0.05, twist: sin(clamp(p) * PI * 1.5) * 0.1 }),
  drink: (t, p) => { const k = sin(clamp(p) * PI); return { shR: -0.45 - 0.55 * k, elR: -1.15 - 0.95 * k, shRz: -0.05, head: -0.16 * max(0, k - 0.5) }; },
  aim:   (t, p) => { const k = ease(clamp(p * 2.5)); return { shR: -1.46 * k, elR: -0.1, shRz: -0.02, spine: 0.03, headYaw: -0.05, head: 0.02 }; },
  clutch: (t, p) => { const k = ease(clamp(p * 2)); return { shL: -0.42 * k, elL: -1.65 * k, shLz: -0.3 * k, spine: 0.24 * k + sin(t * 6) * 0.012, head: 0.18 * k }; },
  lookhand: (t, p) => { const k = ease(clamp(p * 1.8)); return { shL: -0.75 * k, elL: -1.55 * k, shLz: -0.1, head: 0.34 * k, headYaw: 0.16 * k }; },
  shake: (t, p) => ({ headYaw: sin(t * 7) * 0.32 * sin(clamp(p) * PI), head: 0.04 }),
  lookaway: (t, p) => { const k = ease(clamp(p * 2)); return { headYaw: 0.52 * k, head: 0.22 * k, twist: 0.1 * k }; },
  chin:  (t, p) => ({ head: -0.2 * ease(clamp(p * 2)), spine: -0.05 }),
  finish: (t, p) => ({ head: -0.24 * sin(clamp((p - 0.25) / 0.55) * PI) }),
  setdown: (t, p) => ({ head: 0.2 * sin(clamp(p * 1.4) * PI) }),
  swirl: (t, p) => { const k = ease(clamp(p * 2.5)); return { head: 0.36 * k, headYaw: -0.22 * k, spine: 0.05 * k }; },
  refill: (t, p) => { const k = ease(clamp(p * 2.5)); return { head: 0.34 * k, headYaw: -0.2 * k }; },
  smile: () => ({ head: -0.03 }),
  stare: (t, p) => ({ spine: 0.07 * ease(clamp(p)), head: -0.07 * ease(clamp(p)) }),
  cock: () => ({ head: 0.16 }),
  take: (t, p) => ({ head: 0.22 * sin(clamp(p) * PI), spine: 0.14 * sin(clamp(p * 1.1) * PI) }),
  read: (t, p) => { const k = ease(clamp(p * 2)); return { head: 0.28 * k }; },
  phone: (t) => ({ head: 0.04, headYaw: -0.08 + sin(t * 1.4) * 0.05, roll: 0 }),
  lookdown: (t, p) => { const k = ease(clamp(p * 1.1)); return { head: 0.5 * k, spine: 0.08 * k }; },
  talk:  (t, p, s) => ({ head: sin(t * 7 + s) * 0.04, headYaw: sin(t * 2.1) * 0.08, shR: -0.32 + sin(t * 3.2) * 0.2, elR: -1.05 + sin(t * 4.1) * 0.3, shL: -0.1 + sin(t * 2.3) * 0.07, elL: -0.45 }),
};

/** Cómo carga el cuerpo cada emoción (se suma a la acción, escalado por la intensidad). */
const BODY = {
  fear: (t) => ({ spine: -0.08, head: 0.08, shLz: 0.04, shL: -0.25, shR: -0.25, elL: -0.9, elR: -0.9, twist: sin(t * 17) * 0.012 }),
  surprise: () => ({ spine: -0.14, head: -0.08, shL: -0.3, shR: -0.3, shLz: 0.25, shRz: -0.25, elL: -0.7, elR: -0.7 }),
  sadness: () => ({ spine: 0.16, head: 0.36 }), despair: () => ({ spine: 0.26, head: 0.45 }),
  shame: () => ({ spine: 0.14, head: 0.34, headYaw: 0.2 }), guilt: () => ({ spine: 0.1, head: 0.3 }),
  anger: () => ({ spine: 0.1, head: 0.05, shLz: 0.2, shRz: -0.2, elL: -0.55, elR: -0.55 }),
  joy: (t) => ({ spine: -0.05, head: -0.1, shLz: 0.1 + sin(t * 3) * 0.03, shRz: -0.1 }),
  pride: () => ({ spine: -0.09, head: -0.14, shLz: 0.12, shRz: -0.12 }),
  love: () => ({ head: 0.08, roll: 0.02 }), nostalgia: () => ({ head: 0.14 }),
};

function gait(ph, stride, knee, arm, lean, elbow = -0.3) {
  const s = sin(ph);
  return { spine: lean, hipL: -s * stride, hipR: s * stride, knL: max(0, cos(ph)) * knee + 0.06, knR: max(0, -cos(ph)) * knee + 0.06, shL: s * arm, shR: -s * arm, elL: elbow, elR: elbow, twist: s * 0.06 };
}
function blend(a, b, t) {
  const out = {};
  for (const k in REST) out[k] = lerp(a[k] ?? REST[k], b[k] ?? REST[k], t);
  if (a.air || b.air) out.air = lerp(a.air ?? 0, b.air ?? 0, t);
  return out;
}
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 628, 7) / 100;
const MOVING = new Set(['walk', 'run']);
const UPPER = new Set(['look', 'talk', 'reach', 'cry', 'idle', 'point', 'wave', 'drink', 'aim', 'clutch', 'lookhand', 'shake', 'lookaway', 'chin', 'finish', 'setdown', 'swirl', 'refill', 'smile', 'stare', 'cock', 'lookdown', 'take', 'read', 'phone']);

/** Estado de un actor en el instante `t` (segundos dentro del bloque). */
export function actorAt(actor, duration, t) {
  const n = actor.actions.length, slot = duration / n;
  const i = Math.max(0, Math.min(n - 1, Math.floor(t / slot)));
  const seed = hash(actor.key);
  // ── el desplazamiento manda sobre los pasos: se avanza solo mientras se camina ──
  const moves = actor.actions.map((x) => MOVING.has(x));
  const movingTotal = moves.filter(Boolean).length * slot;
  let travelled = 0;
  for (let j = 0; j < n; j++) if (moves[j]) travelled += clamp(t - j * slot, 0, slot);
  // quien se levanta de la mesa primero se pone en pie y después se aparta
  const leaving = !movingTotal && actor.actions.includes('rise') && actor.path;
  const k = movingTotal ? travelled / movingTotal : leaving ? ease(clamp((t - 1.05) / 1.1)) : actor.actions.includes('rise') ? ease(clamp((t - 0.45) / Math.max(0.5, Math.min(1.6, duration * 0.7)))) : ease(clamp(t / duration));
  const path = actor.path ?? [actor.from, actor.to], length = lengthOf(path), distance = length * k;
  const poseOf = (j, local) => {
    const id = actor.actions[j], make = POSES[id] ?? POSES.idle;
    let base = actor.startPose;
    // la fase del paso sale de la distancia recorrida: los pies no patinan
    if (MOVING.has(id)) { const pace = id === 'run' ? 3.33 : 1.24; local = distance / pace; if (length < 0.05) return { ...REST }; }
    for (let k = 0; k < j; k++) { const a = actor.actions[k]; base = ['sit', 'crouch', 'lie'].includes(a) ? a : a === 'fall' ? 'lie' : UPPER.has(a) ? base : 'idle'; }
    // levantarse de una silla parte de estar sentado, y termina erguido antes de apartarse
    if (id === 'rise' && base === 'sit') return { ...REST, ...blend(SIT, REST, ease(clamp(local / Math.min(slot, 1.05)))) };
    // hablar o mirar sin levantarse: se conserva la postura de base
    if (UPPER.has(id) && HELD[base]) {
      const upper = id === 'idle' ? {} : make(local + 0.001, clamp(local / slot), seed);
      return { ...REST, ...HELD[base], ...upper };
    }
    if (HELD[id] && base === id) return { ...REST, ...HELD[id] };
    return { ...REST, ...make(local + 0.001, clamp(local / slot), seed) };
  };
  let pose = poseOf(i, t - i * slot);
  const mix = clamp((t - i * slot) / 0.35);
  if (i > 0 && mix < 1) pose = blend(poseOf(i - 1, slot), pose, ease(mix));

  const mood = actor.emotion, body = mood && BODY[mood.name];
  if (body && pose.pitch > -0.5) for (const [k, v] of Object.entries(body(t))) {
    const busy = (k.startsWith('sh') || k.startsWith('el')) && actor.actions[i] !== 'idle' && actor.actions[i] !== 'talk';
    if (!busy) pose[k] += v * mood.intensity;
  }

  // la cara no se pierde: la cabeza nunca baja tanto que solo se vea la coronilla
  pose.head = Math.min(pose.head, Math.max(-0.35, 0.42 - pose.spine));

  // los pies mandan: se apoya el cuerpo y, si salta, se le suma el vuelo
  let seated = actor.startPose === 'sit';
  for (let k = 0; k <= i; k++) seated = actor.actions[k] === 'sit' || (seated && UPPER.has(actor.actions[k]));
  if (!seated) pose.y += groundOffset(pose, pose.pitch < -0.75);
  pose.y += pose.air ?? 0;
  // quien es más bajo (o más alto) se sienta en la misma silla
  const size = actor.size ?? 1;
  if (seated && size !== 1) pose.y = (BONE.hip + pose.y) / size - BONE.hip;

  const turnK = actor.actions.includes('turn') ? ease(clamp((t - actor.actions.indexOf('turn') * slot) / (slot * 0.8))) : ease(clamp(t / 0.6));
  const where = along(path, distance);
  // quien deja la mesa no gira las piernas hasta haber salido del hueco
  const stuck = !!actor.table && !!actor.path && actor.actions.includes('rise') && distance < 0.8;
  const facing = stuck ? actor.yawFrom : angle(actor.yawFrom, actor.yaw, actor.table && actor.path && actor.actions.includes('rise') ? clamp((distance - 0.8) / 0.25 + (k >= 1 ? 1 : 0)) : turnK);
  // mientras avanza mira hacia donde pisa; al llegar se orienta como pide la escena
  const walking = !stuck && length > 0.2 && k > 0 && k < 1 && !leaving ? clamp(Math.min(distance / 0.35, (length - distance) / 0.45)) : 0;
  const state = { size, narrow: actor.narrow ?? 1, build: actor.build, x: where.x, z: where.z, yaw: walking ? angle(facing, where.heading, walking) : facing, pose };
  // las manos: apoyadas, cogiendo o apartadas de lo sólido
  return applyHands(actor, state, { id: actor.actions[i], previous: i > 0 ? actor.actions[i - 1] : null, local: t - i * slot, slot, t });
}
