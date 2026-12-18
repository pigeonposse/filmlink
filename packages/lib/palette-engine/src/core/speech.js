/**
 * speech.js — la boca dice el texto. Cada diálogo pasa a sonidos según su idioma (español por sus
 * reglas de escritura; inglés con el diccionario de CMU) y cada sonido a una postura de boca con las
 * expresiones de ARKit de Anny. La idea de articular fonema a fonema viene de chimera-vocal-synth (MIT).
 */

/** Postura de boca de cada clase de sonido y cuánto dura (segundos). */
export const SHAPES = {
  a: { d: 0.1, m: { jawOpen: 0.5, mouthLowerDownLeft: 0.25, mouthLowerDownRight: 0.25 } },
  e: { d: 0.09, m: { jawOpen: 0.28, mouthStretchLeft: 0.3, mouthStretchRight: 0.3, mouthUpperUpLeft: 0.2, mouthUpperUpRight: 0.2 } },
  i: { d: 0.085, m: { jawOpen: 0.13, mouthSmileLeft: 0.35, mouthSmileRight: 0.35, mouthStretchLeft: 0.2, mouthStretchRight: 0.2 } },
  o: { d: 0.1, m: { jawOpen: 0.34, mouthFunnel: 0.55, mouthPucker: 0.2 } },
  u: { d: 0.09, m: { jawOpen: 0.14, mouthPucker: 0.75, mouthFunnel: 0.35 } },
  schwa: { d: 0.06, m: { jawOpen: 0.2 } },
  PP: { d: 0.075, m: { mouthPressLeft: 0.5, mouthPressRight: 0.5, mouthRollLower: 0.2, mouthRollUpper: 0.15 } },   // p b m
  FF: { d: 0.075, m: { jawOpen: 0.07, mouthRollLower: 0.65, mouthUpperUpLeft: 0.3, mouthUpperUpRight: 0.3 } },     // f v
  TH: { d: 0.07, m: { jawOpen: 0.14, tongueOut: 0.3 } },
  DD: { d: 0.06, m: { jawOpen: 0.15, mouthStretchLeft: 0.1, mouthStretchRight: 0.1 } },                            // t d n l
  KK: { d: 0.065, m: { jawOpen: 0.22 } },                                                                          // k g j
  SS: { d: 0.085, m: { jawOpen: 0.06, mouthStretchLeft: 0.35, mouthStretchRight: 0.35, mouthLowerDownLeft: 0.2, mouthLowerDownRight: 0.2 } },
  CH: { d: 0.09, m: { jawOpen: 0.1, mouthFunnel: 0.5, mouthPucker: 0.3 } },
  RR: { d: 0.06, m: { jawOpen: 0.17, mouthPucker: 0.2 } },
  W: { d: 0.06, m: { jawOpen: 0.08, mouthPucker: 0.8 } },
  sil: { d: 0.18, m: {} },
};
const plain = (c) => c.normalize('NFD').replace(/(?!̃)[̀-ͯ]/g, '').normalize('NFC');

/** Español: la escritura casi es la pronunciación. */
export function spanish(word) {
  const w = plain(word.toLowerCase()), out = [];
  for (let i = 0; i < w.length; i++) {
    const c = w[i], n = w[i + 1] ?? '';
    if ('aeiou'.includes(c)) out.push(c);
    else if (c === 'c' && n === 'h') { out.push('CH'); i++; }
    else if (c === 'l' && n === 'l') { out.push('CH'); i++; }
    else if (c === 'r' && n === 'r') { out.push('RR'); i++; }
    else if (c === 'q') { out.push('KK'); if (n === 'u') i++; }
    else if (c === 'g' && n === 'u' && 'ei'.includes(w[i + 2] ?? '-')) { out.push('KK'); i++; }
    else if (c === 'c') out.push('ei'.includes(n) ? 'SS' : 'KK');
    else if ('pbmv'.includes(c)) out.push('PP');
    else if (c === 'f') out.push('FF');
    else if ('tdnlñ'.includes(c)) out.push('DD');
    else if ('kgj'.includes(c)) out.push('KK');
    else if (c === 'x') out.push('KK', 'SS');
    else if ('sz'.includes(c)) out.push('SS');
    else if (c === 'r') out.push('RR');
    else if (c === 'y') out.push(n && 'aeiou'.includes(n) ? 'CH' : 'i');
    else if (c === 'w') out.push('W');
  }
  return out;
}

const ARPA = {
  AA: ['a'], AE: ['a'], AH: ['schwa'], AO: ['o'], AW: ['a', 'u'], AY: ['a', 'i'], EH: ['e'], ER: ['schwa', 'RR'], EY: ['e', 'i'], IH: ['i'], IY: ['i'], OW: ['o', 'u'], OY: ['o', 'i'], UH: ['u'], UW: ['u'],
  B: ['PP'], P: ['PP'], M: ['PP'], F: ['FF'], V: ['FF'], TH: ['TH'], DH: ['TH'], T: ['DD'], D: ['DD'], N: ['DD'], L: ['DD'], K: ['KK'], G: ['KK'], NG: ['KK'], HH: ['schwa'],
  S: ['SS'], Z: ['SS'], SH: ['CH'], ZH: ['CH'], CH: ['CH'], JH: ['CH'], R: ['RR'], W: ['W'], Y: ['i'],
};
/** El diccionario de CMU como mapa palabra → fonemas (solo la primera pronunciación). */
export function parseDictionary(text) {
  const map = new Map();
  for (const line of text.split('\n')) {
    const gap = line.search(/\s/);
    if (gap > 0 && !line.startsWith(';')) { const word = line.slice(0, gap).toLowerCase(); if (!word.endsWith(')')) map.set(word, line.slice(gap).trim()); }
  }
  return map;
}
/** Inglés: diccionario y, para lo que no esté, reglas de escritura. */
export function english(word, dictionary) {
  const w = word.toLowerCase().replace(/’/g, "'"), found = dictionary?.get(w);
  if (found) return found.split(/\s+/).flatMap((p) => ARPA[p.replace(/\d/, '')] ?? []);
  const rules = [['tion', ['CH', 'schwa', 'DD']], ['th', ['TH']], ['sh', ['CH']], ['ch', ['CH']], ['ph', ['FF']], ['oo', ['u']], ['ee', ['i']], ['ea', ['i']], ['ou', ['a', 'u']], ['ck', ['KK']], ['wh', ['W']]];
  const letters = { a: 'a', e: 'e', i: 'i', o: 'o', u: 'schwa', y: 'i', b: 'PP', p: 'PP', m: 'PP', f: 'FF', v: 'FF', t: 'DD', d: 'DD', n: 'DD', l: 'DD', k: 'KK', g: 'KK', c: 'KK', q: 'KK', h: 'schwa', j: 'CH', s: 'SS', z: 'SS', x: 'SS', r: 'RR', w: 'W' };
  const out = [], s = w.length > 3 ? w.replace(/e$/, '') : w;
  for (let i = 0; i < s.length;) {
    const rule = rules.find(([r]) => s.startsWith(r, i));
    if (rule) { out.push(...rule[1]); i += rule[0].length; } else { if (letters[s[i]]) out.push(letters[s[i]]); i++; }
  }
  return out;
}

/** La frase en el tiempo: [{ shape, from, to }], ajustada a lo que dura el plano. */
export function timeline(line, language, duration, dictionary) {
  const sounds = [];
  // las acotaciones entre paréntesis no se pronuncian
  for (const token of line.replace(/\([^)]*\)/g, ' ').match(/[\p{L}\p{M}'’]+|[.,;:!?…—]+/gu) ?? []) {
    if (/^[.,;:!?…—]/.test(token)) sounds.push({ shape: 'sil', d: token.length > 1 || /[.!?…]/.test(token) ? 0.32 : 0.16 });
    else for (const shape of language === 'en' ? english(token, dictionary) : spanish(token)) sounds.push({ shape, d: SHAPES[shape].d });
  }
  while (sounds.at(-1)?.shape === 'sil') sounds.pop();
  const total = sounds.reduce((s, x) => s + x.d, 0), start = Math.min(0.25, duration * 0.08);
  const k = total ? Math.min(1.15, (duration - start - 0.1) / total) : 1;
  let t = start;
  return sounds.map(({ shape, d }) => { const from = t; t += d * k; return { shape, from, to: t }; });
}

const BLEND = 0.045;   // cada sonido empieza a formarse antes y se deshace después (coarticulación)
/** Pesos de la boca en el instante t. */
export function mouthAt(track, t) {
  const mix = {};
  let sum = 0;
  const near = [];
  for (const s of track) {
    if (t < s.from - BLEND || t > s.to + BLEND) continue;
    const w = Math.max(0, Math.min(1, (t - s.from + BLEND) / (2 * BLEND), (s.to + BLEND - t) / (2 * BLEND)));
    if (w) { near.push([s.shape, w]); sum += w; }
  }
  for (const [shape, w] of near) for (const [name, v] of Object.entries(SHAPES[shape].m)) mix[name] = (mix[name] ?? 0) + v * w / Math.max(1, sum);
  return mix;
}
