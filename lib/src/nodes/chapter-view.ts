/**
 * chapter-view.ts — the work seen as chapters, not as a stream of words.
 *
 * The edit used to cut the book into passages of about 1,500 words wherever they fell. Here the real chapters (their titles come from the book's own index) are located in the text, every passage belongs to
 * one chapter and never straddles two, and a chapter is scored, compared with the others and read as a whole: how strong it is, how it opens and closes, where it falls below the work's best chapter.
 */
import { tensionTargets } from './tool-data';

export interface Bound { title: string; at: number; /** the heading as it is written in the text, when it differs from the index title */ spelled?: string }   // character offset of the heading line in the body
/** a title compared without case, accents or a leading article («el príncipe de la paz» is «príncipe de la paz») */
export const normTitle = (t: string) => norm(t);
const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^\s*(?:el|la|los|las|un|una|the|le|les|l'|der|die|das|il|lo|gli|o|os|as)\s+/, '').replace(/\s+/g, ' ').trim();
const edit = (a: string, b: string) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
/** where each titled chapter begins: the heading as a line of its own, searched in order so that two chapters never swap places; a title not found as a whole line is found by its first words, only after the previous one */
export function chapterBounds(body: string, titles: string[]): Bound[] {
  const lines = body.split('\n'), starts: number[] = []; let pos = 0; for (const l of lines) { starts.push(pos); pos += l.length + 1; }
  const out: Bound[] = []; let from = 0;
  for (const t of titles) {
    const want = norm(t); if (want.length < 3) continue;
    let i = -1; for (let k = from; k < lines.length; k++) if (norm(lines[k]) === want) { i = k; break; }
    if (i < 0) for (let k = from; k < lines.length; k++) { const l = norm(lines[k]); if (l.length <= want.length + 12 && l.startsWith(want.slice(0, Math.min(18, want.length)))) { i = k; break; } }
    let spelled: string | undefined;
    if (i < 0 && want.length >= 8) for (let k = from; k < lines.length; k++) { const l = norm(lines[k]); if (Math.abs(l.length - want.length) <= 3 && l.length >= 8 && edit(l, want) <= 2) { i = k; spelled = lines[k].trim(); break; } }   // the same title spelled a little differently in the text and in the index
    if (i >= 0) { out.push({ title: t, at: starts[i], spelled }); from = i + 1; }
  }
  return out;
}
const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
const toNum = (v: string): number | null => { if (/^\d+$/.test(v)) return Number(v); const s = v.toUpperCase(); if (!/^[IVXLCDM]+$/.test(s)) return null; let t = 0; for (let i = 0; i < s.length; i++) { const c = ROMAN[s[i]], n = ROMAN[s[i + 1]] ?? 0; t += c < n ? -c : c; } return t || null; };
/** a second way to find chapters, for books whose headings are numbered («Capítulo 3», «Chapter III», «Chapitre 4», «Kapitel 2», «Capitolo 5»): in order, each number once, rising */
export function numberedBounds(body: string): Bound[] {
  const re = /^\s*(?:cap[ií]tulo|chapter|chapitre|kapitel|capitolo)\s+(\d+|[IVXLCDM]+)\b\s*(?:[.:\-–—]\s*(.*))?\s*$/i, out: Bound[] = [], seen = new Set<number>(); let pos = 0, last = 0;
  for (const l of body.split('\n')) { const m = re.exec(l.trim()); if (m) { const n = toNum(m[1]); if (n && !seen.has(n) && n > last) { seen.add(n); last = n; out.push({ title: l.trim(), at: pos }); } } pos += l.length + 1; }
  return out;
}
/** what was expected and what was found: a missing, duplicated or out-of-order chapter is reported (and, only if the caller asks for it, stops the edit) */
export interface ChapterCheck { expected: number; found: number; missing: string[]; via: 'index titles' | 'numbered headings' | 'none'; warnings: string[] }
export function checkChapters(titles: string[], bounds: Bound[], via: ChapterCheck['via']): ChapterCheck {
  const got = new Set(bounds.map(b => b.title)), missing = via === 'index titles' ? titles.filter(t => !got.has(t)) : [], warnings: string[] = [];
  if (missing.length) warnings.push(`Chapters not located in the text: ${missing.join(', ')}`);
  for (const b of bounds) if (b.spelled) warnings.push(`The heading is written «${b.spelled}» in the text and «${b.title}» in the index`);
  if (via === 'numbered headings') { const nums = bounds.map(b => toNum(/(\d+|[IVXLCDM]+)\b/i.exec(b.title.replace(/^\s*\p{L}+\s+/u, ''))?.[1] ?? '') ?? 0); for (let i = 1; i < nums.length; i++) if (nums[i] !== nums[i - 1] + 1) warnings.push(`Numbering jumps from ${nums[i - 1]} to ${nums[i]}`); }
  return { expected: via === 'index titles' ? titles.length : bounds.length, found: bounds.length, missing, via, warnings };
}
export interface ChapterChunks { chunks: string[]; chapter: number[]; titles: string[] }
/** passages that respect the chapters: each chapter is cut into passages of at most `max` words at paragraph boundaries, and a new chapter always starts a new passage. `split` cuts one text into passages */
export function chunkByChapters(body: string, bounds: Bound[], split: (t: string) => string[]): ChapterChunks {
  const cuts = [0, ...bounds.map(b => b.at), body.length], chunks: string[] = [], chapter: number[] = [], titles = ['(before the first chapter)', ...bounds.map(b => b.title)];
  for (let i = 0; i + 1 < cuts.length; i++) { const seg = body.slice(cuts[i], cuts[i + 1]).trim(); if (!seg) continue; for (const c of split(seg)) { chunks.push(c); chapter.push(i); } }
  return { chunks, chapter, titles };
}
/** the tension of each passage: the engine's reading in fine slices, averaged over the words the passage covers (passages are no longer equal) */
export function intensityByChunk(fine: number[], offsets: number[], lens: number[]): number[] {
  const total = offsets.length ? offsets[offsets.length - 1] + lens[lens.length - 1] : 1, n = fine.length;
  return offsets.map((o, i) => { const a = o / total * n, b = (o + lens[i]) / total * n; let s = 0, w = 0; for (let k = Math.floor(a); k < Math.min(n, Math.ceil(b)); k++) { const ov = Math.min(b, k + 1) - Math.max(a, k); if (ov > 0) { s += fine[k] * ov; w += ov; } } return w ? Math.round(s / w) : fine[Math.min(n - 1, Math.floor(a))] ?? 0; });
}
export const expectedAt = (frac: number): number => { const t = tensionTargets(60); return t[Math.max(0, Math.min(59, Math.round(frac * 59)))]; };

export interface ChapterRow { index: number; title: string; passages: number[]; words: number; strength: number; tension: number; gap: number; shape: 'opens strong and fades' | 'builds' | 'even' | 'single passage'; weakest: number; opening: number; closing: number }
export interface ChapterView { rows: ChapterRow[]; best: number; /** chapter gap of every passage (0 when its chapter is the best) */ gapOf: number[]; /** the weakest passage of each chapter that falls well below the best one */ lift: Set<number>; notices: string[] }
export function chapterView(cc: ChapterChunks, strengths: number[], tension: number[], words: number[]): ChapterView {
  const idx = [...new Set(cc.chapter)], rows: ChapterRow[] = idx.map(ci => {
    const ps = cc.chapter.map((c, i) => c === ci ? i : -1).filter(i => i >= 0), w = ps.reduce((a, i) => a + words[i], 0), mean = (f: (i: number) => number) => Math.round(ps.reduce((a, i) => a + f(i) * words[i], 0) / Math.max(1, w));
    const first = strengths[ps[0]], last = strengths[ps[ps.length - 1]], weakest = ps.slice().sort((a, b) => strengths[a] - strengths[b])[0];
    return { index: ci, title: cc.titles[ci] ?? '', passages: ps, words: w, strength: mean(i => strengths[i]), tension: mean(i => tension[i]), gap: 0, shape: ps.length < 2 ? 'single passage' : first - last >= 8 ? 'opens strong and fades' : last - first >= 8 ? 'builds' : 'even', weakest, opening: first, closing: last } as ChapterRow;
  });
  const real = rows.filter(r => r.words >= 400), best = real.length ? real.slice().sort((a, b) => b.strength - a.strength)[0].index : -1, top = real.find(r => r.index === best)?.strength ?? 0;
  const gapOf = cc.chapter.map(() => 0), lift = new Set<number>(), notices: string[] = [];
  for (const r of rows) { r.gap = r.words >= 400 ? Math.max(0, top - r.strength) : 0; for (const p of r.passages) gapOf[p] = r.gap; if (r.gap >= 12) { lift.add(r.weakest); notices.push(`«${r.title}» is ${r.gap} points below the work's strongest chapter («${rows.find(x => x.index === best)?.title}»)`); } if (r.shape === 'opens strong and fades' && r.words >= 600) notices.push(`«${r.title}» opens strong and fades by its end (${r.opening} → ${r.closing})`); }
  return { rows, best, gapOf, lift, notices };
}
