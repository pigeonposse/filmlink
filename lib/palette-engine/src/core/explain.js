/** explain.js — cada plano contado en palabras: qué se ve, cómo se rueda y por qué. */
import { PLACES } from './world.js';
import { EMOTION_ES } from './emotion.js';
import { blockStart } from './director.js';
import { focusName } from './focus.js';

export const ES = {
  extreme: 'Plano detalle', close: 'Primer plano', mediumClose: 'Plano medio corto', medium: 'Plano medio', mediumLong: 'Plano americano', zoomIn: 'Zoom de acercamiento', shoulder: 'Altura del hombro', hip: 'Altura de la cadera', knee: 'Altura de la rodilla', ground: 'A ras de suelo', full: 'Plano entero', wide: 'Plano general',
  eye: 'A la altura de los ojos', low: 'Contrapicado', high: 'Picado', top: 'Cenital',
  static: 'Cámara fija', dollyIn: 'Acercamiento', dollyOut: 'Alejamiento', follow: 'Seguimiento', lead: 'Cámara delante, retrocediendo', trackSide: 'Travelling lateral', pan: 'Panorámica', orbit: 'Órbita', crane: 'Grúa', handheld: 'Cámara en mano', overShoulder: 'Sobre el hombro', pov: 'Subjetiva',
  front: 'Frente', frontLeft: '¾ frente izquierdo', left: 'Izquierda', backLeft: '¾ espalda izquierda', back: 'Espalda', backRight: '¾ espalda derecha', right: 'Derecha', frontRight: '¾ frente derecho',
  idle: 'permanece', walk: 'camina', run: 'corre', crouch: 'se agacha', rise: 'se levanta', jump: 'salta', sit: 'se sienta', fall: 'cae', lie: 'yace', fight: 'pelea', wave: 'saluda', point: 'señala', reach: 'alcanza algo', dance: 'baila', cry: 'llora', turn: 'se gira', look: 'mira', talk: 'habla', take: 'coge el objeto', read: 'lee', phone: 'habla por teléfono', finish: 'apura la bebida', setdown: 'suelta la copa', swirl: 'hace girar la copa', refill: 'mira la copa llenarse', smile: 'sonríe', stare: 'sostiene la mirada', cock: 'carga el arma', lookdown: 'baja la mirada', drink: 'bebe', aim: 'apunta', clutch: 'sujeta la herida', lookhand: 'observa su mano', shake: 'niega con la cabeza', lookaway: 'aparta la mirada', chin: 'alza el mentón',
  day: 'Día', dawn: 'Amanecer', dusk: 'Atardecer', night: 'Noche',
};
export const LENS_ES = { auto: 'Óptica automática', wide: 'Angular', normal: 'Óptica normal', tele: 'Teleobjetivo', fisheye: 'Ojo de pez' };

const EN = {
  extreme: 'Extreme close-up', close: 'Close-up', mediumClose: 'Medium close-up', medium: 'Medium shot', mediumLong: 'Medium long shot', zoomIn: 'Zoom in', shoulder: 'Shoulder level', hip: 'Hip level', knee: 'Knee level', ground: 'Ground level', full: 'Full shot', wide: 'Wide shot',
  eye: 'Eye level', low: 'Low angle', high: 'High angle', top: 'Top-down',
  static: 'Locked camera', dollyIn: 'Dolly in', dollyOut: 'Dolly out', follow: 'Following', lead: 'Leading, moving back', trackSide: 'Side tracking', pan: 'Pan', orbit: 'Orbit', crane: 'Crane', handheld: 'Handheld', overShoulder: 'Over the shoulder', pov: 'Point of view',
  front: 'Front', frontLeft: '¾ front left', left: 'Left', backLeft: '¾ back left', back: 'Back', backRight: '¾ back right', right: 'Right', frontRight: '¾ front right',
  idle: 'stays still', walk: 'walks', run: 'runs', crouch: 'crouches', rise: 'stands up', jump: 'jumps', sit: 'sits', fall: 'falls', lie: 'lies down', fight: 'fights', wave: 'waves', point: 'points', reach: 'reaches out', dance: 'dances', cry: 'cries', turn: 'turns around', look: 'looks', talk: 'speaks', take: 'picks it up', read: 'reads', phone: 'talks on the phone', finish: 'finishes the drink', setdown: 'puts the glass down', swirl: 'swirls the glass', refill: 'watches the glass refill', smile: 'smiles', stare: 'holds the gaze', cock: 'cocks the gun', lookdown: 'looks down', drink: 'drinks', aim: 'aims', clutch: 'clutches the wound', lookhand: 'looks at the hand', shake: 'shakes the head', lookaway: 'looks away', chin: 'lifts the chin',
  day: 'Day', dawn: 'Dawn', dusk: 'Dusk', night: 'Night',
};
export const dictionary = (lang) => (lang === 'en' ? EN : ES);
export const lensName = (lens, lang) => (lang === 'en' ? { auto: 'Automatic lens', wide: 'Wide lens', normal: 'Normal lens', tele: 'Telephoto', fisheye: 'Fisheye' } : LENS_ES)[lens];
export const emotionName = (name, lang) => (lang === 'en' ? name.charAt(0).toUpperCase() + name.slice(1) : EMOTION_ES[name]);
export const placeName = (id, lang) => (lang === 'en' ? PLACES[id].en.charAt(0).toUpperCase() + PLACES[id].en.slice(1) : PLACES[id].es);

const WHY = {
  es: {
    size: { extreme: 'aísla un detalle', close: 'pone la atención en el rostro', mediumClose: 'deja leer la expresión sin perder el gesto', medium: 'muestra la acción de cintura para arriba', mediumLong: 'enseña el gesto y la postura hasta las rodillas', full: 'enseña el cuerpo completo en movimiento', wide: 'sitúa a los personajes en el espacio' },
    move: { dollyIn: 'se acerca para que la tensión crezca', dollyOut: 'se aleja para dar aire', follow: 'acompaña por detrás', lead: 'va por delante y recibe al personaje', trackSide: 'viaja en paralelo', handheld: 'en mano transmite inestabilidad', overShoulder: 'une a quien mira con lo mirado', orbit: 'rodea la acción', pan: 'recorre el lugar', crane: 'se eleva sobre la escena', pov: 'enseña lo que ve el personaje', zoomIn: 'cierra la focal sobre la revelación', static: 'se mantiene quieta para que mande la acción' },
    first: 'abre la escena y presenta el lugar', camera: 'la cámara', because: 'porque aquí domina', low: 'el contrapicado le da presencia', high: 'el picado lo empequeñece', eyes: 'el primerísimo plano de los ojos entra en lo que no se dice', mouth: 'el detalle de la boca recoge el gesto', establish: 'el plano de situación presenta el espacio antes que a nadie', black: 'el negro cierra la escena', hand: 'el inserto de la mano señala lo que importa', object: 'el inserto del objeto señala lo que importa', two: 'el plano de los dos muestra la relación entre ellos', reaction: 'recoge la reacción de quien escucha', and: ' y ', the: 'el ',
  },
  en: {
    size: { extreme: 'isolates a detail', close: 'puts attention on the face', mediumClose: 'lets the expression read without losing the gesture', medium: 'shows the action from the waist up', mediumLong: 'shows gesture and stance down to the knees', full: 'shows the whole body in motion', wide: 'places the characters in the space' },
    move: { dollyIn: 'moves in so the tension builds', dollyOut: 'pulls back to give air', follow: 'follows from behind', lead: 'travels ahead and receives the character', trackSide: 'travels alongside', handheld: 'handheld feels unstable', overShoulder: 'links who looks with what is seen', orbit: 'circles the action', pan: 'sweeps the place', crane: 'rises above the scene', pov: 'shows what the character sees', zoomIn: 'zooms in on the revelation', static: 'stays still so the action leads' },
    first: 'opens the scene and presents the place', camera: 'the camera', because: 'because the dominant feeling is', low: 'the low angle gives presence', high: 'the high angle makes them small', eyes: 'the extreme close-up on the eyes reaches what is unsaid', mouth: 'the mouth detail catches the gesture', establish: 'the establishing shot presents the space before anyone', black: 'the black frame closes the scene', hand: 'the hand insert points at what matters', object: 'the object insert points at what matters', two: 'the two-shot shows the relationship between them', reaction: 'catches the listener reacting', and: ' and ', the: 'the ',
  },
};

export const timecode = (s) => { const d = Math.round(s * 10); return `${String(Math.floor(d / 600)).padStart(2, '0')}:${((d % 600) / 10).toFixed(1).padStart(4, '0')}`; };

export function explain(project, index, lang = 'es') {
  const b = project.blocks[index], scene = project.scenes.find((s) => s.id === b.scene), c = b.camera, T = dictionary(lang), W = WHY[lang];
  const name = (id) => project.cast.find((x) => x.id === id)?.name ?? id;
  const focus = b.actors.find((a) => String(c.focus).split('|').some((f) => a.key === f || a.cast === f)) ?? b.actors[0];
  const couple = String(c.focus).includes('|');
  const names = couple ? String(c.focus).split('|').map(name) : [name(focus.cast)];
  const group = couple || b.actors.filter((a) => a.cast === focus.cast).length > 1;
  const first = project.blocks.findIndex((x) => x.scene === b.scene) === index;
  const feeling = b.emotion && b.emotion.name !== 'neutral' ? `${emotionName(b.emotion.name, lang)} ${Math.round(b.emotion.intensity * 100)} %` : null;
  // en plural: en español el verbo toma la n; en inglés pierde la s
  const plural = (a) => (lang === 'en' ? T[a].replace(/^(\w+?)(es(?= |$)|s(?= |$))/, (_, v, e) => (e === 'es' && /(?:ch|sh)$/.test(v) ? v : e === 'es' ? `${v}e` : v)).replace(/^cries/, 'cry') : a === 'lie' ? 'yacen' : T[a].replace(/^(se )?([\p{L}]+?[ae])(?= |$)/u, '$1$2n'));
  const verbs = focus.actions.map((a) => (group ? plural(a) : T[a])).join(W.and);
  const listener = b.dialogue && !couple && b.dialogue.who !== focus.cast;
  const shot = T[c.size].toLowerCase();
  const why = [
    first ? W.first : null,
    c.fade ? W.black : c.part ? W[c.part] : couple ? W.two : listener ? `${W.the}${shot} ${W.reaction}` : `${W.the}${shot} ${W.size[c.size]}`,
    `${W.camera} ${W.move[c.move] ?? ''}`,
    feeling && b.emotion.intensity >= 0.5 ? `${W.because} ${emotionName(b.emotion.name, lang).toLowerCase()}` : null,
    c.angle === 'low' ? W.low : c.angle === 'high' && !c.part ? W.high : null,
  ].filter(Boolean).join('; ').replace(/^./, (x) => x.toUpperCase()) + '.';
  let at = 0, minute = 0;
  for (let i = 0; i < index; i++) at += project.blocks[i].duration;
  minute = at;
  // el enfoque se nombra junto al tipo de plano cuando no es foco profundo
  const focused = c.blur ? ` · ${focusName(c, lang)}` : '';
  return {
    number: index + 1, scene, place: placeName(scene.location, lang), time: T[scene.time], page: b.page ?? 1,
    start: timecode(minute), duration: `${b.duration.toFixed(1)} s`,
    shot: (c.manual ? (lang === 'en' ? 'Custom framing' : 'Encuadre propio') : c.fade ? (lang === 'en' ? 'Black' : 'Negro') : c.part === 'establish' ? (lang === 'en' ? 'Establishing shot' : 'Plano de situación') + (c.level === 'aerial' ? (lang === 'en' ? ' · aerial' : ' · aérea') : '') : c.part ? `${T[c.size]} · ${({ eyes: ['ojos', 'eyes'], mouth: ['boca', 'mouth'], hand: ['mano', 'hand'], object: ['objeto', 'object'] })[c.part][lang === 'en' ? 1 : 0]}` : T[c.size]) + focused, camera: `${T[c.move]} · ${c.angle === 'eye' && c.level && c.level !== 'eye' ? T[c.level] : T[c.angle]}`, lens: lensName(c.lens, lang),
    action: `${names.join(W.and)} ${verbs}.`, cast: [...new Set(b.actors.map((a) => name(a.cast)))],
    text: b.text, dialogue: b.dialogue ? { who: name(b.dialogue.who), line: b.dialogue.line, cont: !!b.dialogue.cont } : null, aside: b.aside ?? null,
    emotion: feeling, tension: b.emotion?.tension ?? 0, why,
  };
}
