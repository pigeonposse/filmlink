/**
 * production-bible.ts — what the board must respect before a single frame is planned.
 *
 * A storyboard is not a list of faces: it is a set, a cast, props with a state, and a camera that is somewhere. This reads, WITHOUT a model, what the script itself fixes (who is in the scene, what is only HEARD and
 * never seen) and adds what the author states in their notes («Italian restaurant, expensive; only the two of them; the gun is never seen: the shot comes from under the table»). The planner and the image prompts
 * are then closed around it: no extra people, no prop that the script or the author keeps out of sight, one look for each character from the first frame to the last.
 */
import { parseScript, statsFor } from './script-parser';
import { isSlugline } from './scene-splitter';
import type { Shot } from './storyboard-types';

export interface Bible { heading: string; cast: string[]; closedCast: boolean; set: string; hidden: string[]; soundOnly: string[]; looks: Record<string, string>; notes: string; /** the way of framing the author asked for («anime»): it changes how the scene is covered, never what happens in it */ framing: string }

/** framing languages the notes can ask for. They steer the CAMERA (sizes, angles, cutaways, rhythm); the drawing stays a plain storyboard sketch. */
const FRAMING: { re: RegExp; text: string }[] = [
  { re: /\banime\b|\bmanga\b/i, text: 'ANIME FRAMING: shot language of anime direction. Extreme close-ups of the eyes and of the mouth at the key beats; hands and objects in their own insert; dramatic low and high angles at moments of power or fear; a held, almost still wide shot where the silence is the point; reaction cut-ins (a glass trembling, a hand tightening on cloth); a slow push-in on a face before a revelation; empty space left in the frame around the figure; symbolic cutaways (the light, the table, the dark) used as punctuation; and, at the climax, a very short sequence of consecutive cuts. Keep the line, the geography and the cast unchanged.' },
  { re: /\bnoir\b|cine negro/i, text: 'NOIR FRAMING: low-key, hard shadow, slanted lines, long takes held on the face, doorways and bars of light cutting the figure.' },
];

const CROWD = /\b(camarer[oa]s?|mesers?[oa]s?|gente|clientes?|comensales?|invitad[oa]s?|multitud|público|personas|transe[uú]ntes|vecinos|waiters?|crowd|guests|patrons|diners|customers|people|passers-?by|serveur|clients|gäste|kellner|camerier|ospiti|gente)\b/i;
const ALONE = /\b(solo ellos|solos?|nadie m[aá]s|vac[ií]o|sin gente|alone|only (?:the two|them)|no one else|empty)\b/i;
const SOUND = /\b(suena|se oye|se escucha|resuena|retumba|un ruido|un estruendo|se oyen|can be heard|is heard|a (?:shot|bang|noise) (?:rings|sounds))\b[^.\n]{0,60}/gi;
const HIDDEN_NOTE = /(?:nunca se ve|no se ve|no aparece|sin mostrar|jam[aá]s se ve|never (?:seen|shown)|not shown|stays? (?:hidden|out of frame))\s+(?:la |el |las |los |an? |the )?([^.,;\n]{2,40})/gi;
const WEAPON = /\b(pistola|arma|revólver|revolver|gun|pistol|firearm|weapon|escopeta|rifle)\b/i;

export function buildBible(sceneBody: string, heading: string, notes = ''): Bible {
  const els = parseScript(sceneBody, isSlugline), st = statsFor(els), cast = new Set<string>(st.speakers.map(s => s.replace(/\s*\(.*?\)\s*/g, '').trim()).filter(Boolean));
  for (const e of els) if (e.type === 'action') for (const m of e.text.matchAll(/\b([A-ZÁÉÍÓÚÑ]{3,})\b/g)) if (!/^(INT|EXT|SFX|FIN|CONT)$/.test(m[1])) cast.add(m[1]);
  const crowdInScript = CROWD.test(sceneBody), closedCast = cast.size > 0 && !crowdInScript && (ALONE.test(notes) || !CROWD.test(notes));
  const hidden: string[] = []; for (const m of notes.matchAll(HIDDEN_NOTE)) hidden.push(m[1].trim());
  if (WEAPON.test(notes) && /(debajo|bajo la mesa|por debajo|under (?:the )?table|below)/i.test(notes) && !hidden.some(h => WEAPON.test(h))) hidden.push('the gun (it is below the table; the shot comes from under it)');
  const soundOnly = [...sceneBody.matchAll(SOUND)].map(m => m[0].trim().replace(/\s+/g, ' '));
  if (soundOnly.some(s => WEAPON.test(s) || /disparo|shot|bang/i.test(s)) && !hidden.some(h => WEAPON.test(h))) hidden.push('the weapon (the script only lets us HEAR it: show the reaction, never the source)');
  const looks: Record<string, string> = {}; for (const m of notes.matchAll(/\b([A-ZÁÉÍÓÚÑ]{3,})\s*[:=]\s*([^.\n;]{4,90})/g)) looks[m[1]] = m[2].trim();
  return { framing: FRAMING.filter(f => f.re.test(notes)).map(f => f.text).join(' '), heading, cast: [...cast], closedCast, set: [heading.replace(/^\s*\d+[.)]?\s*/, ''), ...(notes.match(/(?:restaurante|local|sala|casa|habitaci[oó]n|calle|bar|caf[eé]|restaurant|room|house|street)[^.\n]{0,80}/i)?.[0] ? [notes.match(/(?:restaurante|local|sala|casa|habitaci[oó]n|calle|bar|caf[eé]|restaurant|room|house|street)[^.\n]{0,80}/i)![0]] : [])].join(' — '), hidden, soundOnly, looks, notes: notes.trim().slice(0, 600) };
}

/** for the planner: what is fixed and what the camera must do */
export function bibleForPlanner(b: Bible): string {
  return ['PRODUCTION BIBLE — fixed before any frame (do not contradict it):',
    `- SET: ${b.set || b.heading}.${b.notes ? ' The author\'s notes: «' + b.notes + '».' : ''}`,
    `- CAST IN THE SCENE: ${b.cast.join(', ') || 'those the scene names'}.${b.closedCast ? ' NOBODY ELSE IS PRESENT: no waiters, no diners, no extras, no figures in the background; every other table and chair is empty.' : ''}`,
    b.hidden.length ? `- NEVER SHOWN (not in any frame, not even as a prop on a table): ${b.hidden.join('; ')}. When the script only lets us HEAR something, board the reaction or the place where it comes from, never the source.` : (b.soundOnly.length ? `- HEARD, NOT SEEN: ${b.soundOnly.join(' · ')} — board the reaction, not the source.` : ''),
    Object.keys(b.looks).length ? `- LOOKS (the same in every frame): ${Object.entries(b.looks).map(([k, v]) => `${k}: ${v}`).join('; ')}.` : '- LOOKS: the same clothes and the same faces in every frame.',
    b.framing ? `- ${b.framing}` : ''].filter(Boolean).join('\n');
}
/** for every drawing: the same cast, the same set, nothing that must stay out of sight */
export function bibleForImage(b: Bible): string {
  return [`SET: ${b.set || b.heading}.`, b.closedCast ? `ONLY these figures exist in the image: ${b.cast.join(' and ')}. No other person anywhere: no waiters, no diners, no silhouettes; all other tables and chairs are empty.` : '',
    Object.keys(b.looks).length ? `LOOKS: ${Object.entries(b.looks).map(([k, v]) => `${k}: ${v}`).join('; ')}.` : 'Same clothes and same faces in every frame.',
    b.hidden.length ? `NOT IN THE IMAGE, not even small or in the background: ${b.hidden.join('; ')}.` : ''].filter(Boolean).join('\n');
}

/** the sentences of a frame description that name what must stay out of the image are dropped before the prompt is written (a word like «gun» in a negated sentence still pulls the model toward drawing it) */
export function stripHidden(text: string, b?: Bible): string {
  if (!b || !b.hidden.length) return text;
  const words = b.hidden.flatMap(h => WEAPON.test(h) ? [WEAPON.source] : [h.split(/\s+/).slice(-1)[0]]).filter(w => w && w.length > 3);
  const re = new RegExp(words.map(w => (w === WEAPON.source ? w.replace(/^\\b\(|\)\\b$/g, '') : w)).join('|'), 'i');
  const kept = text.split(/(?<=[.!?…])\s+/).filter(s => !re.test(s)); return (kept.length ? kept : [text.split(/(?<=[.!?…])\s+/)[0]]).join(' ').trim();
}
/** where each frame sits in the scene (by the words it shares with the script's lines), and the frames that break the sequence: a frame that belongs clearly earlier or later than its neighbours is moved, not rewritten */
export function orderPlan(shots: Shot[], sceneBody: string): { shots: Shot[]; moved: number[] } {
  const lines = sceneBody.split('\n').map(l => l.trim()).filter(Boolean), stems = (t: string) => (t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z]{5,}/g) ?? []).map(w => w.slice(0, 5));
  const L = lines.map(l => new Set(stems(l))), df = new Map<string, number>(); for (const set of L) for (const w of set) df.set(w, (df.get(w) ?? 0) + 1);
  const rare = (w: string) => (df.get(w) ?? 0) <= 2;   // only words that name a moment of the scene place a frame: names, «mirada» or «expresión» are everywhere
  const pos = shots.map(s => { const w = [...new Set(stems(`${s.action} ${s.dialogue ?? ''}`))].filter(x => df.has(x) && rare(x)); let best = -1, score = 0; for (let i = 0; i < L.length; i++) { const c = w.filter(x => L[i].has(x)).length; if (c > score) { score = c; best = i; } } return score >= 2 ? best : null; });
  const known = pos.map((p, i) => p === null ? -1 : i).filter(i => i >= 0), len: number[] = known.map(() => 1), prev: number[] = known.map(() => -1);
  for (let i = 0; i < known.length; i++) for (let j = 0; j < i; j++) if ((pos[known[j]] as number) <= (pos[known[i]] as number) && len[j] + 1 > len[i]) { len[i] = len[j] + 1; prev[i] = j; }
  let end = len.indexOf(Math.max(...len, 0)); const keep = new Set<number>(); while (end >= 0) { keep.add(known[end]); end = prev[end]; }
  // a frame is moved only when it is clearly elsewhere: 12 or more lines away from where the kept frames around it stand
  const moved = known.filter(i => { if (keep.has(i)) return false; const before = [...keep].filter(k => k < i).sort((a, b) => b - a)[0], after = [...keep].filter(k => k > i).sort((a, b) => a - b)[0]; const lo = before !== undefined ? pos[before] as number : -1, hi = after !== undefined ? pos[after] as number : 1e9, p = pos[i] as number; return p < lo - 12 || p > hi + 12; });
  if (!moved.length) return { shots, moved: [] };
  const rest = shots.filter((_, i) => !moved.includes(i)), out = [...rest];
  for (const i of moved) { const p = pos[i] as number; let at = out.findIndex(s => { const k = shots.indexOf(s), q = pos[k]; return q !== null && (q as number) > p; }); if (at < 0) at = out.length; out.splice(at, 0, shots[i]); }
  return { shots: out.map((s, k) => ({ ...s, shotNumber: k + 1 })), moved: moved.map(i => shots[i].shotNumber) };
}
export interface PlanIssue { shot: number; kind: 'extras' | 'hidden-item' | 'close-up run' | 'screen-side flip' | 'ending not boarded'; detail: string }
const SIDE = (text: string, name: string): 'L' | 'R' | null => { const m = new RegExp(`${name}[^.;]{0,90}?\\b(izquierda|derecha|left|right)\\b`, 'i').exec(text); return m ? (/izq|left/i.test(m[1]) ? 'L' : 'R') : null; };
const WORDS = (t: string) => (t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z]{5,}/g) ?? []);
/** a plan checked against its bible, with code only: people that are not there, things that must stay out of sight, three faces in a row */
export function validatePlan(shots: Shot[], b: Bible, sceneBody?: string): PlanIssue[] {
  const out: PlanIssue[] = []; let run = 0;
  const closeUp = (s: Shot) => /primer plano|close|gros plan|primo piano|nahaufnahme/i.test(s.shotType ?? '') && !/detalle|insert|inserto|detail|macro/i.test(s.shotType ?? '');
  for (const s of shots) {
    const text = `${s.action} ${s.composition ?? ''}`;
    if (b.closedCast && (CROWD.test(text) || /\botras? mesas?\b|other tables|al fondo.*mesas|at the back.*tables/i.test(text))) out.push({ shot: s.shotNumber, kind: 'extras', detail: 'it brings people or occupied tables that the scene does not have' });
    if (b.hidden.some(h => WEAPON.test(h)) && WEAPON.test(text)) out.push({ shot: s.shotNumber, kind: 'hidden-item', detail: 'it shows the weapon that must never be seen' });
    for (const h of b.hidden.filter(x => !WEAPON.test(x))) { const w = h.split(/\s+/).slice(-1)[0]; if (w && w.length > 3 && new RegExp(w, 'i').test(text)) out.push({ shot: s.shotNumber, kind: 'hidden-item', detail: `it shows «${h}»` }); }
    run = closeUp(s) ? run + 1 : 0; if (run >= 3) out.push({ shot: s.shotNumber, kind: 'close-up run', detail: 'a third face in a row: the staging disappears (alternate with two-shots, over-the-shoulder, inserts, wide)' });
  }
  // one geography: each character keeps the same side of the screen in every frame (the line is never crossed)
  if (b.cast.length === 2) {
    const sides = new Map<string, { L: number; R: number }>(); for (const n of b.cast) sides.set(n, { L: 0, R: 0 });
    for (const s of shots) for (const n of b.cast) { const sd = SIDE(`${s.composition ?? ''} ${s.action}`, n); if (sd) sides.get(n)![sd]++; }
    // the geography is the one the establishing frame sets: the first frame that places both people; if none does, the side each is given most often
    const master = new Map<string, 'L' | 'R' | null>(); for (const [n, c] of sides) master.set(n, c.L === c.R ? null : c.L > c.R ? 'L' : 'R');
    const first = shots.find(s => b.cast.every(n => SIDE(`${s.composition ?? ''} ${s.action}`, n))); if (first) for (const n of b.cast) master.set(n, SIDE(`${first.composition ?? ''} ${first.action}`, n));
    for (const s of shots) { const bad = b.cast.filter(n => { const sd = SIDE(`${s.composition ?? ''} ${s.action}`, n), m = master.get(n); return sd && m && sd !== m; }); if (bad.length) out.push({ shot: s.shotNumber, kind: 'screen-side flip', detail: `${bad.join(' and ')} change side of the screen (in the rest of the scene ${b.cast.map(n => `${n} is on the ${master.get(n) === 'L' ? 'left' : 'right'}`).join(', ')}): keep one geography, never cross the line` }); }
  }
  // the end of the scene must be boarded: its last short actions («Ella sonríe.», «Oscuridad.») appear in the last frames. Read from the raw lines: a script without blank lines cannot tell action from speech by structure.
  if (sceneBody && shots.length) {
    const lines = sceneBody.split('\n').map(l => l.trim()).filter(l => l && !/^--\s*\d+\s+of\s+\d+\s*--$/i.test(l) && !/^FIN\.?$/i.test(l));
    const acts = lines.filter(l => /^[A-ZÁÉÍÓÚÑ][^¡¿!?…]{0,60}\.$/.test(l) && l.split(/\s+/).length <= 8 && l !== l.toUpperCase()).slice(-3);
    const stems = new Set(WORDS(shots.slice(-4).map(s => `${s.action} ${s.composition ?? ''}`).join(' ')).map(w => w.slice(0, 5)));
    for (const l of acts) { if (b.soundOnly.some(x => l.toLowerCase().includes(x.toLowerCase().slice(0, 12)))) continue; const kw = WORDS(l); if (kw.length && !kw.some(w => stems.has(w.slice(0, 5)))) out.push({ shot: shots[shots.length - 1].shotNumber, kind: 'ending not boarded', detail: `the scene ends with «${l.slice(0, 60)}» and no closing frame shows it: add a final frame for it` }); }
  }
  return out;
}
