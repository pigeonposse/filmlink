/**
 * sets.js — levanta el decorado a partir de la ficha del lugar: una lista de piezas en metros. La
 * vista 3D las dibuja y el director y la cámara las usan para no atravesar muebles.
 * Determinista: el mismo texto da siempre el mismo espacio.
 */
import { OBJECTS, PLACES, TRAITS } from './world.js';

const cache = new Map();
// [undefined] = el color propio del tipo de lugar
const INDOOR = { wall: [undefined, '#e9e6dd', '#d8dfe3', '#e6d9c6', '#c9d3c4', '#d9c3b5', '#b9c4d1', '#efe9df'], floor: [undefined, '#b08a68', '#9a9ea4', '#c9b79a', '#8a6a52', '#bfc4c6'] };
const TRAIT = Object.fromEntries(TRAITS.map(([, effect, en]) => [en, effect]));

/** Medidas del escenario. El decorado corre hacia −z. */
export function stageOf(scene) {
  const p = PLACES[scene.location] ?? PLACES.room;
  const k = (key) => (scene.traits ?? []).reduce((v, t) => v * (TRAIT[t]?.[key] ?? 1), 1);
  // dos habitaciones distintas no miden lo mismo
  const own = (salt, spread) => (scene.variant === undefined || p.fixed ? 1 : 1 + (((scene.variant >> salt) % 5) - 2) * spread);
  const halfW = Math.max(p.fixed ? 1.2 : 1.7, p.halfW * k('width') * own(0, 0.09)), depth = Math.max(5, p.depth * k('depth') * own(3, 0.08));
  const near = p.indoor ? 4 : Math.min(10, depth * 0.3);
  return { halfW, near, far: near - depth, depth, indoor: p.indoor, height: p.indoor ? p.height * k('height') * own(5, 0.05) : 0 };
}

export function layout(scene) {
  const key = JSON.stringify([scene.location, scene.time, scene.traits, scene.objects, scene.wallColor, scene.table, scene.mood, scene.variant]);
  if (!cache.has(key)) { if (cache.size > 40) cache.clear(); cache.set(key, build(scene)); }
  return cache.get(key);
}

function build(scene) {
  const place = PLACES[scene.location] ?? PLACES.room, st = stageOf(scene), night = scene.time === 'night';
  // la paleta de cada sitio sale de su cabecera; lo que el guion diga de él manda sobre ella
  const v = scene.variant, palette = v === undefined || place.fixed ? {} : place.indoor
    ? { wall: INDOOR.wall[v % INDOOR.wall.length] ?? place.wall, floor: INDOOR.floor[(v >> 2) % INDOOR.floor.length] ?? place.floor, lower: (v >> 4) % 3 ? null : place.lower }
    : {};
  const look = (scene.traits ?? []).reduce((acc, t) => ({ ...acc, ...TRAIT[t] }), { floor: place.floor, wall: place.wall, lower: place.lower, debris: 0, ...palette });
  if (scene.wallColor) { look.wall = scene.wallColor; look.lower = null; }
  const parts = [], taken = [];
  let seed = [...JSON.stringify([scene.location, scene.objects?.map((o) => o.id), scene.variant])].reduce((h, c) => (h * 33 + c.charCodeAt(0)) >>> 0, 5381);
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const piece = (shape, w, h, d, x, y, z, color, extra = {}) => parts.push({ shape, w, h, d, x, y, z, color, ry: 0, ...extra });
  const box = (w, h, d, x, y, z, color, extra) => piece('box', w, h, d, x, y, z, color, extra);
  const W = st.halfW, H = st.height, mid = (st.near + st.far) / 2, length = st.depth + 4;
  const pane = night ? '#41598c' : '#d6ebfa', trim = '#8b6c53';

  // ── arquitectura ──
  if (st.indoor) {
    box(W * 2 + 0.6, 0.1, length, 0, -0.05, mid, look.floor, { floor: true });
    box(W * 2 + 0.6, 0.1, length, 0, H + 0.05, mid, '#f1efea', { cut: true, noShadow: true });
    for (const s of [-1, 1]) {
      const x = s * (W + 0.12), cut = s > 0, e = { cut, noShadow: true };
      box(0.1, H, length, x + s * 0.03, H / 2, mid, look.wall, e);
      if (look.lower) { box(0.06, 1.0, length, x - s * 0.04, 0.5, mid, look.lower, e); box(0.05, 0.07, length, x - s * 0.07, 1.02, mid, trim, e); }
      const lit = place.windows === 'left' && v !== undefined && !place.fixed ? ((v >> 6) % 2 ? 1 : -1) : -1;
      if (place.windows === 'both' || (place.windows === 'left' && s === lit)) {
        const bay = v === undefined || place.fixed ? 2.2 : [2.2, 2.6, 3.4][(v >> 7) % 3];
        for (let z = st.near - 1.2; z > st.far + 1.4; z -= bay) {
          const top = Math.min(H - 0.45, 2.4 + Math.max(0, H - 3.4) * 0.5), h = top - 1.08;
          box(0.04, h + 0.12, 2.0, x - s * 0.04, 1.08 + h / 2, z, trim, e);
          box(0.05, h, 1.86, x - s * 0.05, 1.08 + h / 2, z, pane, { ...e, shine: true });
          box(0.07, h, 0.05, x - s * 0.05, 1.08 + h / 2, z, trim, e); box(0.07, 0.05, 1.86, x - s * 0.05, 1.08 + h * 0.68, z, trim, e);
        }
      }
    }
    box(W * 2 + 0.4, H, 0.1, 0, H / 2, st.far - 0.08, look.wall, { noShadow: true });
    box(W * 2 + 0.4, H, 0.1, 0, H / 2, st.near + 2, look.wall, { cut: true, noShadow: true });
    for (let z = st.near - 2; z > st.far; z -= 4.5) for (const x of W > 4 ? [-W / 2, W / 2] : [0]) box(0.35, 0.04, 1.2, x, H - 0.02, z, '#ffffff', { glow: night ? 0.5 : 0.85, cut: true, noShadow: true });
    taken.push({ x: 0, z: st.near - 0.5, w: 2, d: 1 });
  } else {
    box(180, 0.1, 180, 0, -0.05, -12, look.floor, { floor: true });
    if (place.path) box(2.6, 0.02, length + 12, 0, 0.0, mid, place.path, { floor: true });
    const bd = place.backdrop;
    if (bd === 'buildings' || bd === 'walls') for (const s of [-1, 1]) {
      if (scene.location === 'street') { box(2.2, 0.1, length + 8, s * (W + 0.1), 0.0, mid, '#bcbec3', { floor: true }); }
      for (let i = 0, z = st.near + 4; z > st.far - 8; i++) {
        const len = bd === 'walls' ? 7 : 5 + rnd() * 3, h = bd === 'walls' ? 7 : 5 + rnd() * 9, x = s * (W + (scene.location === 'square' ? 6 : bd === 'walls' ? 0.6 : 3.6)), wide = bd === 'walls' ? 0.5 : 4;
        box(wide, h, len, x + s * (wide / 2 - 0.2), h / 2, z - len / 2, bd === 'walls' ? ['#a98573', '#948b80'][i % 2] : ['#d0c2b0', '#b6bfcc', '#d8c3a8', '#c4b7bd'][i % 4]);
        for (let y = 1.7; y < h - 0.8; y += 1.8) for (let dz = 1; dz < len - 0.8; dz += 1.7) { const lit = night && rnd() > 0.65; box(0.06, 0.9, 0.75, x - s * 0.22, y, z - dz, lit ? '#ffd98a' : night ? '#3a4866' : '#d3e6f6', { glow: lit ? 0.7 : 0, shine: true }); }
        z -= len + 0.15;
      }
    }
    if (scene.location === 'street') for (let z = st.near; z > st.far; z -= 4) box(0.14, 0.012, 1.8, 0, 0.005, z, '#f2eedc', { floor: true });
    if (bd === 'trees') for (let i = 0; i < 80; i++) { const s = i % 2 ? 1 : -1, h = 3 + rnd() * 3; piece('cone', 2 + rnd() * 1.5, h, 2 + rnd() * 1.5, s * (W + 2 + rnd() * 14), h / 2 + 0.3, st.near + 5 - rnd() * (length + 12), ['#4f7f5f', '#5d8f66', '#436e55'][i % 3]); }
    if (bd === 'sea') box(70, 0.04, 180, -(W + 35), 0.01, -12, night ? '#2c5573' : '#6fb6cc', { shine: true, floor: true });
    if (bd === 'dunes') for (let i = 0; i < 26; i++) piece('sphere', 14, 2 + rnd() * 5, 14, (i % 2 ? 1 : -1) * (W + 8 + rnd() * 25), -0.4, 8 - rnd() * 60, '#dcae72');
    if (bd === 'mountains') for (let i = 0; i < 18; i++) { const h = 7 + rnd() * 14, x = -55 + i * 6.5 + rnd() * 4, z = st.far - 22 - rnd() * 20; piece('cone', h * 1.9, h, h * 1.5, x, h / 2 - 0.5, z, scene.location === 'snow' ? '#dfe6ee' : ['#8f9ea8', '#7f9189'][i % 2]); }
    if (bd === 'skyline') {
      for (const s of [-1, 1]) box(0.3, 1.1, length, s * (W + 0.4), 0.55, mid, '#c6c4bd');
      box(W * 2 + 1.1, 1.1, 0.3, 0, 0.55, st.far - 0.4, '#c6c4bd');
      for (let i = 0; i < 34; i++) { const h = 3 + rnd() * 16; box(3, h, 3, -40 + rnd() * 80, h / 2 - 8, st.far - 9 - rnd() * 35, night ? '#4d5875' : '#aab5cc'); }
    }
  }

  // ── mobiliario: cada objeto busca su sitio sin pisar a otro y deja libre el paso central ──
  const wallFace = { left: Math.PI / 2, right: -Math.PI / 2, back: 0 };
  const fits = (x, z, w, d, aisle) => (!aisle || Math.abs(x) - w / 2 >= aisle) && Math.abs(x) + w / 2 <= W + 0.02 && z - d / 2 >= st.far - 0.02 && z + d / 2 <= st.near + 0.5
    && !taken.some((t) => Math.abs(x - t.x) < (w + t.w) / 2 + 0.04 && Math.abs(z - t.z) < (d + t.d) / 2 + 0.04);
  const put = (id, x, z, ry = 0, { color = null, aisle = 0, force = false } = {}) => {
    const def = OBJECTS[id]; if (!def) return false;
    const [, , [w0, d0, h], mode, make] = def, turned = Math.abs(Math.sin(ry)) > 0.7, w = turned ? d0 : w0, d = turned ? w0 : d0;
    const flat = mode === 'mounted' || mode === 'near';
    if (!force && !flat && !fits(x, z, w, d, aisle)) return false;
    const c = Math.cos(ry), s = Math.sin(ry);
    for (const [shape, pw, ph, pd, px, py, pz, pc, extra] of make(color ?? undefined)) {
      const isPane = extra?.pane && night;
      piece(shape, pw, ph, pd, x + px * c + pz * s, py, z - px * s + pz * c, isPane ? pane : pc, { ...extra, ry: ry + (extra?.ry ?? 0), object: id });
    }
    if (!flat) { taken.push({ x, z, w, d }); parts.push({ shape: 'volume', x, z, y: h / 2, w, d, h, solid: true, object: id }); }
    if (id === 'chair' || id === 'stool') parts.push({ shape: 'volume', x, z, w, d, h: 0, y: 0, yaw: ry, seat: true });
    return true;
  };
  const against = (id, side, z, opts) => {
    const [, , [w, d]] = OBJECTS[id];
    if (side === 'back') return put(id, z, st.far + d / 2 + 0.02, 0, opts);
    const s = side === 'left' ? -1 : 1;
    return put(id, s * (W - d / 2 - 0.03), z, wallFace[side], opts);
  };
  const zAt = (f) => st.near - 1 - f * Math.min(st.depth - 2, 14);
  const place1 = (id, mode, i, rule) => {
    const [, , [w, d], kind] = OBJECTS[id], color = rule.color, s = i % 2 ? 1 : -1;
    const span = Math.min(st.depth - 2.5, 24);
    for (let tries = 0; tries < 24; tries++) {
      const jitter = tries * 0.55 * (tries % 2 ? -1 : 1);
      let ok = false;
      if (mode === 'back') ok = against(id, 'back', (rule.x ?? 0) + jitter + i * (w + 0.4), { color });
      else if (mode === 'wall') ok = against(id, rule.side ?? (s < 0 ? 'left' : 'right'), zAt(rule.at ?? 0.5) + jitter - i * (w + 0.5), { color });
      else if (mode === 'walls') ok = against(id, rule.side ?? (s < 0 ? 'left' : 'right'), st.near - 3 - Math.floor(i / (rule.side ? 1 : 2)) * Math.max(w + 0.5, span / Math.max(1, rule.n / 2)) + jitter, { color });
      else if (mode === 'corners') ok = put(id, s * (W - w / 2 - 0.15), (i % 4 < 2 ? st.far + d / 2 + 0.15 : zAt(0.15)) + jitter, s < 0 ? Math.PI / 2 : -Math.PI / 2, { color });
      else if (mode === 'edges') ok = put(id, s * (W - w / 2 - 0.1 - rnd() * Math.min(1.2, W * 0.2)), st.near - 3 - rnd() * Math.min(st.depth - 5, rule.close ? 9 : 99), s < 0 ? Math.PI / 2 : -Math.PI / 2, { color, aisle: 1.1 });
      else if (mode === 'scatter') ok = put(id, s * ((rule.min ?? 2) + rnd() * Math.max(0.5, W - (rule.min ?? 2) - 0.6)), st.near - 3 - rnd() * (st.depth - 5), 0, { color, aisle: 1.2 });
      else if (mode === 'center') ok = put(id, tries ? s * (tries * 0.3) : 0, (rule.z ?? zAt(0.55)) - i * (d + 0.8) - tries * 0.3, 0, { color });
      else if (mode === 'near') ok = put(id, 0.85 + i * 0.4, -2.2 - i * 0.9, rnd(), { color });
      else if (mode === 'mounted') ok = put(id, (rule.x ?? [-2.2, 2.2, 0][i % 3]) , st.far + 0.06, 0, { color });
      if (ok) return true;
    }
    return false;
  };

  // la mesa de la conversación va primero: lo demás se acomoda a su alrededor
  if (scene.table) {
    const { x, z } = scene.table;
    box(0.82, 0.04, 0.86, x, 0.74, z, '#ece7dc', { object: 'table' });
    for (const [lx, lz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) box(0.045, 0.72, 0.045, x + lx * 0.36, 0.36, z + lz * 0.38, '#5c4737');
    for (const s of [-1, 1]) {
      // vajilla solo donde se come; vela solo si el ambiente la pide
      if (['restaurant', 'bar', 'kitchen'].includes(scene.location)) piece('cylinder', 0.24, 0.012, 0.24, x + s * 0.19, 0.766, z - s * 0.1, '#f7f5ef');
      const cx = x + s * 0.76, chair = { chair: s };
      box(0.45, 0.04, 0.45, cx, 0.45, z, '#7a5a41', { ...chair }); box(0.045, 0.5, 0.45, cx + s * 0.22, 0.72, z, '#7a5a41', { ...chair });
      for (const lx of [-0.18, 0.18]) for (const lz of [-0.18, 0.18]) box(0.035, 0.43, 0.035, cx + lx, 0.215, z + lz, '#4c3829', { ...chair });
    }
    if (scene.mood === 'candle') {
      piece('cylinder', 0.07, 0.012, 0.07, x, 0.766, z - 0.26, '#b79a62', { shine: true });
      piece('cylinder', 0.032, 0.12, 0.032, x, 0.826, z - 0.26, '#f3ead2', { glow: 0.45, noShadow: true }); piece('sphere', 0.035, 0.05, 0.035, x, 0.905, z - 0.26, '#ffb347', { glow: 1 });
    }
    parts.push({ shape: 'volume', x, z, y: 0.38, w: 0.82, d: 0.86, h: 0.77, solid: true, object: 'table' });
    taken.push({ x, z, w: 2.5, d: 2.2 });
  }

  // 1) lo que pide el guion manda; 2) lo propio del lugar completa
  const asked = (scene.objects ?? []).filter((o) => OBJECTS[o.id]);
  const has = new Set(place.items.map((r) => r.obj));
  for (const o of asked) {
    const kind = OBJECTS[o.id][3];
    if (o.id === 'window' && st.indoor && place.windows !== 'none') continue;
    if (has.has(o.id) && !o.at) continue;                            // ya forma parte del lugar (se colorea abajo)
    const mode = o.at === 'back' ? (kind === 'mounted' ? 'mounted' : st.indoor ? 'back' : 'center') : o.at === 'center' ? 'center' : o.at === 'corner' ? 'corners' : o.at === 'left' || o.at === 'right' ? 'wall'
      : kind === 'mounted' ? 'mounted' : kind === 'near' ? 'near' : !st.indoor ? (kind === 'center' ? 'center' : 'edges') : kind === 'back' ? 'back' : kind === 'center' ? 'center' : kind === 'floor' ? 'scatter' : kind === 'corner' ? 'corners' : 'wall';
    const n = Math.min(o.count, kind === 'mounted' ? 3 : 8);
    for (let i = 0; i < n; i++) place1(o.id, mode, i, { color: o.color, side: o.at === 'left' || o.at === 'right' ? o.at : undefined, at: 0.35, min: 1.2, z: o.at === 'back' ? st.far + 3 : undefined, n, close: true });
  }
  for (const rule of place.items) {
    const wanted = asked.find((o) => o.id === rule.obj);
    if (wanted?.at) continue;
    const color = wanted?.color ?? null;
    if (rule.mode === 'rows') {
      let count = 0;
      for (let r = 0; count < rule.n && r < 20; r++) for (const cx of rule.cols) {
        if (count >= rule.n) break;
        const x = cx * Math.min(1.3, W / (PLACES[scene.location]?.halfW ?? W)), z = rule.z0 - r * rule.dz;
        if (z < st.far + 1.5) { count = rule.n; break; }
        if (put(rule.obj, x, z, 0, { color })) { if (rule.with) put(rule.with, x, z + 0.62, Math.PI, {}); }
        count++;
      }
    } else if (rule.mode === 'line') {
      for (let i = 0; i < rule.n; i++) { const x = rule.x * Math.min(1.2, W / (PLACES[scene.location]?.halfW ?? W)), z = rule.z0 - i * rule.dz; if (z > st.far + 1) put(rule.obj, x, z, rule.turn ? Math.PI / 2 : 0, { color }); }
    } else {
      const n = Math.max(rule.n ?? 1, wanted?.count ?? 0);
      const mode = OBJECTS[rule.obj][3] === 'mounted' ? 'mounted' : rule.mode;
      for (let i = 0; i < n; i++) place1(rule.obj, mode, i, { ...rule, color, n });
    }
  }
  for (let i = 0; i < (look.debris ?? 0); i++) { const s = i % 2 ? 1 : -1, k = 0.08 + rnd() * 0.22; box(k * 1.6, k * 0.5, k, s * (0.9 + rnd() * (W - 1.1)), k * 0.25, st.near - 2 - rnd() * (st.depth - 3), '#8f877a', { ry: rnd() * 3 }); }
  return parts;
}

export const obstacles = (scene) => layout(scene).filter((p) => p.solid);
/** ¿Hay sitio para una persona en (x, z)? */
export const isFree = (scene, boxes, x, z, r = 0.3) => {
  const st = stageOf(scene);
  if (Math.abs(x) > st.halfW - r || z > st.near - r || z < st.far + r) return false;
  return !boxes.some((b) => b.h > 0.2 && Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r);
};
