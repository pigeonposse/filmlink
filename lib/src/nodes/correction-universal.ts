/**
 * correction-universal.ts — the neutral, universal correction engine.
 *
 * Principle: the engine says what is objectively wrong, what must be kept, the hard constraints and how the result is checked. The style comes from the author's own text
 * and from the references the author chooses — never from a fixed taste. Five layers, all of them code except the rewrite itself:
 *   1. structural analysis of the passage   2. diagnosis against the defect catalogue D01–D10   3. brief   4. rewrite (the only model call)   5. audit, and surgical repair of what is left.
 */
import families from './correction-families.json';
import langData from './lang-data.json';
import lemmaPos from './lemma-pos.json';
import { tellingScore, reportedSpeech, editFidelity } from './tool-data';
import { parseJSON } from '@/lib/utils/parse-json';
import { affectDrift, emotionBrief, affectOf } from './emotion-band';

export type CorrMode = 'neutral' | 'fidelity' | 'containment' | 'clarity';
export type DefectId = 'D01' | 'D02' | 'D03' | 'D04' | 'D05' | 'D06' | 'D07' | 'D08' | 'D09' | 'D10' | 'D11' | 'D12' | 'D13' | 'DLG01' | 'DLG03' | 'DLG04';
export type Severity = 'high' | 'medium' | 'low';
export interface Defect { id: DefectId; name: string; severity: Severity; count: number; per1000: number; budget: number; over: boolean; sentences: number[]; /** sentences carrying it, whether or not it is over budget: the weight of the passage */ raw: number }

const CATALOGUE: Record<DefectId, { name: string; severity: Severity; budget: number; fix: string }> = {
  D01: { name: 'naming instead of showing', severity: 'high', budget: 2, fix: 'Translate every named emotional state into objective correlates: pulse, temperature, micro-gestures, posture, or an action on the surroundings. The noun or adjective that names the emotion (fear, sadness, rage, anxiety…) must not appear.' },
  D02: { name: 'summary in disguise', severity: 'high', budget: 0, fix: 'Turn the summarised stretch into a staged moment: who is where and what they do, with the gestures, objects and sensations the text already implies. Keep the same events in the same order. Speech only where the text already reports that someone spoke, and only with what it says was said: never invent a conversation.' },
  D03: { name: 'inflated name', severity: 'medium', budget: 12, fix: 'Do not open sentence after sentence with the same name: use the verb\'s own subject, a pronoun when the reference is clear, or merge the sentences.' },
  D04: { name: 'filler connector', severity: 'medium', budget: 6, fix: 'Remove the connector that only marks time or sequence; let the order of the sentences carry it, or state the real relation (cause, contrast) when there is one.' },
  D05: { name: 'saturated semantic family', severity: 'high', budget: 4, fix: 'The same family of words or the same stem recurs too often: keep the strongest use and rethink the others with concrete, different content (do not swap synonyms).' },
  D06: { name: 'monochord rhythm', severity: 'medium', budget: 0, fix: 'Vary the sentence length and the way sentences begin; join or split where the sense allows.' },
  D07: { name: 'absent dialogue', severity: 'medium', budget: 0, fix: 'Where the text only reports that someone spoke, write the exchange in direct speech, in the dialogue convention the text already uses.' },
  D08: { name: 'ambiguous antecedent', severity: 'high', budget: 2, fix: 'Antecedent at distance zero: where more than one possible referent stands in this sentence or the previous one, the pronoun is forbidden; repeat the name or the role of the person. Make "this / that" name the thing.' },
  D09: { name: 'empty intensifier', severity: 'low', budget: 3, fix: 'Delete the intensifier or replace the adjective-plus-intensifier by a more exact word.' },
  D11: { name: 'close repetition', severity: 'high', budget: 0, fix: 'The same word or stem (or the same emotional / abstract family) comes back too close: within 20 words is critical, within 40 high. Replace the later use by another expression, a pronoun or a different construction, or drop it; keep the strongest use. The replacement must not itself repeat a word of the neighbourhood.' },
  DLG01: { name: 'quotation marks instead of the raya', severity: 'high', budget: 0, fix: 'Spanish dialogue is written with the raya (—) and never with quotation marks (“ ” « » " \'): —¿Qué haces aquí? —preguntó María.' },
  DLG03: { name: 'speech without the raya', severity: 'high', budget: 0, fix: 'A spoken line must open with the raya at the start of its own line: —Texto del personaje.' },
  DLG04: { name: 'narrator\'s remark badly punctuated', severity: 'high', budget: 0, fix: 'Remark in the middle: —Hola —dijo Juan—. ¿Cómo estás?  At the end: —Hola —dijo Juan. The remark is opened and, if speech goes on, closed with the raya; no comma before it.' },
  D12: { name: 'gratuitous omen vocabulary', severity: 'medium', budget: 0, fix: 'Do not bring in atmosphere words that announce the drama (presagio, augurio, funesto, ominoso, sombrío, cernirse…) beyond what the original already has. Tension is born from action and ellipsis, never from a word that tells the reader what to feel.' },
  D13: { name: 'forced simultaneity «mientras»', severity: 'medium', budget: 0, fix: 'At most one simultaneity connector («mientras», «a la vez que», while, pendant que, während…) per 500 words, or the original\'s own count. Keep the simultaneity but restructure, in this order of preference: (A) participle or gerund: «Cruzaba la calle mientras miraba» → «Cruzando la calle, miraba los escaparates»; (B) punctuation: «El guardia vigilaba la puerta mientras el detective registraba» → «El guardia vigilaba la puerta; el detective registraba»; (C) nominal frame: «Mientras duró la reunión» → «Durante la reunión»; (D) main action + micro-action: «hablaba sin dejar de firmar». Never turn simultaneity into cause or contrast, and keep the length within ±1%.' },
  D10: { name: 'stacked abstraction', severity: 'medium', budget: 2, fix: 'At most ONE abstract noun (nominalisation) per sentence: break the chain by naming the concrete thing, person or action (not «la profundidad de la desolación del alma» but «el alma, desolada y profunda» or the direct action).' },
};
export const DEFECT_IDS = Object.keys(CATALOGUE) as DefectId[];

/** how each mode moves the budgets (a factor below 1 is stricter) */
const MODE_FACTOR: Record<CorrMode, Partial<Record<DefectId, number>>> = {
  neutral: {}, fidelity: {},
  containment: { D01: 0.6, D05: 0.6, D09: 0.5, D10: 0.7 },
  clarity: { D02: 1, D04: 0.6, D08: 0.5, D10: 0.5 },
};
export const MODES: { id: CorrMode; label: { es: string; en: string }; note: { es: string; en: string } }[] = [
  { id: 'neutral', label: { es: 'Neutro', en: 'Neutral' }, note: { es: 'Corrige lo objetivamente defectuoso y conserva tu voz', en: 'Fixes what is objectively wrong and keeps your voice' } },
  { id: 'fidelity', label: { es: 'Fidelidad a referencias', en: 'Fidelity to references' }, note: { es: 'Acerca el texto a los autores o géneros que elijas', en: 'Moves the text toward the authors or genres you choose' } },
  { id: 'containment', label: { es: 'Contención máxima', en: 'Maximum restraint' }, note: { es: 'Toca lo mínimo; menos adorno', en: 'Touches the least; less ornament' } },
  { id: 'clarity', label: { es: 'Claridad máxima', en: 'Maximum clarity' }, note: { es: 'Referencias nítidas, menos abstracción y relleno', en: 'Clear references, less abstraction and filler' } },
];

// ── families ──────────────────────────────────────────────────────────────────
type FamilyName = 'evaluacion_emocional' | 'conexion_temporal_relleno' | 'intensificadores_vacios' | 'abstracciones_altas' | 'muletillas_sintacticas' | 'reaccion_corporal' | 'miedo' | 'incertidumbre';
/** lemma and part of speech of a word, read from tables made out of the Universal Dependencies treebanks (six languages); an unknown word has no part of speech */
const LP = lemmaPos as unknown as Record<string, Record<string, string>>;
export function lexInfo(w: string, lang: string): { lemma: string; pos?: string } {
  const e = LP[(lang || 'en').slice(0, 2).toLowerCase()]?.[w]; if (!e) return { lemma: w };
  const [a, b] = e.split('|'); return b ? { lemma: a, pos: b } : { lemma: w, pos: a };
}
const FUNCTION_POS = new Set(['DET', 'ADP', 'PRON', 'CCONJ', 'SCONJ', 'AUX', 'NUM', 'INTJ', 'PART']);
type L6 = 'es' | 'en' | 'fr' | 'pt' | 'it' | 'de';
const listLang = (lang: string): L6 => { const c = (lang || 'en').slice(0, 2).toLowerCase(); return (['es', 'fr', 'pt', 'it', 'de'].includes(c) ? c : 'en') as L6; };
/** words that carry no meaning of their own in this language (stop words of stopwords-iso plus the commonest words of wordfreq): never a repetition, never a new thing */
const commonCache = new Map<string, Set<string>>();
export function commonWord(w: string, lang: string): boolean {
  const c = (lang || 'en').slice(0, 2).toLowerCase(); let set = commonCache.get(c);
  if (!set) { set = new Set([...((langData.stop as Record<string, string[]>)[c] ?? []), ...((langData.common as Record<string, string[]>)[c] ?? []), ...(c === 'es' || c === 'en' ? [...LOCAL_STOP] : [])]); commonCache.set(c, set); }
  return set.has(w);
}
const knownCache = new Map<string, Set<string>>();
/** a long word outside the 9,000 commonest of its language is a striking one: it is watched over a wider stretch */
export function strikingWord(w: string, lang: string): boolean {
  const c = (lang || 'en').slice(0, 2).toLowerCase(), list = (langData.known as Record<string, string[]>)[c]; if (!list) return w.length >= 8;
  let set = knownCache.get(c); if (!set) { set = new Set(list); knownCache.set(c, set); }
  return w.length >= 6 && !set.has(w);
}
const famCache = new Map<string, RegExp>();
export function familyRe(name: FamilyName, lang: string): RegExp {
  const l = listLang(lang), key = name + l; let re = famCache.get(key);
  if (!re) { re = new RegExp('(?<![\\p{L}])(?:' + (families as any)[name][l].join('|') + ')', 'iu'); famCache.set(key, re); }
  return re;
}
const famBudget = (name: FamilyName): number => (families as any)[name].budget;
const reAll = (re: RegExp) => new RegExp(re.source, 'giu');
/** the neutral families as the ledger of repetitions expects them (replaces a fixed, genre-bound list) */
export function neutralFamilies(lang: string): { name: string; re: RegExp; sample: string }[] {
  const l = listLang(lang);
  return (['evaluacion_emocional', 'abstracciones_altas', 'muletillas_sintacticas', 'intensificadores_vacios'] as FamilyName[]).map(n => ({ name: n, re: reAll(familyRe(n, lang)), sample: ((families as any)[n][l] as string[]).slice(0, 7).map(x => x.replace(/\\b/g, '')).join(', ') }));
}

// ── layer 1: structure ────────────────────────────────────────────────────────
/** single line breaks inside a paragraph are the wrap of a PDF, not a boundary; blank lines and lines opening a dialogue are */
const SPLIT = /((?<=[.!?…»”])\s+|\n\s*\n+|\n(?=\s*[—–-]))/;
export function sentencesOf(text: string): { parts: string[]; at: number[] } {
  const parts = text.split(SPLIT), at: number[] = [];
  for (let i = 0; i < parts.length; i += 2) if (parts[i].trim()) at.push(i);
  return { parts, at };
}
const wc = (s: string) => (s.match(/\p{L}[\p{L}'’-]*/gu) ?? []).length;
const std = (xs: number[]) => { if (xs.length < 2) return 0; const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length); };
const firstWord = (s: string) => (s.trim().replace(/^[—–\-«“"'¿¡(]+/, '').match(/\p{L}+/u)?.[0] ?? '').toLowerCase();

export interface Structure { words: number; sentences: number; paragraphs: number; sentenceMean: number; sentenceStd: number; dialogueShare: number; summaryScore: number; reportedSpeech: number; topNames: { name: string; per1000: number }[]; openers: string[] }
export function analyzeStructure(text: string, lang: string, names: string[]): Structure {
  const { parts, at } = sentencesOf(text), lens = at.map(i => wc(parts[i])), words = Math.max(1, wc(text));
  const tell = tellingScore(text, lang), count = (n: string) => (text.match(new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'giu')) ?? []).length;
  const op = new Map<string, number>(); for (const i of at) { const w = firstWord(parts[i]); if (w) op.set(w, (op.get(w) ?? 0) + 1); }
  return {
    words, sentences: at.length, paragraphs: text.split(/\n+/).filter(p => p.trim()).length,
    sentenceMean: Math.round(lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length) * 10) / 10, sentenceStd: Math.round(std(lens) * 10) / 10,
    dialogueShare: tell.dialogue, summaryScore: tell.score, reportedSpeech: tell.summary ? reportedSpeech(text, lang).length : 0,
    topNames: names.slice(0, 8).map(n => ({ name: n, per1000: Math.round(count(n) / words * 10000) / 10 })).filter(x => x.per1000 > 0).sort((a, b) => b.per1000 - a.per1000).slice(0, 3),
    openers: [...op].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `${w} ×${n}`),
  };
}

// ── layer 2: diagnosis ────────────────────────────────────────────────────────
/** function words and commonplace verbs that may recur without being a tic */
const LOCAL_STOP = new Set('había habían estaba estaban estaban fueron sería serían tenía tenían podía podían hacía hacia entre sobre donde cuando porque aunque también después antes mientras siempre todos todas todo toda cada mismo misma otros otras otro otra desde hasta durante según ellos ellas aquel aquella aquellos aquellas esta este estas estos había había había así sido siendo había como cuya cuyo cual cuales tiene tienen puede pueden había there their which would could about after before other these those while where being been have has had were was that with from into over only just than then them they this what when will your'.split(' '));
const PRON: Record<L6, RegExp> = { es: /^(?:él|ella|ellos|ellas|esto|eso|aquello|ello|lo|la|le|les|este|esta|ese|esa|aquel|aquella|éste|ésta)\b/iu, en: /^(?:he|she|they|it|this|that|these|those|him|her)\b/iu, fr: /^(?:il|elle|ils|elles|ceci|cela|ça|ce|cet|cette)(?![\p{L}])/iu, pt: /^(?:ele|ela|eles|elas|isto|isso|aquilo|este|esta|esse|essa)(?![\p{L}])/iu, it: /^(?:egli|lui|lei|loro|questo|ciò|quello|questa|quella)(?![\p{L}])/iu, de: /^(?:er|sie|es|dies|dieses|das|jener|jenes)(?![\p{L}])/iu };
const ABSTRACT: Record<L6, RegExp> = { es: /\b\p{L}{4,}(?:ción|ciones|miento|mientos|dad|dades|ncia|ncias|ismo)\b/giu, en: /\b\p{L}{4,}(?:tion|tions|ment|ments|ity|ities|ness|ance|ence|ism)\b/giu, fr: /\b\p{L}{4,}(?:tion|tions|ment|ments|ité|ités|isme|ance|ence)\b/giu, pt: /\b\p{L}{4,}(?:ção|ções|mento|mentos|dade|dades|ncia|ncias|ismo)\b/giu, it: /\b\p{L}{4,}(?:zione|zioni|mento|menti|ità|anza|enza|ismo)\b/giu, de: /\b\p{L}{4,}(?:ung|ungen|keit|keiten|heit|heiten|schaft|tum|ismus)\b/giu };
const FEEL: Record<L6, RegExp> = { es: /\b(?:se sentía|sentía|sintió|sentían|sentió|se sintió)\b/iu, en: /\b(?:felt|was feeling|had felt|could feel)\b/iu, fr: /(?<![\p{L}])(?:se sentit|sentait|ressentit|ressentait|éprouva|éprouvait)(?![\p{L}])/iu, pt: /(?<![\p{L}])(?:sentia|sentiu|sentiram|sentia-se|sentiu-se)(?![\p{L}])/iu, it: /(?<![\p{L}])(?:sentiva|sentì|provò|provava|si sentì|si sentiva)(?![\p{L}])/iu, de: /(?<![\p{L}])(?:fühlte|spürte|empfand|verspürte)(?![\p{L}])/iu };

// ── lexical equilibrium: every content word is a node; two uses of one node closer than its layer allows are a tension ──
export interface Tension { word: string; prev: string; k: number; distance: number; layer: 'sentence' | 'paragraph' | 'passage'; severity: 'critical' | 'high' | 'medium'; stem: string }
export const LAYER_DISTANCE = { sentence: 20, paragraph: 40, passage: 80 } as const;   // words; the passage layer watches only striking (long) words
export const STABILITY_TARGET = 0.9;
export function lexicalTensions(parts: string[], at: number[], nameWords: Set<string>, lang: string): { tensions: Tension[]; stability: number } {
  const fams: [string, RegExp][] = [['evaluacion_emocional', familyRe('evaluacion_emocional', lang)], ['abstracciones_altas', familyRe('abstracciones_altas', lang)]];
  const last = new Map<string, { pos: number; word: string }>(), tensions: Tension[] = []; let pos = 0;
  at.forEach((pi, k) => {
    for (const m of parts[pi].matchAll(/\p{L}+/gu)) {
      pos++; const raw = m[0], w = raw.toLowerCase();
      if (w.length < 5 || nameWords.has(w) || commonWord(w, lang) || /^\p{Lu}/u.test(raw) || /^\s*[—–«“"]/.test(parts[pi])) continue;   // speech is not scanned: a character may repeat a word
      const info = lexInfo(w, lang); if (info.pos && FUNCTION_POS.has(info.pos)) continue;
      const fam = fams.find(([, re]) => re.test(w)), stem = fam ? 'fam:' + fam[0] : (info.pos ? info.lemma : (w.length >= 7 ? w.slice(0, 6) : w.replace(/(?:es|s|a|o)$/, ''))), prev = last.get(stem);
      if (prev) {
        const d = pos - prev.pos, layer = d <= LAYER_DISTANCE.sentence ? 'sentence' : d <= LAYER_DISTANCE.paragraph ? 'paragraph' : (!fam && strikingWord(w, lang) && d <= LAYER_DISTANCE.passage) ? 'passage' : null;
        if (layer) tensions.push({ word: w, prev: prev.word, k, distance: d, layer, severity: layer === 'sentence' ? 'critical' : layer === 'paragraph' ? 'high' : 'medium', stem });
      }
      last.set(stem, { pos, word: w });
    }
  });
  // expressions: three words in a row (at least two of them with meaning) that come back within about three pages (750 words)
  { const toks: { w: string; k: number; content: boolean }[] = [];
    at.forEach((pi, k) => { for (const m of parts[pi].matchAll(/\p{L}+/gu)) { const w = m[0].toLowerCase(); toks.push({ w, k, content: w.length >= 4 && !commonWord(w, lang) && !nameWords.has(w) }); } });
    const seen = new Map<string, number>();
    for (let i = 0; i + 2 < toks.length; i++) {
      const g = toks.slice(i, i + 3); if (g.filter(t => t.content).length < 2) continue;
      const key = g.map(t => t.w).join(' '), prev = seen.get(key);
      if (prev !== undefined && i - prev <= 750 && i - prev > LAYER_DISTANCE.sentence) tensions.push({ word: key, prev: key, k: g[0].k, distance: i - prev, layer: 'passage', severity: 'high', stem: 'expr:' + key });
      seen.set(key, i);
    } }
  const penalty = tensions.reduce((a, t) => a + (t.severity === 'critical' ? 3 : t.severity === 'high' ? 1.5 : 0.7), 0);
  return { tensions, stability: Math.round(Math.max(0, 1 - penalty / Math.max(1, at.length * 1.5)) * 1000) / 1000 };
}

/** which defects each sentence carries, with the passage-level ones kept apart */
export interface Scan { hits: Map<number, Set<DefectId>>; defects: Defect[]; structure: Structure; sentenceCount: number; stability: number; tensions: Tension[]; /** sentence → the words it must vary, with the distance to their previous use */ repeats: Map<number, string[]> }
/** words the author's own text already holds: they are not counted against the edit */
export interface ScanCtx { omen?: number; mientras?: number; /** the weights of the original passage: sentences carrying each defect; the edit may not exceed them */ base?: Partial<Record<DefectId, number>>; stability?: number }
const RELATIVE: DefectId[] = ['D01', 'D03', 'D04', 'D05', 'D06', 'D08', 'D09', 'D10'];
const TOLERANCE = 1;   // one sentence of noise: a rewrite never reproduces the count exactly
const OMEN: Record<L6, RegExp> = { fr: /(?<![\p{L}])(?:présag\p{L}*|funeste\p{L}*|sinistre\p{L}*|sombre\p{L}*|augure\p{L}*|fatidique\p{L}*|néfaste\p{L}*|prémonit\p{L}*)/giu, pt: /(?<![\p{L}])(?:presságio\p{L}*|funest\p{L}*|sombri\p{L}*|agouro\p{L}*|fatídic\p{L}*|nefast\p{L}*|premoniç\p{L}*|ominos\p{L}*)/giu, it: /(?<![\p{L}])(?:presagi\p{L}*|funest\p{L}*|sinistr\p{L}*|cupo\p{L}*|augur\p{L}*|fatidic\p{L}*|nefast\p{L}*|premonizion\p{L}*)/giu, de: /(?<![\p{L}])(?:omen\p{L}*|unheil\p{L}*|düster\p{L}*|vorbote\p{L}*|vorahnung\p{L}*|schicksalhaft\p{L}*)/giu, es: /(?<![\p{L}])(?:presagi\p{L}*|premonici\p{L}*|ominos\p{L}*|augur\p{L}*|funest\p{L}*|infaust\p{L}*|fat[ií]dic\p{L}*|nefast\p{L}*|sombr[ií][oa]s?|cern[ií]\p{L}*|cierne\p{L}*|vaticin\p{L}*)/giu, en: /(?<![\p{L}])(?:omen\p{L}*|ominous|foreboding|portent\p{L}*|harbinger\p{L}*|doom\p{L}*)/giu };
const MIENTRAS = /(?<![\p{L}])(?:mientras(?: tanto)?|a la vez que|al mismo tiempo que|while|whilst|meanwhile|at the same time as|pendant que|tandis que|en même temps que|während|indessen|indes)(?![\p{L}])/giu;
export const countOmen = (t: string, lang: string) => (t.match(OMEN[listLang(lang)]) ?? []).length;
export const countMientras = (t: string) => (t.match(MIENTRAS) ?? []).length;
export function scan(text: string, lang: string, names: string[], mode: CorrMode = 'neutral', ctx: ScanCtx = {}): Scan {
  const l = listLang(lang), { parts, at } = sentencesOf(text), words = Math.max(1, wc(text)), per = (n: number) => n / words * 1000;
  const nameWords = new Set(names.flatMap(n => n.toLowerCase().split(/\s+/)));
  const hits = new Map<number, Set<DefectId>>(); const mark = (k: number, d: DefectId) => (hits.get(k) ?? hits.set(k, new Set()).get(k)!).add(d);
  const structure = analyzeStructure(text, lang, names), factor = (d: DefectId) => MODE_FACTOR[mode][d] ?? 1;
  const em = familyRe('evaluacion_emocional', lang), cn = familyRe('conexion_temporal_relleno', lang), it = familyRe('intensificadores_vacios', lang), ab = familyRe('abstracciones_altas', lang), mu = familyRe('muletillas_sintacticas', lang), body = familyRe('reaccion_corporal', lang);
  // content-word stems that recur in the passage
  const stems = new Map<string, number>(); const stemOf = (w: string) => w.slice(0, 6);
  for (const w of text.toLowerCase().match(/\p{L}{7,}/gu) ?? []) if (!nameWords.has(w)) stems.set(stemOf(w), (stems.get(stemOf(w)) ?? 0) + 1);
  const repeatedStems = new Set([...stems].filter(([, n]) => n >= Math.max(3, Math.ceil(words / 500))).map(([s]) => s));
  const lens = at.map(i => wc(parts[i])), nameStart = new Map<number, string>();
  at.forEach((pi, k) => {
    const s = parts[pi], isPara = k === 0 || /\n\s*\n|\n\s*$/.test(parts[pi - 1] ?? '');
    if ((em.test(s) || FEEL[l].test(s)) && !body.test(s)) mark(k, 'D01');   // a named emotion with a bodily reaction in the same sentence is already shown
    const fw = firstWord(s); if (fw && nameWords.has(fw)) { mark(k, 'D03'); nameStart.set(k, fw); }
    if (cn.test(s)) mark(k, 'D04');
    if (mu.test(s) || (s.toLowerCase().match(/\p{L}{7,}/gu) ?? []).some(w => repeatedStems.has(stemOf(w)) && !nameWords.has(w)) || (s.match(reAll(ab)) ?? []).length >= 2) mark(k, 'D05');
    if (l === 'es' && (/[“"][^”"\n]{3,}[”"]/.test(s) || (l === 'es' && /«[^»\n]{3,}»/.test(s) && /^\s*«/.test(s) && /»\s*,?\s*(?:dijo|preguntó|respondió|exclamó)/i.test(s)))) mark(k, 'DLG01');
    if (l === 'es') { if (isPara && /^[¿¡]/.test(s.trim())) mark(k, 'DLG03'); if (/^\s*—[^—\n]{2,},\s+(?:dijo|preguntó|respondió|contestó|exclamó|susurró|añadió|continuó|masculló)\b/iu.test(s)) mark(k, 'DLG04'); }
    if (OMEN[l].test(s) && (OMEN[l].lastIndex = 0, true)) mark(k, 'D12');
    if (new RegExp(MIENTRAS.source, 'iu').test(s)) mark(k, 'D13');
    if (k > 0 && /^(?:él|ella|ellos|ellas|he|she|they)\b/iu.test(s.trim()) && names.filter(n => hasName(parts[at[k - 1]] + ' ' + s, n)).length >= 2) mark(k, 'D08');
    if (it.test(s)) mark(k, 'D09');
    if ((s.match(ABSTRACT[l]) ?? []).length >= 3 || (s.match(reAll(ab)) ?? []).length >= 2) mark(k, 'D10');
    if ((isPara && PRON[l].test(s.trim().replace(/^[—–\-«“"'¿¡(]+/, ''))) || /^(?:esto|eso|aquello|this|that)\b/i.test(s.trim())) mark(k, 'D08');
  });
  const lex = lexicalTensions(parts, at, nameWords, lang), repeats = new Map<number, string[]>();
  for (const t of lex.tensions) { mark(t.k, 'D11'); (repeats.get(t.k) ?? repeats.set(t.k, []).get(t.k)!).push(`«${t.word}» (${t.distance} words after «${t.prev}»)`); }
  // semantic families (fear, uncertainty, emotion, abstraction): two of one family in a sentence, or three within 40 words, is a saturated family
  { const acc: number[] = []; let total = 0; at.forEach(pi => { acc.push(total); total += wc(parts[pi]); });
    for (const f of ['miedo', 'incertidumbre', 'evaluacion_emocional', 'abstracciones_altas'] as FamilyName[]) {
      const re = reAll(familyRe(f, lang)), hitsAt: { pos: number; k: number }[] = [];
      at.forEach((pi, k) => { const n = body.test(parts[pi]) ? 0 : (parts[pi].match(re) ?? []).length; if (n >= 2 && f !== 'abstracciones_altas') mark(k, 'D05'); for (let i = 0; i < n; i++) hitsAt.push({ pos: acc[k] + i * 3, k }); });
      for (let i = 0; i + 2 < hitsAt.length; i++) if (hitsAt[i + 2].pos - hitsAt[i].pos <= 40) { mark(hitsAt[i].k, 'D05'); mark(hitsAt[i + 1].k, 'D05'); mark(hitsAt[i + 2].k, 'D05'); }
    } }
  // runs of three sentences opening with the same word
  for (let k = 2; k < at.length; k++) { const a = firstWord(parts[at[k]]); if (a && a === firstWord(parts[at[k - 1]]) && a === firstWord(parts[at[k - 2]]) && wc(parts[at[k]]) > 2) { mark(k, 'D06'); mark(k - 1, 'D06'); mark(k - 2, 'D06'); } }
  // reported speech with little direct speech
  const said = structure.reportedSpeech ? reportedSpeech(text, lang, 8) : [];
  if (structure.dialogueShare < 0.03) at.forEach((pi, k) => { if (said.some(x => parts[pi].includes(x.slice(0, 40)))) mark(k, 'D07'); });
  const tell = tellingScore(text, lang);
  if (tell.summary) at.forEach((pi, k) => { if ((parts[pi].match(ABSTRACT[l]) ?? []).length >= 1 || cn.test(parts[pi])) mark(k, 'D02'); });

  const count = (d: DefectId) => [...hits.values()].filter(s => s.has(d)).length;
  const defects: Defect[] = DEFECT_IDS.map(id => {
    const c = CATALOGUE[id], n = count(id), p = per(n), budget = Math.round(c.budget * factor(id) * 10) / 10;
    let over = false;
    switch (id) {
      case 'D01': over = p > budget; break;
      case 'D02': over = tell.summary; break;
      case 'D03': over = per([...nameStart.values()].length) > budget && nameStart.size >= Math.max(4, at.length * 0.25) ? true : structure.topNames.some(t => t.per1000 > budget * 1.6); break;
      case 'D04': over = p > budget; break;
      case 'D05': over = p > budget || (per((text.match(reAll(mu)) ?? []).length) > famBudget('muletillas_sintacticas') * factor('D05')) || (per((text.match(reAll(ab)) ?? []).length) > famBudget('abstracciones_altas') * factor('D05')); break;
      case 'D06': over = (at.length >= 8 && std(lens) < 4.5) || n > 0; break;
      case 'D07': over = n > 0 && structure.dialogueShare < 0.03; break;
      case 'D08': over = p > budget; break;
      case 'D09': over = p > budget; break;
      case 'DLG01': case 'DLG03': case 'DLG04': over = l === 'es' && n > 0; break;
      case 'D12': over = countOmen(text, lang) > (ctx.omen ?? 0); break;
      case 'D13': over = countMientras(text) > (ctx.mientras !== undefined ? ctx.mientras : Math.ceil(words / 500)); break;
      case 'D11': over = ctx.stability !== undefined ? lex.stability < Math.min(STABILITY_TARGET, ctx.stability) - 0.005 : lex.stability < STABILITY_TARGET || lex.tensions.some(t => t.severity === 'critical'); break;
      case 'D10': over = p > budget || n >= 2; break;
    }
    if (ctx.base && RELATIVE.includes(id)) over = n > (ctx.base[id] ?? 0) + TOLERANCE;   // the weights of the original: the edit may not rise above them
    // a defect that is over budget must point at sentences; one that is not carries none
    const sentences = over ? [...hits].filter(([, s]) => s.has(id)).map(([k]) => k) : [];
    if (!over) for (const [, s] of hits) s.delete(id);
    return { id, name: c.name, severity: c.severity, count: over ? n : 0, per1000: Math.round(p * 10) / 10, budget, over, sentences, raw: n };
  });
  return { hits, defects, structure, sentenceCount: at.length, stability: lex.stability, tensions: lex.tensions, repeats };
}
export const overDefects = (s: Scan) => s.defects.filter(d => d.over);
/** the weights of the original passage, to hold the edit against: nothing may rise above them and the lexical stability may not fall below its own */
export function baselineCtx(b: Scan, original: string, lang: string): ScanCtx {
  const base: Partial<Record<DefectId, number>> = {}; for (const d of b.defects) base[d.id] = d.raw;
  return { omen: countOmen(original, lang), mientras: countMientras(original), base, stability: b.stability };
}

// ── the lock on dialogue: a speech turn is a line that opens with the raya (or a quoted line, or a reported statement); the edit may change how it is said, never add one ──
export function speechTurns(text: string, lang: string): number {
  const raya = (text.match(/(?:^|\n)\s*[—–]/g) ?? []).length, quoted = (text.match(/[“"«][^”"»\n]{12,}[”"»]/g) ?? []).length;
  return raya + quoted + reportedSpeech(text, lang, 99).length;
}
export const rayaLines = (text: string) => (text.match(/(?:^|\n)\s*[—–]/g) ?? []).length;

// ── the report of each defect: what, where, why, what to do, how sure, whether the engine can mend it alone ──
export interface DefectReport { code: DefectId; name: string; excerpt: string; reason: string; suggestion: string; severity: number; confidence: number; autoFixable: boolean }
const BASE_SEVERITY: Record<Severity, number> = { high: 0.85, medium: 0.6, low: 0.35 };
const CONFIDENCE: Partial<Record<DefectId, number>> = { D01: 0.65, D02: 0.55, D03: 0.8, D04: 0.7, D05: 0.6, D06: 0.7, D07: 0.6, D08: 0.5, D09: 0.9, D10: 0.7, D11: 0.85, D12: 0.8, D13: 0.9, DLG01: 0.95, DLG03: 0.9, DLG04: 0.85 };
const AUTO: DefectId[] = ['D09', 'D04', 'DLG01'];
export function defectReport(text: string, lang: string, names: string[], mode: CorrMode = 'neutral', sc?: Scan, max = 60): DefectReport[] {
  const s = sc ?? scan(text, lang, names, mode), { parts, at } = sentencesOf(text), out: DefectReport[] = [];
  for (const d of overDefects(s)) for (const k of d.sentences) {
    const sent = parts[at[k]].trim().replace(/\s+/g, ' '), tens = s.repeats.get(k), factor = d.id === 'D05' && (sent.match(/\p{L}+/gu) ?? []).length > 40 ? 1.1 : 1;
    out.push({ code: d.id, name: d.name, excerpt: sent.slice(0, 220), reason: d.id === 'D11' && tens ? `repeats ${tens.join(', ')}` : `${d.name}${d.id === 'D02' ? '' : ` (${d.per1000}/1000 words, budget ${d.budget})`}`, suggestion: CATALOGUE[d.id].fix, severity: Math.round(Math.min(1, BASE_SEVERITY[d.severity] * factor) * 100) / 100, confidence: CONFIDENCE[d.id] ?? 0.6, autoFixable: AUTO.includes(d.id) });
  }
  return out.sort((a, b) => b.severity * b.confidence - a.severity * a.confidence).slice(0, max);
}

/** mechanical mends the engine does alone, with no model call: empty intensifiers, and filler connectors that open a sentence (only when the passage is over budget in them) */
const SAFE_INTENS: Record<L6, string> = { es: 'muy|realmente|verdaderamente|absolutamente|sumamente|tremendamente', en: 'very|really|truly|absolutely|extremely|incredibly', fr: 'très|vraiment|réellement|absolument|extrêmement', pt: 'realmente|verdadeiramente|absolutamente|extremamente', it: 'veramente|davvero|assolutamente|estremamente', de: 'wirklich|absolut|extrem' };
const SAFE_FILLER: Record<L6, string> = { es: 'entonces|luego|después|a continuación', en: 'then|afterwards|next', fr: 'alors|puis|ensuite', pt: 'então|depois|em seguida', it: 'allora|poi|dopo', de: 'dann|danach' };
export function autoFix(text: string, lang: string, opts: { fillers?: boolean } = {}): { text: string; changes: number } {
  const l = listLang(lang); let changes = 0;
  // an intensifier that opens a sentence takes the capital letter to the word that follows it; elsewhere it is simply dropped (not after «a», which would need «an»)
  const open = new RegExp(`(^|[.!?…]\\s+|\\n—?)(?:${SAFE_INTENS[l]})\\s+(\\p{L})`, 'giu'), mid = new RegExp(`(?<!(?:^|[^\\p{L}])a\\s)(?<![\\p{L}])(?:${SAFE_INTENS[l]})\\s+(?=\\p{L})`, 'giu');
  let out = text.replace(open, (_m, pre: string, ch: string) => { changes++; return pre + ch.toUpperCase(); }).replace(mid, () => { changes++; return ''; });
  if (opts.fillers) {
    const filler = new RegExp(`(^|[.!?…]\\s+|\\n—?)(?:${SAFE_FILLER[l]}),?\\s+(\\p{L})`, 'giu');
    out = out.replace(filler, (_m, pre: string, ch: string) => { changes++; return pre + ch.toUpperCase(); });
  }
  return { text: out, changes };
}

/** why a passage is still not better than its original: for every weight that rose, how much, and the sentences that carry it */
export interface ReviewDetail { code: DefectId; name: string; before: number; after: number; excerpts: string[]; minimal: string }
export function reviewDetail(original: string, text: string, lang: string, names: string[], mode: CorrMode, regressed: DefectId[]): ReviewDetail[] {
  const b = scan(original, lang, names, mode), ctx = baselineCtx(b, original, lang), a = scan(text, lang, names, mode, ctx), { parts, at } = sentencesOf(text);
  return regressed.map(code => { const bd = b.defects.find(d => d.id === code), ad = a.defects.find(d => d.id === code); const ks = [...a.hits].filter(([, h]) => h.has(code)).map(([k]) => k).slice(0, 2);
    return { code, name: CATALOGUE[code].name, before: bd?.raw ?? 0, after: ad?.raw ?? 0, excerpts: ks.map(k => (code === 'D11' && a.repeats.get(k) ? a.repeats.get(k)!.join(', ') + ' — ' : '') + parts[at[k]].trim().replace(/\s+/g, ' ').slice(0, 200)), minimal: CATALOGUE[code].fix.split('.')[0] + '.' }; });
}

// ── the voice of the book: the edit may not leave the signature of the passage ──
export interface Voice { sentenceMean: number; dialogue: number; abstractPer1000: number; pronounShare: number }
export function voiceOf(text: string, lang: string): Voice {
  const l = listLang(lang), { parts, at } = sentencesOf(text), words = Math.max(1, wc(text)), lens = at.map(i => wc(parts[i]));
  return { sentenceMean: lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length), dialogue: tellingScore(text, lang).dialogue, abstractPer1000: (text.match(ABSTRACT[l]) ?? []).length / words * 1000, pronounShare: at.filter(i => PRON[l].test(parts[i].trim().replace(/^[—–\-«“"'¿¡(]+/, ''))).length / Math.max(1, at.length) };
}
export function voiceDrift(original: string, edited: string, lang: string, summary: boolean): string[] {
  const a = voiceOf(original, lang), b = voiceOf(edited, lang), out: string[] = [];
  if (Math.abs(b.sentenceMean - a.sentenceMean) / Math.max(1, a.sentenceMean) > 0.3) out.push(`sentence length ${a.sentenceMean.toFixed(1)} → ${b.sentenceMean.toFixed(1)} words (allowed ±30%)`);
  if (!summary && Math.abs(b.dialogue - a.dialogue) > 0.1) out.push(`dialogue share ${a.dialogue} → ${b.dialogue} (allowed ±0.10)`);
  if (Math.abs(b.abstractPer1000 - a.abstractPer1000) > Math.max(6, a.abstractPer1000 * 0.5)) out.push(`abstract nouns ${a.abstractPer1000.toFixed(1)} → ${b.abstractPer1000.toFixed(1)} per 1000`);
  if (Math.abs(b.pronounShare - a.pronounShare) > 0.15) out.push(`sentences opened by a pronoun ${Math.round(a.pronounShare * 100)}% → ${Math.round(b.pronounShare * 100)}% (allowed ±15 points)`);
  return out;
}

// ── layer 3: brief, system prompt and few-shot ────────────────────────────────
const DIALOGUE_RULES_SYSTEM = `
10. Every line of dialogue is written ONLY with the raya (—), never with quotation marks (“ ” « » " '). There is no space between the opening raya and the first word.
11. Format: —Texto del personaje. / —Texto del personaje —dijo el narrador. / —Texto del personaje —dijo el narrador—. Continuación del mismo personaje.
12. Each change of speaker starts on a new line with the raya; narration that is not a remark goes on its own line.
13. The raya is not used for thoughts.`;
export const DIALOGUE_RULES_BRIEF = `=== DIALOGUE RULES (mandatory in this passage) ===
- All dialogue opens with the raya (—) at the start of its own line; never use quotation marks (“ ” « » " ').
- Remark in the middle: —Texto del personaje —dijo el narrador—. Continuación.   Remark at the end: —Texto del personaje —dijo el narrador.
- Each change of speaker = new line + raya. No space between the raya and the first word; no comma before the closing raya.
- Do not use the raya for thoughts.`;
export function neutralSystem(lang: string): string {
  return `You are a copy and line editor working inside strict limits. The author owns the style; you only repair what the brief lists.
ABSOLUTE RULES
1. Return ONLY the corrected passage, as plain prose, in the language of the text (${lang}), with the same paragraphs. No commentary, lists, JSON or markdown.
2. Never change a fact, a name, a number, who does what, or the order of events.
3. Keep the author's voice: person, tense, register, punctuation and dialogue conventions stay as the text has them.
4. Orthography, grammar, punctuation and agreement errors are always fixed.
5. Touch only the sentences the brief points at, plus mechanical errors. A sentence that is sound is returned unchanged.
6. CLOSED WORLD: add nothing that the passage does not already contain — no new character (named or not: no «an old diplomat», no «a servant»), no new object, place, event, date, figure, explanation or claim, and no line of speech that says more than the text says was said. You may lengthen or shorten only by developing what is already there (the order of events, the gestures and sensations of the people present, rhythm). Prefer the plain, exact word.
7. Respect the budgets in the brief: do not introduce words from the listed families.
8. Direct speech keeps its meaning; write new speech only where the brief orders it, and only from what the text already says happened.
9. Take a style from a reference only if the brief names one; otherwise the only style is the author's own.${/^es/.test(lang) ? DIALOGUE_RULES_SYSTEM : ''}`;
}

const FEWSHOT: Record<DefectId, { es: [string, string]; en: [string, string] }> = {
  D01: { es: ['Sintió un profundo miedo al abrir la puerta.', 'Su mano se quedó sobre el picaporte; la puerta cedió sin ruido y él no dio el paso.'], en: ['She felt a deep fear as she opened the door.', 'Her hand stayed on the handle; the door gave without a sound and she did not step in.'] },
  D02: { es: ['Durante los años siguientes la familia pasó dificultades económicas que cambiaron su situación.', 'En marzo, Marta contó las monedas sobre la mesa. —No llega —dijo—. Otra vez no llega.'], en: ['Over the following years the family went through financial hardship that changed their situation.', 'In March, Marta counted the coins on the table. "It is not enough," she said. "Again it is not enough."'] },
  D03: { es: ['Marta cerró la puerta. Marta cruzó el pasillo. Marta encendió la luz.', 'Marta cerró la puerta, cruzó el pasillo y encendió la luz.'], en: ['Marta shut the door. Marta crossed the hall. Marta turned on the light.', 'Marta shut the door, crossed the hall and turned on the light.'] },
  D04: { es: ['Entonces él abrió la carta. Luego la leyó. Después la guardó.', 'Abrió la carta, la leyó y la guardó.'], en: ['Then he opened the letter. Then he read it. Then he put it away.', 'He opened the letter, read it and put it away.'] },
  D05: { es: ['Una sensación extraña, una sensación de vacío, una sensación que no entendía.', 'Algo no encajaba: la casa estaba más callada que de costumbre.'], en: ['A strange sensation, a sensation of emptiness, a sensation he could not name.', 'Something did not fit: the house was quieter than usual.'] },
  D06: { es: ['Entró en la sala. Miró los libros. Tocó la mesa. Abrió la ventana.', 'Entró en la sala y miró los libros; sobre la mesa, el polvo dibujaba la marca de un vaso. Abrió la ventana.'], en: ['He went into the room. He looked at the books. He touched the table. He opened the window.', 'He went into the room and looked at the books; on the table the dust held the ring of a glass. He opened the window.'] },
  D07: { es: ['Le dijo que no iba a volver y ella respondió que lo entendía.', '—No voy a volver —dijo él.\n—Lo entiendo —respondió ella.'], en: ['He told her he would not come back and she answered that she understood.', '"I am not coming back," he said.\n"I understand," she answered.'] },
  D08: { es: ['Pedro habló con Luis. Esto lo cambió todo.', 'Pedro habló con Luis, y esa conversación lo cambió todo.'], en: ['Pedro spoke to Luis. This changed everything.', 'Pedro spoke to Luis, and that conversation changed everything.'] },
  D09: { es: ['Era una casa muy, muy grande y realmente antigua.', 'Era una casa enorme y antigua.'], en: ['It was a very, very big and really old house.', 'It was a huge, old house.'] },
  D11: { es: ['Las velas proyectaban figuras proyectadas sobre las obras, figuras de rostros incompletos.', 'Las velas lanzaban sobre las obras sombras que dibujaban rostros a medias.'], en: ['The candles cast figures cast across the paintings, figures of unfinished faces.', 'The candles threw shadows over the paintings that sketched half-finished faces.'] },
  DLG01: { es: ['«¿Qué haces aquí?», preguntó María. / "No es asunto tuyo", respondió él.', '—¿Qué haces aquí? —preguntó María.\n—No es asunto tuyo —respondió él.'], en: ['"What are you doing here?" asked María.', '—What are you doing here? —asked María.'] },
  DLG03: { es: ['¿Qué quieres?, preguntó ella.', '—¿Qué quieres? —preguntó ella.'], en: ['What do you want? she asked.', '—What do you want? —she asked.'] },
  DLG04: { es: ['—Hola, dijo Juan, ¿cómo estás?', '—Hola —dijo Juan—. ¿Cómo estás?'], en: ['—Hello, said Juan, how are you?', '—Hello —said Juan—. How are you?'] },
  D12: { es: ['Un presagio funesto se cernía sobre la sala.', 'Nadie habló; la vela de la mesa se apagó sola.'], en: ['A dire omen hung over the room.', 'Nobody spoke; the candle on the table went out by itself.'] },
  D13: { es: ['Mientras caminaba, mientras pensaba, mientras dudaba, llegó a la puerta.', 'Caminaba y pensaba; dudó un instante y llegó a la puerta.'], en: ['While he walked, while he thought, while he doubted, he reached the door.', 'He walked and thought; he doubted for a moment and reached the door.'] },
  D10: { es: ['La importancia de la situación de la relación entre ambos generó una incertidumbre.', 'No sabían si seguirían juntos, y ninguno se atrevía a preguntar.'], en: ['The importance of the situation of the relationship between them produced uncertainty.', 'They did not know whether they would stay together, and neither dared to ask.'] },
};

const MODE_LINE: Record<CorrMode, string> = {
  neutral: 'MODE: neutral. Repair the defects; add nothing of your own taste.',
  fidelity: 'MODE: fidelity to references. The author chose the references below; repair the defects and let the references guide word choice where the brief says so.',
  containment: 'MODE: maximum restraint. Change as little as possible: only the flagged sentences and mechanical errors; no new imagery.',
  clarity: 'MODE: maximum clarity. Prefer the explicit, concrete and unambiguous; shorten stacked abstraction and remove filler.',
};
export function lengthRange(mode: CorrMode, summary: boolean): [number, number] {
  if (summary) return [0.85, 1.25];   // a summary turned into scenes may grow, but only by staging what is written
  if (mode === 'containment') return [0.92, 1.01];
  if (mode === 'fidelity') return [0.85, 1.10];
  return [0.85, 1.03];
}

export function generateBrief(text: string, lang: string, names: string[], mode: CorrMode, extra: { instruction?: string; references?: string; guidance?: string[]; arc?: string; world?: World } = {}, pre?: Scan): string {
  const sc = pre ?? scan(text, lang, names, mode), over = overDefects(sc), st = sc.structure, l = listLang(lang), summary = over.some(d => d.id === 'D02'), [lo, hi] = lengthRange(mode, summary);
  const sample = (d: Defect) => { const k = d.sentences.slice(0, 2), { parts, at } = sentencesOf(text); return k.map(i => '“' + parts[at[i]].trim().replace(/\s+/g, ' ').slice(0, 140) + '”').join(' · '); };
  const out: string[] = [MODE_LINE[mode], ''];
  out.push('PRESERVE', `- Every fact, number and event, in the same order.`, `- Names exactly as written${names.length ? ': ' + names.slice(0, 10).join(', ') : ''}.`, `- The author's voice: sentences average ${st.sentenceMean} words (spread ${st.sentenceStd}); dialogue ${Math.round(st.dialogueShare * 100)}% of the text. Person, tense, register and punctuation stay.`);
  if (extra.arc) out.push(`- Position in the work: ${extra.arc}`);
  const raw = (id: DefectId) => sc.defects.find(d => d.id === id)?.raw ?? 0;
  out.push('', 'WEIGHTS OF THIS PASSAGE (start from them and improve them: none may end higher, and none may be lowered by cutting content or by reverting to a plainer text)', `- sentences that name an emotion with no bodily reaction: ${raw('D01')}`, `- sentences that open with a character's name: ${raw('D03')}`, `- filler connectors: ${raw('D04')} · simultaneity connectors: ${countMientras(text)} · omen words: ${countOmen(text, lang)}`, `- saturated families / stacked abstractions / empty intensifiers: ${raw('D05')} / ${raw('D10')} / ${raw('D09')}`, `- lexical stability (words and expressions that come back too close): ${sc.stability} — it must rise, never fall`, `- spoken turns: ${speechTurns(text, lang)} — express them better, add none`);
  out.push('', 'DETECTED DEFECTS' + (over.length ? '' : ' — none over budget: fix only mechanical errors and return the rest unchanged'));
  for (const d of over) out.push(`- [${d.id}] ${d.name} (${d.severity}${d.id === 'D02' ? '' : `; ${d.count} sentences, ${d.per1000}/1000 words, budget ${d.budget}`}). ${CATALOGUE[d.id].fix}${d.sentences.length ? ' E.g. ' + sample(d) : ''}`);
  out.push('', 'HARD CONSTRAINTS', `- Length between ${Math.round(lo * 100)}% and ${Math.round(hi * 100)}% of the original (${st.words} words): at most ${Math.floor(st.words * hi)} words${summary ? '; a summary may grow into scenes, but only by staging what is written' : '; do not explain, paraphrase or add adjectives that only swell the passage'}.`, '- CLOSED WORLD: nothing may enter that the passage does not contain — no new character (named or not), object, place, event, date, figure, explanation or claim; speech says no more than the text says was said. Grow or shrink only by developing what is there.', '- Do not touch sentences that carry no defect.', `- Dialogue lock: this passage holds ${speechTurns(text, lang)} spoken turns (lines with the raya, quoted lines and reported statements). Never create more: change how the existing speech is written, add none.`, '- Never use the same content word (or its stem) twice in one sentence, nor again within about 35 words, except names; restructure instead of repeating or swapping a synonym.');
  out.push('', emotionBrief(affectOf(text, lang)));
  if (extra.world) out.push('', worldBlock(extra.world, text, lang));
  if (over.some(d => d.id.startsWith('DLG'))) out.push('', DIALOGUE_RULES_BRIEF);
  if (over.some(d => d.id === 'D11')) { const w = [...new Set([...sc.repeats.values()].flat())].slice(0, 12); out.push('', `=== CLOSE REPETITIONS (lexical stability ${sc.stability}, target ${STABILITY_TARGET}) ===`, 'These words come back too close (within 15 words is critical, within 40 high, striking words within 80). Vary them with another expression, a pronoun or a different construction:', ...w.map(x => '- ' + x)); }
  const budgetLines = over.filter(d => ['D01', 'D04', 'D05', 'D09', 'D10'].includes(d.id)).map(d => `${d.name}: at most ${d.budget} per 1000 words`);
  if (budgetLines.length) out.push('- Budgets: ' + budgetLines.join('; ') + '.');
  out.push('', 'OBLIGATIONS', ...(over.length ? over.map(d => `- Resolve ${d.id} without creating any other defect from the catalogue.`) : ['- Return the text with its mechanical errors fixed.']));
  if (extra.instruction?.trim()) out.push(`- The author's instruction (applies to every sentence you touch, never against the constraints above): ${extra.instruction.trim().slice(0, 1200)}`);
  if (extra.references) out.push('', 'REFERENCES CHOSEN BY THE AUTHOR', extra.references);
  if (extra.guidance?.length) out.push(...extra.guidance.map(x => '- ' + x));
  const shots = over.slice(0, 4).map(d => `[${d.id}] BAD: ${FEWSHOT[d.id][l === 'es' ? 'es' : 'en'][0].replace(/\n/g, ' / ')}\n     BETTER: ${FEWSHOT[d.id][l === 'es' ? 'es' : 'en'][1].replace(/\n/g, ' / ')}`);
  if (shots.length) out.push('', 'EXAMPLES (only of the defects found; the content is generic, copy the move, not the words)', ...shots);
  out.push('', 'SUCCESS CRITERION', `- No defect of the catalogue over budget, none introduced, all names, numbers and facts kept, length in range${over.length ? '' : ''}.`);
  return out.join('\n');
}

// ── triage: where does the message get lost? only there is the text touched ─────────────────────────────────────────────────────
export interface Triage { mode: 'untouched' | 'surgical'; targets: number[]; /** every sentence found weak, with its score and the defects */ weak: { k: number; score: number; codes: DefectId[] }[]; reason: string }
/** a passage may be perfect; one that is not needs a sentence or two. The share of sentences that may be touched is small and the worst go first. */
export function triage(text: string, lang: string, names: string[], mode: CorrMode = 'neutral', sc?: Scan, shareOverride?: number): Triage {
  const s = sc ?? scan(text, lang, names, mode), score = new Map<number, { v: number; codes: DefectId[] }>();
  for (const d of overDefects(s)) { if (AUTO.includes(d.id)) continue; for (const k of d.sentences) {
    if (d.id === 'D11' && !s.tensions.some(t => t.k === k && t.severity !== 'medium')) continue; /* a striking word 80 words apart is not a weak spot; one inside 40 words is */
    const v = BASE_SEVERITY[d.severity] * (CONFIDENCE[d.id] ?? 0.6), cur = score.get(k); score.set(k, cur ? { v: Math.max(cur.v, v) + 0.05, codes: [...cur.codes, d.id] } : { v, codes: [d.id] }); } }
  const weak = [...score].map(([k, x]) => ({ k, score: Math.round(x.v * 100) / 100, codes: x.codes })).filter(x => x.score >= 0.6).sort((a, b) => b.score - a.score);   // two conditions: a single weak signal (below 0.6) is not enough to touch the author's sentence
  const share = shareOverride ?? (mode === 'containment' ? 0.05 : mode === 'clarity' ? 0.12 : 0.10), cap = Math.max(2, Math.ceil(s.sentenceCount * share)), targets = weak.slice(0, cap).map(x => x.k).sort((a, b) => a - b);
  return targets.length ? { mode: 'surgical', targets, weak, reason: `${weak.length} weak sentences of ${s.sentenceCount}; the ${targets.length} worst are touched` } : { mode: 'untouched', targets: [], weak, reason: 'nothing weak enough to touch' };
}
/** rewrite only the chosen sentences (with the sentence before and after as read-only context); every other sentence stays byte for byte as the author wrote it */
export async function surgicalTargeted(text: string, lang: string, names: string[], mode: CorrMode, targets: number[], ask: (prompt: string) => Promise<string>, world?: World, original = text, sheet = '', protect?: (line: string) => boolean): Promise<{ text: string; rewritten: number; left: number[] }> {
  let cur = text, rewritten = 0, todo = targets;
  const chars = names.filter(n => /^\p{Lu}/u.test(n));
  for (let round = 0; round < 2 && todo.length; round++) {
    const sc = scan(cur, lang, names, mode), { parts, at } = sentencesOf(cur), codes = (k: number) => [...(sc.hits.get(k) ?? [])].filter(d => !AUTO.includes(d));
    const want = new Set(todo.flatMap(k => codes(k))), note = (k: number) => codes(k).map(d => d === 'D11' ? `D11 vary ${(sc.repeats.get(k) ?? []).join(', ')}` : `${d} ${CATALOGUE[d].name}`).join('; ') || 'tidy';
    const rules = [...want].map(d => `- ${d}: ${CATALOGUE[d].fix}`).join('\n') + '\n- Touch nothing but the sentence: same facts, same names, same person and tense, about the same length; it may become two sentences only if that is how the defect goes away.';
    const res = await repairSentences(cur, lang, todo.filter(k => at[k] !== undefined), note, rules, (t, k) => {
      const orig = parts[at[k]].trim(), ratio = t.length / Math.max(1, orig.length), asDialogue = /^[—–]/.test(t) && !/^[—–]/.test(orig);
      const head = orig.split('\n')[0].trim(); if (protect?.(head) && !t.startsWith(head)) return false;   // a real chapter title that leads the sentence is never touched (a short wrapped line of the PDF is not a title)
      if (ratio > 1.6 || ratio < 0.6 || asDialogue) return false;   // no longer than a sentence and a half, no new speech
      const one = scan(t, lang, names, mode); if ([...one.hits.values()].some(h => [...h].some(d => want.has(d) && sc.hits.get(k)?.has(d)))) return false;
      const nv = novelty(original, t, lang, undefined, world); return !(nv.persons.length || nv.foreign.length || nv.numbers.length) && attributionItems(original, t, chars).length === 0;
    }, ask, false, true, sheet);
    if (!res.rewritten) break; rewritten += res.rewritten; cur = res.text;
    const after = scan(cur, lang, names, mode); todo = triage(cur, lang, names, mode, after).targets.filter(k => [...(after.hits.get(k) ?? [])].some(d => want.has(d)));   // the text moved: the sentences still weak are found again, not counted from before
  }
  return { text: cur, rewritten, left: todo };
}

// ── the sheet every process reads: the same facts about the passage, a few lines, so a sentence rewritten on its own still knows where it stands ──
export interface SheetExtras { /** the chapter this passage belongs to, and the edges of its neighbours */ chapter?: string; phase?: string; lift?: string[]; tension?: number; expected?: number; /** the emotional blend read by the Totemheart kernel */ kernel?: string }
export function passageSheet(text: string, lang: string, world: World | undefined, extras: SheetExtras = {}): string {
  const a = affectOf(text, lang), st = analyzeStructure(text, lang, world?.characters ?? []), sp = world ? speakers(text, world.characters) : new Set<string>();
  return ['PASSAGE SHEET (read-only: what every part of this edit knows about this passage)',
    `- Present: ${world?.characters.length ? world.characters.join(', ') : 'the people the text names'}${world?.places.length ? ' · places: ' + world.places.join(', ') : ''}${sp.size ? ' · they speak: ' + [...sp].join(', ') : ' · nobody speaks by name'}`,
    `- Register (measured): valence ${a.valence}, arousal ${a.arousal}, dread ${a.dread}, tension ${a.tension}${extras.tension !== undefined ? ` · engine tension ${extras.tension}/100 (curve expects ${extras.expected ?? '?'})` : ''}. Do not make it darker, calmer or more violent.`,
    `- Voice: sentences average ${st.sentenceMean} words, dialogue ${Math.round(st.dialogueShare * 100)}%. Keep it.`,
    `- Do not raise: omen words ${countOmen(text, lang)}, simultaneity connectors ${countMientras(text)}, spoken turns ${speechTurns(text, lang)}. Words and expressions must not come back within 20 words, nor an expression within three pages.`,
    extras.kernel ?? '',
    extras.chapter ?? '',
    extras.phase ? `- This part of the work: ${extras.phase}${extras.lift?.length ? `; it needs more of: ${extras.lift.join(', ')} (as the author's own best part has them)` : ''}.` : ''].filter(Boolean).join('\n');
}

// ── closed world: nothing may enter that the original does not contain ───────────
const PERSONS: Record<L6, string> = { fr: 'homme femme enfant vieillard soldat serviteur voisin diplomate médecin prêtre moine garde geôlier messager paysan marin capitaine officier témoin inconnu étranger ami amie seigneur dame', pt: 'homem mulher criança velho soldado criado vizinho diplomata médico padre monge guarda carcereiro mensageiro camponês marinheiro capitão oficial testemunha desconhecido estranho amigo amiga senhor senhora', it: 'uomo donna bambino vecchio soldato servo vicino diplomatico medico prete monaco guardia carceriere messaggero contadino marinaio capitano ufficiale testimone sconosciuto straniero amico amica signore signora', de: 'mann frau kind greis soldat diener nachbar diplomat arzt priester mönch wache kerkermeister bote bauer matrose hauptmann offizier zeuge fremder freund freundin herr dame', es: 'hombre hombres mujer mujeres niño niña niños niñas anciano anciana ancianos soldado soldados criado criada sirviente vecino vecina vecinos diplomático embajador médico doctor sacerdote cura monje guardia guardias carcelero mensajero campesino campesinos marinero capitán oficial testigo desconocido desconocida forastero amigo amiga señor señora caballero caballeros dama damas', en: 'man men woman women child children boy girl soldier soldiers servant neighbour neighbor diplomat ambassador doctor priest monk guard guards jailer messenger peasant sailor captain officer witness stranger friend gentleman lady' };
const DET: Record<L6, string> = { fr: 'le la les un une des son sa ses ce cette cet ces mon ton', pt: 'o a os as um uma uns umas seu sua seus suas esse essa aquele aquela este esta', it: 'il lo la i gli le un uno una suo sua suoi sue quel quella questo questa', de: 'der die das ein eine sein seine dieser diese jener jene', es: 'el la los las un una unos unas su sus ese esa esos esas aquel aquella este esta mi tu', en: 'the a an his her their this that these those some my your our' };
const stemOfWord = (w: string) => w.length >= 7 ? w.slice(0, 6) : w.replace(/(?:es|s|a|o)$/, '');
const escRe = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasName = (t: string, n: string) => new RegExp(`(?<![\\p{L}])${escRe(n)}(?![\\p{L}])`, 'iu').test(t);
/** the people and places of THIS passage, read from the engine's nodes, and the ones that belong to other parts of the book (they do not interact with the people here and may not enter) */
export interface World { characters: string[]; places: string[]; foreign: string[] }
export function buildWorld(passage: string, nodes: { name: string; aliases?: string[]; kind: string; mentions: number; nameConsistency?: number }[]): World {
  const real = nodes.filter(n => (n.kind === 'character' || n.kind === 'place') && n.name.length >= 3 && (n.nameConsistency ?? 1) >= 0.6);
  const here = (n: (typeof real)[number]) => [n.name, ...(n.aliases ?? [])].some(a => a.length >= 3 && hasName(passage, a));
  const present = real.filter(here), absent = real.filter(n => !here(n) && n.mentions >= 2).sort((a, b) => b.mentions - a.mentions);
  return { characters: present.filter(n => n.kind === 'character').map(n => n.name).slice(0, 14), places: present.filter(n => n.kind === 'place').map(n => n.name).slice(0, 10), foreign: absent.map(n => n.name).slice(0, 40) };
}
export function worldBlock(w: World, passage: string, lang: string): string {
  const l = listLang(lang), roles = PERSONS[l].split(' ').filter(r => new RegExp(`(?<![\\p{L}])${escRe(r)}`, 'iu').test(passage)), nums = [...new Set(passage.match(/\d+(?:[.,]\d+)*/g) ?? [])].slice(0, 12);
  return ['=== CLOSED WORLD (ABSOLUTE RULE) ===', 'Only what is written in this passage exists. Allowed:',
    `- Characters: ${w.characters.length ? w.characters.join(', ') : 'those the passage already names or describes'}${roles.length ? ' · by role: ' + roles.join(', ') : ''}`, `- Places: ${w.places.length ? w.places.join(', ') : 'those the passage already mentions'}`, `- Figures and dates: ${nums.length ? nums.join(', ') : 'none'}`,
    'Forbidden, as a serious error: any other character (named or by role: witness, priest, guard, neighbour, officer, servant, diplomat, horse…), any other place, object, date or figure' + (w.foreign.length ? `, and these names, which belong to other parts of the book and do not interact with the people of this passage: ${w.foreign.slice(0, 20).join(', ')}` : '') + '.',
    `- Attribution: only the characters who speak in this passage may be given speech, confidences or conversation${(() => { const sp = speakers(passage, w.characters), silent = w.characters.filter(c => !sp.has(c)); return silent.length ? `. These do NOT speak here (document or opinion only; use sostener, consignar, indicar, según consta…; no «comentó a», no «a sus allegados», no invented company or setting): ${silent.join(', ')}` : ''; })()}.`,
    'If you must refer to someone not listed, use an anonymous reference the text already allows («uno de ellos», «alguien») or drop the reference.'].join('\n');
}

export interface Novelty { persons: string[]; entities: string[]; numbers: string[]; foreign: string[]; /** a character made to speak who does not speak in the passage, or a social setting the text does not give */ attribution: string[] }
/** what the rewrite brought in that the original does not hold: a new kind of person, new nouns after a determiner (objects, places, institutions), new figures */
export function novelty(original: string, out: string, lang: string, bookWords?: Set<string>, world?: World): Novelty {
  const l = listLang(lang), passage = new Set((original.toLowerCase().match(/\p{L}+/gu) ?? []).map(stemOfWord)), book = new Set<string>(); if (bookWords) for (const w of bookWords) book.add(stemOfWord(w));
  const known = (w: string, whole: boolean) => passage.has(stemOfWord(w)) || (whole && book.has(stemOfWord(w)));
  const persons = new Set<string>(), entities = new Set<string>();
  const pset = new Set(PERSONS[l].split(' ').map(stemOfWord));
  for (const w of out.toLowerCase().match(/\p{L}{4,}/gu) ?? []) if (pset.has(stemOfWord(w)) && !known(w, false)) persons.add(w);
  const det = new RegExp(`(?<![\\p{L}])(?:${DET[l].split(' ').join('|')})\\s+(\\p{L}+)(?:\\s+(\\p{L}+))?`, 'giu');
  for (const m of out.matchAll(det)) for (const g of [m[1], m[2]]) { if (!g || g.length < 5 || /^\p{Lu}/u.test(g)) continue; const w = g.toLowerCase(), info = lexInfo(w, lang); if (info.pos ? info.pos !== 'NOUN' : ADJ.test(g)) continue; if (!known(w, true) && !commonWord(w, lang) && !STYLE_WHITELIST.has(w) && !pset.has(stemOfWord(w))) entities.add(w); }
  const nums = (t: string) => new Set(t.match(/\d+(?:[.,]\d+)*/g) ?? []), nb = nums(original);
  return { persons: [...persons].slice(0, 6), entities: [...entities].slice(0, 12), numbers: [...nums(out)].filter(x => !nb.has(x)).slice(0, 6), foreign: (world?.foreign ?? []).filter(n => hasName(out, n) && !hasName(original, n)).slice(0, 6), attribution: [] };
}
/** endings of adjectives, participles and gerunds: after a determiner they are not new things */
const ADJ = /(?:ad[oa]s?|id[oa]s?|os[oa]s?|iv[oa]s?|ible|able|ic[oa]s?|ando|iendo|ante|ful|ous|ive|ing|ed|al|aba|aban|aron|ieron|ía|ían|aría|arían|ará|arán|ase|ara|iera|ar|er|ir)$/iu;
/** the work's own atmosphere words are not intruders */
const STYLE_WHITELIST = new Set('urdimbre trama vínculo vinculo giro hilo velo umbral eco rastro tejido sombra sombras eco ecos huella'.split(' '));
export const noveltyAllowance = (words: number) => Math.max(3, Math.ceil(words / 300));

// ── dialogue with the raya, enforced in code ─────────────────────────────────
const SPEECH_VERB = /(?:dij|pregunt|respond|contest|exclam|susurr|mascull|murmur|añadi|anadi|continu|grit|replic|orden[oó]|bram|musit|solt[oó]|lanz[oó]|advirti|sentenci|propuso|insist|suspir|rugi|ladr|balbuce|confes|asinti|admiti|afirm|aclar|interrump|disse|perguntou|respondeu|murmurou|gritou|sussurrou|acrescentou|exclamou|chiese|rispose|mormor|gridò|sussurr|aggiunse|esclamò|dit\b|demand|répond|chuchot|ajout|répliqu|souffl|sagte|fragte|antwortete|murmelte|schrie|flüsterte|fügte|rief)/iu;
/**
 * Turns dialogue written with quotation marks into the Spanish form with the raya, line by line: «—Texto —dijo X.». The model's answer goes through this before the audit, and again after any repair.
 * Only quoted spans that behave like speech are touched (start a paragraph, follow a colon or a full stop, or carry a speech verb), so a title or a quoted word stays as it is.
 */
export function normalizeDialogue(text: string): string {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let p = para.replace(/^[ \t]+(?=[—–])/, '').replace(/^([—–])[ \t]+/, '—');   // no space before or after the opening raya
    if (!p.trim() || !/[“"«]/.test(p)) { out.push(p); continue; }
    const lines: string[] = []; let buf = '', i = 0, m: RegExpExecArray | null, pending = false;
    const flush = () => { if (buf.trim()) lines.push(buf.trim()); buf = ''; };
    const re = /[“"«]([^”"»\n]{2,700})[”"»]/g;
    while ((m = re.exec(p))) {
      const before = p.slice(i, m.index), inner = m[1].trim(), words = inner.split(/\s+/).length, after = p.slice(m.index + m[0].length);
      const sentence = after.match(/^\s*,?\s*([^.!?…“"«”»]*[.!?…]*)/u)?.[1] ?? '', head = sentence.trim().split(/\s+/).slice(0, 4).join(' ');
      const tagged = !!sentence.trim() && (/^\p{Ll}/u.test(sentence.trim()) || SPEECH_VERB.test(head));
      const atStart = !(buf + before).trim(), afterMark = /[:]\s*$|[.!?…]\s*$/.test(before);
      if (!(words >= 2 && (atStart || afterMark || tagged) && (words >= 3 || atStart || /[.!?…,;]$/.test(inner)))) { buf += before + m[0]; i = m.index + m[0].length; continue; }
      const cont = pending && !before.trim() && lines.length > 0; pending = false;
      if (!cont) { buf += before; flush(); }
      let t = inner.replace(/[,;]$/, '').trimEnd();
      const put = (line: string) => { if (cont) lines[lines.length - 1] += (/^\p{Ll}/u.test(inner) ? ', ' : '. ') + line.replace(/^—/, ''); else lines.push(line); };
      if (tagged) {
        t = t.replace(/\.$/, ''); let tag = sentence.trim(); i = m.index + m[0].length + (after.length - after.replace(/^\s*,?\s*[^.!?…“"«”»]*[.!?…]*/u, '').length);
        if (/,$/.test(tag) && /^\s*[“"«]/.test(p.slice(i))) { tag = tag.replace(/,$/, ''); put('—' + t + ' —' + tag + '—'); pending = true; }   // the speech goes on after the remark: it is closed with a raya
        else put('—' + t + ' —' + tag + (/[.!?…]$/.test(tag) ? '' : '.'));
      } else { put('—' + t + (/[.!?…]$/.test(t) ? '' : '.')); i = m.index + m[0].length; }
      re.lastIndex = i;
    }
    buf += p.slice(i); flush();
    out.push(...lines);
  }
  return out.join('\n');
}

// ── layer 5: audit ────────────────────────────────────────────────────────────
export interface Audit { ok: boolean; score: number; before: DefectId[]; after: DefectId[]; resolved: DefectId[]; remaining: DefectId[]; introduced: DefectId[]; lengthRatio: number; lostNames: string[]; invented: string[]; numbersLost: string[]; speechLost: boolean; /** spoken turns the edit created beyond those the passage holds */ dialogueAdded: number; novel: Novelty; drift: string[]; voice: string[]; stability: number; /** a failure other than a repetition that sits too close: only these justify a full rewrite */ hardFail: boolean }
const SEV: Record<Severity, number> = { high: 3, medium: 2, low: 1 };
export function auditRewrite(original: string, out: string, lang: string, names: string[], mode: CorrMode, bookWords?: Set<string>, before?: Scan, world?: World): Audit {
  const b = before ?? scan(original, lang, names, mode), ctx = baselineCtx(b, original, lang), a = scan(out, lang, names, mode, ctx), bo = overDefects(b).map(d => d.id), ao = overDefects(a).map(d => d.id);
  const sumB = bo.includes('D02'), [lo, hi] = lengthRange(mode, sumB), fid = editFidelity(original, out, names, bookWords);
  const nums = (t: string) => new Set(t.match(/\d+(?:[.,]\d+)*/g) ?? []), nb = nums(original), na = nums(out), numbersLost = [...nb].filter(x => !na.has(x));
  const quotes = (t: string) => (t.match(/[“"«][^”"»]{2,}[”"»]|(?:^|\n)\s*[—–-][^\n]+/g) ?? []).length;
  const speechLost = quotes(out) < quotes(original) * 0.7, dialogueAdded = Math.max(0, rayaLines(out) + (out.match(/[“"«][^”"»\n]{12,}[”"»]/g) ?? []).length - speechTurns(original, lang));
  const nov = novelty(original, out, lang, bookWords, world); nov.attribution = attributionItems(original, out, names).flatMap(x => x.items);
  const dr = affectDrift(original, out, lang).drift, vd = voiceDrift(original, out, lang, bo.includes('D02'));
  const novBad = nov.attribution.length > 0 || nov.persons.length > 0 || nov.foreign.length > 0 || nov.numbers.length > 0 || nov.entities.length > noveltyAllowance(wc(original)) * 2;
  const remaining = bo.filter(d => ao.includes(d)), introduced = ao.filter(d => !bo.includes(d)), resolved = bo.filter(d => !ao.includes(d));
  const sev = (ids: DefectId[]) => ids.reduce((s, d) => s + SEV[CATALOGUE[d].severity], 0);
  const lenBad = fid.ratio < lo || fid.ratio > hi;
  const score = sev(remaining) * 2 + sev(introduced) * 3 + fid.lostNames.length * 6 + fid.invented.length + numbersLost.length * 3 + (speechLost ? 4 : 0) + (lenBad ? 3 + Math.abs(fid.ratio - (fid.ratio < lo ? lo : hi)) * 10 : 0) + fid.overusedNames.length * 2 + dr.length * 3 + vd.length * 2 + dialogueAdded * 3 + nov.persons.length * 8 + nov.attribution.length * 6 + nov.foreign.length * 8 + nov.numbers.length * 4 + Math.max(0, nov.entities.length - noveltyAllowance(wc(original))) * 1.5;
  const nonRep = (ids: DefectId[]) => ids.filter(d => d !== 'D11'), hardFail = novBad || dialogueAdded >= 2 || dr.length >= 2 || vd.length >= 3 || !!fid.lostNames.length || fid.invented.length >= 3 || !!numbersLost.length || speechLost || lenBad || nonRep(introduced).length > 0 || nonRep(remaining).filter(d => d !== 'D02' && d !== 'D07').some(d => CATALOGUE[d].severity === 'high');   // a summary that stays a summary is a target not reached, not a regression
  const ok = !hardFail && !introduced.length && !remaining.includes('D11');
  return { ok, score: Math.round(score * 10) / 10, before: bo, after: ao, resolved, remaining, introduced, lengthRatio: Math.round(fid.ratio * 100) / 100, lostNames: fid.lostNames, invented: fid.invented, numbersLost, speechLost, dialogueAdded, novel: nov, drift: dr, voice: vd, stability: a.stability, hardFail };
}

export function findDefectiveSentences(text: string, sc: Scan, ids?: DefectId[], max = 40): number[] {
  const want = new Set(ids ?? overDefects(sc).map(d => d.id)), out: number[] = [];
  const weight = (k: number) => Math.max(0, ...sc.tensions.filter(t => t.k === k).map(t => t.severity === 'critical' ? 3 : t.severity === 'high' ? 2 : 1));
  for (const [k, s] of sc.hits) if ([...s].some(d => want.has(d))) out.push(k);
  return out.sort((a, b) => weight(b) - weight(a) || a - b).slice(0, max).sort((a, b) => a - b);   // the worst tensions go first; the rest is for the next round
}

/** rewrite the given sentences only; `accept` decides, sentence by sentence, whether the new version replaces the old */
export async function repairSentences(text: string, lang: string, idx: number[], note: (k: number) => string, rules: string, accept: (sentence: string, k: number) => boolean, ask: (prompt: string) => Promise<string>, allowEmpty = false, around = false, sheet = ''): Promise<{ text: string; rewritten: number }> {
  if (!idx.length) return { text, rewritten: 0 };
  const { parts, at } = sentencesOf(text);
  const prompt = `${neutralSystem(lang)}\n\n${sheet ? sheet + '\n\n' : ''}The numbered sentences below come from ONE passage. Each carries the problem named. Rewrite EACH so the problem is gone, keeping the same facts, names, numbers and order of events, the same person and tense, and about the same length (you may split a sentence in two, or turn a reported statement into direct speech when that is the problem). Add no person (named or not), object, place, event, date or claim that the sentence does not contain (closed world).\n\nRULES FOR THIS REPAIR:\n${rules}\n\nSENTENCES:\n${idx.map((k, n) => `${n + 1}. [${note(k)}] ${parts[at[k]].trim().replace(/\s+/g, ' ')}${around ? `\n   (read-only context — before: «${(parts[at[k - 1]] ?? '').trim().replace(/\s+/g, ' ').slice(-160)}» after: «${(parts[at[k + 1]] ?? '').trim().replace(/\s+/g, ' ').slice(0, 160)}»; do not rewrite or repeat the context)` : ''}`).join('\n')}\n\nReturn ONLY a JSON array of strings, one rewritten sentence per input, same order, same language. Do not put raw double-quote characters inside the strings; use typographic quotes (or the raya for dialogue).`;
  let arr: string[] | null = null; try { arr = parseJSON<string[]>(await ask(prompt)); } catch { /* keep as is */ }
  if (!Array.isArray(arr) || arr.length !== idx.length) return { text, rewritten: 0 };
  let rewritten = 0;
  idx.forEach((k, n) => { const t = typeof arr![n] === 'string' ? arr![n].trim() : ''; if (!(allowEmpty && t === '') && (t.length < parts[at[k]].trim().length * 0.5 || !accept(t, k))) return; parts[at[k]] = t; rewritten++; });
  return { text: parts.join('').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').replace(/^[ \t]+$/gm, ''), rewritten };
}

/** rewrite only the flagged sentences; a rewritten sentence must not carry what was asked to go */
export async function surgicalRewrite(text: string, lang: string, names: string[], mode: CorrMode, ask: (prompt: string) => Promise<string>, ids?: DefectId[], ctx: ScanCtx = {}, sheet = ''): Promise<{ text: string; rewritten: number }> {
  const sc = scan(text, lang, names, mode, ctx), idx = findDefectiveSentences(text, sc, ids, ids?.length === 1 && ids[0] === 'D11' ? 14 : 40), want = new Set(ids ?? overDefects(sc).map(d => d.id));
  const why = (k: number) => [...(sc.hits.get(k) ?? [])].filter(d => want.has(d)).map(d => d === 'D11' ? `D11 vary ${(sc.repeats.get(k) ?? []).join(', ')}` : `${d} ${CATALOGUE[d].name}`).join('; ');
  const rules = [...new Set(idx.flatMap(k => [...(sc.hits.get(k) ?? [])].filter(d => want.has(d))))].map(d => `- ${d}: ${CATALOGUE[d].fix}`).join('\n');
  return repairSentences(text, lang, idx, why, rules, (t, k) => { const one = scan(t, lang, names, mode); return ![...one.hits.values()].some(s => [...s].some(d => want.has(d) && sc.hits.get(k)?.has(d))); }, ask, false, false, sheet);
}

/** the characters who speak in the passage (a name in a sentence with a speech verb): only they may be given conversational acts */
const speaksRe = (n: string) => new RegExp(`(?<![\\p{L}])${escRe(n)}(?![\\p{L}])\\s+(?:\\p{L}+\\s+){0,2}(?:${SPEECH_VERB.source})|(?:${SPEECH_VERB.source})\\p{L}*\\s+(?:\\p{L}+\\s+){0,2}${escRe(n)}(?![\\p{L}])`, 'iu');
export function speakers(passage: string, names: string[]): Set<string> {
  const { parts, at } = sentencesOf(passage), out = new Set<string>();
  for (const pi of at) { const sent = parts[pi]; for (const n of names) if (speaksRe(n).test(sent)) out.add(n); }
  return out;
}
const SOCIAL_SETTING = /\b(?:a sus (?:allegados|íntimos|confidentes)|en la intimidad de|en confianza|a sus más cercanos|ante sus allegados)\b/iu;
/** alucinación de interacción: a document or an opinion turned into a conversation. Names that do not speak in the original may not speak in the edit; social settings the text never gives are vetoed */
export function attributionItems(original: string, text: string, names: string[]): { k: number; items: string[] }[] {
  const said = speakers(original, names), { parts, at } = sentencesOf(text), out: { k: number; items: string[] }[] = [];
  at.forEach((pi, k) => {
    const sent = parts[pi], items: string[] = [];
    for (const n of names) if (speaksRe(n).test(sent) && !said.has(n) && !new RegExp(`(?<![\\p{L}])(?:según|segun)\\s+${escRe(n)}`, 'iu').test(sent)) items.push(`«${n}» is made to speak or confide, but does not speak in the passage (documentary verbs only: sostener, consignar, indicar, según consta…)`);
    const m = sent.match(SOCIAL_SETTING); if (m && !SOCIAL_SETTING.test(original)) items.push(`social setting «${m[0]}» that the text does not give`);
    if (items.length) out.push({ k, items });
  });
  return out;
}

/** the sentences of `text` that bring in what the original does not hold: a new kind of person, a name from another part of the book, a figure or date */
export function worldSentences(original: string, text: string, lang: string, bookWords?: Set<string>, world?: World, names: string[] = []): { k: number; items: string[] }[] {
  const { parts, at } = sentencesOf(text), by = new Map<number, string[]>();
  at.forEach((pi, k) => { const nv = novelty(original, parts[pi], lang, bookWords, world), items = [...nv.persons, ...nv.foreign, ...nv.numbers]; if (items.length) by.set(k, items); });
  if (names.length) for (const a of attributionItems(original, text, names)) by.set(a.k, [...(by.get(a.k) ?? []), ...a.items]);
  return [...by].map(([k, items]) => ({ k, items })).sort((x, y) => x.k - y.k);
}

/**
 * Layers 4–5 around one passage, with a policy by kind of defect:
 *   closed world (a person, a foreign name, a figure that is not in the passage): targeted removal, two rounds; a sentence that is a pure addition is deleted; if anything is left the passage FAILS (never accepted);
 *   the other defects and the repetitions that sit too close: sentence surgery, up to three rounds (the cascade that settles the lexical equilibrium); a stricter full rewrite only if something else than repetition fails.
 */
export async function refinePassage(args: {
  original: string; first: string; lang: string; names: string[]; mode: CorrMode; bookWords?: Set<string>; world?: World; sheet?: string; /** the first draft came from sentence surgery only: what was not touched cannot have got worse */ surgeryOnly?: boolean;
  rewrite: (extra: string) => Promise<string>; ask: (prompt: string) => Promise<string>;
}): Promise<{ text: string; audit: Audit; surgical: number; rounds: number; strict: boolean; failedWorld: boolean; deleted: number; /** worse than the original on some weight, or broken: such a passage is not accepted */ worse: boolean; regressed: DefectId[] }> {
  const { original, lang, names, mode, bookWords, world } = args, before = scan(original, lang, names, mode);
  let cur = args.first, surgical = 0, rounds = 0, strict = false, deleted = 0;
  const chars = names.filter(n => /^\p{Lu}/u.test(n)), ctx = baselineCtx(before, original, lang);
  const clean = (t: string) => { const nv = novelty(original, t, lang, bookWords, world); return !(nv.persons.length || nv.foreign.length || nv.numbers.length) && attributionItems(original, t, chars).length === 0; };
  // 1. closed world first
  for (let r = 0; r < 2; r++) {
    const fl = worldSentences(original, cur, lang, bookWords, world, chars); if (!fl.length) break;
    const items = new Map(fl.map(f => [f.k, f.items] as const)), res = await repairSentences(cur, lang, fl.map(f => f.k), k => 'REMOVE: ' + (items.get(k) ?? []).join(', '), '- Delete every mention of the listed items, or replace it by an anonymous reference already allowed by the text («uno de ellos»). Invent nothing in its place.', t => clean(t), args.ask, false, false, args.sheet ?? '');
    if (!res.rewritten) break; cur = res.text; surgical += res.rewritten;
  }
  let left = worldSentences(original, cur, lang, bookWords, world, chars);
  if (left.length) {   // a sentence that is a pure addition (it names none of the passage's people and none of its figures) is removed; the others cannot be repaired
    const { parts, at } = sentencesOf(cur), nameSet = names.filter(n => n.length > 2);
    const owords = new Set((original.toLowerCase().match(/\p{L}{4,}/gu) ?? []));
    for (const f of left) { const sent = parts[at[f.k]], w = sent.toLowerCase().match(/\p{L}{4,}/gu) ?? [], ov = w.length ? w.filter(x => owords.has(x)).length / w.length : 1; if ((!nameSet.some(n => hasName(sent, n)) && !(sent.match(/\d+/g) ?? []).some(x => original.includes(x))) || ov < 0.4) { parts[at[f.k]] = ''; deleted++; } }   // a sentence that is a pure addition, or mostly one, is removed
    if (deleted) { cur = parts.join('').replace(/[ \t]{2,}/g, ' ').replace(/ +\n/g, '\n'); left = worldSentences(original, cur, lang, bookWords, world, chars); }
  }
  // 1b. dialogue lock: the spoken turns the passage does not hold are removed (the ones that share least with the original are the invented ones)
  { const owords = new Set((original.toLowerCase().match(/\p{L}{4,}/gu) ?? []));
    const overlap = (t: string) => { const w = t.toLowerCase().match(/\p{L}{4,}/gu) ?? []; return w.length ? w.filter(x => owords.has(x)).length / w.length : 1; };
    for (let r = 0; r < 2; r++) {
      const excess = rayaLines(cur) - speechTurns(original, lang); if (excess <= 0) break;
      const { parts, at } = sentencesOf(cur), lines = at.map((pi, k) => ({ k, t: parts[pi].trim() })).filter(x => /^[—–]/.test(x.t)).map(x => ({ ...x, o: overlap(x.t) })).sort((a, b) => a.o - b.o).slice(0, excess);
      const res = await repairSentences(cur, lang, lines.map(x => x.k).sort((a, b) => a - b), () => 'INVENTED SPEECH', '- This line of dialogue is not in the original passage. If the original does not contain what it says, return an EMPTY string (delete it). If the original does contain it, rewrite it as plain narration that only restates what the original says. Never keep a new line of speech.', (t) => !/^[—–]/.test(t) && overlap(t) >= 0.5, args.ask, true, false, args.sheet ?? '');
      if (!res.rewritten) break; cur = res.text; surgical += res.rewritten;
    } }
  // 2. the other defects and the lexical equilibrium: the cascade
  let audit = auditRewrite(original, cur, lang, names, mode, bookWords, before, world);
  let stalled = 0;
  while (!audit.ok && rounds < (args.surgeryOnly ? 1 : 2) && stalled < 1 && (audit.remaining.length || audit.introduced.length)) {
    const ids = [...new Set([...audit.remaining, ...audit.introduced])], r = await surgicalRewrite(cur, lang, names, mode, args.ask, ids, ctx, args.sheet ?? '');
    rounds++; if (!r.rewritten) break;
    if (worldSentences(original, r.text, lang, bookWords, world, chars).length > left.length) continue;   // a repair may never bring the world back in
    const next = auditRewrite(original, r.text, lang, names, mode, bookWords, before, world);
    surgical += r.rewritten; if (next.score < audit.score) { cur = r.text; audit = next; } else stalled++;   // two rounds at most, and none when the last one did not improve
  }
  // 3. a stricter full rewrite only when something that surgery cannot mend still fails
  if (audit.hardFail && (left.length || audit.lostNames.length || audit.invented.length >= 3 || audit.numbersLost.length || audit.speechLost || audit.dialogueAdded >= 2 || audit.drift.length >= 2 || audit.remaining.some(d => d !== 'D11' && d !== 'D02' && d !== 'D07') || audit.introduced.some(d => d !== 'D11') || audit.lengthRatio < lengthRange(mode, before.defects.some(d => d.over && d.id === 'D02'))[0] || audit.lengthRatio > lengthRange(mode, before.defects.some(d => d.over && d.id === 'D02'))[1])) {
    const sum = before.defects.some(d => d.over && d.id === 'D02');
    const why = [
      audit.remaining.length && `these defects remain: ${audit.remaining.map(d => `${d} ${CATALOGUE[d].name}`).join(', ')}`, audit.introduced.length && `your rewrite introduced: ${audit.introduced.map(d => `${d} ${CATALOGUE[d].name}`).join(', ')}`,
      audit.lostNames.length && `names lost or changed: ${audit.lostNames.join(', ')}`, audit.invented.length >= 3 && `invented proper names: ${audit.invented.join(', ')}`, audit.numbersLost.length && `numbers lost: ${audit.numbersLost.join(', ')}`,
      audit.speechLost && 'direct speech was removed', audit.dialogueAdded >= 2 && `you created ${audit.dialogueAdded} spoken turns more than the passage holds — a line that opens with the raya is dialogue and none may be added; only change how the existing speech is expressed`, audit.drift.length && `you shifted the emotional register of the passage: ${audit.drift.join('; ')} — restore it`, audit.voice.length >= 3 && `you broke the voice of the passage: ${audit.voice.join('; ')} — restore it`, (audit.novel.persons.length || audit.novel.foreign.length || audit.novel.numbers.length || audit.novel.attribution.length) && `you brought in things that are not in the passage — REMOVE them (closed world): ${[...audit.novel.persons.map(x => 'person «' + x + '»'), ...audit.novel.foreign, ...audit.novel.numbers, ...audit.novel.attribution].join('; ')}`,
      (audit.lengthRatio < lengthRange(mode, sum)[0] || audit.lengthRatio > lengthRange(mode, sum)[1]) && `length ratio ${audit.lengthRatio} is outside the range`,
    ].filter(Boolean).join('; ');
    const again = (await args.rewrite(`\n\nSTRICTER SECOND ATTEMPT — the previous answer failed the audit: ${why}. Rewrite the passage again from the ORIGINAL, fixing exactly those points and nothing else.`).catch(() => '')).trim();
    if (again.length >= original.length * 0.6) { const a2 = auditRewrite(original, again, lang, names, mode, bookWords, before, world); strict = true; if (a2.score < audit.score) { cur = again; audit = a2; } }
    // the strict answer may still carry a stray addition: the same targeted removal, once more
    const fl = worldSentences(original, cur, lang, bookWords, world, chars);
    if (strict && fl.length) { const items = new Map(fl.map(f => [f.k, f.items] as const)), res = await repairSentences(cur, lang, fl.map(f => f.k), k => 'REMOVE: ' + (items.get(k) ?? []).join(', '), '- Delete every mention of the listed items, or replace it by an anonymous reference already allowed by the text. Invent nothing in its place.', t => clean(t), args.ask); if (res.rewritten) { cur = res.text; surgical += res.rewritten; audit = auditRewrite(original, cur, lang, names, mode, bookWords, before, world); } }
  }
  const failedWorld = worldSentences(original, cur, lang, bookWords, world, chars).length > 0;
  const regressed = audit.after.filter(d => !['D02', 'D07'].includes(d)), worse = audit.hardFail || failedWorld || regressed.length > 0;
  return { text: cur, audit, surgical, rounds, strict, failedWorld, deleted, worse, regressed };
}

// ── metrics ───────────────────────────────────────────────────────────────────
export interface UniversalMetrics { emotionalEvaluationPer1000: number; keyNamePer1000: number; fillerConnectorPer1000: number; familyDensityMax: { family: string; per1000: number }; sentenceLengthStd: number; showTellRatio: number; antecedentClarity: number }
export function universalMetrics(text: string, lang: string, names: string[]): UniversalMetrics {
  const words = Math.max(1, wc(text)), per = (n: number) => Math.round(n / words * 10000) / 10, st = analyzeStructure(text, lang, names), sc = scan(text, lang, names, 'neutral');
  const cnt = (n: FamilyName) => (text.match(reAll(familyRe(n, lang))) ?? []).length;
  const fam = (['evaluacion_emocional', 'abstracciones_altas', 'muletillas_sintacticas', 'intensificadores_vacios'] as FamilyName[]).map(n => ({ family: n, per1000: per(cnt(n)) })).sort((a, b) => b.per1000 - a.per1000)[0];
  const d8 = sc.defects.find(d => d.id === 'D08')!, nonSummary = 1 - tellingScore(text, lang).score;
  return { emotionalEvaluationPer1000: per(cnt('evaluacion_emocional')), keyNamePer1000: st.topNames[0]?.per1000 ?? 0, fillerConnectorPer1000: per(cnt('conexion_temporal_relleno')), familyDensityMax: fam, sentenceLengthStd: st.sentenceStd, showTellRatio: Math.round(nonSummary * 100) / 100, antecedentClarity: Math.round((1 - Math.min(1, [...sc.hits.values()].filter(s => s.has('D08')).length / Math.max(1, st.paragraphs))) * 100) / 100 };
}
