/**
 * people.js — quién es cada personaje: edad, sexo, complexión y aspecto, leídos de cómo lo presenta
 * el guion («TIM, the boy, is about nine years old», «una niña de ocho años», «GRANT, mid-thirties»).
 * Lo que el texto no dice se reparte para que nadie salga igual que otro, siempre igual para el mismo.
 */
import * as L from './lexicon.js';

const CHILD = /\b(nin[oa]s?|chiquill[oa]s?|nene|nena|cri[oa]s?|chaval(?:es|a|as)?|pequen[oa]s? (?:hij|niet)[oa]s?|child(?:ren)?|kids?|toddler|infant|little (?:boy|girl)|(?:young )?grand(?:son|daughter|children)|schoolboy|schoolgirl)\b/;
const BOYGIRL = /\b(?:the|a|an|young|her|his|little) (?:boy|girl)\b/;
const TEEN = /\b(teen(?:ager|aged?)?s?|adolescentes?|quinceaner[oa])\b/;
const OLD = /\b(ancian[oa]s?|abuel[oa]s?|viej[oa]s?|elderly|grand(?:ma|pa|mother|father|dad)|old (?:man|woman|lady))\b/;
const BUILD = { heavy: /\b(gord[oa]|obes[oa]|corpulent[oa]|rellen[oa]|heavyset|overweight|chubby|fat|heavy)\b/, thin: /\b(delgad[oa]|flac[oa]|escualid[oa]|enjut[oa]|thin|slim|skinny|gaunt|wiry)\b/, strong: /\b(fornid[oa]|musculos[oa]|atletic[oa]|robust[oa]|muscular|athletic|burly|powerful)\b/ };
const FEMALE = /\b(woman|girl|lady|female|mother|mom|daughter|sister|wife|aunt|granddaughter|grandmother|actress|mujer|nina|chica|senora|senorita|madre|hija|hermana|esposa|tia|nieta|abuela)\b/g;
const MALE = /\b(man|boy|guy|male|father|dad|son|brother|husband|uncle|grandson|grandfather|hombre|nino|chico|senor|padre|hijo|hermano|esposo|marido|tio|nieto|abuelo)\b/g;
const first = (table, text) => Object.keys(table).find((k) => table[k].test(text));

const UNITS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const WORD = `\\d{1,3}|(?:${Object.keys(TENS).join('|')})(?:[- ](?:y )?(?:${Object.keys(UNITS).join('|')}))?|${Object.keys(UNITS).join('|')}`;
const number = (s) => (/^\d+$/.test(s) ? Number(s) : s.split(/[- ]/).reduce((n, w) => n + (UNITS[w] ?? TENS[w] ?? 0), 0));

/** Los años que da una presentación, en cifras o en letras. */
export function yearsIn(intro) {
  const age = [
    new RegExp(`\\b(${WORD})[- ](?:years?[- ]old|anos)\\b`), new RegExp(`\\b(?:aged?|edad(?: de)?|about|around|looks|maybe|perhaps|unos|tiene|de) (?:about |around |unos )?(${WORD})(?= *(?:$|[,.;)·])| years| anos)`),
    new RegExp(`(?:^|· ) *(${WORD})(?= *(?:$|[,.;)·]))`),
  ];
  for (const re of age) { const m = re.exec(intro); if (m) { const n = number(m[1]); if (n > 0 && n < 110) return n; } }
  const decade = /\b(?:early |mid[- ]?|late )?(twent|thirt|fort|fift|sixt|sevent|eight)(?:ies|y ?ish|yish)\b/.exec(intro);
  if (decade) return { twent: 25, thirt: 35, fort: 45, fift: 55, sixt: 65, sevent: 75, eight: 85 }[decade[1]];
  return NaN;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Las frases donde el guion presenta a alguien: manda la que lo describe, con su nombre en mayúsculas. */
const cache = new Map();
function introduction(label, script) {
  const key = `${label}|${script.length}|${script.slice(0, 80)}`;
  if (cache.has(key)) return cache.get(key);
  const name = L.norm(label), safe = escape(name), found = [];
  const lines = String(script).split('\n').map((line) => [line, L.norm(line)]);
  const tells = (s) => !Number.isNaN(yearsIn(s)) || [CHILD, BOYGIRL, TEEN, OLD, new RegExp(FEMALE.source), new RegExp(MALE.source)].some((re) => re.test(s));
  // «NOMBRE, …» o «NOMBRE (8)»; sirve también el nombre completo del que este es el diminutivo («ALEXIS» → Lex)
  for (const [stem, exact] of [[`\\b${safe}\\b`, true], [name.length >= 3 ? `\\b[a-z]*(?:[a-z]${safe}|${safe}[a-z])[a-z]*\\b` : null, false]]) {
    if (!stem) continue;
    const re = new RegExp(`(${stem})(?: [a-z]+)? *[,(](.{0,110})`, 'g');
    for (const [line, plain] of lines) {
      if (!plain.includes(name)) continue;
      for (const m of plain.matchAll(re)) {
        const word = line.slice(m.index, m.index + m[1].length), shouted = word === word.toUpperCase();
        if (!exact && !shouted) continue;
        const text = m[2].split(/(?<=[a-z]{3})\. |\)/)[0];
        found.push({ text, score: (shouted ? 4 : 0) + (tells(text.slice(0, 70)) ? 2 : 0) + (exact ? 1 : 0), described: tells(text.slice(0, 70)) });
      }
    }
  }
  found.sort((a, b) => (b.described && b.score >= 4) - (a.described && a.score >= 4) || b.score - a.score);
  const out = found.slice(0, 2).map((f) => f.text).join(' · ');
  if (cache.size > 400) cache.clear();
  cache.set(key, out);
  return out;
}

/** 'f', 'm' o null: por cómo se le describe y por los pronombres que le siguen. */
export function genderOf(label, script) {
  const name = L.norm(label), intro = introduction(label, script).split(' · ')[0] ?? '';
  const count = (re, s) => (s.match(re) ?? []).length;
  // en la presentación manda la primera palabra que lo define («his sister»: ella)
  const f = intro.search(new RegExp(FEMALE.source)), m = intro.search(new RegExp(MALE.source));
  if (f >= 0 || m >= 0) return m < 0 || (f >= 0 && f < m) ? 'f' : 'm';
  const own = new RegExp(`\\b${escape(name)}\\b`, 'g'), plain = L.norm(script);
  let she = count(new RegExp(FEMALE.source, 'g'), name) * 5, he = count(new RegExp(MALE.source, 'g'), name) * 5;
  for (const hit of plain.matchAll(own)) {
    const after = plain.slice(hit.index + name.length, hit.index + name.length + 70).split(/[.!?\n]/)[0];
    // en español «ella» suele ser otra persona: solo cuentan los pronombres ingleses
    she += count(/\b(she|her|herself)\b/g, after); he += count(/\b(he|his|him|himself)\b/g, after);
  }
  return she > he * 1.2 ? 'f' : he > she * 1.2 ? 'm' : null;
}

const SKIN = ['#d9ab8f', '#c99474', '#e3bda3', '#b47f5f', '#d3a184', '#c08a6a'];
const HAIR = { black: '#1d1815', brown: '#4a2f1f', chestnut: '#6b4226', blond: '#c9a461', red: '#8e3f22', gray: '#9a9794', white: '#d8d5cf' };
const SAID = [['blond', /\b(blond\w*|rubi[oa]|fair[- ]haired)\b/], ['red', /\b(red[- ]?hair\w*|redhead\w*|ginger|pelirroj[oa])\b/], ['black', /\b(black hair|dark[- ]haired|dark hair|moren[oa]|pelo negro)\b/], ['brown', /\b(brown hair|brunette|castan[oa])\b/], ['gray', /\b(gr[ae]y(?:ing)?[- ]?hair\w*|silver hair|canos[oa]|pelo gris)\b/], ['white', /\b(white[- ]hair\w*|snow[- ]white|pelo blanco)\b/]];
const hash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

/** El aspecto: piel, pelo, peinado, barba y gafas; `index` reparte lo que el texto calla. */
export function looksOf(label, script, { female, age }, index = 0) {
  const intro = introduction(label, script), seed = hash(L.norm(label));
  const pick = (list, salt) => list[((seed >>> salt) + index) % list.length];
  const said = SAID.find(([, re]) => re.test(intro))?.[0];
  const tone = said ?? (age === 'old' ? pick(['gray', 'white'], 3) : pick(['brown', 'black', 'chestnut', 'blond', 'brown', 'red'], 3));
  const style = /\b(bald|calvo|rapado|shaved head)\b/.test(intro) ? 'bald' : /\b(pony ?tail|coleta|bun|mono|braid\w*|trenzas?)\b/.test(intro) ? 'tied'
    : /\b(long hair|melena|pelo largo)\b/.test(intro) ? 'long' : /\b(short hair|pelo corto|crew ?cut)\b/.test(intro) ? 'short'
    : female ? pick(age === 'child' ? ['long', 'tied', 'bob'] : ['long', 'bob', 'tied', 'long'], 7) : pick(['short', 'crop', 'short', 'swept'], 7);
  return {
    skin: pick(SKIN, 11), hair: HAIR[tone], style,
    beard: !female && age !== 'child' && /\b(beard\w*|barba|bearded|stubble|barbud[oa])\b/.test(intro),
    glasses: /\b(glasses|spectacles|gafas|lentes|anteojos)\b/.test(intro),
  };
}

/** { age: 'child'|'young'|'old', build, size } a partir del nombre y de cómo se le presenta. */
export function bodyOf(label, script, female) {
  const name = L.norm(label), intro = introduction(label, script), own = intro.split(' · ')[0] ?? '';
  const years = yearsIn(own) || yearsIn(intro);
  const young = CHILD.test(name) || CHILD.test(own) || BOYGIRL.test(own);
  const age = years < 13 ? 'child' : years >= 62 ? 'old' : years ? 'young' : young ? 'child' : OLD.test(name) || OLD.test(own) ? 'old' : 'young';
  const teen = (years >= 13 && years < 18) || (!years && TEEN.test(`${name} ${own}`));
  const build = first(BUILD, name) ?? first(BUILD, own) ?? 'normal';
  // cada adulto con su estatura; un niño, la de sus años
  const own_ = 1 + ((hash(name) % 7) - 3) * 0.009;
  const size = age === 'child' ? (years ? Math.min(0.86, 0.5 + years * 0.029) : 0.72)
    : teen ? 0.9 * own_ : (female ? 0.945 : 1) * (age === 'old' ? 0.975 : 1) * own_;
  return { age, build, size: Math.round(size * 1000) / 1000 };
}

const DRESS = [['dress', /\b(vestidos?|dress|gown)\b/], ['suit', /\b(traje|chaqueta|americana|esmoquin|corbata|suit|jacket|tuxedo)\b/], ['skirt', /\b(faldas?|skirt)\b/], ['tshirt', /\b(camiseta|t-?shirt)\b/], ['shirt', /\b(camisa|blusa|shirt|blouse)\b/]];
/** La ropa: la que diga el guion al presentarle; si no, la propia del lugar. */
export function outfitOf(label, script, female, elegant) {
  const safe = L.norm(label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), text = L.norm(script);
  const intro = [...text.matchAll(new RegExp(`\\b${safe}\\b[^.\\n]{0,90}`, 'g'))].map((m) => m[0]).join(' · ');
  return DRESS.find(([, re]) => re.test(intro))?.[0] ?? (elegant ? (female ? 'dress' : 'suit') : 'shirt');
}
