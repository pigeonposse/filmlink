/**
 * script.js — del texto al guion estructurado: escenas, reparto y momentos (beats).
 * Reglas + Cascading Textflow. Sin modelos, sin red: el mismo texto da siempre lo mismo.
 */
import { read } from '../../vendor/textflow/engine.js';
import * as L from './lexicon.js';
import { findPlace, describeSpace, objectsIn } from './space.js';
import { OBJECTS, PLACES } from './world.js';
import { splitCover } from './meta.js';

const HEADING = /^\s*(?:\d+[A-Z]?\s*(?:[.)\-–]\s*)?)?(?:(INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|INT|EXT|INTERIOR|EXTERIOR)\b[.\s]*|(?:ESCENA|SCENE)\s*\d*\s*[:.\-–—]?\s*)(.*)$/i;
const SPEAKER_CAPS = /^\s*([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ]{1,24})(?:\s*\/\s*[A-ZÁÉÍÓÚÑ ]{2,24})?(?:\s*\([^)]*\))?\s*$/;
const SPEAKER_INLINE = /^\s*([A-ZÁÉÍÓÚÑ][\p{L}]+(?: [A-ZÁÉÍÓÚÑ][\p{L}]+)?)\s*(?:\([^)]*\))?\s*:\s*(.+)$/u;
const QUOTE = /["“«]([^"”»]+)["”»]/g;
const NOT_SPEAKER = /^(?:INT|EXT|FIN|CORTE|FADE|CUT|THE END|ESCENA|SCENE|ESTILO|NOTA|TITULO|TÍTULO)\b/i;
/**
 * La cabecera de una escena, o null. Admite la numeración de rodaje a ambos lados («12A EXT JUNGLE NIGHT 12A»)
 * y no confunde una frase que empiece por «interior» o «exterior»: la cabecera va en mayúsculas o con su punto.
 */
function headingOf(line) {
  const m = HEADING.exec(line);
  if (!m) return null;
  const word = m[1];
  if (word && word !== word.toUpperCase() && !new RegExp(`${word.replace(/[.\/]/g, '\\$&')}\\s*[./]`).test(line) && line !== line.toUpperCase()) return null;
  const number = /^\s*(\d+[A-Z]?)\b/.exec(line)?.[1];
  const text = number ? line.trim().replace(new RegExp(`\\s+${number}\\*?$`), '') : line.trim();
  return { word: word ?? '', text };
}
const CLOSING = /^\s*(?:\(?continued\)?:?(?:\s*\(\d+\))?|fin\.?|the end\.?|fade out\.?|fundido a negro\.?|corte a:?|cut to:?)\s*$/i;

const COVER = /\b(?:screenplay by|written by|teleplay by|story by|based (?:up)?on|shooting script|property of|all rights reserved|confidential|gui[oó]n de|escrito por|basad[oa] en|derechos reservados|confidencial)\b/i;
/**
 * Portadas y avisos legales: lo que va antes de la primera escena y firma o protege la obra no se rueda.
 * Se tapa sin mover el resto, para que cada plano siga señalando su sitio en el texto.
 */
function withoutFrontMatter(text) {
  const lines = text.split('\n'), heads = lines.map((l, i) => (headingOf(l) ? i : -1)).filter((i) => i >= 0);
  if (heads.length < 2) return text;
  const before = lines.slice(0, heads[0]);
  if (!COVER.test(before.join(' '))) return text;
  return [...before.map((l) => (l.includes('\f') ? l : ' '.repeat(l.length))), ...lines.slice(heads[0])].join('\n');
}

const title = (s) => s.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
const firstMatch = (list, text) => {
  let best = null;
  for (const item of list) { const m = item.re.exec(text); if (m && (!best || m.index < best.at)) best = { id: item.id, at: m.index }; }
  return best?.id ?? null;
};

/** Parte una línea en frases sin romper lo que va entre comillas. */
function sentences(line) {
  const out = []; let buf = '', open = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]; buf += c;
    if (c === '«' || c === '“') open = true;
    else if (c === '»' || c === '”') open = false;
    else if (c === '"') open = !open;
    const next = line[i + 1] ?? ' ';
    if (!open && /[.!?…]/.test(c) && /\s/.test(next)) { out.push(buf); buf = ''; }
  }
  out.push(buf);
  return out.map((s) => s.trim()).filter((s) => /\p{L}/u.test(s));
}

const roleKey = (word) => L.norm(word).replace(/(?<=[aeo])s$|(?<=(?:r|n|d))es$/, '').replace(/^wom[ae]n$/, 'woman').replace(/^m[ae]n$/, 'man').replace(/^children$/, 'child').replace(/^jovene$/, 'joven');
const genderOf = (word, article) => {
  const w = L.norm(word), a = L.norm(article ?? '');
  if (/^(girl|wom|madre|mujer|hermana)/.test(w) || /^(una|la|las|unas)$/.test(a) || /(a|as)$/.test(w) && !/^(policia|policias)$/.test(w)) return 'f';
  return 'm';
};

export function parseScript(source) {
  const text = withoutFrontMatter(splitCover(source).masked);          // la portada se tapa sin mover el resto
  const flow = read(text, { minMentions: 2, layerSize: 120 });
  const cast = new Map();     // clave → personaje
  const add = (key, data) => {
    let c = cast.get(key);
    if (!c) cast.set(key, (c = { key, mentions: 0, count: 1, group: false, gender: null, named: false, label: key, ...data }));
    c.mentions++;
    return c;
  };

  // 1 ── nombres propios: con mayúscula fuera del inicio de frase, o delante de un diálogo
  const lines = text.split('\n');
  const proper = new Set();
  const lowerSeen = new Set((text.match(/(?<![\p{L}])\p{Ll}[\p{L}]+/gu) ?? []).map(L.norm));
  for (const line of lines) {
    if (headingOf(line) || CLOSING.test(line)) continue;
    const caps = SPEAKER_CAPS.exec(line), inline = SPEAKER_INLINE.exec(line);
    const speaker = caps?.[1] ?? inline?.[1];
    if (speaker && !NOT_SPEAKER.test(speaker) && !L.NOT_NAMES.has(L.norm(speaker))) { proper.add(L.norm(speaker.trim())); continue; }
    for (const m of line.matchAll(/(?<![.!?…:"“«¿¡]\s*)(?<=[\p{L},;]\s+)(\p{Lu}\p{Ll}{2,})/gu)) {
      const k = L.norm(m[1]);
      if (!L.NOT_NAMES.has(k) && !lowerSeen.has(k)) proper.add(k);
    }
  }
  // un nombre que solo abre frases también cuenta si se repite y nunca aparece en minúscula
  const openers = {};
  for (const m of text.matchAll(/(?:^|[.!?…]\s+)(\p{Lu}\p{Ll}{2,})/gmu)) openers[m[1]] = (openers[m[1]] ?? 0) + 1;
  for (const [w, n] of Object.entries(openers)) {
    const k = L.norm(w);
    const known = findPlace(k) || [L.ACTIONS, L.TIMES].some((list) => list.some((x) => x.re.test(k))) || Object.values(OBJECTS).some(([words]) => new RegExp(`^(?:${words})$`).test(k));
    if (n >= 2 && !known && !L.NOT_NAMES.has(k) && !lowerSeen.has(k)) proper.add(k);
  }

  // 2 ── escenas y momentos
  const scenes = [];
  let scene = null, lastSubject = null, pendingSpeaker = null;
  const newScene = (heading) => {
    scene = { id: `s${scenes.length + 1}`, heading, location: findPlace(heading), time: null, traits: [], objects: [], wallColor: null, beats: [] };
    scene.time = firstMatch(L.TIMES, L.norm(heading));
    if (heading) describeSpace(scene, heading);
    scenes.push(scene); lastSubject = null;
  };

  const peopleIn = (sentence) => {
    const n = L.norm(sentence), found = [];
    for (const name of proper) {
      const m = new RegExp(`\\b${name}\\b`).exec(n);
      if (m) found.push({ at: m.index, c: add(name, { named: true, label: title(sentence.substr(m.index, name.length)) }) });
    }
    for (const m of n.matchAll(L.ROLE_RE)) {
      const [, article, word] = m;
      const plural = /s$|^(women|men|children)$/.test(word) && !/^(joven)$/.test(word);
      const gender = genderOf(word, article);
      const key = roleKey(word) + (plural ? '+' : '');
      const label = sentence.substr(m.index + m[0].length - word.length, word.length).toLowerCase();
      const before = n.slice(0, m.index + m[0].length - word.length);
      // aposición: «LUCÍA, una mujer delgada» y «su padre, un hombre alto» son una sola persona
      const apposed = /([\p{L}]+),\s*(?:un |una |a |an )(?:[\p{L}]+ )?$/u.exec(before)?.[1];
      const same = apposed && (cast.get(apposed) ?? cast.get(roleKey(apposed)));
      // «el anciano», «the old man» después de presentar al único personaje de ese sexo
      const definite = /\b(?:el|la|the)\s+(?:[\p{L}]+\s+)?$/u.test(before) && /^(hombre|mujer|man|woman|chic[oa]|boy|girl|joven|ancian[oa]|senora?|muchach[oa])$/.test(word);
      const known = definite ? [...cast.values()].filter((c) => !c.group && c.key !== key && (c.gender ?? (/a$|^(anna|woman|girl)$/.test(c.key) ? 'f' : 'm')) === gender) : [];
      const other = same ?? (known.length === 1 && !cast.has(key) ? known[0] : null);
      if (other && !plural) { other.mentions++; found.push({ at: m.index + m[0].length - word.length, c: other }); continue; }
      // «la chica» después de presentar a un personaje con nombre se refiere a él
      const c = add(key, { label, group: plural, gender, count: plural ? (L.NUMBERS[article] ?? 5) : 1 });
      if (plural && L.NUMBERS[article]) c.count = L.NUMBERS[article];
      found.push({ at: m.index + m[0].length - word.length, c });
    }
    return found.sort((a, b) => a.at - b.at).map((f) => f.c).filter((c, i, a) => a.indexOf(c) === i);
  };

  /** Todas las acciones, en el orden en que se leen. */
  const actionsIn = (text) => {
    const found = [];
    let rest = text, offset = 0;
    while (rest) {
      let hit = null;
      for (const a of L.ACTIONS) { const m = a.re.exec(rest); if (m && (!hit || m.index < hit.m.index)) hit = { id: a.id, m }; }
      if (!hit) break;
      if (found.at(-1) !== hit.id) found.push(hit.id);
      offset += hit.m.index + hit.m[0].length; rest = text.slice(offset);
    }
    return found;
  };
  const isFemale = (c) => (c.gender ?? (/a$/.test(c.key) ? 'f' : 'm')) === 'f';
  /** De quién habla una oración: su nombre, un pronombre, todos, o quien venía haciendo algo. */
  const ownerOf = (clause, fallback) => {
    // también quien aún no ha aparecido: una acotación puede nombrarle antes de su primera frase
    for (const name of proper) if (!cast.has(name) && new RegExp(`\\b${name}\\b`).test(clause)) add(name, { named: true, label: title(name) });
    const named = [...cast.values()].map((c) => ({ c, at: clause.search(new RegExp(`\\b${c.key.replace('+', '')}\\b`)) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
    if (L.TOGETHER.test(clause)) return '*';
    // «Ana y su abuelo se sientan»: lo hacen los dos
    if (named.length > 1 && /^[\p{L}]+,?\s+(?:y|e|and)\s+(?:(?:su|her|his|el|la|the) )?$/u.test(clause.slice(named[0].at, named[1].at))) return '*';
    const pronoun = /^\W*(ella|she)\b/.test(clause) ? true : /^\W*(el(?= (?:se|le|lo|no|mira|camina|corre|baja|niega|sonrie))|he)\b/.test(clause) ? false : null;
    if (pronoun !== null) {
      const same = [...cast.values()].filter((c) => !c.group && isFemale(c) === pronoun);
      return (same.includes(fallback) ? fallback : same.at(-1))?.key ?? fallback?.key;
    }
    // «de su copa», «a CHICA»: quien actúa es el primero que se nombra, salvo que vaya tras una preposición
    const actor = named.find((x) => !/\b(?:a|ante|hacia|contra|para|de|del|to|at|toward)\s+(?:la |el )?$/.test(clause.slice(0, x.at)));
    return actor?.c.key ?? fallback?.key;
  };

  const addBeat = (raw, forcedSpeaker = null, span = [0, 0], aside = '') => {
    if (!scene) newScene('');
    const quotes = [...raw.matchAll(QUOTE)].map((m) => m[1].trim());
    const narration = forcedSpeaker ? '' : raw.replace(QUOTE, ' ').trim();
    const n = L.norm(narration), note = L.norm(aside);        // la acotación dice qué hace y cómo se siente
    const people = narration ? peopleIn(narration) : [];
    if (forcedSpeaker) people.push(add(forcedSpeaker, { named: true, label: title(forcedSpeaker) }));

    const doing = `${note} ${n}`.trim();
    let subject = people[0] ?? null;
    if (!subject) {
      if (L.GROUP_PRONOUN.test(n)) subject = [...cast.values()].findLast((c) => c.group) ?? lastSubject;
      else subject = lastSubject;
    }
    if (/^\W*(ella|she)\b/.test(n)) subject = [...cast.values()].findLast((c) => !c.group && isFemale(c)) ?? subject;
    if (subject) { if (!subject.group) lastSubject = subject; if (!people.includes(subject)) people.unshift(subject); }

    // cada acción es de quien la hace: la acotación puede hablar de otro, y una frase de varios
    const acts = {};
    const give = (who = '', ids) => { if (ids.length) acts[who ?? ''] = acts[who ?? ''] ?? []; who ??= ''; if (ids.length) acts[who] = [...(acts[who] ?? []), ...ids.filter((id) => acts[who]?.at(-1) !== id)]; };
    if (note) give(ownerOf(note, subject), actionsIn(note));
    let carried = subject;
    for (const clause of n.split(/\bmientras\b|\bwhile\b|(?<=[.;])\s+/)) {
      if (!clause.trim()) continue;
      const owner = ownerOf(clause, carried);
      if (owner !== '*') carried = cast.get(owner) ?? carried;
      give(owner, actionsIn(clause));
    }
    const actions = [...new Set(Object.values(acts).flat())].map((id) => ({ id }));

    const location = findPlace(narration), time = firstMatch(L.TIMES, n);
    if (location) {
      if (!scene.location) scene.location = location;
      else if (location !== scene.location && actions.some((a) => a.id === 'walk' || a.id === 'run') && L.DIRECTION.approach.test(n) && scene.beats.length) {
        const carried = lastSubject; newScene(''); scene.location = location; lastSubject = carried;
      }
    }
    if (time && !scene.time) scene.time = time;
    if (narration) describeSpace(scene, narration);
    if (aside) describeSpace(scene, aside);

    const cues = {};
    for (const q of L.SHOT_CUES) if (q.re.test(n)) cues[q.key] ??= q.val;

    const speaker = quotes.length || forcedSpeaker ? (forcedSpeaker ? people.at(-1) : subject) : null;
    const line = forcedSpeaker ? raw.replace(QUOTE, '$1').trim() : quotes.join(' ');

    scene.beats.push({
      objects: narration ? objectsIn(narration) : [],
      text: forcedSpeaker ? `${title(forcedSpeaker)}: ${line}` : raw,
      span, aside, feel: `${aside} ${raw}`.trim(),
      subject: (speaker ?? subject)?.key ?? null,
      people: people.map((c) => c.key),
      actions: actions.map((a) => a.id), acts,
      dialogue: line ? { who: speaker?.key ?? null, line } : null,
      direction: L.DIRECTION.toCamera.test(n) ? 'toCamera' : L.DIRECTION.leave.test(n) ? 'leave' : L.DIRECTION.approach.test(n) ? 'approach' : null,
      far: /\b(?:al fondo|a lo lejos|lejos|in the distance|far end|far away)\b/.test(n),
      emotion: L.EMOTION.test(doing), suspense: L.SUSPENSE.test(n), cues,
      detail: /\b(?:mano|manos|dedos|hand|hands|fingers)\b/.test(n) ? 'hand' : /\b(?:rostro|cara|ojos|mirada|face|eyes)\b/.test(n) ? 'face' : /\b(?:copa|vaso|taza|arma|pistola|reloj|carta|llave|glass|cup|gun|watch|letter|key)\b/.test(n) ? 'object' : null,
      overhead: /\b(?:desde (?:el )?(?:techo|arriba)|from (?:the )?(?:ceiling|above))\b/.test(n),
    });
  };

  let offset = 0, aside = '';
  for (const line of lines) {
    const start = offset; offset += line.length + 1;
    const span = [start + (line.length - line.trimStart().length), start + line.trimEnd().length];
    if (!line.trim()) { if (line !== '\f') pendingSpeaker = null; continue; }
    if (CLOSING.test(line)) { pendingSpeaker = null; continue; }
    const h = headingOf(line);
    if (h) { newScene(h.text); scene.headingSpan = span; scene.outside = /^ext/i.test(h.word); pendingSpeaker = null; continue; }
    const caps = SPEAKER_CAPS.exec(line);
    if (caps && proper.has(L.norm(caps[1].trim()))) { pendingSpeaker = L.norm(caps[1].trim()); aside = ''; continue; }
    if (pendingSpeaker) {
      if (/^\s*\(.*\)\.?\s*$/.test(line)) { aside = line.trim().replace(/^\(|\)\.?$/g, ''); continue; }
      addBeat(line.trim(), pendingSpeaker, span, aside); aside = ''; continue;
    }
    const inline = SPEAKER_INLINE.exec(line);
    if (inline && proper.has(L.norm(inline[1]))) { addBeat(inline[2].trim(), L.norm(inline[1]), span); continue; }
    let at = 0;
    for (const s of sentences(line)) { const i = line.indexOf(s, at); at = i + s.length; addBeat(s, null, [start + i, start + i + s.length]); }
  }

  // 3 ── «la chica» = el único personaje con nombre de la misma frase de presentación
  const people = [...cast.values()].sort((a, b) => (a.group - b.group) || (b.mentions - a.mentions));
  const used = scenes.filter((s) => s.beats.length);
  let previous = 'room', outdoors = null;
  for (const s of used) {
    // un exterior sin nombre sigue en el mismo mundo que el exterior anterior
    if (!s.location) { s.location = s.outside ? outdoors ?? 'field' : previous; }
    previous = s.location; s.time ??= 'day';
    if (PLACES[s.location] && !PLACES[s.location].indoor) outdoors = s.location;
    // los rasgos y objetos dichos antes de saber el lugar se vuelven a leer ahora que se conoce
    for (const b of s.beats) describeSpace(s, b.text);
  }

  return {
    language: flow.language === 'auto' ? 'es' : flow.language,
    words: flow.words,
    motifs: flow.nodes.slice(0, 8).map((n) => ({ chain: n.chain, mentions: n.mentions, orbit: n.orbit.slice(0, 5) })),
    cast: people,
    scenes: used,
  };
}
