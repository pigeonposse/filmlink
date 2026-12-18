/**
 * editorial-balance.ts — the editor above the sentence: genre and voice first, then the strength of every part of the work, then where to act.
 *
 *   1. CALIBRATION: the genre the work already belongs to (nearest in the bank by measured profile, no model) and the author's voice (sentence length, dialogue, abstraction, openings).
 *   2. SCORING: every passage gets a strength 0–100 from what the code measures (tension against the work's own curve, showing against telling, concrete body and sensation, lexical stability, rhythm, weak-sentence share).
 *   3. BALANCE: the work is read in three phases (opening, middle, ending). The best-scored phase is the author's own standard; a passage that falls well below it is lifted TOWARD that standard, never toward a taste of ours.
 *   4. LEVEL OF ACTION: nothing, the weak sentences, or — where the gap is large — the weakest paragraphs, rewritten with the author's best passage as read-only reference.
 */
import { scan, triage, familyRe, neutralSystem, novelty, attributionItems, type World } from './correction-universal';
import { tellingScore, tensionTargets } from './tool-data';
import { parseJSON } from '@/lib/utils/parse-json';

export type Phase = 'opening' | 'middle' | 'ending';
export interface Parts { tension: number; showing: number; concrete: number; stability: number; rhythm: number; defects: number }
export interface PassageScore { passage: number; phase: Phase; strength: number; parts: Parts }
const WEIGHTS: Record<keyof Parts, number> = { tension: 0.25, showing: 0.25, concrete: 0.10, stability: 0.15, rhythm: 0.10, defects: 0.15 };
const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
export const phaseOf = (i: number, n: number): Phase => { const p = n > 1 ? i / (n - 1) : 0; return p < 0.25 ? 'opening' : p < 0.75 ? 'middle' : 'ending'; };
const wc = (s: string) => (s.match(/\p{L}+/gu) ?? []).length;

export function scorePassage(text: string, lang: string, names: string[], intensity: number | undefined, target: number, index: number, n: number): PassageScore {
  const sc = scan(text, lang, names), words = Math.max(1, wc(text)), tell = tellingScore(text, lang), tr = triage(text, lang, names, 'neutral', sc);
  const body = (text.match(new RegExp(familyRe('reaccion_corporal', lang).source, 'giu')) ?? []).length / words * 1000;
  const lens = text.split(/(?<=[.!?…])\s+/).map(wc).filter(Boolean), mean = lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length), sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, lens.length));
  const parts: Parts = {
    tension: intensity === undefined ? 50 : clamp(100 - Math.abs(intensity - target) * 1.5), showing: clamp((1 - tell.score) * 100), concrete: clamp(body * 4), stability: clamp(sc.stability * 100),
    rhythm: clamp(mean ? (sd / mean) * 150 : 0), defects: clamp(100 - (tr.weak.length / Math.max(1, sc.sentenceCount)) * 200),
  };
  const strength = Object.entries(WEIGHTS).reduce((a, [k, w]) => a + parts[k as keyof Parts] * w, 0);
  return { passage: index + 1, phase: phaseOf(index, n), strength: Math.round(strength), parts };
}

export interface Balance { scores: PassageScore[]; phases: Record<Phase, number>; best: Phase; /** what the best phase has that the others lack */ lift: Record<Phase, (keyof Parts)[]>; /** the author's own best passage: the standard */ reference: number; /** per passage: how far below the best phase, and the level of action */ plan: { passage: number; gap: number; level: 'sentence' | 'paragraph' | 'light' }[] }
export function balance(chunks: string[], intensity: number[], lang: string, names: string[], expected?: number[]): Balance {
  const n = chunks.length, targets = expected ?? tensionTargets(n), scores = chunks.map((c, i) => scorePassage(c, lang, names, intensity[i], targets[i], i, n));
  const mean = (xs: number[]) => xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;
  const phases = { opening: mean(scores.filter(s => s.phase === 'opening').map(s => s.strength)), middle: mean(scores.filter(s => s.phase === 'middle').map(s => s.strength)), ending: mean(scores.filter(s => s.phase === 'ending').map(s => s.strength)) };
  const best = (Object.keys(phases) as Phase[]).sort((a, b) => phases[b] - phases[a])[0];
  const pm = (ph: Phase, k: keyof Parts) => mean(scores.filter(s => s.phase === ph).map(s => s.parts[k]));
  const lift = { opening: [], middle: [], ending: [] } as Balance['lift'];
  for (const ph of ['opening', 'middle', 'ending'] as Phase[]) if (ph !== best) lift[ph] = (Object.keys(WEIGHTS) as (keyof Parts)[]).filter(k => pm(best, k) - pm(ph, k) >= 10);
  const reference = scores.filter(s => s.phase === best).sort((a, b) => b.strength - a.strength)[0]?.passage - 1 || 0;
  const plan = scores.map(s => { const gap = Math.max(0, phases[best] - s.strength); return { passage: s.passage, gap, level: (gap >= 12 ? 'paragraph' : gap <= 4 ? 'light' : 'sentence') as 'sentence' | 'paragraph' | 'light' }; });
  return { scores, phases, best, lift, reference, plan };
}

/** a paragraph that opens with a short line without a full stop is led by a chapter heading: it is never rewritten */
const isHeadingLed = (p: string, protect?: (line: string) => boolean) => !!protect && protect(p.trim().split('\n')[0].trim());
const paragraphsOf = (t: string) => t.split(/(\n\s*\n+)/);
const paraScore = (p: string, lang: string) => { const w = Math.max(1, wc(p)), body = (p.match(new RegExp(familyRe('reaccion_corporal', lang).source, 'giu')) ?? []).length / w * 1000; return 0.6 * (1 - tellingScore(p, lang).score) * 100 + 0.4 * clamp(body * 4); };
/** the author's own best paragraphs of the reference passage (about 300 words), shown read-only as the standard */
export function standardExcerpt(reference: string, lang: string): string {
  const ps = paragraphsOf(reference).filter((_, i) => i % 2 === 0).filter(p => wc(p) >= 25).map(p => ({ p, s: paraScore(p, lang) })).sort((a, b) => b.s - a.s); const out: string[] = []; let w = 0;
  for (const x of ps) { if (w >= 300) break; out.push(x.p.trim()); w += wc(x.p); } return out.join('\n\n');
}
/** the weakest paragraphs of a passage (those that fall below the passage's own mean) */
export function weakParagraphs(text: string, lang: string, max = 2, protect?: (line: string) => boolean, force = false): number[] {
  const ps = paragraphsOf(text), idx = ps.map((p, i) => ({ p, i })).filter(x => x.i % 2 === 0 && wc(x.p) >= 40 && !isHeadingLed(x.p, protect)).map(x => ({ i: x.i, s: paraScore(x.p, lang) })); if (idx.length < 2) return [];
  const mean = idx.reduce((a, b) => a + b.s, 0) / idx.length; const below = idx.filter(x => x.s < mean - 8).sort((a, b) => a.s - b.s);
  return (below.length || !force ? below : idx.slice().sort((a, b) => a.s - b.s)).slice(0, max).map(x => x.i);   // when the judge says the scene needs work, the weakest paragraphs are taken even if none stands out
}
/** rewrite the weakest paragraphs toward the author's own standard; facts, names, order, speech and length stay (±20%) and nothing may enter that the paragraph does not hold */
export async function liftParagraphs(text: string, original: string, indices: number[], standard: string, lang: string, names: string[], ask: (p: string) => Promise<string>, world?: World, lift: string[] = [], sheet = '', extra = '', newTurns = 0): Promise<{ text: string; rewritten: number }> {
  if (!indices.length || !standard) return { text, rewritten: 0 };
  const ps = paragraphsOf(text), chars = names.filter(n => /^\p{Lu}/u.test(n));
  const prompt = `${neutralSystem(lang)}\n\n${sheet ? sheet + '\n\n' : ''}THE AUTHOR'S OWN STANDARD (read-only; their strongest passage — copy its qualities, never its words, people or events):\n"""\n${standard}\n"""\n\nThe numbered paragraphs below come from a part of the same work that carries less force than that standard${lift.length ? ` (it lacks: ${lift.join(', ')})` : ''}. Rewrite EACH so it carries what the standard carries — concrete bodies, objects and sensations instead of summary; tension; the same voice — while keeping EXACTLY its facts, names, numbers, order of events, person and tense, and its speech (add no new line of dialogue). Add no person (named or not), object, place, date or claim that the paragraph does not hold. Length within ±20% of each paragraph.${extra ? '\n\n' + extra : ''}\n\nPARAGRAPHS:\n${indices.map((i, n) => `${n + 1}. ${ps[i].trim()}`).join('\n\n')}\n\nReturn ONLY a JSON array of strings, one rewritten paragraph per input, same order, same language. Do not put raw double-quote characters inside the strings; use the raya for dialogue.`;
  let arr: string[] | null = null; try { arr = parseJSON<string[]>(await ask(prompt)); } catch { /* keep */ }
  if (!Array.isArray(arr) || arr.length !== indices.length) return { text, rewritten: 0 };
  let rewritten = 0;
  indices.forEach((i, n) => {
    const t = typeof arr![n] === 'string' ? arr![n].trim() : '', old = ps[i].trim(), ratio = t.length / Math.max(1, old.length);
    if (ratio < 0.8 || ratio > 1.2 || (t.match(/(?:^|\n)\s*[—–]/g) ?? []).length > (old.match(/(?:^|\n)\s*[—–]/g) ?? []).length + newTurns) return;
    const nv = novelty(original, t, lang, undefined, world); if (nv.persons.length || nv.foreign.length || nv.numbers.length || attributionItems(original, t, chars).length) return;
    if (paraScore(t, lang) < paraScore(old, lang) + 3) return;   // it must be a real improvement, not a change
    ps[i] = t; rewritten++;
  });
  return { text: ps.join(''), rewritten };
}

// ── the scene treatment: where the tension falls, the scene is read as a scene ───────────────────────────────────────────────────────────────
export type SceneTier = 'off' | 'existing' | 'authorized';
export type SceneDiagnosis = Record<'goal' | 'opposition' | 'change' | 'info' | 'consequence', string>;
/** five questions about the scene, answered from the passage alone: what the character wants, what opposes it, what changes for good, what new information alters the options, what consequence forces the story on; «absent» when the passage does not hold it */
export async function sceneDiagnosis(text: string, lang: string, ask: (p: string) => Promise<string>): Promise<SceneDiagnosis | null> {
  try {
    const r = parseJSON<SceneDiagnosis>(await ask(`Read this passage of a novel and answer five questions about its scene using ONLY what the passage says or clearly implies. If the passage does not contain the answer, write exactly "absent". Answer in the language of the passage, each in under 20 words.\n\n1. goal: what does the point-of-view character want in this scene?\n2. opposition: what concretely stands against it?\n3. change: what gets worse or changes for good?\n4. info: what new information alters the character's options?\n5. consequence: what consequence forces the story to go on?\n\nReturn ONLY a JSON object with the keys goal, opposition, change, info, consequence.\n\nPASSAGE:\n"""\n${text.slice(0, 7000)}\n"""`));
    if (!r || typeof r !== 'object') return null; const o = {} as SceneDiagnosis; for (const k of ['goal', 'opposition', 'change', 'info', 'consequence'] as const) o[k] = typeof r[k] === 'string' && r[k].trim() ? r[k].trim() : 'absent'; return o;
  } catch { return null; }
}
/** what the rewrite may do, by tier: (1) allowed: reorder what is there, reinforce an action that exists, remove a redundant pause; (2) allowed with reason: make an existing risk visible, make an implied consequence explicit, intensify an action; (3) only if the author authorises: a new turn of dialogue, a new object or threat. Never: a new character, a number, a name from elsewhere in the book. */
export function sceneBrief(d: SceneDiagnosis | null, tier: SceneTier, gap: number): { text: string; newTurns: number } {
  const absent = d ? (Object.entries(d) as [string, string][]).filter(([, v]) => /^absent/i.test(v)).map(([k]) => k) : [];
  const lines = ['=== SCENE TREATMENT (this passage carries far less tension than the work\'s own curve expects: ' + gap + ' points below) ==='];
  if (d) lines.push(`Read of the scene: goal — ${d.goal}; opposition — ${d.opposition}; what changes — ${d.change}; new information — ${d.info}; consequence — ${d.consequence}.`);
  lines.push('You may, with what the paragraph already holds: (1) reorder the information so that pressure and consequence come earlier; reinforce an action that exists; remove a redundant pause; (2) make visible a risk or opposition the text already implies, state a consequence it already implies, intensify an action it already performs. Make the paragraph push the scene forward instead of describing it.');
  if (tier === 'authorized') lines.push(`The author AUTHORISES, only where the read above says «absent» (${absent.join(', ') || 'none'}): one short new line of speech by a character already present, or one concrete object or threat that fits the scene. Never a new character, a figure, or a name from elsewhere in the book.`);
  else lines.push(`Where the read says «absent»${absent.length ? ' (' + absent.join(', ') + ')' : ''}, do NOT invent it: build the best version of the paragraph with what exists. No new speech, character, object, threat or fact.`);
  return { text: lines.join('\n'), newTurns: tier === 'authorized' ? 1 : 0 };
}

// ── exposition is not a scene ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** a stretch where nothing is narrated: it explains, describes or catalogues (the analysis of a set of paintings, a list of dates). No scene logic and no tension curve apply to it; only the style defects do.
 *  Signals: (es, pt, it) almost no past-tense action verbs; (all languages) a high density of dated references with no speech and heavy abstraction. */
export function isExpository(text: string, lang: string): { expository: boolean; reason: string } {
  const w = Math.max(1, wc(text)), c = (lang || 'en').slice(0, 2).toLowerCase(), t = tellingScore(text, lang);
  const dates = (text.match(/\(\s*\d{3,4}\s*\)|(?<![\d])1[0-9]{3}(?![\d])|(?<![\d])20[0-2][0-9](?![\d])/g) ?? []).length / w * 1000;
  const past = c === 'es' ? /(?<![\p{L}])\p{L}{3,}(?:ó|aron|ieron|ió)(?![\p{L}])/gu : c === 'pt' ? /(?<![\p{L}])\p{L}{3,}(?:ou|aram|eram|iu)(?![\p{L}])/gu : c === 'it' ? /(?<![\p{L}])\p{L}{3,}(?:ò|arono|ì|irono)(?![\p{L}])/gu : null;
  const action = past ? (text.match(past) ?? []).length / w * 1000 : null;
  if (action !== null && action < 12 && t.dialogue < 0.02) return { expository: true, reason: `almost nothing is narrated (${action.toFixed(1)} past-action verbs per 1000 words)` };
  if (dates >= 4 && t.dialogue < 0.02 && t.abstract >= 28) return { expository: true, reason: `a catalogue of dated references (${dates.toFixed(1)} per 1000 words), no speech, heavy abstraction` };
  return { expository: false, reason: '' };
}
