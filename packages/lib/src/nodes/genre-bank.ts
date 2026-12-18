/**
 * genre-bank.ts — the catalogue of genres and authors the corrections draw on, in three layers that are never mixed:
 *
 *   · EDITORIAL  — the mechanics each genre and author plays with (weights 0–1), devices, pitfalls and the elements of the genre's universe: written by hand, it is criterion, not evidence;
 *   · MEASURED   — profile numbers (sentence length and spread, long/short sentences, dialogue, adverbs, passives, lexical diversity, person, sensory and abstract density, paragraphs) measured by the engine on
 *                  public-domain texts in fixed 5,000-word windows, each with its confidence (how many works and words stand behind it) and its source texts;
 *   · PROXY      — for an author with no free text, an estimate from measured analogues, always marked, always low confidence.
 *
 * What the system does with it: it reads the author's request («darker, like Poe and Lovecraft») and the genre the work belongs to, resolves them to references, and hands the model (1) their mechanics,
 * (2) HOW FAR the work is from them, as a distance vector and as concrete, actionable moves, in the mode the author chose (fidelity, balance, originality), and (3) the closed universe to project the story's nodes toward.
 */
import BANK from './genre-bank.json';
import { measureProse } from '@/lib/lenses/prose-metrics';

interface Range { mean: number; min: number; max: number; sd: number }
export type Profile = Record<string, Range | null>;
interface Layer { source: string; profile: Profile; confidence: 'high' | 'medium' | 'low'; sample?: { works: number; sampleWords: number }; estimated_from?: { author: string; weight: number }[] }
interface Mechanic { id: string; name: { es: string; en: string }; what: string; weight: number }
interface Genre { id: string; name: { es: string; en: string }; aliases: string[]; authors: string[]; measured: Layer | null; editorial: { mechanics: Mechanic[]; universe: string[]; pitfalls: string[] } }
interface Author { id: string; name: string; genres: Record<string, number>; measured: Layer | null; proxy: Layer | null; editorial: { mechanics: string[]; signature: string[]; avoid: string[] } }
const GENRES = (BANK as unknown as { genres: Genre[] }).genres, AUTHORS = (BANK as unknown as { authors: Author[] }).authors, METRICS = (BANK as unknown as { metrics: string[] }).metrics;
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]+/g, ' ');
const findMech = (id: string) => { for (const g of GENRES) { const m = g.editorial.mechanics.find(x => x.id === id); if (m) return m; } return null; };

// ── the metrics: ONE definition, used to measure the public-domain works and to measure the author's own text ──
export const SENSORY_EN = /^(dark|darkness|light|shadow|pale|glow|gleam|gloom|dim|colou?r|red|black|white|grey|gray|shin|flicker|silen|whisper|cry|cried|scream|echo|noise|sound|voice|howl|groan|murmur|toll|knock|cold|chill|damp|wet|rough|smooth|tremb|shiver|touch|warm|hot|burn|clammy|smell|stench|scent|odou?r|perfume|fragran|reek|taste|bitter|sweet|sour|blood|breath|heart|pulse|eye|hand|skin|fog|mist|storm|thunder|rain)/i;
export const SENSORY_ES = /^(oscur|luz|sombra|palid|brill|resplandor|penumbra|tenue|color|roj|negr|blanc|gris|destell|parpade|silenci|susurr|grit|gem|eco|ruido|sonid|voz|aull|murmull|camp[an]|golpe|fri[oa]|escalofr|húmed|moj|áspe|suave|tembl|estremec|tact|cálid|caliente|quem|viscos|olor|hedor|perfum|fragan|aroma|sabor|amarg|dulce|sangre|aliento|latido|pulso|ojo|mano|piel|niebla|bruma|tormenta|trueno|lluvia)/i;
/** the metrics of ONE window of text */
export function windowMetrics(text: string, language = 'es'): Record<string, number> {
  const es = language.startsWith('es'), m = measureProse(text, es ? 'es' : 'en'), tl = text.replace(/\s+/g, ' '), tokens = tl.match(/\p{L}+/gu) ?? [];
  const sens = tokens.filter(t => (es ? SENSORY_ES : SENSORY_EN).test(t)).length;
  const abs = (es ? tl.match(/\b\p{L}{4,}(?:ción|ciones|miento|mientos|dad|dades|ncia|ncias|ismo)\b/giu) : tl.match(/\b\p{L}{4,}(?:tion|tions|ment|ments|ity|ities|ness|ance|ence|ism)\b/giu))?.length ?? 0;
  const quoted = (tl.match(/[“"«]([^”"»]{2,400})[”"»]/g) ?? []).reduce((a, x) => a + x.length, 0) + (text.match(/(?:^|\n)\s*[—–-]([^\n]{2,400})/g) ?? []).reduce((a, x) => a + x.length, 0);
  const sl = tl.split(/(?<=[.!?])\s+/).map(s => s.split(' ').length), mean = sl.reduce((a, b) => a + b, 0) / Math.max(1, sl.length);
  const first = (tl.match(/\b(I|my|me|myself|yo|mi|mis)\b/g) ?? []).length, third = (tl.match(/\b(he|she|they|his|her|their|él|ella|ellos|su)\b/gi) ?? []).length;
  return { avgSentenceWords: m.avgSentenceWords, longSentencePct: m.longSentencePct, shortSentencePct: m.shortSentencePct, sentenceSpread: Math.round(Math.sqrt(sl.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, sl.length)) * 10) / 10,
    dialogueShare: Math.round(quoted / Math.max(1, tl.length) * 1000) / 1000, adverbPer1000: m.adverbPer1000, passivePer1000: m.passivePer1000, lexicalDiversityPct: m.lexicalDiversityPct,
    firstPersonShare: Math.round(first / Math.max(1, first + third) * 100) / 100, sensoryPer1000: Math.round(sens / Math.max(1, tokens.length) * 10000) / 10, abstractPer1000: Math.round(abs / Math.max(1, tokens.length) * 10000) / 10 };
}
/** the metrics of a whole work on the bank's scale: the mean over up to 8 fixed windows of 5,000 words (the first 3% skipped), plus the paragraph measures when the text has real paragraphs */
export function novelMetrics(text: string, language = 'es'): Record<string, number> {
  const words = text.split(/\s+/).filter(Boolean), W = 5000, n = Math.max(1, Math.min(8, Math.floor(words.length * 0.97 / W))), skip = words.length > W * 1.2 ? Math.floor(words.length * 0.03) : 0, span = Math.max(0, words.length - skip - W);
  const wins = Array.from({ length: n }, (_, k) => windowMetrics(words.slice(skip + (n === 1 ? 0 : Math.floor(span * k / (n - 1))), skip + (n === 1 ? 0 : Math.floor(span * k / (n - 1))) + W).join(' '), language));
  const out: Record<string, number> = {}; for (const k of Object.keys(wins[0])) out[k] = Math.round(wins.reduce((a, w) => a + w[k], 0) / wins.length * 1000) / 1000;
  const paras = text.split(/\n\s*\n/).map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean).map(p => p.split(' ').length), pm = paras.reduce((a, b) => a + b, 0) / Math.max(1, paras.length);
  if (paras.length >= 20 && pm >= 12 && pm <= 400) { out.avgParagraphWords = Math.round(pm * 10) / 10; out.shortParagraphPct = Math.round(paras.filter(x => x <= 15).length / paras.length * 1000) / 10; out.paragraphSpread = Math.round(Math.sqrt(paras.reduce((a, b) => a + (b - pm) ** 2, 0) / paras.length) * 10) / 10; }
  return out;
}

// ── references ──
export interface Refs { genres: { id: string; weight: number }[]; authors: { id: string; weight: number }[] }
/** the authors and genres a text mentions (an instruction, a genre the model detected): names and aliases, accents, case and punctuation ignored */
export function resolveRefs(...texts: (string | undefined)[]): Refs {
  const t = ' ' + norm(texts.filter(Boolean).join(' ')) + ' ', genres = new Map<string, number>(), authors = new Map<string, number>();
  for (const a of AUTHORS) { const parts = norm(a.name).trim().split(/\s+/), last = parts[parts.length - 1]; if (t.includes(' ' + norm(a.name).trim() + ' ') || (last.length > 3 && t.includes(' ' + last + ' ')) || t.includes(' ' + a.id + ' ')) authors.set(a.id, 1); }
  for (const g of GENRES) { if ([g.name.es, g.name.en, ...g.aliases].some(x => { const nx = norm(x).trim(); return nx.length > 2 && (t.includes(' ' + nx + ' ') || (nx.length > 6 && t.includes(nx))); })) genres.set(g.id, 1); }
  for (const [id] of authors) { const a = AUTHORS.find(x => x.id === id)!; for (const [gid, w] of Object.entries(a.genres)) if (!genres.has(gid)) genres.set(gid, Math.max(genres.get(gid) ?? 0, w * 0.6)); }
  const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([id, w]) => ({ id, weight: Math.round(w * 100) / 100 }));
  return { genres: top(genres, 3), authors: top(authors, 3) };
}
export const hasRefs = (r: Refs) => r.genres.length + r.authors.length > 0;
export const mergeRefs = (a: Refs, b: Refs): Refs => { const m = (x: Refs['genres'], y: Refs['genres']) => { const o = new Map<string, number>(); for (const i of [...x, ...y]) o.set(i.id, Math.max(o.get(i.id) ?? 0, i.weight)); return [...o].map(([id, weight]) => ({ id, weight })).sort((p, q) => q.weight - p.weight).slice(0, 3); }; return { genres: m(a.genres, b.genres), authors: m(a.authors, b.authors) }; };

const CONF = { high: 1, medium: 0.8, low: 0.5 } as const;
export interface Target { profile: Profile; from: string[]; confidence: 'high' | 'medium' | 'low'; proxy: boolean }
/** the profile the references point to: measured authors first, proxies after, then measured genres; each weighted by the confidence of its sample */
export function targetProfile(refs: Refs): Target | null {
  const parts: { p: Profile; w: number; label: string; conf: keyof typeof CONF; proxy: boolean }[] = [];
  for (const r of refs.authors) { const a = AUTHORS.find(x => x.id === r.id); if (!a) continue; if (a.measured) parts.push({ p: a.measured.profile, w: CONF[a.measured.confidence], label: a.name, conf: a.measured.confidence, proxy: false }); else if (a.proxy) parts.push({ p: a.proxy.profile, w: 0.35, label: `${a.name} (estimado)`, conf: 'low', proxy: true }); }
  for (const r of refs.genres) { const g = GENRES.find(x => x.id === r.id); if (g?.measured) parts.push({ p: g.measured.profile, w: 0.5 * r.weight * CONF[g.measured.confidence], label: g.name.es, conf: g.measured.confidence, proxy: false }); }
  if (!parts.length) return null;
  const profile: Profile = {}; for (const k of METRICS) { let s = 0, w = 0, lo = Infinity, hi = -Infinity, sd = 0; for (const x of parts) { const v = x.p[k]; if (!v) continue; s += v.mean * x.w; sd += v.sd * x.w; w += x.w; lo = Math.min(lo, v.min); hi = Math.max(hi, v.max); } profile[k] = w ? { mean: s / w, min: lo, max: hi, sd: sd / w } : null; }
  const order = ['low', 'medium', 'high'] as const, worst = parts.map(p => order.indexOf(p.conf)).reduce((a, b) => Math.min(a, b), 2);
  return { profile, from: parts.map(p => p.label), confidence: order[worst], proxy: parts.every(p => p.proxy) };
}

// ── the distance and what to do about it ──
const ACT: Record<string, { es: (y: number, r: number, up: boolean) => string; en: (y: number, r: number, up: boolean) => string; label: { es: string; en: string } }> = {
  firstPersonShare: { label: { es: 'persona narrativa', en: 'narrative person' },
    es: (y, r, up) => up ? `Las referencias narran en primera persona el ${Math.round(r * 100)}% del texto y tu obra el ${Math.round(y * 100)}%. Para acercarte: inserta 2–3 pasajes de monólogo interior por capítulo en los que quien cuenta dude de su propia percepción.` : `Las referencias narran en primera persona el ${Math.round(r * 100)}% y tu obra el ${Math.round(y * 100)}%: pon la voz a distancia, con un testigo interpuesto o un documento.`,
    en: (y, r, up) => up ? `The references narrate ${Math.round(r * 100)}% in first person, your work ${Math.round(y * 100)}%. To move closer: add 2–3 passages of inner monologue per chapter where the narrator doubts their own perception.` : `The references are ${Math.round(r * 100)}% first person, your work ${Math.round(y * 100)}%: put the voice at a distance, with an interposed witness or a document.` },
  adverbPer1000: { label: { es: 'adverbios', en: 'adverbs' },
    es: (y, r, up) => up ? `Usas ${y} adverbios por mil palabras y las referencias ${r}. Si quieres acercarte, concéntralos en las 3–4 escenas de revelación, donde la descripción se alarga y matiza; en el resto, verbos precisos.` : `Usas ${y} adverbios por mil palabras y las referencias ${r}: sustituye los adverbios por verbos precisos, sobre todo en la acción.`,
    en: (y, r, up) => up ? `You use ${y} adverbs per thousand words, the references ${r}. To move closer, concentrate them in the 3–4 revelation scenes, where description lengthens and qualifies; elsewhere, precise verbs.` : `You use ${y} adverbs per thousand words, the references ${r}: replace adverbs with precise verbs, above all in action.` },
  avgSentenceWords: { label: { es: 'largo de frase', en: 'sentence length' },
    es: (y, r, up) => up ? `Tus frases miden ${y} palabras de media y las de las referencias ${Math.round(r * 10) / 10}: alarga las de descripción y revelación encadenando subordinadas, y deja la frase corta para el golpe.` : `Tus frases miden ${y} palabras y las de las referencias ${Math.round(r * 10) / 10}: corta las frases que encadenan más de una idea en las escenas de acción.`,
    en: (y, r, up) => up ? `Your sentences average ${y} words, the references ${Math.round(r * 10) / 10}: lengthen those of description and revelation by chaining clauses, and keep the short sentence for the blow.` : `Your sentences average ${y} words, the references ${Math.round(r * 10) / 10}: cut sentences that chain more than one idea in action scenes.` },
  sentenceSpread: { label: { es: 'variación de frase', en: 'sentence variation' },
    es: (y, r, up) => up ? `La longitud de tus frases varía ${y} y la de las referencias ${Math.round(r * 10) / 10}: en los giros, una frase de 40 palabras seguida de una de 5.` : `La longitud de tus frases varía ${y} y la de las referencias ${Math.round(r * 10) / 10}: regulariza el pulso, deja de alternar tanto.`,
    en: (y, r, up) => up ? `Your sentence length varies ${y}, the references ${Math.round(r * 10) / 10}: at the turns, a 40-word sentence followed by a 5-word one.` : `Your sentence length varies ${y}, the references ${Math.round(r * 10) / 10}: even out the pulse.` },
  dialogueShare: { label: { es: 'diálogo', en: 'dialogue' },
    es: (y, r, up) => up ? `El diálogo ocupa el ${Math.round(y * 100)}% de tu texto y el ${Math.round(r * 100)}% en las referencias: convierte la información que cuenta el narrador en conversaciones con conflicto.` : `El diálogo ocupa el ${Math.round(y * 100)}% de tu texto y el ${Math.round(r * 100)}% en las referencias: cuenta más con narración e imagen y deja el diálogo para lo que no se puede decir de otro modo.`,
    en: (y, r, up) => up ? `Dialogue is ${Math.round(y * 100)}% of your text, ${Math.round(r * 100)}% in the references: turn what the narrator tells into conversations with conflict.` : `Dialogue is ${Math.round(y * 100)}% of your text, ${Math.round(r * 100)}% in the references: tell more through narration and image.` },
  lexicalDiversityPct: { label: { es: 'diversidad léxica', en: 'lexical diversity' },
    es: (y, r, up) => up ? `Tu diversidad léxica es ${y}% y la de las referencias ${Math.round(r * 10) / 10}%: amplía el vocabulario sin rebuscar, con el término exacto de cada oficio y lugar.` : `Tu diversidad léxica es ${y}% y la de las referencias ${Math.round(r * 10) / 10}%: repite menos y concreta; más cosas con nombre propio.`,
    en: (y, r, up) => up ? `Your lexical diversity is ${y}%, the references ${Math.round(r * 10) / 10}%: widen the vocabulary without straining, with the exact term of each trade and place.` : `Your lexical diversity is ${y}%, the references ${Math.round(r * 10) / 10}%: repeat less and be concrete.` },
  sensoryPer1000: { label: { es: 'palabras sensoriales', en: 'sensory words' },
    es: (y, r, up) => up ? `Tienes ${y} palabras sensoriales por mil y las referencias ${Math.round(r * 10) / 10}: en las escenas de amenaza, suma olor, sonido y tacto, no solo vista.` : `Tienes ${y} palabras sensoriales por mil y las referencias ${Math.round(r * 10) / 10}: sobrecargas la sensación; deja respirar la acción.`,
    en: (y, r, up) => up ? `You have ${y} sensory words per thousand, the references ${Math.round(r * 10) / 10}: in threat scenes add smell, sound and touch, not only sight.` : `You have ${y} sensory words per thousand, the references ${Math.round(r * 10) / 10}: you overload sensation; let the action breathe.` },
  abstractPer1000: { label: { es: 'abstracción', en: 'abstraction' },
    es: (y, r, up) => up ? `Tu abstracción es ${y} por mil y la de las referencias ${Math.round(r * 10) / 10}: puedes admitir más reflexión en los cierres de capítulo.` : `Tu abstracción es ${y} por mil y la de las referencias ${Math.round(r * 10) / 10}: cambia los sustantivos en -ción o -miento por cosas, gestos e imágenes concretas.`,
    en: (y, r, up) => up ? `Your abstraction is ${y} per thousand, the references ${Math.round(r * 10) / 10}: you can allow more reflection at chapter ends.` : `Your abstraction is ${y} per thousand, the references ${Math.round(r * 10) / 10}: replace nominalisations with concrete things, gestures and images.` },
  passivePer1000: { label: { es: 'pasivas', en: 'passives' },
    es: (y, r, up) => up ? `Tienes ${y} pasivas por mil y las referencias ${Math.round(r * 10) / 10}: úsalas en la amenaza, donde el sujeto desaparece (se oyó, fue visto).` : `Tienes ${y} pasivas por mil y las referencias ${Math.round(r * 10) / 10}: pasa a activa donde alguien actúa.`,
    en: (y, r, up) => up ? `You have ${y} passives per thousand, the references ${Math.round(r * 10) / 10}: use them in threat, where the subject disappears (was heard, was seen).` : `You have ${y} passives per thousand, the references ${Math.round(r * 10) / 10}: switch to active where someone acts.` },
  avgParagraphWords: { label: { es: 'largo de párrafo', en: 'paragraph length' },
    es: (y, r, up) => up ? `Tus párrafos miden ${y} palabras y los de las referencias ${Math.round(r)}: alarga los de descripción y reserva los de una línea para la revelación.` : `Tus párrafos miden ${y} palabras y los de las referencias ${Math.round(r)}: parte los bloques largos.`,
    en: (y, r, up) => up ? `Your paragraphs are ${y} words, the references ${Math.round(r)}: lengthen those of description and keep the one-liners for the reveal.` : `Your paragraphs are ${y} words, the references ${Math.round(r)}: break up the long blocks.` },
};
export interface Distance { closeness: number; closest: string[]; farthest: string[]; moves: { metric: string; label: string; z: number; up: boolean; advice: string }[] }
export type RefMode = 'fidelity' | 'balanced' | 'originality';
/** how far the work is from the references (0–100, 100 = identical profile) and, metric by metric, the distance in units of the references' own spread; the moves are concrete and ordered by distance */
export function distanceReport(m: Record<string, number>, target: Target | null, lang = 'es'): Distance | null {
  if (!target) return null;
  const E = lang !== 'en', rows: Distance['moves'] = [], LABELS: Record<string, { es: string; en: string }> = { shortSentencePct: { es: 'frases cortas', en: 'short sentences' }, longSentencePct: { es: 'frases largas', en: 'long sentences' }, shortParagraphPct: { es: 'párrafos cortos', en: 'short paragraphs' }, paragraphSpread: { es: 'variación de párrafo', en: 'paragraph variation' } }, round = (x: number) => Math.round(x * 10) / 10;
  for (const k of METRICS) { const r = target.profile[k], v = m[k]; if (!r || v == null) continue; const scale = Math.max((r.max - r.min) / 2, r.sd, Math.abs(r.mean) * 0.08, 0.01), z = (v - r.mean) / scale, spec = ACT[k]; rows.push({ metric: k, label: spec ? spec.label[E ? 'es' : 'en'] : (LABELS[k]?.[E ? 'es' : 'en'] ?? k), z, up: v < r.mean, advice: spec ? spec[E ? 'es' : 'en'](round(v), round(r.mean), v < r.mean) : '' }); }
  if (!rows.length) return null;
  const rms = Math.sqrt(rows.reduce((a, x) => a + x.z * x.z, 0) / rows.length), by = [...rows].sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  return { closeness: Math.round(100 * Math.exp(-rms / 2)), farthest: by.slice(0, 3).map(x => x.label), closest: [...by].reverse().slice(0, 3).map(x => x.label), moves: by };
}
/** the lines for the prompt, by mode: fidelity pushes on every metric that lies outside the references' range; balance only on the extreme ones; originality does not push at all and names what is the work's own */
export function guidanceLines(d: Distance | null, mode: RefMode, lang = 'es'): string[] {
  if (!d) return []; const E = lang !== 'en', head = E ? `Distancia a las referencias: ${d.closeness}/100. Más lejos: ${d.farthest.join(', ')}. Más cerca: ${d.closest.join(', ')}.` : `Distance to the references: ${d.closeness}/100. Farthest: ${d.farthest.join(', ')}. Closest: ${d.closest.join(', ')}.`;
  if (mode === 'originality') return [head, E ? `Modo originalidad: NO empujes hacia los números de las referencias. Lo que te aleja (${d.farthest.join(', ')}) es rasgo propio de la obra: consérvalo; evita solo las trampas del género.` : `Originality mode: do NOT push toward the references' numbers. What sets the work apart (${d.farthest.join(', ')}) is its own trait: keep it; avoid only the genre's pitfalls.`];
  const need = d.moves.filter(x => Math.abs(x.z) > (mode === 'fidelity' ? 0.6 : 1.4) && x.advice).slice(0, mode === 'fidelity' ? 6 : 3);
  return [head, ...need.map(x => x.advice)];
}

/** the mechanics, devices and pitfalls of the references, ordered by weight; in originality mode only the pitfalls */
export function mechanicsBrief(refs: Refs, lang = 'es', mode: RefMode = 'balanced'): string {
  const E = lang !== 'en', mech = new Map<string, number>(), sig: string[] = [], avoid = new Set<string>(), names: string[] = [];
  for (const r of refs.authors) { const a = AUTHORS.find(x => x.id === r.id); if (!a) continue; names.push(a.name); a.editorial.mechanics.forEach(id => mech.set(id, Math.max(mech.get(id) ?? 0, 0.9 * r.weight))); sig.push(...a.editorial.signature.map(s => `${a.name}: ${s}`)); a.editorial.avoid.forEach(x => avoid.add(x)); }
  for (const r of refs.genres) { const g = GENRES.find(x => x.id === r.id); if (!g) continue; names.push(g.name[E ? 'es' : 'en']); g.editorial.mechanics.forEach(m => mech.set(m.id, Math.max(mech.get(m.id) ?? 0, m.weight * r.weight))); g.editorial.pitfalls.forEach(x => avoid.add(x)); }
  const pit = avoid.size ? `${E ? 'TRAMPAS A EVITAR' : 'PITFALLS TO AVOID'}: ${[...avoid].slice(0, 8).join('; ')}.` : '';
  if (mode === 'originality') return pit ? `${E ? 'REFERENCIAS' : 'REFERENCES'} (${names.join(', ')}): ${E ? 'solo como aviso de trampas, no como modelo' : 'only as a warning of pitfalls, not as a model'}.\n${pit}` : '';
  const top = [...mech].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id, w]) => { const m = findMech(id); return m ? `- ${m.name[E ? 'es' : 'en']} (${Math.round(w * 100)}%): ${m.what}` : ''; }).filter(Boolean);
  if (!top.length) return '';
  return `${E ? 'MECÁNICAS DE LAS REFERENCIAS' : 'MECHANICS OF THE REFERENCES'} (${names.join(', ')}; ${E ? 'criterio editorial' : 'editorial criterion'}):\n${top.join('\n')}\n${sig.length ? `${E ? 'RECURSOS DE LOS AUTORES' : 'DEVICES OF THE AUTHORS'}:\n${sig.slice(0, 8).map(s => '- ' + s).join('\n')}\n` : ''}${pit}`;
}
/** the elements of the genre's universe: the closed set the story's own nodes are projected toward */
export function genreUniverse(refs: Refs): string[] { const s = new Set<string>(); for (const r of refs.genres) GENRES.find(g => g.id === r.id)?.editorial.universe.forEach(x => s.add(x)); return [...s]; }

/** the genres of the bank closest to a work, by the distance of its measured profile (no model involved): the genre the work already belongs to */
export function nearestGenres(metrics: Record<string, number>, lang = 'es', n = 2): { id: string; name: string; closeness: number; confidence: string }[] {
  const out: { id: string; name: string; closeness: number; confidence: string }[] = [];
  for (const g of GENRES) { const t = targetProfile({ genres: [{ id: g.id, weight: 1 }], authors: [] }); if (!t) continue; const d = distanceReport(metrics, t, lang); if (d) out.push({ id: g.id, name: lang.startsWith('es') ? g.name.es : g.name.en, closeness: d.closeness, confidence: t.confidence }); }
  return out.sort((a, b) => b.closeness - a.closeness).slice(0, n);
}
