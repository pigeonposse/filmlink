/**
 * coverage.js — el director de fotografía: cobertura clásica. Plano de situación, plano maestro,
 * plano y contraplano con el eje respetado, y la escala se cierra cuando sube la tensión. La cámara
 * solo se mueve si alguien se desplaza o el guion lo pide.
 */
import { norm } from './lexicon.js';
import { seatFrame } from './physics.js';

const SIGNS = [
  ['gun', 'armas?|pistolas?|revolver|disparos?|gatillo|gun\\w*|pistol|trigger|shot rings'],
  ['blood', 'sangre|sangrando|herida|blood\\w*|bleeding|wound'],
  ['cup', 'copas?|vino|vasos?|tazas?|sorbos?|brind\\w+|glass(?:es)?|wine|cup'],
  ['eyes', 'ojos|miradas?|mira fijamente|contempla\\w*|lagrimas?|eyes|stares?|gaze|tears?'],
  ['mouth', 'sonrisas?|sonrie\\w*|labios|susurra\\w*|boca|smiles?|lips|whispers?'],
  ['hand', 'manos?|dedos|puno|hands?|fingers|fist'],
  ['face', 'rostro|cara|gesto|expresion|face|expression'],
  ['silence', 'silencio|en calma|nadie habla|silence|quiet'],
  ['overhead', 'desde (?:el )?(?:techo|arriba)|from (?:the )?(?:ceiling|above)'],
  ['dark', '^oscuridad\\.?$|todo (?:queda )?(?:a )?(?:negro|oscuras)|fundido a negro|^darkness\\.?$|cuts? to black'],
].map(([id, src]) => ({ id, re: new RegExp(src.startsWith('^') ? src : `\\b(?:${src})\\b`) }));

/** Señales de una frase y de su acotación, en orden de importancia. */
export function signsOf(text, aside = '') {
  const t = norm(text).trim(), a = norm(aside);
  return SIGNS.filter((s) => s.re.test(a) || s.re.test(t)).map((s) => s.id);
}

const CUP = ['drink', 'finish', 'setdown', 'swirl', 'refill', 'take', 'read', 'phone'];
const BODY = ['finish', 'setdown', 'swirl', 'refill', 'clutch', 'lookhand', 'cock', 'rise', 'take', 'read', 'phone'];
const FACE = ['smile', 'lookdown', 'lookaway', 'shake', 'chin'];
const MOVING = new Set(['walk', 'run', 'jump', 'fight', 'dance', 'fall', 'rise', 'crouch']);
const SHOUT = /!{2,}|¡{2,}|[A-ZÁÉÍÓÚÑ]{4,}[ ,][A-ZÁÉÍÓÚÑ]{2,}/;

/**
 * Reparte los planos de una escena. `list` = bloques ya partidos, con `hint.signs`.
 * `scene` = {info, talkers, victim, holder, genres}
 */
export function cover(list, { info, talkers, victim, holder }) {
  const ranked = [...list].map((b) => b.emotion.tension).sort((a, b) => a - b);
  const rank = (v) => (ranked.length > 1 ? (ranked.lastIndexOf(v) + ranked.indexOf(v)) / 2 / (ranked.length - 1) : 0.5);
  const pair = talkers.length === 2 ? talkers : null;
  const sides = new Map(), used = {};
  let since = 0, armed = false, hurt = false, dark = false, eyeShots = 0, previous = null;

  list.forEach((b, i) => {
    const heard = !b.dialogue && /\b(?:suena\w*|se oye|se escucha\w*|retumba|we hear|rings? out|sounds?)\b/.test(norm(b.text));
    const h = b.hint ?? {}, signs = h.signs ?? [], c = b.camera, part = b.part ?? 0;
    const cued = Object.keys(h.cues ?? {}).length;
    const who = b.dialogue?.who ?? b.emotion.who;
    const me = b.actors.find((a) => a.key === who) ?? b.actors.find((a) => a.cast === who) ?? b.actors[0];
    const other = pair?.find((x) => x !== me.key), listener = other && b.actors.find((a) => a.key === other);
    const spots = pair?.map((id) => b.actors.find((a) => a.key === id)).filter(Boolean) ?? [];
    const near = spots.length === 2 && Math.hypot(spots[0].to[0] - spots[1].to[0], spots[0].to[1] - spots[1].to[1]) < 2.6;
    const seated = near && spots.every((a) => a.seated);
    const walking = me.actions.some((a) => a === 'walk' || a === 'run');
    const moving = me.actions.some((a) => MOVING.has(a));
    const shout = b.dialogue && SHOUT.test(b.dialogue.line);
    // 0 = calma, 1 = el punto más alto de la escena
    const level = Math.max(rank(b.emotion.tension) * Math.min(1, b.emotion.tension / 35), b.emotion.intensity * 0.8, shout ? 1 : 0);

    // utilería que, una vez aparece, permanece
    if (signs.includes('gun') && holder) armed = true;
    if (signs.includes('blood') && victim) hurt = true;
    for (const a of b.actors) {
      const props = [armed && a.key === holder && 'gun', hurt && a.key === victim && 'blood'].filter(Boolean);
      if (props.length) a.props = props; else delete a.props;
      // el arma se empuña cuando el texto habla de ella; que suene un disparo no es apuntar
      if (armed && a.key === holder && signs.includes('gun') && !a.actions.some((x) => x === 'aim' || x === 'cock')) a.actions = [...(a.actions.includes('rise') ? ['rise'] : []), 'aim'];
      // quien está herido se lleva la mano a la herida
      if (hurt && a.key === victim && signs.includes('blood') && !b.dialogue && !a.actions.some((x) => x === 'clutch' || x === 'lookhand' || x === 'lookdown')) a.actions = [/mano|hand/i.test(b.text) ? 'lookhand' : 'clutch'];
    }

    // eje de 180°: cada personaje tiene su lado y lo conserva toda la escena (plano y contraplano casan)
    const face = (key) => {
      const a = b.actors.find((x) => x.key === key);
      if (a && info.table) return Math.sin(a.yaw) > 0 ? 'frontRight' : 'frontLeft';
      if (!sides.has(key)) sides.set(key, sides.size % 2 ? 'frontLeft' : 'frontRight');
      return sides.get(key);
    };
    // todos los emplazamientos son fijos: la tensión acerca el plano, no mueve la cámara
    const set = (o) => { delete c.part; delete c.point; delete c.fade; delete c.dutch; delete c.level; Object.assign(c, { angle: 'eye', move: 'static', focus: me.key, side: face(o.focus ?? me.key) }, o); };
    const single = (key, size) => set({ size, focus: key });
    const over = (key) => set({ size: 'mediumClose', move: 'overShoulder', focus: key });
    const master = () => { since = 0; if (near) set({ size: seated ? 'medium' : 'full', side: 'front', focus: pair.join('|') }); else single(me.key, 'mediumLong'); };
    const eyes = (key) => { eyeShots++; used.eyes = i; set({ size: 'extreme', part: 'eyes', focus: key }); };
    const hand = (key) => set({ size: 'extreme', angle: 'high', part: 'hand', focus: key });
    const drinker = b.actors.find((a) => a.glass && a.actions.some((x) => CUP.includes(x))) ?? (me.glass ? me : b.actors.find((a) => a.glass));
    const object = () => { const at = seatFrame(drinker.table.seat).glass; set({ size: 'close', angle: 'high', part: 'object', focus: drinker.key, point: [at[0], at[1] + 0.07, at[2]] }); };
    const once = (key, gap = 8) => { if (used[key] !== undefined && i - used[key] < gap) return false; used[key] = i; return true; };
    // el primerísimo plano es el recurso más fuerte: pocas veces por escena y nunca seguidas
    const mayEyes = () => eyeShots < 2 && (used.eyes === undefined || i - used.eyes > 6);
    since++;
    // un gesto que el texto describe: primero quien no está hablando
    const acting = b.actors.filter((a) => a.actions.some((x) => BODY.includes(x) || FACE.includes(x)));
    const rising = b.actors.find((a) => a.actions.includes('rise'));
    const actor = i && !signs.includes('gun') ? rising ?? (!moving ? acting.find((a) => a.key !== me.key) ?? acting[0] : null) : null;

    dark = signs.includes('dark') || (dark && heard);
    if (cued && !part) { /* lo que el guion pide expresamente manda */ }
    else if (dark) set({ size: 'wide', fade: 'black', focus: c.focus });
    else if (i === 0) { set({ size: 'wide', angle: 'high', part: 'establish', side: 'front' }); since = 0; }
    else if (signs.includes('overhead') && !part) { set({ size: 'wide', angle: 'top', focus: near ? pair.join('|') : me.key, side: 'front' }); since = 0; }
    else if (walking) {                                      // solo quien se desplaza mueve la cámara
      if (!['follow', 'lead', 'trackSide'].includes(c.move)) set({ size: 'full', move: 'trackSide', side: 'right' });
    } else if (signs.includes('gun') && heard && victim) single(victim, 'close');
    else if (signs.includes('gun') && holder && !b.dialogue && once('gun', 3)) hand(holder);
    else if (signs.includes('blood') && victim && !b.dialogue && once('blood', 4)) hand(victim);
    else if (actor && !part) {                               // quien actúa, a la distancia en que se ve lo que hace
      if (actor.actions.includes('rise')) set({ size: 'full', focus: actor.key });
      else single(actor.key, actor.actions.some((x) => BODY.includes(x)) ? 'medium' : 'close');
    } else if (!b.dialogue) {                                // descripción: reencuadrar el espacio o subrayar
      if (i === 1 && drinker && signs.includes('cup')) { used.cup = i; object(); }
      else if (signs.includes('cup') && drinker && seated && once('cup', 12)) object();
      else if ((signs.includes('eyes') || signs.includes('silence')) && level > 0.45 && mayEyes()) eyes(me.key);
      else if (i <= 2 || since >= 4) master();
      else single(me.key, level > 0.55 ? 'close' : 'mediumClose');
    } else {                                                 // diálogo: plano y contraplano
      const reaction = part % 2 === 1 && listener;
      const focus = reaction ? other : me.key;
      if (!part && since >= 9 && pair && near && level < 0.5) master();
      else if (level > 0.8 && !reaction && mayEyes() && signs.includes('eyes')) eyes(me.key);
      else if (level > 0.62 || shout) single(focus, 'close');
      else if (level > 0.34 || !listener) single(focus, 'mediumClose');
      else over(focus);
    }
    // el arma levantada de pie se mira desde abajo: quien amenaza domina el cuadro
    const threat = b.actors.find((a) => a.props?.includes('gun') && !a.seated && c.focus === a.key);
    if (threat && !c.part && !c.fade && c.angle === 'eye') c.level = 'hip';
    // ningún movimiento que no pida el guion o el desplazamiento de alguien
    if (!cued && !['static', 'overShoulder', 'follow', 'lead', 'trackSide', 'pov'].includes(c.move)) c.move = 'static';
    if (!walking && !cued && ['follow', 'lead', 'trackSide'].includes(c.move)) c.move = 'static';
    previous = c;
  });
}

/** Quién empuña y quién resulta herido, deducido de lo que se cuenta en la escena. */
export function casualties(beats, talkers) {
  const hurtBy = beats.find((b) => /\b(?:sangre|abdomen|herid\w+|blood|wound)\b/.test(norm(`${b.text} ${b.aside ?? ''}`)));
  const armed = beats.some((b) => signsOf(b.text, b.aside).includes('gun'));
  const victim = hurtBy ? (talkers.includes(hurtBy.subject) ? hurtBy.subject : talkers[0]) : null;
  const holder = armed ? talkers.find((t) => t !== (victim ?? talkers[0])) ?? null : null;
  return { victim, holder };
}
