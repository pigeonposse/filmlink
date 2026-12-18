/**
 * poetry.ts — the node engine read as poetry.
 *
 * In a novel a page is a layer of time. In a poetry collection the poem is the page, and inside each poem the LINE is the layer: the same thing the engine does
 * with a page happens with a poem — which words come back, which are the exotic ones, how the nodes (the images, the names, the recurring words) link inside the poem
 * and how the lines flow into each other (what they share, where they end without stopping, where the tone turns). Nothing here calls a model.
 *
 * Form is read from the layout: the lines, the blank lines between stanzas, the line endings (rhyme), the number of syllables (meter), the stops (enjambment).
 */
import { LEXICONS, detectLang } from './lexicon';
import { wordCharge } from '@/lib/utils/emotion-arc';

export interface PoemLine {
  n: number; text: string; stanza: number; words: number; syllables: number;
  endWord: string; endsWithStop: boolean;
  /** the line runs on into the next one (no stop at the end) */
  enjambed: boolean;
  /** −1 dark … +1 bright */
  valence: number; arousal: number;
  /** the rarest word of the line in the collection: its exotic word */
  exotic: string | null;
  /** letter of the rhyme (A, B…) or '·' when it rhymes with no other line */
  rhyme: string;
  /** share of its content words that the previous line already had */
  carry: number;
}
export interface PoemNode { word: string; lines: number[]; stanzas: number[]; count: number; kind: 'image' | 'name' }
export interface PoemLink { a: string; b: string; weight: number; sameLine: number; sameStanza: number }
export interface Poem {
  index: number; title: string; titleLabel: string | null;
  lines: PoemLine[]; stanzas: number[];
  form: string;
  /** rhyme scheme by stanza, «ABAB CDCD EFEF GG» */
  scheme: string;
  rhymeDensity: number; assonanceDensity: number;
  meter: { mean: number; mode: number; regularity: number };
  enjambment: number;
  /** repeated openings: lines that start like the one before (anaphora) */
  anaphora: { opening: string; lines: number[] }[];
  nodes: PoemNode[]; links: PoemLink[];
  /** how the lines hold together: share of consecutive lines that share a content word, and the nodes that chain across most lines */
  flow: { continuity: number; spine: string[] };
  tone: { valence: number; arousal: number; first: number; second: number; direction: 'darkens' | 'brightens' | 'steady'; turn: number | null };
  /** tension per line, 0–100 */
  tension: number[];
  exotic: string[];
}
export interface PoemCollection {
  poems: Poem[];
  /** words and names that come back in more than one poem */
  motifs: { word: string; poems: number[]; count: number }[];
  /** pairs of poems that share the most nodes */
  kin: { a: number; b: number; shared: string[] }[];
  forms: Record<string, number>;
  stats: { poems: number; lines: number; avgLines: number; rhymed: number; language: string };
}

const VOW = /[aeiouyáéíóúàèìòùäëïöüâêîôûæœ]+/giu;
const strip = (w: string) => w.normalize('NFD').replace(/\p{M}/gu, '');
const toks = (t: string) => t.match(/[\p{L}][\p{L}'’]*/gu) ?? [];
const syl = (t: string, en = false) => { let n = 0; for (const w of t.replace(/[^\p{L}\s']/gu, ' ').toLowerCase().split(/\s+/).filter(Boolean)) { const g = (w.match(VOW) ?? []).length; n += en && g > 1 && /[^aeiouy]e$/.test(w) && !/[^aeiouy]le$/.test(w) ? g - 1 : Math.max(g, 1); } return Math.max(1, n); };
const STOP_END = /[.!?;:…]["”»')\]]*$/;

/** where the poems begin: numbered or short untitled-looking lines standing apart, followed by verse */
function splitPoems(text: string): { title: string; body: string[] }[] {
  const raw = text.replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n').split('\n').map(l => l.replace(/\s+$/, ''));
  // a paste that leaves a blank line between EVERY line has no stanzas to read: the blank lines are collapsed
  const nonBlank = raw.filter(l => l.trim()).length, blanks = raw.filter(l => !l.trim()).length;
  let lines = raw;
  if (nonBlank > 4 && blanks >= nonBlank - 2 && blanks <= nonBlank + 1) lines = raw.filter(l => l.trim());
  const isNumbered = (l: string) => /^\s*(?:[IVXLC]{1,6}|\d{1,3})\s*[.)\-–—:]\s+\S/.test(l);
  const isTitleish = (l: string, i: number) => { const t = l.trim(); if (!t || t.length > 70 || STOP_END.test(t) || /[,]$/.test(t)) return false; const w = toks(t).length; return w >= 1 && w <= 9 && (i === 0 || !lines[i - 1].trim()) && !!(lines[i + 1] ?? '').trim(); };
  const marks: number[] = [];
  lines.forEach((l, i) => { if (isNumbered(l) && (i === 0 || !lines[i - 1].trim() || lines.length === raw.filter(x => x.trim()).length)) marks.push(i); });
  if (marks.length < 2) { marks.length = 0; lines.forEach((l, i) => { if (isTitleish(l, i)) marks.push(i); }); }
  // short titles only count when they come back at a regular distance: otherwise it is one poem
  if (marks.length >= 2) { const gaps = marks.slice(1).map((m, i) => m - marks[i]); const mn = Math.min(...gaps); if (mn < 3) marks.length = 0; }
  if (marks.length < 2) return [{ title: '', body: lines }];
  const out: { title: string; body: string[] }[] = [];
  if (marks[0] > 0 && lines.slice(0, marks[0]).some(l => l.trim())) out.push({ title: '', body: lines.slice(0, marks[0]) });
  marks.forEach((m, i) => out.push({ title: lines[m].trim(), body: lines.slice(m + 1, marks[i + 1] ?? lines.length) }));
  return out.filter(p => p.body.some(l => l.trim()));
}

/** Spanish rhyme starts at the stressed vowel: written accent, else the penultimate vowel group when the word ends in a vowel, n or s, else the last */
const soundEs = (w: string) => { const lw = w.toLowerCase().replace(/[^\p{L}]/gu, ''); const groups = [...lw.matchAll(/[aeiouáéíóúü]+/g)]; if (!groups.length) return { full: '', vowel: '' };
  let k = groups.findIndex(g => /[áéíóú]/.test(g[0])); if (k < 0) k = /[aeiouns]$/.test(lw) && groups.length > 1 ? groups.length - 2 : groups.length - 1;
  const from = groups[k].index ?? 0; return { full: strip(lw.slice(from)), vowel: strip(groups[groups.length - 1][0]) }; };
const sound = (w: string, silentE = false) => { let s = strip(w.toLowerCase()).replace(/[^a-z]/g, '').replace(/y(?=[aeiou])/g, 'j');
  if (silentE && /[^aeiouy]e$/.test(s) && /[aeiouy][^aeiouy]+e$/.test(s)) s = s.slice(0, -1) + '\u0000';      // English silent «e» (time, lime): the rhyme is in the vowel before it
  const m = [...s.matchAll(/[aeiouy]+/g)]; if (!m.length) return { full: s, vowel: '' }; const last = m[m.length - 1]; const i = last.index ?? 0; return { full: s.slice(i), vowel: last[0] }; };

export function analyzePoems(text: string, opts: { language?: 'es' | 'en' | 'auto' } = {}): PoemCollection {
  const parts = splitPoems(text);
  const lang = opts.language ?? detectLang(text);
  const L = LEXICONS[lang];
  // collection-level word frequency: stop words from the list, or the commonest words when there is none
  const freqAll = new Map<string, number>(); for (const p of parts) for (const l of p.body) for (const w of toks(l)) { const k = w.toLowerCase(); freqAll.set(k, (freqAll.get(k) ?? 0) + 1); }
  const stop = new Set(L.stop); if (!stop.size) [...freqAll].sort((a, b) => b[1] - a[1]).slice(0, 30).forEach(([w]) => stop.add(w));
  const isContent = (w: string) => w.length >= 3 && !stop.has(w.toLowerCase()) && !/\d/.test(w);
  const df = new Map<string, number>(); for (const p of parts) for (const w of new Set(p.body.flatMap(l => toks(l).map(x => x.toLowerCase())))) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w: string) => Math.log((parts.length + 1) / (1 + (df.get(w) ?? 0)));

  const poems: Poem[] = parts.map((part, pi) => {
    // stanzas: groups of lines separated by blank lines
    const lines: PoemLine[] = []; let stanza = 0, inBlank = false; const stanzaSizes: number[] = [];
    for (const raw of part.body) { if (!raw.trim()) { if (!inBlank && lines.length) stanza++; inBlank = true; continue; } inBlank = false; const text2 = raw.trim(); const ws = toks(text2);
      const ctn = ws.filter(isContent).map(w => w.toLowerCase()), prev = lines[lines.length - 1];
      let v = 0, a = 0, c = 0; for (const w of ws) { const ch = wordCharge(w.toLowerCase()); if (ch.valence) { v += ch.valence; c++; } a += ch.arousal ? 1 : 0; }
      const exo = ctn.sort((x, y) => idf(y) - idf(x))[0] ?? null;
      lines.push({ n: lines.length + 1, text: text2, stanza, words: ws.length, syllables: syl(text2, lang === 'en'), endWord: (ws[ws.length - 1] ?? '').toLowerCase(), endsWithStop: STOP_END.test(text2), enjambed: !STOP_END.test(text2), valence: c ? Math.max(-1, Math.min(1, v / c)) : 0, arousal: ws.length ? a / Math.sqrt(ws.length) : 0, exotic: exo, rhyme: '·',
        carry: prev && ctn.length ? Math.round(ctn.filter(w => toks(prev.text).some(x => x.toLowerCase() === w)).length / ctn.length * 100) / 100 : 0 });
    }
    lines.forEach(l => { stanzaSizes[l.stanza] = (stanzaSizes[l.stanza] ?? 0) + 1; });
    // rhyme: lines with the same sound from the last vowel on rhyme; the same last vowel group alone is assonance
    const full = new Map<string, number[]>(), vow = new Map<string, number[]>();
    lines.forEach((l, i) => { const s = lang === 'es' ? soundEs(l.endWord) : sound(l.endWord, lang === 'en'); if (!s.full) return; (full.get(s.full) ?? full.set(s.full, []).get(s.full)!).push(i); if (s.vowel) (vow.get(s.vowel) ?? vow.set(s.vowel, []).get(s.vowel)!).push(i); });
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'; let li = 0; const letterOf = new Map<string, string>();
    lines.forEach((l, i) => { const s = lang === 'es' ? soundEs(l.endWord) : sound(l.endWord, lang === 'en'); const grp = full.get(s.full); if (grp && grp.length >= 2 && s.full.length >= 2) { if (!letterOf.has(s.full)) letterOf.set(s.full, letters[li++ % 26]); l.rhyme = letterOf.get(s.full)!; } });
    const rhymed = lines.filter(l => l.rhyme !== '·').length;
    const assoc = lines.filter(l => l.rhyme === '·' && (vow.get((lang === 'es' ? soundEs(l.endWord) : sound(l.endWord, lang === 'en')).vowel)?.length ?? 0) >= 2).length;
    const scheme = stanzaSizes.map((_, s) => lines.filter(l => l.stanza === s).map(l => l.rhyme).join('')).join(' ');
    // meter
    const sy = lines.map(l => l.syllables), mean = sy.reduce((a, b) => a + b, 0) / (sy.length || 1), sd = Math.sqrt(sy.reduce((a, b) => a + (b - mean) ** 2, 0) / (sy.length || 1));
    const cnt = new Map<number, number>(); sy.forEach(x => cnt.set(x, (cnt.get(x) ?? 0) + 1)); const mode = [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    // nodes: content words repeated inside the poem, and capitalised words in the middle of a line
    const occ = new Map<string, { lines: number[]; kind: PoemNode['kind'] }>();
    lines.forEach((l, i) => toks(l.text).forEach((w, j) => { const k = w.toLowerCase(); if (!isContent(w)) return; const name = j > 0 && /^\p{Lu}/u.test(w) && w.length > 2; const o = occ.get(k) ?? occ.set(k, { lines: [], kind: name ? 'name' : 'image' }).get(k)!; if (!o.lines.includes(i)) o.lines.push(i); if (name) o.kind = 'name'; }));
    const exoticOfLine = new Set(lines.map(l => l.exotic).filter((w): w is string => !!w && idf(w) >= Math.log(2)));
    const nodes: PoemNode[] = [...occ].filter(([w, o]) => o.lines.length >= 2 || o.kind === 'name' || exoticOfLine.has(w)).map(([word, o]) => ({ word, lines: o.lines.map(i => i + 1), stanzas: [...new Set(o.lines.map(i => lines[i].stanza))], count: o.lines.length, kind: o.kind })).sort((a, b) => b.count - a.count || idf(b.word) - idf(a.word)).slice(0, 14);
    // links: two nodes in the same line or the same stanza
    const links: PoemLink[] = []; for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) { const A = nodes[i], B = nodes[j]; const sl = A.lines.filter(x => B.lines.includes(x)).length, ss = A.stanzas.filter(x => B.stanzas.includes(x)).length; if (sl || ss) links.push({ a: A.word, b: B.word, weight: sl * 2 + ss, sameLine: sl, sameStanza: ss }); }
    links.sort((a, b) => b.weight - a.weight);
    // flow
    const carried = lines.slice(1).filter(l => l.carry > 0).length, spine = nodes.filter(n => n.lines.length >= Math.max(2, lines.length * 0.25)).map(n => n.word).slice(0, 5);
    // tone
    const vals = lines.map(l => l.valence), half = Math.floor(lines.length / 2) || 1, m = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
    const first = m(vals.slice(0, half)), second = m(vals.slice(half));
    let turn: number | null = null, best = 0; for (let i = 2; i + 2 <= vals.length; i++) { const d = Math.abs(m(vals.slice(i, i + 3)) - m(vals.slice(Math.max(0, i - 3), i))); if (d > best) { best = d; turn = i + 1; } }
    const dir: Poem['tone']['direction'] = second - first < -0.15 ? 'darkens' : second - first > 0.15 ? 'brightens' : 'steady';
    const tn = lines.map(l => Math.round(Math.min(1, l.arousal) * (0.5 + 0.5 * (1 - l.valence) / 2) * 100));
    // anaphora
    const ana: Poem['anaphora'] = []; { let run: number[] = []; let key = ''; lines.forEach((l, i) => { const k = toks(l.text).slice(0, 2).join(' ').toLowerCase(); if (k && k === key && toks(l.text).length > 1) run.push(l.n); else { if (run.length >= 2) ana.push({ opening: key, lines: run }); run = [l.n]; key = k; } }); if (run.length >= 2) ana.push({ opening: key, lines: run }); }
    // form
    const n = lines.length, per = stanzaSizes.filter(Boolean);
    const all = (k: number) => per.length > 1 && per.every(x => x === k);
    const meterReg = mean ? Math.round((1 - sd / mean) * 100) / 100 : 0, rhymeD = n ? rhymed / n : 0;
    const form = n === 3 && sy.length === 3 && Math.abs(sy[0] - 5) <= 1 && Math.abs(sy[1] - 7) <= 1 && Math.abs(sy[2] - 5) <= 1 ? 'haiku'
      : n === 14 ? 'sonnet' : n === 1 && lines[0].words > 25 ? 'prose poem' : all(2) ? 'couplets' : all(3) ? 'tercets' : all(4) ? 'quatrains' : per.length <= 1 && n > 4 && rhymeD < 0.3 ? 'free verse (one block)' : rhymeD < 0.25 && meterReg < 0.8 ? 'free verse' : rhymeD >= 0.5 ? 'rhymed verse' : 'verse';
    const exoticLines = lines.map(l => l.exotic).filter((w): w is string => !!w);
    const exoticSet = [...new Set(exoticLines)].sort((a, b) => idf(b) - idf(a)).slice(0, 6);
    const tm = part.title.match(/^\s*((?:[IVXLC]{1,6}|\d{1,3}))\s*[.)\-–—:]\s*(.*)$/u);
    return { index: pi + 1, title: tm ? tm[2] : part.title, titleLabel: tm ? tm[1] : null, lines, stanzas: stanzaSizes, form, scheme, rhymeDensity: Math.round(rhymeD * 100) / 100, assonanceDensity: n ? Math.round(assoc / n * 100) / 100 : 0,
      meter: { mean: Math.round(mean * 10) / 10, mode, regularity: meterReg }, enjambment: n > 1 ? Math.round(lines.slice(0, -1).filter(l => l.enjambed).length / (n - 1) * 100) / 100 : 0, anaphora: ana, nodes, links: links.slice(0, 10),
      flow: { continuity: n > 1 ? Math.round(carried / (n - 1) * 100) / 100 : 0, spine }, tone: { valence: Math.round(m(vals) * 100) / 100, arousal: Math.round(m(lines.map(l => l.arousal)) * 100) / 100, first: Math.round(first * 100) / 100, second: Math.round(second * 100) / 100, direction: dir, turn: best > 0.25 ? turn : null }, tension: tn, exotic: exoticSet };
  }).filter(p => p.lines.length);

  // collection: motifs and kin
  const inPoems = new Map<string, Set<number>>(); const total = new Map<string, number>();
  poems.forEach(p => p.lines.forEach(l => toks(l.text).forEach(w => { const k = w.toLowerCase(); if (!isContent(w)) return; (inPoems.get(k) ?? inPoems.set(k, new Set()).get(k)!).add(p.index); total.set(k, (total.get(k) ?? 0) + 1); })));
  const motifs = [...inPoems].filter(([, s]) => s.size >= 2 && s.size < poems.length * 0.9).map(([word, s]) => ({ word, poems: [...s].sort((a, b) => a - b), count: total.get(word) ?? 0 })).sort((a, b) => b.poems.length - a.poems.length || b.count - a.count).slice(0, 15);
  const kin: PoemCollection['kin'] = []; for (let i = 0; i < poems.length; i++) for (let j = i + 1; j < poems.length; j++) { const A = new Set(poems[i].nodes.map(n => n.word)), shared = poems[j].nodes.map(n => n.word).filter(w => A.has(w)); if (shared.length >= 2) kin.push({ a: poems[i].index, b: poems[j].index, shared }); }
  kin.sort((x, y) => y.shared.length - x.shared.length);
  const forms: Record<string, number> = {}; for (const p of poems) forms[p.form] = (forms[p.form] ?? 0) + 1;
  const nl = poems.reduce((a, p) => a + p.lines.length, 0);
  return { poems, motifs, kin: kin.slice(0, 10), forms, stats: { poems: poems.length, lines: nl, avgLines: poems.length ? Math.round(nl / poems.length * 10) / 10 : 0, rhymed: poems.filter(p => p.rhymeDensity >= 0.5).length, language: lang } };
}
