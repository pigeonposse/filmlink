/**
 * prompt.js — el «paraguas»: estilo global + reparto + cada bloque → prompt de producción para
 * Seedance, con el ensayo 3D como vídeo maestro. Cada tramo (≤30 s) es una generación.
 */
import { PLACES, OBJECTS } from './world.js';

const describePlace = (s) => {
  const things = [...new Set([...(s.objects ?? []).map((o) => `${o.colorName ? o.colorName + ' ' : ''}${OBJECTS[o.id][1]}`), ...PLACES[s.location].items.map((r) => OBJECTS[r.obj][1])])].slice(0, 8);
  return `${[...(s.traits ?? []), PLACES[s.location].en].join(', ')}${things.length ? `, with ${things.join(', ')}` : ''}`;
};
const SIZE = { extreme: 'extreme close-up', close: 'close-up', mediumClose: 'medium close-up', medium: 'medium shot', mediumLong: 'medium long shot', full: 'full shot', wide: 'wide shot' };
const ANGLE = { eye: 'eye level', low: 'low angle', high: 'high angle', top: 'top-down' };
const MOVE = { static: 'locked-off camera', dollyIn: 'slow dolly in', dollyOut: 'slow dolly out', follow: 'following camera behind the subject', lead: 'camera leading the subject backwards', trackSide: 'side tracking shot', pan: 'pan', orbit: 'orbiting camera', crane: 'crane up', handheld: 'handheld camera', overShoulder: 'over-the-shoulder', pov: 'point-of-view shot', zoomIn: 'slow zoom in' };
const ACTION = { idle: 'stands still', walk: 'walks', run: 'runs', crouch: 'crouches down', rise: 'rises to standing', jump: 'jumps', sit: 'sits', fall: 'falls', lie: 'lies on the ground', fight: 'fights', wave: 'waves', point: 'points', reach: 'reaches out', dance: 'dances', cry: 'cries', turn: 'turns around', look: 'looks around', talk: 'speaks', drink: 'drinks', aim: 'aims a gun', clutch: 'clutches the abdomen', lookhand: 'looks at the hand', shake: 'shakes the head', lookaway: 'looks away', chin: 'raises the chin', take: 'picks up an object', read: 'reads', phone: 'talks on the phone', finish: 'finishes the drink', setdown: 'puts the glass down', swirl: 'swirls the wine glass', refill: 'watches the glass fill up again', smile: 'smiles', stare: 'holds the gaze', cock: 'cocks the gun', lookdown: 'slowly looks down' };
const TIME = { day: 'daytime', dawn: 'dawn light', dusk: 'golden dusk', night: 'night, dim practical lights' };

const mmss = (s) => `${s.toFixed(1)}s`;
export const describeCamera = (c) => c.manual ? `custom framing exactly as in the reference video${c.manual.b ? ', moving camera' : ', locked camera'}` : `${SIZE[c.size]}, ${c.level === 'aerial' ? 'aerial view' : c.angle === 'eye' && c.level && c.level !== 'eye' ? `${c.level} level` : ANGLE[c.angle]}${c.dutch ? ', dutch angle' : ''}, ${MOVE[c.move]}${c.lens === 'auto' ? '' : `, ${c.lens} lens`}`;
const feel = (e) => !e || e.name === 'neutral' ? '' : ` Emotion: ${e.intensity >= 0.75 ? 'intense' : e.intensity >= 0.45 ? 'clear' : 'subtle'} ${e.name}, readable in face and body.`;
const colorName = (hex) => ({ '#e6e8ee': 'white', '#e8772e': 'orange', '#3fa7d6': 'blue', '#59c36a': 'green', '#d65db1': 'magenta', '#e5c453': 'yellow', '#8f7ae5': 'violet' })[hex.toLowerCase()] ?? hex;

/** Tramos: bloques seguidos de la misma escena que caben en `maxSegment` segundos (mínimo 4 s). */
export function segments(project) {
  const max = Math.min(30, Math.max(4, project.global.maxSegment || 15));
  const out = [];
  let t = 0;
  for (const [i, b] of project.blocks.entries()) {
    const last = out.at(-1);
    if (last && last.scene === b.scene && last.duration + b.duration <= max + 1e-6) { last.blocks.push(i); last.duration += b.duration; }
    else out.push({ scene: b.scene, blocks: [i], start: t, duration: b.duration });
    t += b.duration;
  }
  for (let i = out.length - 1; i >= 0 && out.length > 1; i--) {          // un tramo de menos de 4 s se une a su vecino
    if (out[i].duration >= 4) continue;
    const j = i > 0 && out[i - 1].duration + out[i].duration <= 30 ? i - 1 : i + 1 < out.length && out[i + 1].duration + out[i].duration <= 30 ? i : -1;
    if (j < 0) continue;
    out[j] = { ...out[j], blocks: [...out[j].blocks, ...out[j + 1].blocks], duration: out[j].duration + out[j + 1].duration };
    out.splice(j + 1, 1);
  }
  return out.map((s, i) => ({ ...s, index: i, duration: Math.round(s.duration * 100) / 100 }));
}

/** Imágenes de referencia de un tramo, en el orden en que el prompt las nombra ([Image1]…). */
export function segmentImages(project, segment) {
  const present = new Set(segment.blocks.flatMap((i) => project.blocks[i].actors.map((a) => a.cast)));
  const refs = project.references ?? {};
  return [
    ...project.cast.filter((c) => present.has(c.id)).flatMap((c) => c.images.map((src) => ({ cast: c.id, src }))),
    ...(refs.places?.[segment.scene] ?? []).map((src) => ({ place: segment.scene, src })),
    ...(refs.style ?? []).map((src) => ({ style: true, src })),
  ].slice(0, 30);
}

export function blockPrompt(project, index) {
  const b = project.blocks[index];
  if (b.prompt.trim()) return b.prompt.trim();
  const name = (id) => project.cast.find((c) => c.id === id)?.name ?? id;
  const focus = b.actors.find((a) => String(b.camera.focus).split('|').some((f) => a.key === f || a.cast === f)) ?? b.actors[0];
  const acts = focus.actions.map((a) => ACTION[a]).join(', then ');
  const said = b.dialogue ? (b.dialogue.cont ? ' The line continues.' : ` ${name(b.dialogue.who)} says: "${b.dialogue.line}"`) : '';
  const PART = { eyes: 'Extreme close-up on the eyes, catchlight visible.', mouth: 'Extreme close-up on the mouth.', hand: 'Insert on the hand.', object: 'Insert on the object on the table.', establish: 'Establishing shot of the whole location.' };
  const insert = b.camera.fade ? ' Cut to black.' : b.camera.part ? ` ${PART[b.camera.part]}` : '';
  const props = b.actors.flatMap((a) => (a.props ?? []).map((x) => `${name(a.cast)} ${{ gun: 'holds a handgun', blood: 'is bleeding from the abdomen', cup: 'holds a wine glass' }[x]}.`));
  return `${describeCamera(b.camera)}.${insert} ${name(focus.cast)} ${acts}.${feel(focus.emotion)}${props.length ? ` ${props.join(' ')}` : ''} Story beat: ${b.text.replace(/["“”«»]/g, "'")}${said}`;
}

export function segmentPrompt(project, segment) {
  const g = project.global, scene = project.scenes.find((s) => s.id === segment.scene);
  const images = segmentImages(project, segment);
  const present = new Set(segment.blocks.flatMap((i) => project.blocks[i].actors.map((a) => a.cast)));
  const cast = project.cast.filter((c) => present.has(c.id)).map((c) => {
    const refs = images.map((im, k) => (im.cast === c.id ? `[Image${k + 1}]` : null)).filter(Boolean).join(' ');
    const who = c.group ? `each ${colorName(c.color)} mannequin of the group "${c.name}"` : `the ${colorName(c.color)} mannequin`;
    const look = c.description.trim() || `a believable person fitting "${c.name}" in this story`;
    return `[${c.role === 'lead' ? 'Lead' : 'Cast'}: ${c.name}] Replace ${who} with ${look}.${refs ? ` Use ${refs} as the identity and wardrobe reference.` : ''} Same face, hair and clothes in every frame and across every cut.`;
  });
  let t = 0;
  const shots = segment.blocks.map((i, n) => {
    const b = project.blocks[i], line = `Shot ${n + 1} (${mmss(t)}–${mmss(t + b.duration)}): ${blockPrompt(project, i)}`;
    t += b.duration; return line;
  });
  const tags = (test) => images.map((im, k) => (test(im) ? `[Image${k + 1}]` : null)).filter(Boolean).join(' ');
  const look = tags((im) => im.style), where = tags((im) => im.place);
  return [
    `Edit [Video1], the master clip. Keep its full ${mmss(segment.duration)}, framing, cuts at the same timestamps, every camera position, camera movement, lens and every body movement exactly as in the master. Change only who the figures are and how the scene is rendered.`,
    `[Style] ${g.style}. ${g.palette}.${look ? ` Match the art direction, colour and lighting of ${look}.` : ''}`,
    `[Location] ${describePlace(scene)}; ${TIME[scene.time]}. Turn the blocky 3D set into a real, detailed location with the same layout.${where ? ` Use ${where} as the location reference.` : ''}`,
    ...cast,
    ...shots,
    g.audio ? `[Sound] ${g.sound}.` : '',
    `[Avoid] ${g.avoid}.`,
  ].filter(Boolean).join('\n\n');
}

/** Entrada de Seedance 2.5 para un tramo (modo edición: duration −1 y aspect_ratio adaptive). */
export function seedanceInput(project, segment, { videoUrl, imageUrls = [], resolution = '480p' }) {
  const input = {
    prompt: segmentPrompt(project, segment),
    reference_videos: [videoUrl],
    duration: -1, aspect_ratio: 'adaptive', resolution,
    generate_audio: !!project.global.audio,
  };
  if (imageUrls.length) input.reference_images = imageUrls;
  return input;
}
