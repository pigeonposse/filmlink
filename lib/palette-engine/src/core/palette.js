/**
 * palette.js — la dirección de color de una película, leída de su guion y de las referencias del autor.
 * Sin modelos ni red: el mismo material da siempre el mismo libro de color.
 *
 * Cada escena suma cinco papeles (ambiente, materia, sombra, luz y acento) a partir del lugar, la hora,
 * la atmósfera, la emoción y la tensión, los colores que el texto nombra y las imágenes de referencia.
 * Las medidas (agrupado en CIE Lab, paletas clara/media/oscura, sesgo de temperatura y tonos de sombras,
 * medios y altas luces) siguen las técnicas habituales del análisis de color en cine.
 */
import { PLACES, COLORS } from './world.js';
import { GENRES } from './style.js';
import { norm } from './lexicon.js';

// ── color ──
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const hexOf = (rgb) => '#' + rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const linear = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const gamma = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
const g = (t) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
export function labOf(rgb) {
  const [r, gg, b] = rgb.map(linear);
  const x = f((0.4124 * r + 0.3576 * gg + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * gg + 0.0722 * b), z = f((0.0193 * r + 0.1192 * gg + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
export function fromLab([L, a, b]) {
  const y = (L + 16) / 116, X = g(y + a / 500) * 0.95047, Y = g(y), Z = g(y - b / 200) * 1.08883;
  return hexOf([gamma(clamp(3.2406 * X - 1.5372 * Y - 0.4986 * Z, 0, 1)), gamma(clamp(-0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0, 1)), gamma(clamp(0.0557 * X - 0.204 * Y + 1.057 * Z, 0, 1))]);
}
const lab = (hex) => labOf(rgbOf(hex));
const mixLab = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const chroma = ([, a, b]) => Math.hypot(a, b);
const hue = ([, a, b]) => (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
const fromLch = (L, C, h) => fromLab([L, C * Math.cos(h * Math.PI / 180), C * Math.sin(h * Math.PI / 180)]);

/** Agrupado k-medias en Lab con pesos; arranca por los puntos más alejados, así no depende del azar. */
export function cluster(points, k, rounds = 14) {
  if (!points.length) return [];
  const centres = [points.reduce((a, b) => (b.weight > a.weight ? b : a)).lab.slice()];
  while (centres.length < Math.min(k, points.length)) {
    let best = null, far = -1;
    for (const p of points) { const d = Math.min(...centres.map((c) => distance(p.lab, c))) * Math.sqrt(p.weight); if (d > far) { far = d; best = p; } }
    if (far <= 0.01) break;
    centres.push(best.lab.slice());
  }
  let groups = [];
  for (let r = 0; r < rounds; r++) {
    groups = centres.map(() => ({ sum: [0, 0, 0], weight: 0 }));
    for (const p of points) {
      let at = 0; for (let i = 1; i < centres.length; i++) if (distance(p.lab, centres[i]) < distance(p.lab, centres[at])) at = i;
      const gr = groups[at]; gr.weight += p.weight; p.lab.forEach((v, i) => (gr.sum[i] += v * p.weight));
    }
    groups.forEach((gr, i) => { if (gr.weight) centres[i] = gr.sum.map((v) => v / gr.weight); });
  }
  const total = groups.reduce((s, x) => s + x.weight, 0) || 1;
  return groups.map((gr, i) => ({ lab: centres[i], hex: fromLab(centres[i]), share: gr.weight / total })).filter((x) => x.share > 0).sort((a, b) => b.share - a.share);
}

/**
 * Los colores de una imagen de referencia, a partir de sus píxeles RGBA (ya reducida). Se agrupan en Lab,
 * se funden los casi iguales (ΔE), se toma de cada grupo el color que de verdad está en la imagen (el más
 * repetido) y se conserva el acento pequeño pero vivo. Con el ancho, cada color dice en qué punto está.
 */
export function imagePalette(data, { width = 0, count = 8, merge = 11, minShare = 0.015 } = {}) {
  const bins = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const key = (data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | (data[i + 2] >> 3), bin = bins.get(key) ?? bins.set(key, { sum: [0, 0, 0], weight: 0, at: [] }).get(key);
    bin.weight++; for (let c = 0; c < 3; c++) bin.sum[c] += data[i + c];
    if (width) bin.at.push(i / 4);
  }
  const points = [...bins.values()].map((b) => ({ lab: labOf(b.sum.map((v) => v / b.weight)), weight: b.weight, at: b.at }));
  if (!points.length) return [];
  const total = points.reduce((s, p) => s + p.weight, 0);
  const merged = [];
  for (const c of cluster(points, count + 4)) {
    const twin = merged.find((m) => distance(m.lab, c.lab) < merge);
    if (twin) twin.share += c.share; else merged.push({ ...c });
  }
  const members = merged.map(() => []);
  for (const p of points) { let at = 0; for (let i = 1; i < merged.length; i++) if (distance(p.lab, merged[i].lab) < distance(p.lab, merged[at].lab)) at = i; members[at].push(p); }
  const height = width ? Math.max(1, data.length / 4 / width) : 0;
  return merged.map((m, i) => {
    const own = members[i]; if (!own.length) return null;
    const share = own.reduce((s, p) => s + p.weight, 0) / total;
    // el color dominante del grupo, no un promedio que no existe en la imagen
    const real = own.reduce((a, b) => (b.weight > a.weight ? b : a)), lab_ = mixLab(m.lab, real.lab, 0.65);
    const out = { hex: fromLab(lab_), share };
    if (width && real.at.length) {
      // el punto: el pixel de ese color más cercano al centro de donde aparece
      const cx = real.at.reduce((a, p) => a + (p % width), 0) / real.at.length, cy = real.at.reduce((a, p) => a + Math.floor(p / width), 0) / real.at.length;
      const near = (p) => Math.hypot((p % width) - cx, Math.floor(p / width) - cy);
      const px = real.at.reduce((a, b) => (near(b) < near(a) ? b : a)); out.x = Math.round((px % width + 0.5) / width * 1000) / 1000; out.y = Math.round((Math.floor(px / width) + 0.5) / height * 1000) / 1000; }
    return out;
  }).filter((c) => c && (c.share >= minShare || (c.share >= 0.0025 && chroma(lab(c.hex)) > 38)))
    .sort((a, b) => b.share - a.share).slice(0, count);
}

// ── nombres ──
const NAMES = [
  ['#0b0b0d', 'Negro carbón', 'Coal black'], ['#1c1c22', 'Tinta', 'Ink'], ['#3a3d45', 'Grafito', 'Graphite'], ['#6e727a', 'Gris pizarra', 'Slate grey'], ['#a7a9ad', 'Gris perla', 'Pearl grey'], ['#e8e6e0', 'Blanco hueso', 'Bone white'],
  ['#f3e6c8', 'Crema', 'Cream'], ['#e2c79a', 'Arena', 'Sand'], ['#c29a6b', 'Ocre claro', 'Light ochre'], ['#a8762f', 'Ocre', 'Ochre'], ['#e0a33c', 'Ámbar', 'Amber'], ['#f0c33a', 'Amarillo cadmio', 'Cadmium yellow'],
  ['#dd8236', 'Naranja quemado', 'Burnt orange'], ['#b5562f', 'Terracota', 'Terracotta'], ['#8a4a2c', 'Siena', 'Sienna'], ['#5b3a28', 'Café', 'Coffee'], ['#33211a', 'Chocolate', 'Chocolate'], ['#8a6a4f', 'Tabaco', 'Tobacco'],
  ['#b3261e', 'Rojo carmín', 'Carmine red'], ['#6e0f1a', 'Burdeos', 'Burgundy'], ['#d9574e', 'Coral', 'Coral'], ['#c75d7a', 'Rosa viejo', 'Dusty rose'], ['#e8b4b8', 'Rosa pálido', 'Pale pink'], ['#8e5bb5', 'Violeta', 'Violet'], ['#4a2c55', 'Berenjena', 'Aubergine'],
  ['#0f1f3d', 'Azul noche', 'Midnight blue'], ['#24427a', 'Azul cobalto', 'Cobalt blue'], ['#4f6d8f', 'Azul acero', 'Steel blue'], ['#8fb3d1', 'Azul bruma', 'Mist blue'], ['#cfe0f2', 'Azul hielo', 'Ice blue'],
  ['#0f2f33', 'Verde petróleo', 'Deep teal'], ['#2f6f73', 'Cerceta', 'Teal'], ['#7bb3a1', 'Verde salvia', 'Sage'], ['#1f3a26', 'Verde bosque', 'Forest green'], ['#4f7f5f', 'Verde musgo', 'Moss green'], ['#7a8b2e', 'Oliva', 'Olive'], ['#a9c47f', 'Verde hoja', 'Leaf green'],
].map(([hex, es, en]) => ({ lab: lab(hex), es, en }));
export const colorName = (hex, lang = 'es') => { const l = lab(hex); return NAMES.reduce((a, b) => (distance(b.lab, l) < distance(a.lab, l) ? b : a))[lang === 'en' ? 'en' : 'es']; };

// ── la dirección de cada género, en español (en inglés sale de style.js) ──
const DIRECTION_ES = {
  thriller: ['Suspense psicológico neo-noir: clave baja, luz lateral dura, sombras profundas', 'Sombras verde azulado desaturadas con luces prácticas cálidas'],
  horror: ['Terror de combustión lenta: subexposición, fuentes prácticas aisladas, sombras largas', 'Verdes y negros fríos desaturados'],
  romance: ['Drama romántico íntimo: luz suave envolvente, halo ligero, poca profundidad de campo', 'Ámbar cálido y rosa suave'],
  scifi: ['Ciencia ficción cerebral: composiciones simétricas precisas, contraste controlado, toques surreales', 'Azules fríos frente a pieles cálidas'],
  comedy: ['Comedia de personajes luminosa: clave alta, composiciones limpias y legibles', 'Colores frescos y saturados'],
  drama: ['Drama cinematográfico realista: luz motivada naturalista, grano de 35 mm', 'Colores naturales apagados'],
};

// ── lo que cada cosa aporta ──
/** lugar → [ambiente, materia] cuando el decorado por sí solo no lo cuenta */
const LOOK = {
  jungle: ['#254a2c', '#5f7d3a'], forest: ['#2f5138', '#8a7450'], park: ['#5c8f65', '#c9b58e'], field: ['#9aa35f', '#cdb994'], beach: ['#5fa9bf', '#e6d3a3'], desert: ['#c9945c', '#e8c692'], excavation: ['#b98a58', '#8b6a49'],
  mountain: ['#6f8590', '#8f9a74'], snow: ['#c9d9e6', '#8795a8'], street: ['#5a5f6b', '#a6907c'], alley: ['#3c3f45', '#7a5a4a'], square: ['#a8957c', '#6f8aa5'], enclosure: ['#4a5a34', '#76766c'], airfield: ['#5f6a78', '#a39a85'], cemetery: ['#4f5c4a', '#8e8c85'], rooftop: ['#56637c', '#a3a5a9'],
  controlroom: ['#1d2b3a', '#4b7fa8'], laboratory: ['#b8ccd4', '#5f8f9a'], hospital: ['#c4d8d5', '#7fa5a8'], airplane: ['#aeb6c0', '#3d4a63'], vehicle: ['#2b2f36', '#6a5a48'], corridor: ['#a9a595', '#6d6a5c'],
};
const SKY = { day: ['#bcd3ea', '#f2e3c4'], night: ['#101a33', '#5b7ab0'], dusk: ['#6a4a66', '#e58a4c'], dawn: ['#b98f9c', '#f2bfa0'] };
const EMOTION = { joy: '#f0b52f', sadness: '#4f6d8f', fear: '#1f5c5f', anger: '#b3261e', surprise: '#e3c53b', disgust: '#7a8b2e', love: '#c75d7a', shame: '#7d4f5c', pride: '#8e5bb5', guilt: '#4d4a5e', hope: '#7bb3a1', despair: '#252a45', nostalgia: '#b98a5e', compassion: '#d99a78', trust: '#8aa37b', relief: '#9fc3c9', frustration: '#a4552f' };
const SHADOW = { thriller: '#0c2428', horror: '#0b1610', romance: '#2c1320', scifi: '#0a1834', comedy: '#27304f', drama: '#1d1917' };

export const ROLES = { es: ['Ambiente', 'Materia', 'Sombra', 'Luz', 'Acento'], en: ['Environment', 'Material', 'Shadow', 'Light', 'Accent'] };
const T = {
  es: { warm: 'Cálida', neutral: 'Neutra', cool: 'Fría', low: 'Clave baja', mid: 'Clave media', high: 'Clave alta', soft: 'Contraste suave', medium: 'Contraste medio', strong: 'Alto contraste', muted: 'Desaturada', natural: 'Natural', rich: 'Saturada',
    mono: 'Monocromática', analogous: 'Análoga', complementary: 'Complementaria', triad: 'Triádica', split: 'Complementaria dividida', mixed: 'Contraste múltiple',
    moon: 'Luz de luna', daylight: 'Luz de día', practical: 'Luz práctica', artificial: 'Luz artificial', candle: 'Luz de vela', golden: 'Hora dorada', hard: 'luz dura', softly: 'luz suave', back: 'contraluz', key: 'alto contraste' },
  en: { warm: 'Warm', neutral: 'Neutral', cool: 'Cool', low: 'Low key', mid: 'Mid key', high: 'High key', soft: 'Soft contrast', medium: 'Medium contrast', strong: 'High contrast', muted: 'Muted', natural: 'Natural', rich: 'Saturated',
    mono: 'Monochromatic', analogous: 'Analogous', complementary: 'Complementary', triad: 'Triadic', split: 'Split complementary', mixed: 'Multiple contrast',
    moon: 'Moonlight', daylight: 'Daylight', practical: 'Practical light', artificial: 'Artificial light', candle: 'Candlelight', golden: 'Golden hour', hard: 'hard light', softly: 'soft light', back: 'backlight', key: 'high contrast' },
};

/** Temperatura, clave, contraste, saturación y armonía de una paleta con proporciones. */
export function measure(swatches) {
  const total = swatches.reduce((s, x) => s + x.share, 0) || 1, mean = (fn) => swatches.reduce((s, x) => s + fn(lab(x.hex)) * x.share, 0) / total;
  const L = mean((c) => c[0]), warmth = mean((c) => c[2]), C = mean(chroma), light = swatches.map((x) => lab(x.hex)[0]), range = Math.max(...light) - Math.min(...light);
  const hues = swatches.map((x) => lab(x.hex)).filter((c) => chroma(c) > 14).map(hue).sort((a, b) => a - b);
  let harmony = 'mono';
  if (hues.length > 1) {
    const gap = Math.max(...hues.map((h, i) => ((hues[(i + 1) % hues.length] - h + 360) % 360))), spread = 360 - gap;
    const pairs = hues.flatMap((a, i) => hues.slice(i + 1).map((b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))));
    harmony = spread < 30 ? 'mono' : spread < 80 ? 'analogous' : pairs.some((d) => d >= 160) ? 'complementary' : pairs.filter((d) => d >= 105 && d <= 135).length >= 2 ? 'triad' : pairs.some((d) => d >= 135) ? 'split' : 'mixed';
  }
  return { L, warmth, chroma: C, range, temperature: warmth > 8 ? 'warm' : warmth < -2 ? 'cool' : 'neutral', key: L < 38 ? 'low' : L > 62 ? 'high' : 'mid', contrast: range > 62 ? 'strong' : range > 40 ? 'medium' : 'soft', saturation: C < 16 ? 'muted' : C < 32 ? 'natural' : 'rich', harmony };
}
export const label = (id, lang = 'es') => T[lang === 'en' ? 'en' : 'es'][id] ?? id;

const namedColours = (text) => {
  const n = norm(text), found = new Map();
  for (const [src, hex] of COLORS) { const hits = n.match(new RegExp(`\\b(?:${src})\\b`, 'g'))?.length ?? 0; if (hits) found.set(hex, hits); }
  if (/\b(sangre|blood\w*)\b/.test(n)) found.set('#8e1219', 5);
  if (/\b(fuego|llamas?|fire|flames?|explosion)\b/.test(n)) found.set('#e0661f', 3);
  return [...found].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
};

/**
 * Las referencias que tocan a un lugar o personaje: las que llevan su nombre en el archivo; si ninguna,
 * las generales. Una referencia con nombre de un lugar o personaje no se aplica a los demás.
 */
const names = (ref, words) => words.some((w) => w.length > 2 && ` ${norm(ref.name).replace(/[_\-.]+/g, ' ')} `.includes(` ${w} `));
const matching = (refs, words) => { const own = refs.filter((r) => names(r, words)); return own.length ? own : refs.filter((r) => !r.specific); };
const placeWords = (id) => [norm(PLACES[id].es), norm(PLACES[id].en), id];
function towards(c, refs, strength) {
  const pool = refs.flatMap((r) => r.colors);
  if (!pool.length) return c;
  // la referencia más cercana en luminosidad y tono tira del color sin cambiar su papel
  const near = pool.reduce((a, b) => { const score = (x) => Math.abs(lab(x.hex)[0] - c[0]) * 1.4 + distance(lab(x.hex), c) * 0.6 - x.share * 18; return score(b) < score(a) ? b : a; });
  return mixLab(c, lab(near.hex), strength);
}

/**
 * Reparte los colores de las referencias entre los cinco papeles de una escena. Una referencia hecha para
 * ese lugar manda por completo (la más oscura es la sombra, la más clara la luz, la más viva el acento);
 * las generales aportan a cada papel su color más afín, para que cada escena conserve su carácter.
 * Devuelve, por papel, el color y de qué referencia sale.
 */
function fromReferences(roles, refs) {
  const own = refs.some((r) => r.specific), pool = [];
  for (const r of refs.filter((x) => !own || x.specific)) for (const c of r.colors) pool.push({ lab: lab(c.hex), share: c.share ?? 0.1, chosen: !!c.picked, ref: r });
  if (!pool.length) return null;
  const used = new Set(), take = (score) => {
    const free = pool.filter((p) => ![...used].some((u) => distance(u.lab, p.lab) < 7));
    if (!free.length) return null;
    const best = free.reduce((a, b) => (score(b) > score(a) ? b : a)); used.add(best); return best;
  };
  const picked = new Array(5).fill(null), boost = (p) => (p.chosen ? 1.6 : 1);
  if (own) {
    picked[2] = take((p) => (100 - p.lab[0]) * (0.7 + p.share) * boost(p));                 // sombra
    picked[3] = take((p) => p.lab[0] * (0.7 + p.share) * boost(p));                          // luz
    picked[4] = take((p) => chroma(p.lab) * (0.5 + p.share ** 0.3) * boost(p) * (p.chosen ? 1.5 : 1)); // acento
    picked[0] = take((p) => p.share * boost(p) * (p.chosen ? 2 : 1));                        // ambiente
    picked[1] = take((p) => (p.share + chroma(p.lab) / 400) * boost(p));                     // materia
  } else {
    for (const i of [0, 4, 2, 3, 1]) picked[i] = take((p) => -(Math.abs(p.lab[0] - roles[i][0]) * 1.2 + distance(p.lab, roles[i]) * 0.6) + p.share * 26 + (p.chosen ? 14 : 0));
  }
  return picked.map((p, i) => {
    if (!p) return null;
    const strength = own ? (p.chosen ? 0.96 : 0.9) : p.chosen ? 0.85 : 0.68;
    // la sombra y la luz siguen siendo sombra y luz aunque la imagen no tenga extremos
    const mixed = mixLab(roles[i], p.lab, strength);
    if (i === 2) mixed[0] = Math.min(mixed[0], 34);
    if (i === 3) mixed[0] = Math.max(mixed[0], 52);
    return { lab: mixed, ref: p.ref.note ? null : p.ref.name, source: fromLab(p.lab) };
  });
}

function sceneBook(project, scene, number, blocks, genre, refs, lang) {
  const seconds = blocks.reduce((s, b) => s + b.duration, 0);
  const tension = blocks.reduce((s, b) => s + (b.emotion?.tension ?? 0) * b.duration, 0) / (seconds || 1);
  const felt = new Map();
  for (const b of blocks) if (b.emotion && b.emotion.name !== 'neutral') felt.set(b.emotion.name, (felt.get(b.emotion.name) ?? 0) + b.emotion.intensity * b.duration);
  const [emotion, strength] = [...felt].sort((a, b) => b[1] - a[1])[0] ?? ['neutral', 0];
  const intensity = clamp(strength / (seconds || 1), 0, 1);
  const text = [scene.heading, ...blocks.map((b) => b.text)].join(' '), told = namedColours(text);
  const place = PLACES[scene.location] ?? PLACES.room, night = scene.time === 'night', candle = scene.mood === 'candle', dim = scene.mood === 'dim';
  const [base, material] = LOOK[scene.location] ?? [scene.wallColor ?? place.wall ?? place.floor, place.floor];
  const [sky, sun] = SKY[scene.time] ?? SKY.day;

  let ambient = mixLab(lab(base), lab(sky), place.indoor ? (night ? 0.35 : 0.08) : night ? 0.62 : 0.18);
  let surface = mixLab(lab(material), lab(night ? sky : sun), night ? 0.3 : 0.12);
  let shadow = mixLab(lab(SHADOW[genre] ?? SHADOW.drama), ambient, 0.22);
  let light = lab(candle ? '#f2a14a' : night ? (place.indoor ? '#d9a95a' : '#7f9fd0') : sun);
  let accent = lab(told[0] ?? EMOTION[emotion] ?? EMOTION.trust);
  if (candle) { ambient = mixLab(ambient, lab('#5a2f14'), 0.5); surface = mixLab(surface, lab('#a8652c'), 0.35); }
  if (emotion !== 'neutral') { const tint = lab(EMOTION[emotion] ?? EMOTION.trust); ambient = mixLab(ambient, tint, 0.2 * intensity); surface = mixLab(surface, tint, 0.14 * intensity); shadow = mixLab(shadow, tint, 0.1 * intensity); }
  const press = clamp((tension - 15) / 60, 0, 1);
  const darker = (night ? 0.72 : 1) * (dim || candle ? 0.82 : 1) * (1 - press * 0.16);
  const grade = (c, L, C) => [clamp(c[0] * L, 3, 96), c[1] * C, c[2] * C];
  ambient = grade(ambient, darker, 1 + press * 0.22); surface = grade(surface, darker, 1 + press * 0.15); shadow = grade(shadow, 0.9 - press * 0.3, 1);
  light = grade(light, 1 + press * 0.06, 1 + press * 0.2); accent = grade(accent, 1, 1.05 + press * 0.35);

  const mine = matching(refs, [...placeWords(scene.location in PLACES ? scene.location : 'room'), ...norm(scene.heading ?? '').split(/\W+/).filter((w) => !/^(int|ext|day|night|dia|noche)$/.test(w)), `escena ${number}`, `scene ${number}`]);
  const computed = [ambient, surface, shadow, light, accent];
  const given = mine.length ? fromReferences(computed, mine) : null;
  const roles = computed.map((c, i) => given?.[i]?.lab ?? c);
  const raw = [0.42, 0.25, night || dim || candle ? 0.24 : 0.14, 0.12, 0.05 + press * 0.07];
  if (night || dim || candle) { raw[0] = 0.34; raw[3] = 0.08; raw[2] = 0.33; }
  const sum = raw.reduce((a, b) => a + b, 0);
  const swatches = roles.map((c, i) => { const hex = fromLab(c); return { role: ROLES[lang === 'en' ? 'en' : 'es'][i], hex, name: colorName(hex, lang), share: raw[i] / sum, ...(given?.[i]?.ref ? { from: given[i].ref, source: given[i].source } : {}) }; });
  const metrics = measure(swatches);
  const source = candle ? 'candle' : night ? (place.indoor ? 'practical' : 'moon') : scene.time === 'dusk' || scene.time === 'dawn' ? 'golden' : place.indoor && !place.windows?.match(/left|both/) ? 'artificial' : 'daylight';
  const lighting = [label(source, lang), label(tension >= 40 ? 'hard' : 'softly', lang), source === 'golden' || source === 'moon' ? label('back', lang) : null, metrics.contrast === 'strong' ? label('key', lang) : null].filter(Boolean).join(' · ');
  const quote = blocks.filter((b) => !b.dialogue && b.text.length > 25).sort((a, b) => (b.emotion?.tension ?? 0) - (a.emotion?.tension ?? 0))[0]?.text ?? blocks[0]?.text ?? '';
  return { number, id: scene.id, heading: (scene.heading ?? '').replace(/^\s*\d+[A-Z]?\s*[.)\-–]?\s+/, '') || (lang === 'en' ? place.en : place.es), location: scene.location, place: lang === 'en' ? place.en : place.es, time: scene.time, indoor: place.indoor, seconds, tension: Math.round(tension), emotion, intensity, swatches, metrics, lighting, source, told, references: mine.filter((r) => !r.note).map((r) => r.name), noted: mine.some((r) => r.note), quote, cast: [...new Set(blocks.flatMap((b) => b.actors.map((a) => a.cast)))] };
}

const blend = (scenes, k, lang) => cluster(scenes.flatMap((s) => s.swatches.map((w) => ({ lab: lab(w.hex), weight: w.share * s.seconds }))), k).map((c) => ({ hex: c.hex, share: c.share, name: colorName(c.hex, lang) }));

const WHY = {
  es: { emotion: { joy: 'alegría', sadness: 'tristeza', fear: 'miedo', anger: 'ira', surprise: 'sorpresa', disgust: 'asco', love: 'cariño', shame: 'vergüenza', pride: 'orgullo', guilt: 'culpa', hope: 'esperanza', despair: 'desesperación', nostalgia: 'nostalgia', compassion: 'compasión', trust: 'calma', relief: 'alivio', frustration: 'frustración', neutral: 'neutralidad' }, time: { day: 'de día', night: 'de noche', dusk: 'al atardecer', dawn: 'al amanecer' } },
  en: { emotion: null, time: { day: 'by day', night: 'at night', dusk: 'at dusk', dawn: 'at dawn' } },
};
export const emotionLabel = (name, lang = 'es') => (lang === 'en' ? name : WHY.es.emotion[name] ?? name);

function reason(s, lang) {
  const es = lang !== 'en', feel = emotionLabel(s.emotion, lang);
  const parts = [es ? `${s.place} ${WHY.es.time[s.time]}: el ambiente parte de ${s.swatches[0].name.toLowerCase()} y la materia de ${s.swatches[1].name.toLowerCase()}.` : `${s.place} ${WHY.en.time[s.time]}: the environment starts from ${s.swatches[0].name.toLowerCase()} and the materials from ${s.swatches[1].name.toLowerCase()}.`];
  if (s.emotion !== 'neutral') parts.push(es ? `Domina ${feel} con tensión ${s.tension}/100, que ${s.tension >= 40 ? 'endurece las sombras y sube la saturación' : 'se mantiene en una gama contenida'}.` : `${feel} leads with tension ${s.tension}/100, ${s.tension >= 40 ? 'hardening shadows and lifting saturation' : 'kept in a restrained range'}.`);
  const accentName = s.swatches[4].name.toLowerCase();
  if (s.swatches[4].from) parts.push(es ? `El acento (${accentName}) está tomado de la referencia «${s.swatches[4].from}».` : `The accent (${accentName}) is taken from the reference “${s.swatches[4].from}”.`);
  else parts.push(s.told.length ? (es ? `El acento sale de lo que nombra el texto: ${accentName}.` : `The accent comes from the text itself: ${accentName}.`) : es ? `El acento (${accentName}) responde a la emoción.` : `The accent (${accentName}) answers the emotion.`);
  if (s.noted) parts.push(es ? 'Sigue tus notas de color.' : 'Follows your colour notes.');
  const taken = [...new Set(s.swatches.map((w) => w.from).filter(Boolean))];
  if (taken.length) parts.push(es ? `Colores capturados de: ${taken.slice(0, 3).join(', ')}.` : `Colours captured from: ${taken.slice(0, 3).join(', ')}.`);
  return parts.join(' ');
}

/** El libro de color completo. `refs` = [{ name, colors: [{hex, share}] }]. */
/** Lo que el autor escribe también manda: «la selva en verde y dorado» tiñe las escenas de la selva. */
export const fromNotes = (notes) => String(notes ?? '').split(/(?<=[.!?;])\s+|\n+/).map((line) => ({ line, colors: namedColours(line) })).filter((x) => x.colors.length)
  .map((x) => ({ name: x.line.slice(0, 160), note: true, colors: x.colors.slice(0, 4).map((hex, i, all) => ({ hex, share: 1 / all.length })) }));

export function paletteBook(project, { refs = [], notes = '', lang = 'es' } = {}) {
  const genres = project.global.genres ?? ['drama'], genre = genres[0];
  const subjects = [...Object.keys(PLACES).filter((id) => id !== 'room').flatMap(placeWords), 'selva', 'jungle', 'bosque', 'forest', ...project.cast.map((c) => norm(c.name))];
  const library = [...refs, ...fromNotes(notes)].map((r) => ({ ...r, specific: names(r, subjects) || /\b(?:escena|scene) \d+/.test(norm(r.name)) }));
  const byScene = new Map();
  for (const b of project.blocks) (byScene.get(b.scene) ?? byScene.set(b.scene, []).get(b.scene)).push(b);
  const scenes = project.scenes.filter((s) => byScene.has(s.id)).map((s, i) => sceneBook(project, s, i + 1, byScene.get(s.id), genre, library, lang));
  for (const s of scenes) s.reason = reason(s, lang);
  const total = scenes.reduce((s, x) => s + x.seconds, 0) || 1;
  const master = blend(scenes, 8, lang);
  const all = scenes.flatMap((s) => s.swatches.map((w) => ({ ...w, weight: w.share * s.seconds })));
  const band = (test) => cluster(all.filter((w) => test(lab(w.hex)[0])).map((w) => ({ lab: lab(w.hex), weight: w.weight })), 5).map((c) => ({ hex: c.hex, share: c.share, name: colorName(c.hex, lang) }));
  let at = 0;
  const placed = scenes.map((s) => { const middle = (at + s.seconds / 2) / total; at += s.seconds; return [middle, s]; });
  const acts = [[0, 0.25], [0.25, 0.5], [0.5, 0.75], [0.75, 1.01]].map(([from, to], i) => {
    const list = placed.filter(([m]) => m >= from && m < to).map(([, s]) => s);
    if (!list.length) return null;
    const names = lang === 'en' ? ['Set-up', 'Rising action', 'Complication', 'Resolution'] : ['Planteamiento', 'Desarrollo', 'Complicación', 'Resolución'];
    const colors = blend(list, 6, lang);
    return { name: names[i], from: list[0].number, to: list.at(-1).number, tension: Math.round(list.reduce((s, x) => s + x.tension * x.seconds, 0) / list.reduce((s, x) => s + x.seconds, 0)), colors, metrics: measure(colors) };
  }).filter(Boolean);
  const places = [...new Set(scenes.map((s) => s.location))].map((id) => { const list = scenes.filter((s) => s.location === id); const colors = blend(list, 5, lang); return { id, name: list[0].place, scenes: list.map((s) => s.number), seconds: list.reduce((s, x) => s + x.seconds, 0), colors, metrics: measure(colors), lighting: list[0].lighting }; }).sort((a, b) => b.seconds - a.seconds);
  // vestuario: lo contrario de lo que suele rodear a cada uno, para que se separe del fondo
  const taken = [];
  const characters = project.cast.filter((c) => !c.group).map((c) => ({ c, list: scenes.filter((s) => s.cast.includes(c.id)) })).filter((x) => x.list.length).sort((a, b) => b.list.length - a.list.length).slice(0, 8).map(({ c, list }) => {
    const around = measure(list.flatMap((s) => s.swatches.slice(0, 3).map((w) => ({ ...w, share: w.share * s.seconds }))));
    const back = blend(list, 3, lang), bg = lab(back[0].hex);
    // el tono más separado de los ya repartidos, empezando por el contrario al fondo
    const apart = (a) => Math.min(180, ...taken.map((t) => Math.min(Math.abs(t - a), 360 - Math.abs(t - a))));
    const options = Array.from({ length: 12 }, (_, i) => (hue(bg) + 180 + i * 47) % 360);
    const h = options.find((a) => apart(a) >= 32) ?? options.reduce((a, b) => (apart(b) > apart(a) ? b : a));
    taken.push(h);
    const own = matching(library, [norm(c.name)]), tune = own.some((r) => r.specific) ? 0.6 : 0.2;
    const L = around.L < 42 ? 62 : 44;
    let wear = [fromLch(L, c.age === 'child' ? 44 : 32, h), fromLch(L - 18, 18, (h + 25) % 360), fromLch(L + 24, 12, (h + 340) % 360)];
    const mine = own.filter((r) => r.specific).flatMap((r) => r.colors);
    if (mine.length) {
      // las prendas, con los colores vivos y elegidos de la referencia del personaje
      const rank = [...mine].sort((a, b) => (chroma(lab(b.hex)) + (b.picked ? 60 : 0) + (b.share ?? 0) * 40) - (chroma(lab(a.hex)) + (a.picked ? 60 : 0) + (a.share ?? 0) * 40));
      wear = wear.map((hex, i) => rank[i]?.hex ?? hex);
    } else wear = wear.map((hex) => fromLab(towards(lab(hex), own, tune)));
    const colors = [...wear, c.looks?.skin ?? '#c39b84', c.looks?.hair ?? '#4a2f1f'].map((hex, i) => ({ hex, name: colorName(hex, lang), role: (lang === 'en' ? ['Main garment', 'Second garment', 'Detail', 'Skin', 'Hair'] : ['Prenda principal', 'Segunda prenda', 'Detalle', 'Piel', 'Pelo'])[i], share: [0.4, 0.25, 0.1, 0.15, 0.1][i] }));
    return { id: c.id, name: c.name, age: c.age, scenes: list.map((s) => s.number), colors, background: back };
  });
  return {
    lang, title: project.meta.title, author: project.meta.author ?? null, synopsis: project.meta.synopsis ?? '', genres: genres.map((id) => GENRES[id][lang === 'en' ? 'en' : 'es']), look: lang === 'en' ? GENRES[genre].look : DIRECTION_ES[genre][0], direction: lang === 'en' ? GENRES[genre].palette : DIRECTION_ES[genre][1],
    seconds: total, master, metrics: measure(master), light: band((L) => L > 66), middle: band((L) => L > 32 && L <= 66), dark: band((L) => L <= 32),
    grade: { shadows: blend(scenes.map((s) => ({ ...s, swatches: [{ ...s.swatches[2], share: 1 }] })), 1, lang)[0], midtones: blend(scenes.map((s) => ({ ...s, swatches: [{ ...s.swatches[0], share: 1 }] })), 1, lang)[0], highlights: blend(scenes.map((s) => ({ ...s, swatches: [{ ...s.swatches[3], share: 1 }] })), 1, lang)[0] },
    scenes, acts, places, characters,
    references: refs.map((r) => ({ ...r, scenes: scenes.filter((s) => s.swatches.some((w) => w.from === r.name)).map((s) => s.number), characters: characters.filter((c) => names(r, [norm(c.name)])).map((c) => c.name) })),
  };
}
