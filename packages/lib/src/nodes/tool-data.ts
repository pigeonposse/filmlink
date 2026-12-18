/**
 * tool-data.ts — what the node engine MEASURES for the tools that used to ask a model to read, count or guess.
 *
 *  · `shootEstimate`  — a production plan is costed from pages, scenes, locations, company moves and night work. Code counts them and estimates the shooting days in three
 *                       scenarios; the model decides budgets and schedules from those numbers instead of reading the script to guess them.
 *  · `engineStyle`    — the author's voice as far as it can be measured (rhythm, paragraphs, dialogue convention, punctuation, person, tense, register); the model keeps only what needs a reader's
 *                       judgement (genre, what to strengthen).
 *  · `chunkIntensity` — the tension the engine measured over each passage of the manuscript, so a correction raises the prose where the story needs it instead of guessing from the position.
 *  · `tensionTargets` — the tension each episode of a series or a podcast should reach: the curve of a story that rises, breathes and peaks near the end.
 */
import { analyzeScreenplay } from './screenplay';
import { cachedNodes } from './engine-cache';
import { measureProse } from '@/lib/lenses/prose-metrics';
import { targetAt } from './restructure';

const es = (lang: string) => lang.toLowerCase().startsWith('es');

/** the shooting estimate of a script, in plain sentences (empty when the text is not a script) */
export function shootEstimate(text: string, lang = 'es'): string {
  try {
    const s = analyzeScreenplay(text, {}); if (!s.isScreenplay || !s.scenes.length) return '';
    const pages = Math.max(1, s.stats.pages), moves = Math.max(0, s.places.length - 1), night = (s.timeOfDay.night ?? 0) / Math.max(1, s.scenes.length);
    const days = (ppd: number) => Math.max(1, Math.round((pages / ppd + moves * 0.4) * (1 + night * 0.2)));
    const big = s.scenes.filter(x => x.cast.length >= 5).length, vo = s.characters.filter(c => Object.keys(c.extensions).length).length;
    const E = es(lang);
    return E
      ? `ESTIMACIÓN DE RODAJE (calculada por código): ${pages} páginas, ${s.scenes.length} escenas, ${s.places.length} localizaciones (${moves} cambios de decorado), ${Math.round(night * 100)}% de escenas de noche, ${big} escenas con cinco o más personajes hablando, ${vo} personajes con voz en off o fuera de campo. Jornadas de rodaje: ${days(5)} en un plan austero (5 páginas por día), ${days(3)} en un plan realista (3 páginas por día) y ${days(2)} en un plan holgado (2 páginas por día).`
      : `SHOOTING ESTIMATE (computed by code): ${pages} pages, ${s.scenes.length} scenes, ${s.places.length} locations (${moves} company moves), ${Math.round(night * 100)}% night scenes, ${big} scenes with five or more speaking characters, ${vo} characters with voice-over or off-screen speech. Shooting days: ${days(5)} on a lean plan (5 pages a day), ${days(3)} on a realistic plan (3 pages a day) and ${days(2)} on a generous plan (2 pages a day).`;
  } catch { return ''; }
}

/** the author's voice as measured: ready to be used as the `style` of the editorial brief */
export function engineStyle(text: string, language: string) {
  const m = measureProse(text, language.startsWith('es') ? 'es' : 'en'), lang = language.startsWith('es');
  const dashes = (text.match(/—|–/g) ?? []).length, ellipsis = (text.match(/…|\.\.\./g) ?? []).length, semis = (text.match(/;/g) ?? []).length, quotes = (text.match(/[“”"«»]/g) ?? []).length;
  const per1000 = (n: number) => Math.round(n / Math.max(1, m.words) * 1000 * 10) / 10;
  const first = (text.match(/\b(yo|me|mi|mis|conmigo|I|my|me)\b/gi) ?? []).length, third = (text.match(/\b(él|ella|ellos|ellas|le|les|he|she|they|him|her)\b/gi) ?? []).length;
  const past = (text.match(/\b\w+(aba|ía|ió|ó|aron|ieron|ed)\b/gi) ?? []).length, present = (text.match(/\b\w+(a|e|an|en|es|s)\b/gi) ?? []).length;
  const dialogueMark = dashes > quotes / 2 && dashes > 20 ? (lang ? 'diálogos con raya (—)' : 'dialogue with dashes (—)') : quotes > 20 ? (lang ? 'diálogos entre comillas' : 'dialogue in quotation marks') : (lang ? 'sin convención de diálogo clara' : 'no clear dialogue convention');
  return {
    language,
    register: m.avgSentenceWords > 22 ? (lang ? 'literario, de frase larga' : 'literary, long-sentenced') : m.avgSentenceWords < 12 ? (lang ? 'directo y coloquial, frase corta' : 'direct and colloquial, short-sentenced') : (lang ? 'narrativo, de frase media' : 'narrative, medium-length sentences'),
    sentence_rhythm: lang ? `frases de ${m.avgSentenceWords} palabras de media; ${m.longSentencePct}% largas (más de 30 palabras) y ${m.shortSentencePct}% cortas (6 o menos)` : `sentences of ${m.avgSentenceWords} words on average; ${m.longSentencePct}% long (over 30 words) and ${m.shortSentencePct}% short (6 or fewer)`,
    punctuation_style: lang ? `${per1000(dashes)} rayas, ${per1000(ellipsis)} puntos suspensivos y ${per1000(semis)} puntos y coma por cada mil palabras` : `${per1000(dashes)} dashes, ${per1000(ellipsis)} ellipses and ${per1000(semis)} semicolons per thousand words`,
    pov_and_tense: lang ? `${first > third * 1.2 ? 'primera persona' : 'tercera persona'}, ${past > present * 0.45 ? 'pasado' : 'presente'} predominante` : `${first > third * 1.2 ? 'first person' : 'third person'}, mostly ${past > present * 0.45 ? 'past' : 'present'} tense`,
    // what is deliberate cannot be measured: the repeated words go to `repeated` (a thing to vary, not to preserve), never to the author's idiosyncrasies
    idiosyncrasies: [] as string[],
    repeated: (() => { let names = new Set<string>(); try { names = new Set(cachedNodes(text).nodes.flatMap(n => [n.name, ...n.aliases]).map(x => x.toLowerCase())); } catch { /* the filter is optional */ } return m.overusedWords.filter(w => !names.has(w.word.toLowerCase())).slice(0, 5).map(w => `«${w.word}» (${w.count})`); })(),
    dialogue_style: `${dialogueMark}; ${m.dialoguePct}% ${lang ? 'de los párrafos son diálogo' : 'of the paragraphs are dialogue'}`,
    paragraph_structure: lang ? `párrafos de ${m.avgParagraphWords} palabras de media` : `paragraphs of ${m.avgParagraphWords} words on average`,
  };
}

/** the tension (0–100) the engine measured over each of `n` equal slices of the manuscript */
export function chunkIntensity(text: string, n: number): number[] {
  try {
    const r = cachedNodes(text), c = r.tension.curve; if (!c.length || n < 1) return [];
    return Array.from({ length: n }, (_, i) => { const a = Math.floor(i * c.length / n), b = Math.max(a + 1, Math.floor((i + 1) * c.length / n)); const sl = c.slice(a, b); return Math.round(sl.reduce((t, x) => t + x.tension, 0) / sl.length); });
  } catch { return []; }
}

/** the tension each of `n` episodes should reach (the curve of a story that rises, breathes and peaks near the end) */
export const tensionTargets = (n: number): number[] => Array.from({ length: Math.max(1, n) }, (_, i) => Math.round(targetAt(n > 1 ? i / (n - 1) : 0)));
export const tensionTargetsLine = (n: number, lang = 'es') => `${es(lang) ? 'TENSIÓN OBJETIVO POR EPISODIO (0–100, curva de una historia que crece, respira y culmina cerca del final)' : 'TARGET TENSION PER EPISODE (0–100, the curve of a story that rises, breathes and peaks near the end)'}: ${tensionTargets(n).map((t, i) => `${i + 1}: ${t}`).join(' · ')}.`;

/**
 * The structure of a work as an adaptation needs it — characters, the four acts by weight, the beats worth keeping, the number of scenes or chapters — measured by the engine.
 * The model keeps only what a reader's judgement writes (title, genre, synopsis, tone, world).
 */
export interface AdaptationFrame {
  protagonist: string; total_scenes: number; total_chapters: number;
  key_characters: { name: string; role: string; description: string }[];
  act_breakdown: { act: string; summary: string; key_beats: string[] }[];
}
export function adaptationFrame(text: string, isNovelToScript: boolean, lang = 'es'): AdaptationFrame | null {
  try {
    const E = es(lang), ACT = ['Act I', 'Act II-A', 'Act II-B', 'Act III'];
    const sp = isNovelToScript ? undefined : analyzeScreenplay(text, {}), r = sp?.engine ?? cachedNodes(text);
    const chars = r.dossiers.filter(d => d.kind === 'character').slice(0, 8);
    const key_characters = chars.map((d, i) => ({ name: d.name, role: i === 0 ? 'protagonist' : d.rank === 'primary' ? 'supporting (main)' : 'supporting',
      description: E ? `Presente en ${d.presence.chapters.length} de ${r.chapters.length} tramos${d.relations[0] ? `; su vínculo más fuerte es con ${d.relations[0].with}` : ''}${d.home ? `; vive sobre todo en ${d.home}` : ''}${d.arc ? `; ${d.arc.identity < 0.35 ? 'cambia mucho a lo largo de la obra' : d.arc.identity > 0.7 ? 'apenas cambia' : 'cambia de forma moderada'}` : ''}.`
        : `Present in ${d.presence.chapters.length} of ${r.chapters.length} stretches${d.relations[0] ? `; strongest bond is with ${d.relations[0].with}` : ''}${d.home ? `; lives mostly in ${d.home}` : ''}${d.arc ? `; ${d.arc.identity < 0.35 ? 'changes a lot through the work' : d.arc.identity > 0.7 ? 'barely changes' : 'changes moderately'}` : ''}.` }));
    const body = r.chapters.filter(c => c.kind !== 'part'), L = Math.max(1, r.layers), peaks = r.tension.peaks;
    const act_breakdown = ACT.map((act, k) => {
      const from = Math.floor(k * L / 4) + 1, to = Math.floor((k + 1) * L / 4), chs = body.filter(c => c.pages[0] <= to && c.pages[1] >= from);
      const curve = r.tension.curve.filter(c => c.page >= from && c.page <= to), avgT = curve.length ? Math.round(curve.reduce((t, x) => t + x.tension, 0) / curve.length) : 0;
      const evs = chs.flatMap(c => c.events.map(e => ({ c, e }))).filter(x => x.e.pages[0] >= from && x.e.pages[0] <= to).sort((a, b) => b.e.charge - a.e.charge).slice(0, 4).sort((a, b) => a.e.pages[0] - b.e.pages[0]);
      const peak = peaks.find(p => p >= from && p <= to);
      const beats = evs.map(x => E ? `Pág. ${x.e.pages[0]}${x.e.place ? ` en ${x.e.place}` : ''}${x.e.actors.length ? `, con ${x.e.actors.slice(0, 3).join(', ')}` : ''}` : `Page ${x.e.pages[0]}${x.e.place ? ` at ${x.e.place}` : ''}${x.e.actors.length ? `, with ${x.e.actors.slice(0, 3).join(', ')}` : ''}`);
      if (peak) beats.push(E ? `Pico de tensión en la página ${peak}` : `Tension peak on page ${peak}`);
      const cast = [...new Set(chs.flatMap(c => c.nodes.filter(n => chars.some(d => d.name === n))))].slice(0, 4);
      return { act, summary: E ? `Páginas ${from}–${to}${chs.length ? ` (tramos ${chs[0].index}–${chs[chs.length - 1].index})` : ''}; ${avgT > 0 ? `tensión media ${avgT}/100; ` : ''}protagonizan ${cast.join(', ') || 'sin personajes destacados'}.` : `Pages ${from}–${to}${chs.length ? ` (stretches ${chs[0].index}–${chs[chs.length - 1].index})` : ''}; ${avgT > 0 ? `average tension ${avgT}/100; ` : ''}featuring ${cast.join(', ') || 'no standout characters'}.`, key_beats: beats };
    });
    const events = r.chapters.reduce((n, c) => n + c.events.length, 0);
    return { protagonist: chars[0]?.name ?? '', total_scenes: isNovelToScript ? Math.max(40, Math.min(80, events)) : 0, total_chapters: isNovelToScript ? 0 : Math.max(20, Math.min(35, Math.round((sp?.stats.scenes ?? events) / 2))), key_characters, act_breakdown };
  } catch { return null; }
}

/** the markers a PDF extraction leaves inside the text («-- 11 of 132 --», a page number alone on a line) cut out of the middle of sentences, so a correction never sees them */
export function stripPageMarkers(text: string): string {
  return text.replace(/[ \t]*-- \d+ of \d+ --[ \t]*/g, ' ').replace(/^[ \t]*\d{1,4}[ \t]*$/gm, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n');
}

/**
 * A book split where the story begins. What stands before it — title page, dedication, epigraph, credits, index — is set aside as it was written and only the body is edited.
 * The INDEX is read, not thrown away: its entries («brujas — 11», «· primera parte ·») are the titles of the chapters and the parts, which is how the chapters are found again in the body.
 * Without an index the body starts at the first block of running prose.
 */
export interface BookParts { hadFront: boolean; body: string; front: { dedication?: string; epigraph?: string; credits?: string; other: string[] }; chapterTitles: string[]; partTitles: string[] }
const isIndexLine = (l: string) => /^(.{2,70}?)\s*(?:[—–-]|\.{2,}|·{2,}|\s)\s*\d{1,4}\s*$/.test(l.trim()) && !/^\d+$/.test(l.trim());
export function splitBook(text: string): BookParts {
  const none: BookParts = { hadFront: false, body: text, front: { other: [] }, chapterTitles: [], partTitles: [] };
  const blocks: { t: string; at: number }[] = []; let pos = 0;
  for (const raw of text.split(/(\n\s*\n)/)) { if (/^\n\s*\n$/.test(raw)) { pos += raw.length; continue; } const t = raw.trim(); if (t) blocks.push({ t, at: pos + (raw.length - raw.trimStart().length) }); pos += raw.length; }
  const words = (b: string) => b.split(/\s+/).filter(Boolean).length, CREDITS = /(derechos|reservados|isbn|©|copyright|dep[oó]sito legal|reproducci[oó]n|papel utilizado|impreso|printed|primera edici[oó]n)/i;
  const idxAt = blocks.findIndex(b => /^(índice|indice|contents|sumario|table of contents)\b/i.test(b.t));
  let bodyAt = -1; const chapterTitles: string[] = [], partTitles: string[] = [];
  if (idxAt >= 0) {
    const lines = blocks[idxAt].t.split('\n').slice(1).map(l => l.trim()).filter(Boolean);
    for (const l of lines) { if (/^[·•*]\s*.+\s*[·•*]$/.test(l) || /^(parte|part|libro|book)\b/i.test(l) && !isIndexLine(l)) partTitles.push(l.replace(/^[·•*]\s*|\s*[·•*]$/g, '').trim()); else if (isIndexLine(l)) chapterTitles.push(l.replace(/\s*(?:[—–-]|\.{2,}|·{2,}|\s)\s*\d{1,4}\s*$/, '').trim()); }
    // the index may continue in the blocks that follow it (a list split by blank lines)
    let k = idxAt + 1; while (k < blocks.length && blocks[k].t.split('\n').some(isIndexLine) && blocks[k].t.split('\n').every(l => isIndexLine(l) || /^[·•*].+[·•*]$/.test(l.trim()))) { for (const l of blocks[k].t.split('\n')) if (isIndexLine(l)) chapterTitles.push(l.replace(/\s*(?:[—–-]|\.{2,}|·{2,}|\s)\s*\d{1,4}\s*$/, '').trim()); k++; }
    bodyAt = k;
  } else {
    const k = blocks.findIndex(b => words(b.t) >= 45 && !CREDITS.test(b.t) && !/[«“"][^»”"]{20,}[»”"]/.test(b.t)); if (k > 0) { bodyAt = k; while (bodyAt > 0 && words(blocks[bodyAt - 1].t) <= 8 && bodyAt - 1 > 0) bodyAt--; }
  }
  if (bodyAt <= 0 || bodyAt >= blocks.length || chapterTitles.length + partTitles.length === 0 && bodyAt < 2) return none;
  const front: BookParts['front'] = { other: [] };
  for (const bl of blocks.slice(0, bodyAt)) {
    const b = bl.t, lines = b.split('\n').map(l => l.trim()).filter(Boolean), last = lines[lines.length - 1] ?? '';
    if (/^(índice|indice|contents|sumario|table of contents)\b/i.test(b)) continue;
    if (CREDITS.test(b)) { front.credits = [front.credits, b].filter(Boolean).join('\n'); continue; }
    if (/[«“"][^»”"]{20,}[»”"]/.test(b) || (lines.length >= 2 && last === last.toUpperCase() && /\p{L}/u.test(last) && last.split(/\s+/).length <= 4 && words(b) > 8)) { front.epigraph = front.epigraph ?? b; continue; }
    if (words(b) <= 30 && !front.dedication && blocks.indexOf(bl) <= 2 && !/^[·•]/.test(b)) { front.dedication = b; continue; }
    front.other.push(b);
  }
  return { hadFront: true, body: text.slice(blocks[bodyAt].at), front, chapterTitles, partTitles };
}

/** the fidelity of an edited passage to the one it replaces: its length, which of the work's names it lost, which it inflated (a protagonist named twice as often is a tic), and the proper names it invented */
export function editFidelity(original: string, edited: string, names: string[], bookWords?: Set<string>): { ratio: number; lostNames: string[]; overusedNames: string[]; invented: string[] } {
  const wc = (s: string) => Math.max(1, s.trim().split(/\s+/).length), count = (s: string, n: string) => (s.match(new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'giu')) ?? []).length;
  const low = original.toLowerCase(), known = new Set(names.flatMap(n => n.toLowerCase().split(/\s+/))), invented = new Set<string>();
  for (const m of edited.matchAll(/(?<=[a-záéíóúñ,;:] )([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{3,})/g)) { const w = m[1].toLowerCase(); if (!low.includes(w) && !known.has(w) && !(bookWords?.has(w))) invented.add(m[1]); }
  return { ratio: wc(edited) / wc(original), lostNames: names.filter(n => { const a = count(original, n); return a >= 2 && count(edited, n) < a * 0.6; }), overusedNames: names.slice(0, 6).filter(n => { const a = count(original, n), b = count(edited, n); return b >= a + 5 && b > a * 1.5; }), invented: [...invented].slice(0, 8) };
}
/** one number for «how badly did this edit break the rules»: used to choose between an answer and its second try */
export const fidelityPenalty = (f: ReturnType<typeof editFidelity>, ratio: number, lo: number, hi: number) => f.lostNames.length * 4 + f.overusedNames.length * 2 + Math.max(0, f.invented.length - 2) + (ratio > hi ? (ratio - hi) * 5 : 0) + (ratio < lo ? (lo - ratio) * 8 : 0);

/**
 * SHOWING OR TELLING, measured. A passage that summarises (reported events, abstract nouns, linking formulas, nobody speaking) scores high; one that stages a scene (people speaking, bodies and things,
 * moments) scores low. The correction treats a high score as an order: turn the summary into scenes.
 */
export function tellingScore(text: string, language = 'es'): { score: number; summary: boolean; dialogue: number; abstract: number; formulas: number } {
  const w = Math.max(1, text.split(/\s+/).length), es = language.startsWith('es');
  const spoken = ((text.match(/[“"«]([^”"»]{2,400})[”"»]/g) ?? []).reduce((a, x) => a + x.length, 0) + (text.match(/(?:^|\n)\s*[—–-]([^\n]{2,400})/g) ?? []).reduce((a, x) => a + x.length, 0)) / Math.max(1, text.length);
  const abstract = ((es ? text.match(/\b\p{L}{4,}(?:ción|ciones|miento|mientos|dad|dades|ncia|ncias|ismo)\b/giu) : text.match(/\b\p{L}{4,}(?:tion|tions|ment|ments|ity|ities|ness|ance|ence|ism)\b/giu)) ?? []).length / w * 1000;
  const formulas = ((es ? text.match(/\b(?:en cuanto a|debido a|a causa de|del mismo modo|por otro lado|cabe destacar|se destaca|en el proceso|con el fin de|durante (?:este|ese|aquel) (?:periodo|tiempo)|periodo en el cual|tras (?:esto|ello)|así que|con el paso de|mientras tanto|además|asimismo|por consiguiente|de esta manera|de este modo)\b/gi) : text.match(/\b(?:as for|due to|because of|likewise|on the other hand|it is worth|in the process|in order to|during (?:this|that) (?:period|time)|thereafter|meanwhile|moreover|furthermore|consequently|in this way)\b/gi)) ?? []).length / w * 1000;
  const score = Math.round(Math.max(0, Math.min(1, 0.4 * (1 - Math.min(1, spoken / 0.12)) + 0.3 * Math.min(1, abstract / 40) + 0.3 * Math.min(1, formulas / 8))) * 100) / 100;
  return { score, summary: score >= 0.55, dialogue: Math.round(spoken * 100) / 100, abstract: Math.round(abstract), formulas: Math.round(formulas * 10) / 10 };
}

/**
 * THE LEDGER OF REPETITIONS. Words and phrases that the edit introduced and then used again and again are found by comparing the edited passages with the originals: what rose by three or more occurrences
 * and is now used five times or more is a tic of the edit, not of the author. Each gets an allowance of two uses, in the passages where the engine measured the most tension (the best place); every other use
 * is to be rewritten — rethought, not swapped — with the whole ledger forbidden.
 */
export interface Repeat { phrase: string; kind: 'word' | 'phrase' | 'family'; total: number; added: number; keep: number[]; hits: number[]; /** how to find it in a sentence (a word family or a phrase) */ pattern: string }
const STOP = new Set('que los las del con una uno por para como pero más sus muy era fue han había habia hay esta este esto ese esa eso ya sin sobre entre cuando también todo todos toda todas donde desde hasta ante bajo tras mismo misma cada otro otra otros otras sido siendo hubo fueron serán the and was were that with this from have had for not but his her they them she him you your its our out all one are been has would could there their which what when where while into over under after before again then than'.split(' '));
/** ordinary connectors are not tics by their count but by their RATE: a book that suddenly says «mientras» eight times as often as before has a tic */
const CONNECT = new Set('mientras aunque apenas embargo entonces luego además asimismo cuyo quien quienes porque pues aún quizás siempre nunca ahora antes después durante través mediante hacia según'.split(' '));
const SKIP = new Set('sino casi solo ahora ojos mano manos rostro cuerpo cabeza voz noche luz tiempo vida mundo hombre mujer cosa cosas parece parecía poco mucho tanto tanta tantos bien mejor peor aquí allí tal tales cual cuales algo nada alguien nadie aquel aquella aquello aquellos aquellas estos estas ellos ellas habían hubiera hubiese podía podían debía tenía tenían hacía parecía seguía cada pesar medida momento manera modo lugar parte vez veces'.split(' '));
/** families of meaning the edit tends to flood: the omen («presagio, premonición, ominoso, augurio, funesto…») counts as ONE thing, whatever the word */
const FAMILIES: { name: string; re: RegExp; sample: string }[] = [{ name: 'familia del presagio', re: /\b(?:presagi\p{L}*|premonici\p{L}*|ominos\p{L}*|augur\p{L}*|vaticin\p{L}*|funest\p{L}*|fat[ií]dic\p{L}*|nefast\p{L}*|aciag\p{L}*)/giu, sample: 'presagio, premonición, ominoso, augurio, vaticinio, funesto, fatídico' }];
const stem = (w: string) => w.length >= 7 ? w.slice(0, 5) : w.length >= 5 ? w.replace(/(?:es|s)$/, '') : w;
export function repetitionLedger(orig: string[], edited: string[], names: string[], intensity: number[], fams: { name: string; re: RegExp; sample: string }[] = FAMILIES): Repeat[] {
  const totalWords = edited.reduce((a, t) => a + t.split(/\s+/).length, 0), allowWord = Math.max(2, Math.ceil(totalWords / 3500));   // one family of words may recur about every 3,500 words; a phrase twice
  const nm = new Set(names.flatMap(n => n.toLowerCase().split(/\s+/)));
  const grams = (t: string) => { const w = (t.toLowerCase().match(/\p{L}+/gu) ?? []), out: string[] = []; for (let i = 0; i < w.length; i++) { if (w[i].length >= 5 && !SKIP.has(w[i]) && !nm.has(w[i]) && (!STOP.has(w[i]) || CONNECT.has(w[i]))) out.push('w:' + stem(w[i])); for (const n of [2, 3]) if (i + n <= w.length) { const g = w.slice(i, i + n); if (g.every(x => x.length >= 3) && g.filter(x => !STOP.has(x) && x.length >= 4).length >= 2 && !g.some(x => nm.has(x))) out.push('p:' + g.join(' ')); } } return out; };
  const co = new Map<string, number>(), ce = new Map<string, number>(), where = new Map<string, number[]>(), surface = new Map<string, Map<string, number>>();
  for (const t of orig) for (const g of grams(t)) co.set(g, (co.get(g) ?? 0) + 1);
  edited.forEach((t, i) => { for (const g of grams(t)) { ce.set(g, (ce.get(g) ?? 0) + 1); const a = where.get(g) ?? []; if (!a.includes(i)) a.push(i); where.set(g, a); } for (const w of t.toLowerCase().match(/\p{L}+/gu) ?? []) { if (w.length < 4) continue; const k = 'w:' + stem(w), m = surface.get(k) ?? surface.set(k, new Map()).get(k)!; m.set(w, (m.get(w) ?? 0) + 1); } });
  const found: Repeat[] = [];
  for (const [g, total] of ce) {
    const word = g.startsWith('w:'), key = g.slice(2), added = total - (co.get(g) ?? 0), conn = word && CONNECT.has(key);
    const flagged = conn ? total >= 12 && total > 3 * ((co.get(g) ?? 0) + 1) : word ? total > allowWord + 2 && added >= 3 : total > 3 && added >= 3;
    if (!flagged) continue;
    const top = word ? [...(surface.get(g) ?? new Map<string, number>())].sort((a, b) => b[1] - a[1])[0]?.[0] ?? key : key;
    found.push({ phrase: word ? top : key, kind: word ? 'word' : 'phrase', total, added, keep: [], hits: [], pattern: word ? `${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\p{L}*` : key.replace(/ /g, '\\s+') });
  }
  // the omen family, counted as one
  for (const f of fams) { const per = edited.map(t => (t.match(f.re) ?? []).length), perO = orig.map(t => (t.match(f.re) ?? []).length), total = per.reduce((a, b) => a + b, 0), was = perO.reduce((a, b) => a + b, 0);
    if (total > Math.max(allowWord + 4, was * 3)) found.push({ phrase: f.sample.split(', ')[0] + ' (familia: ' + f.sample + ')', kind: 'family', total, added: total - was, keep: [], hits: [], pattern: f.re.source }); }
  // a word and its own inflexions are one entry; a phrase made of a flagged word is not reported twice
  const kept = found.sort((a, b) => b.added - a.added).filter((f, i, all) => f.kind !== 'phrase' || !all.some(o => o.kind !== 'phrase' && new RegExp(`\\b${o.pattern}`, 'iu').test(f.phrase) && o.total >= f.total * 0.8)).slice(0, 45);
  for (const f of kept) { const re = new RegExp(f.kind === 'phrase' ? `(?<![\\p{L}])${f.pattern}(?![\\p{L}])` : `(?<![\\p{L}])(?:${f.pattern})`, 'iu'), ps = edited.map((t, i) => re.test(t) ? i : -1).filter(i => i >= 0), best = [...ps].sort((a, b) => (intensity[b] ?? 0) - (intensity[a] ?? 0));
    f.keep = best.slice(0, f.kind === 'phrase' ? 2 : f.kind === 'family' ? allowWord + 2 : allowWord); f.hits = ps.filter(p => !f.keep.includes(p)); }
  return kept.filter(f => f.hits.length);
}

/** the nodes of the story present in a stretch of pages, as plain lines: who, where, and the words that keep company with them there */
export function nodeProjection(text: string, pages: [number, number], universe: string[], lang = 'es'): string {
  try {
    const r = cachedNodes(text), E = lang.startsWith('es'), who = new Map<string, { n: number; kind: string; el: Map<string, number> }>();
    for (const l of r.map4d.layers) if (l.page >= pages[0] && l.page <= pages[1]) for (const n of l.nodes) { const c = who.get(n.name) ?? who.set(n.name, { n: 0, kind: n.kind, el: new Map() }).get(n.name)!; c.n += n.n; for (const e of n.elements.slice(0, 6)) c.el.set(e, (c.el.get(e) ?? 0) + 1); }
    const list = [...who].sort((a, b) => b[1].n - a[1].n), line = (kind: string, k: number) => list.filter(x => x[1].kind === kind).slice(0, k).map(([name, v]) => `${name}${v.el.size ? ` (${[...v.el].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]).join(', ')})` : ''}`).join('; ');
    const ch = line('character', 5), pl = line('place', 3); if (!ch && !pl) return '';
    return `${E ? 'NODOS DE LA HISTORIA EN ESTE PASAJE (medidos; entre paréntesis, lo que los rodea aquí)' : 'NODES OF THE STORY IN THIS PASSAGE (measured; in brackets, what surrounds them here)'}:\n${ch ? `- ${E ? 'personajes' : 'characters'}: ${ch}\n` : ''}${pl ? `- ${E ? 'lugares' : 'places'}: ${pl}\n` : ''}${universe.length ? `${E ? 'UNIVERSO DEL GÉNERO' : 'UNIVERSE OF THE GENRE'}: ${universe.join(', ')}.\n${E ? 'Proyecta los nodos de la historia hacia ese universo: transforma lo que YA está en el pasaje (sus personajes, lugares y objetos) en esos elementos; no importes nada ajeno a la historia.' : 'Project the story\'s nodes toward that universe: transform what is ALREADY in the passage (its characters, places and objects) into those elements; import nothing foreign to the story.'}` : ''}`;
  } catch { return ''; }
}

/** the sentences of a passage that report that somebody spoke or asked or answered, without staging it: the raw material of the dialogue a summary must become */
export function reportedSpeech(text: string, language = 'es', max = 6): string[] {
  const es = language.startsWith('es'), re = es ? /\b(?:dij[oe]ron?|preguntó|preguntaron|contestó|respondió|explicó|contó|comentó|le (?:pidió|ordenó|aconsejó|advirtió|prometió)|habl(?:ó|aron)|conversa(?:ron|ba)|discut(?:ió|ieron)|confes(?:ó|aron)|exclamó|susurró|le expresó|le hizo saber|le informó|acordaron)\b/i : /\b(?:said|asked|replied|answered|told|explained|whispered|spoke|talked|discussed|confessed|exclaimed|warned|promised|agreed)\b/i;
  return text.split(/(?<=[.!?…»”])\s+/).filter(x => re.test(x) && !/[—«“"]/.test(x) && x.length > 40).slice(0, max).map(x => x.trim());
}

/** the scenes the engine finds in a stretch of pages (who is on stage, where, and the words of what happens), strongest first: the anchors a summary must be turned into scenes on */
export function sceneAnchors(text: string, pages: [number, number], lang = 'es', max = 5): string[] {
  try {
    const r = cachedNodes(text), E = lang.startsWith('es');
    return r.chapters.flatMap(c => c.events).filter(e => e.pages[0] >= pages[0] && e.pages[0] <= pages[1] && (e.actors.length || e.place)).sort((a, b) => b.charge - a.charge).slice(0, max)
      .map(e => `${e.place ? (E ? `en ${e.place}` : `at ${e.place}`) : (E ? 'en un lugar sin nombrar' : 'at an unnamed place')}${e.actors.length ? (E ? `, con ${e.actors.slice(0, 3).join(' y ')}` : `, with ${e.actors.slice(0, 3).join(' and ')}`) : ''}: ${e.words.slice(0, 7).join(', ')}`);
  } catch { return []; }
}
