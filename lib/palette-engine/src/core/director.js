/**
 * director.js — convierte el guion en bloques de la línea de tiempo: cada bloque lleva su plano
 * (encuadre, ángulo, movimiento, lente), la puesta en escena (de dónde a dónde va cada actor)
 * y su duración. Reglas de montaje clásicas; las indicaciones escritas en el guion mandan.
 */
import { parseScript } from './script.js';
import { stageOf, obstacles, isFree, layout } from './sets.js';
import { boxOf, isSolid } from './volumes.js';
import { route } from './path.js';
import { PLACES } from './world.js';
import { emotionTracker, NEUTRAL } from './emotion.js';
import { describeWork } from './meta.js';
import { pageMap, pageOf, SECONDS_PER_PAGE } from './pages.js';
import { norm, ITEM_RE, DRINKS } from './lexicon.js';
import { director } from './camera.js';
import { cover, casualties, signsOf } from './coverage.js';
import { bodyOf, genderOf, looksOf, outfitOf } from './people.js';
import { TABLE, glassAfter, seatFrame } from './physics.js';
import { readGenre, styleFor } from './style.js';

/** Cada lugar tiene su propio aspecto, el mismo siempre que el guion vuelve a él. */
const variantOf = (s) => [...norm(s.heading || `${s.location} ${s.id}`).replace(/\b(?:int|ext|dia|noche|tarde|amanecer|atardecer|day|night|dawn|dusk|later|continuous|continued|morning|evening)\b|\d+[a-z]?|[^a-z]/g, '')].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261) % 997;
/** Cuántas figuras caben a la vez en una viñeta. */
const ON_SCREEN = 6;
export const SIZES  = ['extreme', 'close', 'mediumClose', 'medium', 'mediumLong', 'full', 'wide'];
export const ANGLES = ['eye', 'low', 'high', 'top'];
export const MOVES  = ['static', 'dollyIn', 'dollyOut', 'follow', 'lead', 'trackSide', 'pan', 'orbit', 'crane', 'handheld', 'zoomIn', 'overShoulder', 'pov'];
export const SIDES  = ['front', 'frontLeft', 'left', 'backLeft', 'back', 'backRight', 'right', 'frontRight'];
export const ACTION_IDS = ['idle', 'walk', 'run', 'crouch', 'rise', 'jump', 'sit', 'fall', 'lie', 'fight', 'wave', 'point', 'reach', 'dance', 'cry', 'turn', 'look', 'talk', 'drink', 'aim', 'clutch', 'lookhand', 'shake', 'lookaway', 'chin', 'finish', 'setdown', 'swirl', 'refill', 'smile', 'stare', 'cock', 'lookdown', 'take', 'read', 'phone'];
export const LOCATION_IDS = Object.keys(PLACES);
export const TIME_IDS = ['day', 'dawn', 'dusk', 'night'];

export { stageOf };
const SPEED = { walk: 1.15, run: 3.4 };
const COLORS = ['#e6e8ee', '#e8772e', '#3fa7d6', '#59c36a', '#d65db1', '#e5c453', '#8f7ae5'];
const pick = (e) => ({ name: e.name, intensity: e.intensity });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v) => Math.round(v * 100) / 100;

export function blockDuration(beat) {
  const words = beat.text.split(/\s+/).length;
  let d = 1.6 + words * 0.17 + Math.max(0, beat.actions.length - 1) * 0.9;
  if (beat.dialogue) d = Math.max(d, 1.2 + beat.dialogue.line.split(/\s+/).length * 0.38);
  return round(clamp(d, 2, 8));
}

const LEAVES = /\b(?:se levanta\w*|se levanto|se pone de pie|se incorpora|se marcha|se va\b|sale\b|stands? up|gets? up|leaves)\b/;
const SEATED = new Set(['idle', 'look', 'talk', 'reach', 'cry', 'point', 'wave', 'sit', 'drink', 'aim', 'clutch', 'lookhand', 'shake', 'lookaway', 'chin', 'finish', 'setdown', 'swirl', 'refill', 'smile', 'stare', 'cock', 'lookdown', 'take', 'read', 'phone']);
const MEAL = /\b(?:cena\w*|comida|almuerz\w*|desayun\w*|vino|copas?|sentad[oa]s?|dinner|lunch|breakfast|meal|wine|sitting)\b/;
const TABLE_PLACES = ['restaurant', 'bar', 'kitchen', 'livingroom', 'room', 'office'];
/** ¿La escena es una conversación alrededor de una mesa? */
const aroundTable = (s) => /\b(?:mesa|table|barra)\b/.test(norm(s.heading))
  // sentados a una mesa, o frente a frente
  || s.beats.some((b) => { const t = norm(b.text); return /\b(?:sient\w+|sentad\w+|sits?|sitting|seated)\b/.test(t) && /\b(?:mesa|table|frente a frente|facing each other|frente a (?:el|ella)|across from)\b/.test(t); })
  || (TABLE_PLACES.includes(s.location) && s.beats.filter((b) => b.dialogue).length >= 2 && s.beats.slice(0, 4).some((b) => MEAL.test(norm(b.text))));

/** Lo que la emoción pide a la cámara: distancia, altura y movimiento. */
export function emotionCamera(e, actions, flip = false) {
  const quiet = !['walk', 'run', 'jump', 'fight', 'dance', 'fall'].some((x) => actions.includes(x));
  if (e.intensity < 0.5 || !quiet) return {};
  const out = {};
  if (['fear', 'sadness', 'despair', 'surprise', 'love', 'guilt', 'shame'].includes(e.name)) Object.assign(out, { size: ['crouch', 'sit', 'lie'].some((x) => actions.includes(x)) ? 'medium' : 'close', side: flip ? 'frontRight' : 'frontLeft' });
  if (e.name === 'anger') Object.assign(out, { size: 'mediumClose', angle: 'low' });
  if (['joy', 'pride', 'hope'].includes(e.name)) out.angle = 'low';
  if (['sadness', 'despair', 'shame'].includes(e.name) && out.size !== 'close') out.angle = 'high';
  return out;
}

function pickCamera(beat, ctx) {
  const has = (...a) => a.some((x) => beat.actions.includes(x));
  const cam = { size: 'medium', angle: 'eye', move: 'static', side: 'front', lens: ctx.lens };
  if (ctx.first)                      Object.assign(cam, { size: 'wide', move: 'dollyIn', side: 'back' });
  else if (beat.dialogue)             Object.assign(cam, { size: 'mediumClose', move: ctx.others ? 'overShoulder' : 'dollyIn', side: ctx.dialogueFlip ? 'frontRight' : 'frontLeft' });
  else if (has('run'))                Object.assign(cam, { size: 'full', angle: 'low', move: beat.direction === 'toCamera' ? 'lead' : 'follow', side: beat.direction === 'toCamera' ? 'front' : 'back' });
  else if (has('walk'))               Object.assign(cam, ctx.walks % 3 === 0 ? { size: 'full', move: 'follow', side: 'back' } : ctx.walks % 3 === 1 ? { size: 'full', move: 'trackSide', side: 'right' } : { size: 'medium', move: 'lead', side: 'frontLeft' });
  else if (has('crouch', 'fall', 'lie')) Object.assign(cam, { size: 'full', angle: has('lie') ? 'high' : 'low', move: 'dollyIn', side: 'frontLeft' });
  else if (has('jump', 'dance', 'fight')) Object.assign(cam, { size: 'full', angle: 'low', move: has('jump') ? 'handheld' : 'orbit', side: 'frontRight' });
  else if (has('cry'))                  Object.assign(cam, { size: 'close', move: 'dollyIn', side: 'front' });
  else if (has('look', 'point'))      Object.assign(cam, { size: 'mediumClose', move: 'overShoulder', side: 'back' });
  else if (beat.group)                Object.assign(cam, { size: 'wide', move: 'pan', side: 'frontLeft' });
  else if (has('sit', 'reach', 'wave')) Object.assign(cam, { size: 'medium', move: 'static', side: 'frontRight' });
  const e = beat.emotionState ?? NEUTRAL, quiet = !has('walk', 'run', 'jump', 'fight', 'dance', 'fall');
  if (!ctx.first && !beat.far) Object.assign(cam, emotionCamera(e, beat.actions, ctx.dialogueFlip));
  if (beat.suspense && !beat.dialogue && quiet && cam.angle === 'eye') cam.angle = 'low';
  // ritmo: no repetir dos veces seguidas el mismo encuadre y lado
  if (ctx.prev && ctx.prev.size === cam.size && ctx.prev.side === cam.side && !beat.dialogue) {
    cam.size = SIZES[clamp(SIZES.indexOf(cam.size) + (cam.size === 'wide' ? -2 : 1), 1, 5)];
    cam.side = cam.side === 'back' ? 'backLeft' : cam.side === 'front' ? 'frontRight' : cam.side;
  }
  return { ...cam, ...beat.cues };
}

/** Texto → proyecto completo. `previous` conserva el estilo global y las fichas de reparto. */
/**
 * El plano que se anuncia es el que la cámara puede rodar limpio. Resolverlo es lo más costoso, así que
 * en guiones largos se hace solo cuando el plano se va a ver.
 */
export function solveShot(project, b) {
  if (!b?.pending) return b;
  delete b.pending;
  const r = director(b, project.scenes.find((s) => s.id === b.scene)).report;
  if (r.camera !== b.camera && (r.changed || r.move !== b.camera.move || r.camera.part !== b.camera.part)) { b.camera = { ...r.camera, ...(b.camera.manual ? { manual: b.camera.manual } : {}) }; if (!b.camera.part) { delete b.camera.part; delete b.camera.point; } }
  return b;
}

export function buildProject(text, previous = null, { lazy = false } = {}) {
  const script = parseScript(text);
  const genres = previous?.global?.genres ?? readGenre(text);
  const global = {
    genres,
    title: 'Corto sin título', aspect: '16:9', fps: 24, lens: 'auto', fisheye: 0,
    ...styleFor(genres),
    sound: 'Diegetic ambience, footsteps and room tone, no music',
    avoid: 'No text, no subtitles, no logos, no mannequins, no 3D render look',
    maxSegment: 15, audio: true,
    ...(previous?.global ?? {}),
  };

  const leadKey = script.cast.find((c) => !c.group)?.key;
  let extra = 1;
  const cast = script.cast.map((c) => {
    const old = previous?.cast.find((o) => o.key === c.key);
    const role = c.key === leadKey ? 'lead' : 'extra';
    return {
      id: c.key, key: c.key, name: c.label, role, group: c.group, count: Math.min(c.count, 8),
      color: role === 'lead' ? COLORS[0] : c.group ? COLORS[1] : COLORS[2 + (extra++ % (COLORS.length - 2))],
      gender: c.gender ?? (/a$/i.test(c.label) ? 'f' : 'm'),
      description: '', images: [],
      ...(old ? { name: old.name, color: old.color ?? (role === 'lead' ? COLORS[0] : c.group ? COLORS[1] : COLORS[2]), description: old.description, images: old.images, count: old.count, gender: old.gender ?? c.gender ?? (/a$/i.test(c.label) ? 'f' : 'm') } : {}),
    };
  });
  // cuerpo de cada uno según cómo lo presenta el guion
  const elegant = script.scenes.some((s) => s.traits.includes('luxurious')) || /\b(elegante|de gala|elegant|formal)\b/.test(norm(text));
  cast.forEach((c, i) => {
    const told = previous?.cast.find((o) => o.key === c.key)?.gender ?? genderOf(c.name, text);
    if (told && !c.group) c.gender = told;
    const body = bodyOf(c.name, text, c.gender === 'f');
    Object.assign(c, body, { outfit: outfitOf(c.name, text, c.gender === 'f', elegant && body.age !== 'child'), looks: looksOf(c.name, text, { female: c.gender === 'f', age: body.age }, i) });
  });
  if (!cast.length) cast.push({ id: 'protagonista', key: 'protagonista', name: 'protagonista', role: 'lead', group: false, count: 1, gender: null, color: COLORS[0], description: '', images: [] });
  const byId = Object.fromEntries(cast.map((c) => [c.id, c]));

  const blocks = [], scenes = [], scenePlan = [];
  let dialogueFlip = false, walks = 0;
  const mind = emotionTracker(script.language);

  for (const s of script.scenes) {
    const old = previous?.scenes?.find((o) => o.id === s.id && o.heading === s.heading && o.manual);
    const talkers = [...new Set(s.beats.flatMap((b) => [...b.people, b.subject]).filter((k) => byId[k] && !byId[k].group))].slice(0, 2);
    const told = norm(`${s.heading} ${s.beats.map((b) => `${b.text} ${b.aside ?? ''}`).join(' ')}`);
    let table = aroundTable(s) && talkers.length ? { x: 0, z: -3.4 } : null;
    // «en un rincón»: la mesa va a una esquina del local
    if (table && /\b(?:rincon|esquina|corner)\b/.test(told)) { const room = stageOf({ location: s.location, traits: s.traits }); if (room.indoor) table = { x: round(-room.halfW + 1.7), z: round(room.far + 2) }; }
    const intimate = /\b(?:velas?|candil|penumbra|tenue|rincon|intim\w+|serena|candle\w*|dim|intimate)\b/.test(told);
    const mood = /\b(?:velas?|candle\w*)\b/.test(told) || (s.time === 'night' && table && intimate) ? 'candle' : /\b(?:penumbra|tenue|a oscuras|dim|dark room)\b/.test(told) ? 'dim' : null;
    const sceneInfo = { ...(mood ? { mood } : {}), variant: variantOf(s), id: s.id, heading: s.heading, headingSpan: s.headingSpan, location: s.location, time: s.time, traits: s.traits, objects: s.objects.filter((o) => !table || !['table', 'chair'].includes(o.id)), wallColor: s.wallColor, table, ...(old ? { location: old.location, time: old.time, manual: true } : {}) };
    const stage = stageOf(sceneInfo);
    scenes.push(sceneInfo);
    mind.newScene();
    const boxes = obstacles(sceneInfo);
    const seats = layout(sceneInfo).filter((p) => p.seat);
    const things = layout(sceneInfo).filter((p) => p.solid && p.object);
    const solid = layout(sceneInfo).filter(isSolid).map((p) => ({ ...Object.fromEntries(Object.entries(boxOf(p)).map(([k, v]) => [k, Math.round(v * 1000) / 1000])), ...(p.chair ? { chair: p.chair } : {}) }));
    const pushed = new Set();            // sillas ya retiradas de la mesa
    /** el punto libre más cercano: ni dentro de un mueble ni encima de otra persona */
    const spot = (x, z, self) => {
      const clear = (px, pz) => isFree(sceneInfo, boxes, px, pz) && [...pos].every(([k, o]) => k === self || Math.hypot(o.x - px, o.z - pz) > 0.6);
      for (let r = 0; r <= 4; r += 0.2) for (let i = 0; i < (r ? 16 : 1); i++) {
        const px = x + Math.cos(i * Math.PI / 8) * r, pz = z + Math.sin(i * Math.PI / 8) * r;
        if (clear(px, pz)) return { x: round(px), z: round(pz) };
      }
      return { x: round(x), z: round(z) };
    };
    const pos = new Map();               // id (o id#n) → {x, z, yaw}: continuidad dentro de la escena
    let prevCam = null, first = true;

    const place = (c) => {
      if (c.group) {
        for (let i = 0; i < c.count; i++) {
          const key = `${c.id}#${i}`;
          if (pos.has(key)) continue;
          const lead = [...pos.entries()].find(([k]) => !k.includes('#'))?.[1];
          const z0 = (lead?.z ?? 0) - 2.5;
          // en fila contra la pared (interior) o en corro (exterior)
          const where = stage.indoor
            ? { x: -stage.halfW + 0.45 + (i % 2) * 0.12, z: clamp(z0 - i * 0.95, stage.far + 1, stage.near - 1), yaw: Math.PI / 2 }
            : { x: Math.cos(i * 2.4) * 2.2, z: z0 - 2 + Math.sin(i * 2.4) * 1.6, yaw: round(i * 0.7) };
          pos.set(key, { ...spot(where.x, where.z, key), yaw: where.yaw, pose: 'idle' });
        }
        return Array.from({ length: c.count }, (_, i) => `${c.id}#${i}`);
      }
      if (!pos.has(c.id)) {
        const n = [...pos.keys()].filter((k) => !k.includes('#')).length;
        const where = n === 0 ? { x: 0.3, z: 0, yaw: Math.PI } : { x: (n % 2 ? -1 : 1) * 0.55, z: -2.2 - (n - 1) * 0.8 + (pos.values().next().value.z ?? 0), yaw: 0 };
        pos.set(c.id, { ...spot(where.x, where.z, c.id), yaw: where.yaw, pose: 'idle' });
      }
      return [c.id];
    };

    // sentados frente a frente antes de la primera frase
    // cada comensal, su sitio; quien en el texto entra o llega, se sienta cuando lo dice
    const places = new Map(table ? talkers.map((id, i) => [id, [table.x + (i ? 0.74 : -0.74), table.z, i ? -Math.PI / 2 : Math.PI / 2]]) : []);
    for (const [id, [x, z, yaw]] of places) {
      const first = s.beats.map((b) => b.acts?.[id]).find((a) => a?.length);
      if (!first?.some((a) => a === 'walk' || a === 'run')) pos.set(id, { x, z, yaw, pose: 'sit', seated: true });
    }
    // los objetos de mano que nombra cada uno; en una mesa donde se bebe, cada comensal tiene lo suyo
    const itemIn = (text) => ITEM_RE.map(([id, re]) => ({ id, at: text.search(re) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0]?.id;
    const drink = DRINKS.includes(itemIn(told)) ? itemIn(told) : /\b(?:vino|wine|bebid\w+|drinks?|sorbos?|sips?|brind\w+)\b/.test(told) ? 'glass' : ITEM_RE.filter(([id]) => DRINKS.includes(id)).find(([, re]) => re.test(told))?.[0];
    const little = /\b(?:ultim\w+ (?:sorbos?|trago)|casi vaci\w+|last sips?|almost empty)\b/.test(told);
    const meal = /\b(?:cena\w*|comida|almuerz\w*|desayun\w*|vino|brind\w+|sorbos?|dinner|lunch|breakfast|meal|wine|toast|sips?)\b/.test(told);
    const glasses = new Map(drink && meal ? [...places.keys()].map((id) => [id, { type: drink, level: little ? 0.4 : 0.65, held: false }]) : []);
    const armedWith = casualties(s.beats, talkers).holder;
    const from0 = blocks.length;
    const lastSeen = new Map();          // personaje → último momento en que el texto lo nombra
    let moment = 0;

    for (const beat of s.beats) {
      const people = beat.people.map((k) => byId[k]).filter(Boolean);
      const subject = byId[beat.subject] ?? people[0] ?? cast[0];
      if (!people.includes(subject)) people.unshift(subject);
      people.sort((a, b) => (a !== subject) - (b !== subject));
      for (const c of people) {
        const isNew = !c.group && !pos.has(c.id);
        place(c);
        // «al fondo», «a lo lejos»: quien aparece así se coloca al final del decorado
        if (isNew && beat.far) pos.set(c.id, { ...spot(0, Math.max(stage.far + 1.5, (pos.values().next().value.z ?? 0) - 11), c.id), yaw: 0, pose: 'idle' });
      }
      const subjectKeys = place(subject);
      const duration = blockDuration(beat);
      // quien está sentado a la mesa no se mueve salvo que el texto diga claramente que se levanta o se va
      const sitting = table && subjectKeys.length === 1 && pos.get(subjectKeys[0]).seated;
      // lo que cada uno hace en esta frase
      const own = (id) => [...new Set([...(beat.acts?.[id] ?? []), ...(beat.acts?.['*'] ?? [])])];
      if (armedWith) for (const id of Object.keys(beat.acts ?? {})) if (id !== armedWith) { const gun = beat.acts[id].filter((a) => a === 'cock' || a === 'aim'); if (gun.length) { beat.acts[id] = beat.acts[id].filter((a) => !gun.includes(a)); beat.acts[armedWith] = [...(beat.acts[armedWith] ?? []), ...gun]; } }
      // sin sujeto reconocido, o en plural, las acciones son de la frase entera
      let mine = beat.acts && beat.subject && subjectKeys.length === 1 ? [...new Set([...own(subject.id), ...(beat.acts[''] ?? [])])] : beat.actions;
      if (sitting && !LEAVES.test(norm(`${beat.aside ?? ''} ${beat.dialogue ? '' : beat.text}`))) mine = mine.filter((a) => SEATED.has(a));
      else if (sitting && !mine.includes('rise')) mine = ['rise', ...mine];
      const moving = mine.find((a) => SPEED[a]);
      if (moving) walks++;

      const actions = mine.length ? [...mine] : [beat.dialogue ? 'talk' : 'idle'];
      if (beat.dialogue && beat.dialogue.who === subject.id && !actions.includes('talk')) actions.push('talk');

      const feeling = mind.step(beat.feel ?? beat.text, subject.id, [...new Set([...pos.keys()].map((k) => k.split('#')[0]))].filter((id) => id !== subject.id && people.some((c) => c.id === id)));
      const actors = [];
      // en cuadro está quien protagoniza o acaba de ser nombrado, no todo el que ha pasado por la escena
      moment++;
      for (const c of people) lastSeen.set(c.id, moment);
      const rank = (key) => { const id = key.split('#')[0]; return subjectKeys.includes(key) ? 1000 : (people.some((c) => c.id === id) ? 500 : 0) + (places.has(key) ? 200 : 0) + (moment - (lastSeen.get(id) ?? -99) <= 8 ? 100 - (moment - lastSeen.get(id)) : -1000); };
      const present = new Set(pos.size <= ON_SCREEN ? pos.keys() : [...pos.keys()].filter((k) => rank(k) > 0).sort((a, b) => rank(b) - rank(a)).slice(0, ON_SCREEN));
      for (const k of subjectKeys) present.add(k);
      for (const [key, from] of pos) {
        if (!present.has(key)) continue;
        const owner = byId[key.split('#')[0]];
        const isSubject = subjectKeys.includes(key);
        const mentioned = people.includes(owner);
        let to = { x: from.x, z: from.z }, yaw = from.yaw, acts;
        if (isSubject) {
          acts = actions;
          if (moving) {
            const travel = SPEED[moving] * duration * (moving === 'run' ? 0.75 : 0.65) / Math.max(1, actions.length * 0.7);
            const target = people.find((c) => c !== subject && !c.group);
            let dir = beat.direction === 'toCamera' ? 1 : -1;
            if (from.z + dir * travel < stage.far + 1) dir = 1;
            if (from.z + dir * travel > stage.near - 1) dir = -1;
            if (target && beat.direction === 'approach') {
              const t = pos.get(target.id), dx = t.x - from.x, dz = t.z - from.z, dist = Math.hypot(dx, dz) || 1;
              const go = Math.max(0, Math.min(travel, dist - 0.9));
              to = { x: from.x + dx / dist * go, z: from.z + dz / dist * go };
              yaw = Math.atan2(dx, dz);
            } else {
              const lateral = subject.group ? 0 : clamp(-from.x * 0.4, -0.6, 0.6);
              to = { x: from.x + lateral, z: from.z + dir * travel };
              yaw = Math.atan2(lateral, dir * travel);
            }
            // se avanza mientras haya paso: nadie atraviesa muebles ni personas
            let reach = { x: from.x, z: from.z };
            for (let k = 0.05; k <= 1.0001; k += 0.05) {
              const px = from.x + (to.x - from.x) * k, pz = from.z + (to.z - from.z) * k;
              if (!isFree(sceneInfo, boxes, px, pz, 0.25)) break;
              reach = { x: px, z: pz };
            }
            to = spot(reach.x, reach.z, key);
          }
          if (actions.includes('turn') && !moving) yaw = from.yaw + Math.PI;
          const other = people.find((c) => c !== subject && !c.group);
          if (!moving && !actions.includes('turn') && other && (beat.dialogue || actions.includes('look'))) {
            const t = pos.get(other.id); yaw = Math.atan2(t.x - from.x, t.z - from.z);
          }
        } else {
          const speaker = pos.get(subjectKeys[0]);
          // quien no es el sujeto hace lo que el texto diga de él («(CHICA termina su copa)»)
          const theirs = owner.group ? [] : own(owner.id).filter((a) => !from.seated || SEATED.has(a));
          acts = theirs.length ? theirs : [from.pose === 'sit' || from.pose === 'lie' || from.pose === 'crouch' ? from.pose : mentioned && beat.dialogue ? 'look' : 'idle'];
          if (mentioned && !owner.group && beat.dialogue && !from.seated) yaw = Math.atan2(speaker.x - from.x, speaker.z - from.z);
        }
        // quien toca, abre o señala algo va hasta ello y lo mira
        let use = null;
        if (isSubject && !subject.group && acts.some((a) => a === 'reach' || a === 'point' || a === 'look') && !acts.some((a) => a === 'sit' || a === 'crouch')) {
          const found = (beat.objects ?? []).map((id) => things.filter((t) => t.object === id).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0]).find(Boolean);
          if (found && Math.hypot(found.x - from.x, found.z - from.z) < 14) {
            if (acts.includes('reach')) {
              const dx = from.x - found.x, dz = from.z - found.z, side = Math.abs(found.x) > stage.halfW - 1.3;
              const stand = side ? { x: found.x - Math.sign(found.x) * (found.w / 2 + 0.45), z: found.z } : { x: found.x + dx / (Math.hypot(dx, dz) || 1) * (found.w / 2 + 0.5), z: found.z + dz / (Math.hypot(dx, dz) || 1) * (found.d / 2 + 0.5) };
              to = spot(stand.x, stand.z, key); use = found;
              if (Math.hypot(to.x - from.x, to.z - from.z) > 0.5) { acts = ['walk', ...acts.filter((a) => a !== 'walk')]; }
            }
            yaw = Math.atan2(found.x - to.x, found.z - to.z);
          }
        }
        // quien se sienta va a una silla del decorado, si hay una cerca y libre
        let seat = null;
        if (acts.includes('sit') && places.has(key) && !from.seated) {           // a su sitio en la mesa
          const [x, z, turned] = places.get(key); to = { x, z }; yaw = turned; seat = { x, z, yaw: turned };
        } else if (isSubject && !subject.group && acts.includes('sit') && !from.seated) {
          seat = seats.filter((c) => Math.hypot(c.x - to.x, c.z - to.z) < 5 && [...pos].every(([k, o]) => k === key || Math.hypot(o.x - c.x, o.z - c.z) > 0.5))
            .sort((a, b) => Math.hypot(a.x - to.x, a.z - to.z) - Math.hypot(b.x - to.x, b.z - to.z))[0] ?? null;
          if (seat) { to = { x: seat.x, z: seat.z }; yaw = seat.yaw; }
        }
        // quien se levanta de la mesa retira la silla, se pone en pie y sale por un lado
        let path = null;
        const walks_ = acts.some((a) => SPEED[a]), others = [...pos].filter(([k]) => k !== key).map(([, o]) => o);
        const free = (x, z) => isFree(sceneInfo, boxes, x, z, 0.26) && others.every((o) => Math.hypot(o.x - x, o.z - z) > 0.5);
        // el hueco entre la mesa y la silla retirada, y la salida por el costado
        const gap = (x, z, toward = 1) => { const side = Math.sign(x - table.x), step = [round(x - side * 0.1), z]; return [step, [step[0], round(z + toward * 0.74)]]; };
        let arriving = false;
        // las sillas también estorban al pasar (la propia, retirada)
        const low = solid.filter((b) => b.chair).map((b) => ({ ...b, x: b.x + b.chair * 0.5 }));
        const clear = (x, z) => free(x, z) && low.every((b) => Math.abs(x - b.x) > b.hx + 0.19 || Math.abs(z - b.z) > b.hz + 0.19);
        if (from.seated && acts.includes('rise') && places.has(key)) {
          const [step, out] = gap(from.x, from.z);
          const onward = walks_ ? route(out, [to.x, to.z], clear).slice(1) : [];
          if (!walks_) to = { x: out[0], z: out[1] };
          path = [[from.x, from.z], step, out, ...onward];
          const facing = [...pos].find(([k]) => k !== key && !k.includes('#'))?.[1];
          if (acts.includes('turn') && facing) yaw = Math.atan2(to.x - facing.x, to.z - facing.z);
        } else if (!from.seated && places.has(key) && acts.includes('sit') && walks_ && seat) {
          // llega por el costado, entra delante de su silla y se sienta
          // por el costado más cercano a por donde viene
          const [step, out] = gap(to.x, to.z, Math.sign(from.z - to.z) || 1);
          path = [...route([from.x, from.z], out, clear), step, [to.x, to.z]];
          arriving = true;
        }
        // al caminar se rodean muebles y personas
        if (!path && Math.hypot(to.x - from.x, to.z - from.z) > 0.25 && walks_) {
          const found = route([from.x, from.z], [to.x, to.z], free);
          if (found.length > 2) path = found;
        }
        const reach = [[from.x, from.z], ...(path ?? []), [to.x, to.z]];
        const near = solid.filter((b) => reach.some(([x, z]) => Math.hypot(b.x - x, b.z - z) < 1.15 + Math.hypot(b.hx, b.hz)) || (b.chair && places.has(key)));
        const chairOut = pushed.has(key);
        if (path && from.seated && places.has(key)) pushed.add(key);
        const build = byId[owner.id]?.build;
        // quien coge o usa algo lo tiene desde ese momento
        const using = acts.some((a) => ['take', 'read', 'phone', 'drink', 'finish', 'swirl', 'setdown'].includes(a));
        if (using) {
          const told_ = norm(`${beat.aside ?? ''} ${beat.text}`), type = itemIn(told_) ?? (acts.includes('phone') ? 'phone' : acts.includes('read') ? 'book' : acts.some((a) => a === 'drink' || a === 'finish') ? 'glass' : null);
          const had = glasses.get(key);
          if (type && (!had || (had.type !== type && !had.held))) glasses.set(key, { type, level: DRINKS.includes(type) ? 0.65 : 0, held: acts.includes('setdown') });
        }
        const entry = {
          ...(places.has(key) ? { table: { x: table.x, z: table.z, seat: places.get(key) } } : {}), ...(glasses.has(key) ? { glass: { ...glasses.get(key) } } : {}),
          ...(owner.gender === 'f' ? { narrow: 0.93 } : {}), ...(near.length ? { solids: near } : {}), ...(path ? { path } : {}), ...(chairOut ? { chair: true } : {}), ...(arriving ? { arriving: true } : {}), ...(build && build !== 'normal' ? { build } : {}),
          key, cast: owner.id, actions: [...acts], startPose: from.pose,
          from: [from.x, from.z], to: [round(to.x), round(to.z)], yawFrom: round(from.yaw), yaw: round(yaw),
          emotion: pick(feeling.cast[owner.id] ?? NEUTRAL),
          ...(byId[owner.id]?.size && byId[owner.id].size !== 1 ? { size: byId[owner.id].size } : {}),
          ...(seat || (from.seated && !acts.some((a) => SPEED[a] || a === 'rise')) ? { seated: true } : {}),
        };
        actors.push(entry);
        if (glasses.has(key)) glasses.set(key, { ...glasses.get(key), ...glassAfter(glasses.get(key), acts) });
        const last = acts.at(-1);
        const held = ['sit', 'lie', 'crouch'].includes(last) ? last : last === 'fall' ? 'lie'
          : !acts.includes('rise') && SEATED.has(last) && ['sit', 'crouch', 'lie'].includes(from.pose) ? from.pose : 'idle';
        pos.set(key, { x: entry.to[0], z: entry.to[1], yaw: entry.yaw, pose: held, seated: entry.seated && held === 'sit' });
      }

      const camera = pickCamera({ ...beat, actions, group: subject.group, emotionState: feeling.cast[subject.id] }, {
        first, prev: prevCam, lens: global.lens, dialogueFlip, walks, others: people.length > 1,
      });
      if (beat.dialogue) dialogueFlip = !dialogueFlip;
      if (beat.far && !beat.cues.size) Object.assign(camera, { size: 'full', move: 'overShoulder', side: 'back' });
      camera.focus = subjectKeys.length > 1 ? subject.id : subjectKeys[0];
      prevCam = camera; first = false;

      blocks.push({
        id: `b${blocks.length + 1}`, scene: s.id, text: beat.text, duration, camera, actors,
        dialogue: beat.dialogue ? { who: byId[beat.dialogue.who] ? beat.dialogue.who : subject.id, line: beat.dialogue.line } : null,
        prompt: '', span: beat.span, aside: beat.aside || undefined,
        emotion: { ...(feeling.cast[subject.id] ?? NEUTRAL), tension: feeling.tension, who: subject.id },
        hint: { signs: signsOf(beat.text, beat.aside), cues: beat.cues, objects: beat.objects },
      });
    }
    scenePlan.push({ info: sceneInfo, from: from0, to: blocks.length, talkers, ...casualties(s.beats, talkers), genres });
  }

  const pages = pageMap(text);
  if (global.pageTiming !== false) timeByPages(blocks, pages, text);
  const shots = [];
  for (const sc of scenePlan) {
    const list = blocks.slice(sc.from, sc.to).flatMap(splitLong);
    cover(list, sc);
    // al aire libre, la situación se presenta desde el aire
    if (!stageOf(sc.info).indoor) for (const b of list) if (b.camera.part === 'establish') b.camera.level = 'aerial';
    shots.push(...list);
  }
  shots.forEach((b, i) => { b.id = `b${i + 1}`; b.page = pageOf(pages, b.span?.[0] ?? 0) + 1; delete b.hint; });

  const mine = new Map((previous?.blocks ?? []).filter((b) => b.camera.manual).map((b) => [`${b.span?.[0]}:${b.part ?? 0}`, b.camera.manual]));
  for (const b of shots) { const manual = mine.get(`${b.span?.[0]}:${b.part ?? 0}`); if (manual) b.camera.manual = manual; }
  const project = relink({ version: 11, script: text, language: script.language, words: script.words, motifs: script.motifs, global, cast, scenes, pages, blocks: shots, references: previous?.references ?? { style: [], places: {} } });
  for (const b of project.blocks) { b.pending = true; if (!lazy) solveShot(project, b); }
  // la ficha se vuelve a leer del texto; lo que se escribió a mano se respeta
  const edited = previous?.meta?.edited ?? {};
  project.meta = { ...describeWork(text, project, previous?.meta?.source ?? null, previous?.meta?.hints ?? null), edited, ...Object.fromEntries(Object.keys(edited).map((k) => [k, previous.meta[k]])) };
  global.title = project.meta.title;
  return project;
}

/** Reparte el tiempo de cada página (un minuto) entre lo que ocurre en ella. */
function timeByPages(blocks, pages, text) {
  const weight = (b) => {
    const said = b.dialogue ? b.dialogue.line.length / 38 + 1.2 : Math.max(1, (b.span[1] - b.span[0]) / 64);
    return said + (b.aside ? 0.8 : 0) + (b.actors.some((a) => a.actions.some((x) => SPEED[x])) ? 0.8 : 0);
  };
  const byPage = new Map();
  for (const b of blocks) { const n = pageOf(pages, b.span?.[0] ?? 0); (byPage.get(n) ?? byPage.set(n, []).get(n)).push(b); }
  for (const [n, list] of byPage) {
    const total = list.reduce((x, b) => x + weight(b), 0), seconds = pages[n].minutes * SECONDS_PER_PAGE;
    for (const b of list) b.duration = round(Math.max(1.4, seconds * weight(b) / total));
  }
}

/** Un momento largo se cubre con varios planos: ninguno pasa de 7,5 s. */
function splitLong(block) {
  // cuanto más tenso el momento, más corto el plano: así caben reacciones y detalles
  const longest = block.emotion.tension >= 45 ? 5.5 : block.emotion.tension >= 20 ? 7.5 : 9.5;
  const n = block.duration > longest ? Math.ceil(block.duration / (longest * 0.82)) : 1;
  if (n === 1) return [block];
  const each = round(block.duration / n);
  return Array.from({ length: n }, (_, k) => ({
    ...block, duration: k === n - 1 ? round(block.duration - each * (n - 1)) : each, part: k, parts: n,
    camera: { ...block.camera }, emotion: { ...block.emotion },
    dialogue: block.dialogue ? { ...block.dialogue, ...(k ? { cont: true } : {}) } : null,
    actors: block.actors.map((a) => {
      if (!k) return { ...a, actions: [...a.actions] };
      const last = a.actions.at(-1), held = ['sit', 'lie', 'crouch'].includes(last) ? last : last === 'fall' ? 'lie' : a.seated && !a.actions.includes('rise') ? 'sit' : 'idle';
      const goes = block.dialogue && a.cast === block.dialogue.who ? 'talk' : ['cry', 'dance', 'fight', 'talk', 'look', 'smile', 'stare', 'swirl', 'lookdown', 'read', 'phone'].includes(last) ? last : held === 'idle' ? 'idle' : held;
      const { path, ...rest } = a;
      delete rest.arriving;
      return { ...rest, ...(path && a.table && !a.arriving ? { chair: true } : {}), ...(a.glass ? { glass: { ...a.glass, ...glassAfter(a.glass, a.actions) } } : {}), actions: [goes], startPose: held, from: [...a.to], yawFrom: a.yaw };
    }),
  }));
}

/** Tras reordenar o editar: cada actor empieza donde terminó en el bloque anterior de su escena. */
export function relink(project) {
  const last = new Map();
  for (const b of project.blocks) for (const a of b.actors) {
    const k = b.scene + '|' + a.key, p = last.get(k);
    if (p) {
      const stays = !a.actions.some((x) => SPEED[x] || x === 'rise');
      a.from = [...p.to]; a.yawFrom = p.yaw;
      if (stays) a.to = [...p.to];
      // una ruta que ya no sale de donde está el actor no vale
      if (a.path && (stays || Math.hypot(a.path[0][0] - a.from[0], a.path[0][1] - a.from[1]) > 0.05 || Math.hypot(a.path.at(-1)[0] - a.to[0], a.path.at(-1)[1] - a.to[1]) > 0.05)) delete a.path;
    }
    last.set(k, a);
  }
  return project;
}

/** La emoción elegida a mano se aplica al cuerpo del protagonista y a la cámara del plano. */
export function applyEmotion(block, emotion) {
  block.emotion = { ...block.emotion, ...emotion };
  const focus = block.actors.filter((a) => a.key === block.camera.focus || a.cast === block.camera.focus);
  for (const a of focus) a.emotion = { name: emotion.name, intensity: emotion.intensity };
  Object.assign(block.camera, { angle: 'eye' }, emotionCamera(block.emotion, focus[0]?.actions ?? []));
  return block;
}

export const totalDuration = (project) => project.blocks.reduce((s, b) => s + b.duration, 0);
export const blockStart = (project, index) => project.blocks.slice(0, index).reduce((s, b) => s + b.duration, 0);
export function locate(project, time) {
  let t = Math.max(0, time);
  for (let i = 0; i < project.blocks.length; i++) {
    const d = project.blocks[i].duration;
    if (t < d || i === project.blocks.length - 1) return { index: i, local: Math.min(t, d) };
    t -= d;
  }
  return { index: 0, local: 0 };
}
