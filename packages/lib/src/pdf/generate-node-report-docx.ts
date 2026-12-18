/**
 * generate-node-report-docx.ts — the same report as the PDF, as a Word file the author can edit.
 *
 * It takes exactly what the PDF takes (the engine's result and the texts the model wrote) and keeps the same order of pages; charts stay in the PDF, Word gets the text,
 * the quotes and the tables. `deliverReport` is the single door: one format or both.
 */
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, TableOfContents, PageBreak, CommentRangeStart, CommentRangeEnd, CommentReference, VerticalAlign } from 'docx';
import { writeFileSync, mkdirSync } from 'fs';
import { scrubEngine, hasJargon } from '@/lib/nodes/scrub';
import { dirname } from 'path';
import type { NodesResult } from '@/lib/nodes/engine';
import type { FillPlan, FillText } from '@/lib/nodes/completion-writer';
import type { PageTexts } from '@/lib/nodes/report-writer';
import type { ReportMeta, ReportLang } from './generate-node-report-pdf';
import LABELS from './pdf-labels.json';
import { generateNodeReportPdf, generateCompletionPdf } from './generate-node-report-pdf';
import { pageData, fillData, shapeReport, shapeCompletion, type Stat } from '@/lib/nodes/doc-pipeline';

export type DownloadFormat = 'pdf' | 'docx' | 'both';
type Block = Paragraph | Table | TableOfContents;

let REPORT_LANG: ReportLang = 'es';
const clean = (s: string) => scrubEngine(s ?? '', REPORT_LANG).replace(/\*\*|__|`|^#+\s*/gm, '').replace(/(^|[\s(«“"'])\*([^*\n]+)\*(?=$|[\s.,;:!?)»”"'])/g, '$1$2').replace(/​/g, '');
const DICT = LABELS as Record<string, Record<string, string>>;
const T = (es: string, en: string, lang: string) => lang === 'es' ? es : lang === 'en' ? en : (DICT[lang]?.[es] ?? en);
const font = 'Georgia';
const h1 = (t: string, brk = true): Paragraph => new Paragraph({ text: clean(t), heading: HeadingLevel.HEADING_1, pageBreakBefore: brk, spacing: { after: 200 } });
const h2 = (t: string): Paragraph => new Paragraph({ text: clean(t), heading: HeadingLevel.HEADING_2, spacing: { before: 280, after: 120 } });
const h3 = (t: string): Paragraph => new Paragraph({ text: clean(t), heading: HeadingLevel.HEADING_3, spacing: { before: 200, after: 80 } });
const para = (t: string, o: { italic?: boolean; size?: number } = {}): Paragraph => new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 140, line: 330 }, children: [new TextRun({ text: clean(t), font, size: o.size ?? 22, italics: o.italic })] });
/** blank-line separated paragraphs; "- " lists become bullets */
function prose(t: string): Block[] {
  return clean(t).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).flatMap(p => /^- /m.test(p) && p.split('\n').every(l => /^- /.test(l.trim())) ? p.split('\n').map(l => new Paragraph({ bullet: { level: 0 }, spacing: { after: 80 }, children: [new TextRun({ text: l.replace(/^\s*- /, ''), font, size: 22 })] })) : [para(p.replace(/\n/g, ' '))]);
}
const quote = (t: string, src = ''): Block[] => t ? [new Paragraph({ indent: { left: 400 }, spacing: { after: 100 }, children: [new TextRun({ text: clean(t), italics: true, font, size: 21, color: '666666' })] }), ...(src ? [new Paragraph({ indent: { left: 400 }, spacing: { after: 160 }, children: [new TextRun({ text: clean(src), font, size: 16, color: '999999' })] })] : [])] : [];
function table(head: string[], rows: string[][]): Table {
  const cell = (t: string, bold = false) => new TableCell({ width: { size: 100 / head.length, type: WidthType.PERCENTAGE }, children: [new Paragraph({ children: [new TextRun({ text: clean(t), bold, font: 'Calibri', size: 18 })] })] });
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ tableHeader: true, children: head.map(h => cell(h, true)) }), ...rows.map(r => new TableRow({ children: r.map(c => cell(c)) }))] });
}
/** every section the model wrote for a key, in its own order and with its own titles */
const sectionsOf = (pt: PageTexts, key: string, skip: string[] = []): Block[] => (pt.get(key) ?? []).filter(s => !skip.includes(s.id)).flatMap(s => [h2(s.titulo || s.id), ...prose(s.texto)]);

/** what the engine measured of a page: every page of the document carries it, whatever the model wrote */
const dataTable = (rows: Stat[], lang: string, title = T('Datos medidos', 'Measured data', lang)): Block[] => rows.length ? [h3(title), table(['%', T('Dato', 'Measure', lang)], rows.map(x => [`${x.pct}%`, x.label]))] : [];
const dataOf = (r: NodesResult, key: string, lang: string): Block[] => dataTable(pageData(r, key, lang), lang);

function cover(meta: ReportMeta, r: NodesResult): Block[] {
  const lang = meta.lang, k = { ch: r.chapters.filter(c => c.kind === 'chapter').length };
  return [new Paragraph({ spacing: { before: 2600 }, children: [new TextRun({ text: 'FILMLINK', font: 'Calibri', size: 18, color: '888888' })] }),
    new Paragraph({ children: [new TextRun({ text: meta.kind === 'completion' ? T('INFORME DE FINALIZACIÓN DE OBRA', 'WORK COMPLETION REPORT', lang) : T('INFORME DE ANÁLISIS DE OBRA', 'WORK ANALYSIS REPORT', lang), font: 'Calibri', size: 18, color: '999999' })] }),
    new Paragraph({ spacing: { before: 600, after: 200 }, children: [new TextRun({ text: clean(meta.title), bold: true, font, size: 88 })] }),
    ...(meta.subtitle ? [new Paragraph({ children: [new TextRun({ text: clean(meta.subtitle), italics: true, font, size: 32, color: '666666' })] })] : []),
    new Paragraph({ spacing: { before: 800 }, children: [new TextRun({ text: `${r.words.toLocaleString(lang)} ${T('palabras', 'words', lang)} · ${k.ch} ${T('capítulos', 'chapters', lang)} · ${r.nodes.filter(n => n.kind === 'character').length} ${T('personajes', 'characters', lang)}`, font: 'Calibri', size: 22, color: '555555' })] }),
    new Paragraph({ children: [new PageBreak()] }), new Paragraph({ text: T('Índice', 'Contents', lang), heading: HeadingLevel.HEADING_1 }), new TableOfContents(T('Índice', 'Contents', lang), { hyperlink: true, headingStyleRange: '1-2' })];
}
const pack = async (children: Block[], meta: ReportMeta, outPath: string) => {
  mkdirSync(dirname(outPath), { recursive: true });
  const doc = new Document({ creator: 'Filmlink', title: meta.title, features: { updateFields: true }, sections: [{ children }] });
  writeFileSync(outPath, await Packer.toBuffer(doc));
};

export async function generateNodeReportDocx(r: NodesResult, pt: PageTexts, meta: ReportMeta, outPath: string): Promise<void> {
  REPORT_LANG = meta.lang;
  const lang = meta.lang, b: Block[] = [...cover(meta, r)], by = (id: string) => r.reportPlan.blocks.find(x => x.id === id);
  const lg = (pt.get('technical//1') ?? []).find(s => s.id === 'logline');
  b.push(h1(T('Visión de conjunto', 'Overview', lang)), ...(lg ? quote(lg.texto, 'Logline') : []), ...sectionsOf(pt, 'technical//1', ['logline']), ...dataOf(r, 'technical//1', lang));
  if (pt.has('compare//1')) b.push(h1(T('Análisis comparativo y posicionamiento', 'Comparative analysis and positioning', lang)), ...sectionsOf(pt, 'compare//1'), ...dataOf(r, 'compare//1', lang));
  if (pt.has('cinema//1')) b.push(h1(T('Lectura cinematográfica', 'Cinematic reading', lang)), ...sectionsOf(pt, 'cinema//1'), ...dataOf(r, 'cinema//1', lang));
  b.push(h1(T('Sinopsis y escaleta', 'Synopsis and outline', lang)), ...sectionsOf(pt, 'synopsis//1'), ...dataOf(r, 'synopsis//1', lang));
  const out = pt.get('synopsis//outline') ?? []; if (out.length) b.push(h2(T('Escaleta: capítulo a capítulo', 'Outline: chapter by chapter', lang)), ...out.flatMap(s => [h3(`${Number.isFinite(Number(s.id)) ? s.id + '. ' : ''}${s.titulo || r.chapters[Number(s.id) - 1]?.title || ''}`), para(s.texto)]));
  if (pt.has('rhythm//1')) b.push(h1(T('Ritmo: dónde un bloque funcionaría mejor', 'Rhythm: where a block would work better', lang)), ...sectionsOf(pt, 'rhythm//1'), ...dataOf(r, 'rhythm//1', lang));
  const people = (id: string, title: string, key: string) => { const sh = by(id)?.sheets ?? []; if (!sh.length) return; b.push(h1(title)); sh.forEach((s, i) => { const d = r.dossiers.find(x => x.name === s.name); b.push(i ? new Paragraph({ children: [new PageBreak()] }) : new Paragraph({}), new Paragraph({ text: clean(s.name), heading: HeadingLevel.HEADING_2, spacing: { after: 120 } }), ...(d?.introduced.line ? quote(d.introduced.line, `${T('Primera aparición', 'First appearance', lang)} · p. ${d.introduced.page}`) : []), ...(pt.get(`${key}/${s.name}`) ?? []).flatMap(x => [h3(x.titulo || x.id), ...prose(x.texto)]), ...dataOf(r, `${key}/${s.name}`, lang)); }); };
  people('principals', T('Personajes principales', 'Principal characters', lang), 'principals'); people('secondaries', T('Personajes secundarios', 'Secondary characters', lang), 'secondaries');
  if (pt.has('network//1')) b.push(h1(T('Mapa de relaciones', 'Relationship map', lang)), ...sectionsOf(pt, 'network//1'), ...dataOf(r, 'network//1', lang));
  b.push(h1(T('Mundo y ubicaciones', 'World and locations', lang)), ...sectionsOf(pt, 'world//frame'), ...dataOf(r, 'world//frame', lang));
  for (const s of by('world')?.sheets ?? []) b.push(new Paragraph({ text: clean(s.name), heading: HeadingLevel.HEADING_2, spacing: { before: 360, after: 120 } }), ...(pt.get(`world/${s.name}`) ?? []).flatMap(x => [h3(x.titulo || x.id), ...prose(x.texto)]), ...dataOf(r, `world/${s.name}`, lang));
  for (const [key, title] of [['themes//all', T('Temas, símbolos y subtexto profundo', 'Themes, symbols and deep subtext', lang)], ['strengths//all', T('Fortalezas y elementos potentes', 'Strengths and powerful elements', lang)], ['weaknesses//all', T('Debilidades, diagnóstico y plan de mejora', 'Weaknesses, diagnosis and improvement plan', lang)]] as const)
    if (pt.has(key)) b.push(h1(title), ...sectionsOf(pt, key), ...dataOf(r, key, lang));
  if (pt.has('conclusion//1')) b.push(h1(T('Conclusiones y valoración global', 'Conclusions and global assessment', lang)), ...sectionsOf(pt, 'conclusion//1'), ...dataOf(r, 'conclusion//1', lang));
  await pack(b, meta, outPath);
}

export async function generateCompletionDocx(r: NodesResult, plan: FillPlan, texts: Map<string, FillText>, pt: PageTexts, meta: ReportMeta, outPath: string): Promise<void> {
  REPORT_LANG = meta.lang;
  const lang = meta.lang, cb = r.completion, b: Block[] = [...cover(meta, r)];
  b.push(h1(T('Dónde se detiene la historia', 'Where the story stops', lang)), para(`${T('Capítulo', 'Chapter', lang)} ${cb.endsAt.chapter} «${cb.endsAt.chapterTitle}» · ${T('página', 'page', lang)} ${cb.endsAt.page}`, { italic: true }), ...sectionsOf(pt, 'completion//state'), ...dataOf(r, 'completion//state', lang));
  b.push(table(['#', T('Pieza', 'Piece', lang), T('Va tras', 'Goes after', lang)], plan.fills.map(f => [String(f.order), texts.get(f.id)?.plan?.titulo ? `${f.label}: ${texts.get(f.id)!.plan!.titulo}` : f.label, f.afterTitle ? `«${f.afterTitle}»` : '—'])));
  plan.fills.forEach(f => { const ft = texts.get(f.id), pl = ft?.plan;
    b.push(h1(`${f.order}. ${pl?.titulo ? `${f.label}: ${pl.titulo}` : f.label}`), ...(pl ? [h2(T('Función en la estructura', 'Function in the structure', lang)), ...prose(pl.funcion)] : []), ...dataTable(fillData(r, f, lang), lang, T('Datos de esta pieza', 'Data of this piece', lang)));
    if (pl) { b.push(h2(T('Momentos, en orden', 'Beats, in order', lang)), ...pl.beats.map(x => new Paragraph({ numbering: undefined, bullet: { level: 0 }, spacing: { after: 80 }, children: [new TextRun({ text: clean(x), font, size: 22 })] })));
      const hilos = pl.hilos.filter(h => !hasJargon(`${h.hilo} ${h.como}`));
      if (hilos.length) b.push(h2(T('Hilos que cierra o avanza', 'Threads it closes or advances', lang)), table([T('Hilo', 'Thread', lang), T('Cómo', 'How', lang)], hilos.map(h => [h.hilo, h.como])));
      if (pl.cierre) b.push(h2(T('Con qué termina', 'How it ends', lang)), ...prose(pl.cierre));
      if (pl.continuidad.length) b.push(h2(T('Continuidad que hay que respetar', 'Continuity to respect', lang)), ...pl.continuidad.map(x => new Paragraph({ bullet: { level: 0 }, spacing: { after: 80 }, children: [new TextRun({ text: clean(x), font, size: 22 })] }))); }
    if (ft?.draft) b.push(h2(T('Borrador del comienzo', 'Draft of the opening', lang)), ...prose(ft.draft), para(T('Borrador generado por el modelo a partir de lo escrito; punto de partida para revisar y reescribir.', 'Draft generated by the model; a starting point to revise and rewrite.', lang), { italic: true, size: 16 })); });
  await pack(b, meta, outPath);
}

/** one door for the three choices of the download: PDF, Word, or both. `base` has no extension. */
export async function deliverReport(kind: 'analysis' | 'completion', format: DownloadFormat, base: string, args: { r: NodesResult; pt: PageTexts; meta: ReportMeta; plan?: FillPlan; fills?: Map<string, FillText> }): Promise<string[]> {
  const files: string[] = [], { r, meta } = args;
  // one pipeline for both formats: titles claimed once across the whole document, nothing printed as a placeholder (see doc-pipeline.ts)
  const shaped = kind === 'analysis' ? shapeReport(r, args.pt, meta.lang, { title: meta.title }) : shapeCompletion(r, args.pt, meta.lang), pt = shaped.pt;
  console.log(`[doc-pipeline] ${kind}: ${shaped.audit.pages} pages planned, ${shaped.audit.titlesRenamed} repeated titles renamed, ${shaped.audit.sectionsDropped} empty sections dropped`);
  if (format !== 'docx') { const f = `${base}.pdf`; await (kind === 'analysis' ? generateNodeReportPdf(r, pt, meta, f) : generateCompletionPdf(r, args.plan!, args.fills ?? new Map(), pt, meta, f)); files.push(f); }
  if (format !== 'pdf') { const f = `${base}.docx`; await (kind === 'analysis' ? generateNodeReportDocx(r, pt, meta, f) : generateCompletionDocx(r, args.plan!, args.fills ?? new Map(), pt, meta, f)); files.push(f); }
  return files;
}

/**
 * The corrected manuscript as a Word file the author keeps working on, set like a book.
 *
 *  · what changed is RED, and every change carries a comment (Word's own comment balloon) that says what stood there before and what kind of change it is;
 *  · the title page, the dedication, the epigraph and the credits each have a page of their own, then the index (built by Word from the chapters), then every chapter opens on a new page;
 *  · what stood before the first chapter was not edited and is shown as the author wrote it.
 * The differences are found word by word between each passage and what came back for it; nothing is taken from a model's own list of corrections.
 */
type PassagePair = { original: string; corrected: string };
const RED = 'C00000', CHAPTER = /^(?:chapter|cap[ií]tulo|cap\.|parte|part|libro|book|pr[oó]logo|prologue|ep[ií]logo|epilogue)\s*(?:\d+|[ivxlcdm]+|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|one|two|three|four|five|six|seven|eight|nine|ten)\b.{0,70}$/i;
const plain = (w: string) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]/g, '');
function lev(a: string, b: string): number { if (a === b) return 0; const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n); let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }

interface Change { from: number; to: number; before: string; kind: string; red: boolean }
interface Head { len: number; level: 1 | 2; text: string }
const normTitle = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
/** the words of `corr`, each with the change group it belongs to (word-level LCS against `orig`; groups closer than three words are merged so a comment covers one edit, not a flicker) */
function diffWords(orig: string, corr: string, chapters: Set<string>, parts: Set<string>): { words: { w: string; sp: string }[]; changes: Change[]; heads: Map<number, Head> } {
  const AT = [...orig.matchAll(/(\S+)(\s*)/g)].map(m => ({ w: m[1], sp: m[2] })), A = AT.map(x => x.w), B = [...corr.matchAll(/(\S+)(\s*)/g)].map(m => ({ w: m[1], sp: m[2] })), n = A.length, m = B.length;
  const dp = new Uint16Array((n + 1) * (m + 1)), W = m + 1;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i * W + j] = A[i] === B[j].w ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
  type Op = { t: 'eq' | 'ins' | 'del'; i: number; j: number };
  const ops: Op[] = []; let i = 0, j = 0;
  while (i < n && j < m) { if (A[i] === B[j].w) { ops.push({ t: 'eq', i, j }); i++; j++; } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) { ops.push({ t: 'del', i, j }); i++; } else { ops.push({ t: 'ins', i, j }); j++; } }
  while (i < n) ops.push({ t: 'del', i: i++, j }); while (j < m) ops.push({ t: 'ins', i, j: j++ });
  // groups of consecutive non-equal operations, merged when only one or two equal words separate them
  const groups: { from: number; to: number; del: string[]; ins: boolean }[] = []; let cur: (typeof groups)[number] | null = null, gap = 0;
  for (const o of ops) {
    if (o.t === 'eq') { if (cur) { gap++; if (gap > 2) { groups.push(cur); cur = null; gap = 0; } } continue; }
    if (!cur) cur = { from: o.t === 'ins' ? o.j : Math.min(o.j, m - 1), to: o.t === 'ins' ? o.j : Math.min(o.j, m - 1), del: [], ins: false }; else gap = 0;
    if (o.t === 'ins') { cur.ins = true; cur.from = Math.min(cur.from, o.j); cur.to = Math.max(cur.to, o.j); } else { cur.del.push(A[o.i]); cur.to = Math.max(cur.to, Math.min(o.j, m - 1)); }
  }
  if (cur) groups.push(cur);
  const changes: Change[] = groups.map(g => {
    const inserted = B.slice(g.from, g.to + 1).map(x => x.w).join(' '), before = g.del.join(' '), a = plain(before), c = plain(inserted);
    const kind = !before ? 'adición' : !g.ins ? 'supresión' : a === c ? 'puntuación o mayúsculas' : lev(a, c) <= Math.max(2, Math.round(Math.max(a.length, c.length) * 0.25)) ? 'ortografía o concordancia' : 'reescritura de estilo';
    return { from: g.from, to: Math.max(g.from, g.to), before, kind, red: g.ins };
  });
  // the headings: lines of the ORIGINAL that are titles from the book's index (or «Chapter 3»), carried to the edited text through the alignment, so they are found even when the edit flattened the lines
  const a2b = new Map<number, number>(); for (const o of ops) if (o.t === 'eq') a2b.set(o.i, o.j);
  const heads = new Map<number, Head>();
  for (let i0 = 0; i0 < n; i0++) {
    if (i0 > 0 && !/\n/.test(AT[i0 - 1].sp)) continue;
    for (let L = 1; L <= 8 && i0 + L <= n; L++) {
      if (!/\n/.test(AT[i0 + L - 1].sp) && i0 + L < n) continue;
      const txt = AT.slice(i0, i0 + L).map(x => x.w).join(' '), nt = normTitle(txt), lvl: 1 | 2 | 0 = parts.has(nt) ? 1 : (chapters.has(nt) || CHAPTER.test(txt)) ? 2 : 0;
      const j0 = a2b.get(i0), j1 = a2b.get(i0 + L - 1);
      if (lvl && j0 !== undefined && j1 === j0 + L - 1) { heads.set(j0, { len: L, level: lvl, text: txt.replace(/^[·•*\s]+|[·•*\s]+$/g, '') }); i0 += L - 1; break; }
    }
  }
  return { words: B, changes, heads };
}

export async function generateProofreadDocx(result: { corrected_text: string; summary: string; corrections: { original: string; corrected: string; type: string; note: string }[]; language?: string; passages?: PassagePair[]; front?: { dedication?: string; epigraph?: string; credits?: string; other: string[] }; chapterTitles?: string[]; partTitles?: string[] }, title: string, outPath: string): Promise<void> {
  const lang = (result.language ?? 'es').toLowerCase().startsWith('en') ? 'en' : 'es'; REPORT_LANG = lang;
  const centred = (t: string, o: { size?: number; italics?: boolean; before?: number; bold?: boolean; color?: string } = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: o.before ?? 0, after: 200, line: 340 }, children: [new TextRun({ text: clean(t), font, size: o.size ?? 24, italics: o.italics, bold: o.bold, color: o.color })] });
  const page = (): Paragraph => new Paragraph({ children: [new PageBreak()] });
  // Every page of the front matter is a SECTION of its own, centred on the page (that is how a book sets a title page, a dedication or an epigraph); the body is top-aligned.
  const secs: { center: boolean; kids: Block[] }[] = []; let b: Block[] = [], center = true;
  const cut = (nextCenter: boolean) => { if (b.length) secs.push({ center, kids: b }); b = []; center = nextCenter; };
  const f = result.front, authorLines = (f?.other ?? []).filter(x => x.split(/\s+/).length <= 12).slice(0, 2);
  b.push(centred(title, { size: 80, bold: true }), centred(T('Manuscrito corregido', 'Corrected manuscript', lang), { size: 28, italics: true, color: '666666' }), ...authorLines.map(x => centred(x, { size: 26 })),
    centred(T('En rojo, lo que ha cambiado. Cada cambio lleva un comentario con el texto original y el tipo de corrección.', 'In red, what changed. Every change carries a comment with the original text and the kind of correction.', lang), { size: 18, italics: true, color: '888888', before: 1400 }));
  if (f?.dedication) { cut(true); b.push(centred(f.dedication, { size: 26, italics: true })); }
  if (f?.epigraph) { cut(true); b.push(...f.epigraph.split('\n').map((l, i, a) => centred(l, { size: i === a.length - 1 ? 20 : 25, italics: i !== a.length - 1, before: i === a.length - 1 ? 240 : 0 }))); }
  if (f?.credits) { cut(true); b.push(...f.credits.split('\n').map(l => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 80 }, children: [new TextRun({ text: clean(l), font: 'Calibri', size: 17, color: '666666' })] }))); }
  cut(false); b.push(new Paragraph({ text: T('Índice', 'Contents', lang), heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER, spacing: { after: 400 } }), new TableOfContents(T('Índice', 'Contents', lang), { hyperlink: true, headingStyleRange: '1-2' }));
  cut(false);

  // ── the book: every passage diffed against what it was, chapters opened on a page of their own ──
  const comments: { id: number; author: string; initials: string; date: Date; children: Paragraph[] }[] = [];
  const passages: PassagePair[] = result.passages?.length ? result.passages : [{ original: result.corrected_text, corrected: result.corrected_text }];
  let first = true;
  for (const ps of passages) {
    const chapters = new Set((result.chapterTitles ?? []).map(normTitle).filter(Boolean)), parts = new Set((result.partTitles ?? []).map(normTitle).filter(Boolean));
    const { words, changes, heads } = diffWords(ps.original, ps.corrected, chapters, parts);
    const startAt = new Map<number, Change>(), endAt = new Map<number, Change>(); changes.forEach(c => { startAt.set(c.from, c); endAt.set(c.to, c); });
    const ids = new Map<Change, number>(); let kids: (TextRun | CommentRangeStart | CommentRangeEnd)[] = [], paraText = '';
    const flush = () => {
      const t = paraText.trim(); if (!t) { kids = []; paraText = ''; return; }
      b.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, indent: { firstLine: 360 }, spacing: { after: 100, line: 330 }, children: kids }));
      first = false; kids = []; paraText = '';
    };
    for (let k = 0; k < words.length; k++) {
      const hd = heads.get(k) ?? null;
      if (hd) {
        flush(); const sub = words[k + hd.len] && /^\(\s*[\d\p{L}.\- ]{2,24}\)$/u.test(words[k + hd.len].w) && /\n/.test(words[k + hd.len].sp) ? words[k + hd.len].w : '';
        if (hd.level === 1) { cut(true); b.push(new Paragraph({ text: clean(hd.text), heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { after: 200 } })); if (sub) b.push(centred(sub, { size: 22, italics: true, color: '666666' })); cut(false); }
        else { b.push(new Paragraph({ text: clean(hd.text), heading: HeadingLevel.HEADING_2, alignment: AlignmentType.CENTER, pageBreakBefore: !first, spacing: { before: 2200, after: sub ? 120 : 520 } })); if (sub) b.push(centred(sub, { size: 22, italics: true, color: '666666' })); }
        first = false; k += hd.len + (sub ? 1 : 0) - 1; continue;
      }
      const x = words[k], st = startAt.get(k), en = endAt.get(k), para = /\n\s*\n/.test(x.sp);
      if (st) { const id = comments.length; ids.set(st, id); comments.push({ id, author: 'Filmlink', initials: 'A', date: new Date(), children: [new Paragraph({ children: [new TextRun({ text: `${st.before ? 'Antes: «' + clean(st.before).slice(0, 380) + '». ' : ''}Tipo: ${st.kind}.`, size: 18 })] })] }); kids.push(new CommentRangeStart(id)); }
      const ch = [...startAt.values()].find(c => c.from <= k && k <= c.to);
      kids.push(new TextRun({ text: x.w + (para ? '' : ' '), font, size: 22, color: ch?.red ? RED : undefined })); paraText += x.w + ' ';
      if (en) kids.push(new CommentRangeEnd(ids.get(en)!), new TextRun({ children: [new CommentReference(ids.get(en)!)] }));
      if (para) flush();
    }
    flush();
  }
  if (!result.passages?.length && result.corrections.length) b.push(h1(T('Lista de correcciones', 'List of corrections', lang)), table([T('Original', 'Original', lang), T('Corregido', 'Corrected', lang), T('Tipo', 'Type', lang), T('Motivo', 'Reason', lang)], result.corrections.map(c => [c.original, c.corrected, c.type, c.note])));
  mkdirSync(dirname(outPath), { recursive: true });
  const doc = new Document({ creator: 'Filmlink', title, features: { updateFields: true }, comments: { children: comments }, styles: { default: { document: { run: { font, size: 22 } } } }, sections: (cut(false), secs).map(x => ({ properties: { verticalAlign: x.center ? VerticalAlign.CENTER : VerticalAlign.TOP }, children: x.kids })) });
  writeFileSync(outPath, await Packer.toBuffer(doc));
}

/**
 * An adaptation as a Word file the author keeps writing in: a screenplay set the way a script is (scene headings in bold capitals, character cues and dialogue indented, transitions to the right,
 * in Courier) or a novel with its parts and chapters as headings. One of the tools offered in Word, with the correction: both are texts you go on editing.
 */
export async function generateAdaptationDocx(result: { adapted_text: string; mode: string; analysis?: { title?: string } }, outPath: string): Promise<void> {
  const title = result.analysis?.title || 'Adaptación', isScript = result.mode === 'novel-to-screenplay', mono = 'Courier New';
  const run = (t: string, o: { bold?: boolean } = {}) => new TextRun({ text: t, font: mono, size: 24, bold: o.bold });
  const b: Block[] = [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 3600, after: 200 }, children: [new TextRun({ text: clean(title).toUpperCase(), font: isScript ? mono : font, size: 52, bold: true })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: isScript ? 'Guion cinematográfico' : 'Novela', font: isScript ? mono : font, size: 24, color: '666666' })] }), new Paragraph({ children: [new PageBreak()] })];
  if (isScript) {
    let dialogue = false;
    for (const raw of result.adapted_text.split('\n')) {
      const t = clean(raw).trim();
      if (!t) { dialogue = false; b.push(new Paragraph({ spacing: { after: 120 }, children: [] })); continue; }
      const slug = /^(\d+[A-Z]?\.?\s+)?(INT\.|EXT\.|INT\/EXT\.|I\/E\.|INT |EXT )/i.test(t), trans = /^(CUT TO:|SMASH CUT:|FADE TO:|FADE OUT\.?|FADE IN:|DISSOLVE TO:|MATCH CUT:)$/i.test(t);
      const cue = !slug && !trans && t.length < 40 && /^[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ\s\d.'’-]+(\s*\((V\.O\.|O\.S\.|O\.C\.|CONT'D|cont'd)\))?$/.test(t), paren = t.startsWith('(') && t.endsWith(')');
      if (slug)  { dialogue = false; b.push(new Paragraph({ spacing: { before: 280, after: 120 }, children: [run(t.toUpperCase(), { bold: true })] })); }
      else if (trans) { dialogue = false; b.push(new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { after: 160 }, children: [run(t.toUpperCase())] })); }
      else if (cue)   { dialogue = true; b.push(new Paragraph({ indent: { left: 3000 }, spacing: { before: 160 }, keepNext: true, children: [run(t.toUpperCase(), { bold: true })] })); }
      else if (paren && dialogue) b.push(new Paragraph({ indent: { left: 2300 }, keepNext: true, children: [run(t)] }));
      else if (dialogue) b.push(new Paragraph({ indent: { left: 1440, right: 1440 }, spacing: { after: 60 }, children: [run(t)] }));
      else b.push(new Paragraph({ spacing: { after: 140 }, children: [run(t)] }));
    }
  } else {
    const strip = (x: string) => x.replace(/^#{1,6}\s*/, '').replace(/\*\*/g, '').replace(/^\s*[-—*]{3,}\s*$/, '').trim();
    const chapter = /^(Cap[íi]tulo|Chapter|Chapitre|Kapitel)\s+[\dIVXLCMÍ]+/i, act = /^(Acto|Act|Acte|Parte|Part|Libro|Book)\s+[\dIVXLCMÍ]+/i;
    for (const block of result.adapted_text.split(/\n{2,}/)) {
      const t = clean(strip(block)); if (!t || /^a novel$/i.test(t) || t === clean(title)) continue;   // the cover already says it: no English «A Novel» line, no repeated title
      if (act.test(t) && t.length < 60) b.push(h1(t));
      else if (chapter.test(t) && t.length < 80) b.push(h2(t));
      else b.push(...prose(t));
    }
  }
  await pack(b, { title, lang: 'es' } as ReportMeta, outPath);
}
