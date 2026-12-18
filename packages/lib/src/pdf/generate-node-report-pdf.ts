/**
 * generate-node-report-pdf.ts — the report of the node engine, laid out for the wider plan (40+ pages).
 *
 * One PDF page per page of the plan: a principal character has its three pages, a secondary its two, a place one, every theme / strength / weakness one.
 * Each page carries what the engine measured (panels, tables, charts) and, where the plan marks it, the prose the model wrote from that evidence.
 * Nothing in here is decided by a model: the numbers, the tables, the curves and the diagrams come from the map.
 */
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync } from 'fs';
import { dirname } from 'path';
import type { NodesResult, Dossier } from '@/lib/nodes/engine';
import type { FillPlan, FillText } from '@/lib/nodes/completion-writer';
import type { PageTexts } from '@/lib/nodes/report-writer';
import { scrubEngine, hasJargon } from '@/lib/nodes/scrub';
import { pageData, fillData, type Stat } from '@/lib/nodes/doc-pipeline';

const INK = '#1A1A1A', DARK = '#333333', GRAY = '#6B6B6B', LIGHT = '#9A9A9A', RULE = '#E3E3E3', CARD = '#F6F5F2', ACCENT = '#2C2C2C', RED = '#8E2B2B', BLUE = '#2F4B6E', GREEN = '#3E6B4F', GOLD = '#9A7B2F';
const PW = 595.28, PH = 841.89, ML = 62, MR = 62, MT = 78, MB = 66, CW = PW - ML - MR, BOTTOM = PH - MB;
const SANS = 'Helvetica', SANSB = 'Helvetica-Bold', SERIF = 'Times-Roman', SERIFB = 'Times-Bold', SERIFI = 'Times-Italic';

/** the language of the work and of its report; the fixed labels exist in all of them (pdf-labels.json), the text is written by the model in the work's own language */
export type ReportLang = 'es' | 'en' | 'fr' | 'de' | 'pt' | 'it';
export interface ReportMeta { title: string; subtitle?: string; lang: ReportLang; kind?: 'analysis' | 'completion' }
let REPORT_LANG: ReportLang = 'es';
const clean = (s: string) => scrubEngine(s ?? '', REPORT_LANG).replace(/\*\*|__|`|^#+\s*/gm, '').replace(/(^|[\s(«“"'])\*([^*\n]+)\*(?=$|[\s.,;:!?)»”"'])/g, '$1$2').replace(/[→⇒➜]/g, '->').replace(/≈/g, '~').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[●◉◐○✓✅]/g, '·').replace(/​/g, '').replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ–—‘’“”…•]/g, '');
import LABELS from './pdf-labels.json';
const DICT = LABELS as Record<string, Record<string, string>>;
/** a fixed label in the language of the report: Spanish and English are written in place; the rest come from the label table, English when a label is missing */
const T = (es: string, en: string, lang: string) => lang === 'es' ? es : lang === 'en' ? en : (DICT[lang]?.[es] ?? en);
/** the engine's own words (enumerations and evidence sentences) in the language of the report */
const ES_WORDS: Record<string, string> = { steady: 'estable', escalates: 'escala', eases: 'se relaja', darkens: 'se oscurece', brightens: 'se aclara', converging: 'se acercan', diverging: 'se alejan', companions: 'compañeros', crossing: 'se cruzan', contained: 'uno dentro del otro', apart: 'separados',
  'violent / dark': 'violento / oscuro', tense: 'tenso', 'tender / bright': 'tierno / luminoso', calm: 'en calma', turbulent: 'turbulento', neutral: 'neutro', 'constant motif': 'motivo constante', burst: 'estallido', fades: 'se apaga', builds: 'crece', 'mid-book arc': 'arco central', recurring: 'recurrente',
  place: 'lugar', object: 'objeto', action: 'acción', element: 'elemento', character: 'personaje', native: 'nativo', regular: 'habitual', visitor: 'visita', transformation: 'transformación', structure: 'estructura', rhythm: 'ritmo', world: 'mundo', voice: 'voz', repetition: 'repetición', pace: 'ritmo', presence: 'presencia', relations: 'relaciones', identity: 'identidad', theme: 'tema',
  'run together': 'van juntos', nested: 'uno dentro del otro', 'flow together': 'fluyen juntos', alternate: 'se alternan', independent: 'independientes', 'a hands over to b': 'a cede el relevo a b', 'b hands over to a': 'b cede el relevo a a' };
const tr = (w: string, lang: string) => lang === 'en' ? w : ES_WORDS[w] ?? w;
const trEv = (s: string, lang: string) => lang === 'en' ? s : s.replace(/^above (.+?) \((.+?)\)$/, 'por encima de $1 ($2)').replace(/addressed with deference ×(\d+)/, 'tratado con deferencia ×$1').replace(/named before the others it shares sentences with/, 'nombrado antes que los demás con quienes comparte frases');
const BOND = (b: string, lang: string) => ({ hostile: T('hostil', 'hostile', lang), strained: T('tenso', 'strained', lang), warm: T('cálido', 'warm', lang), calm: T('en calma', 'calm', lang) } as Record<string, string>)[b] ?? b;
const BONDC: Record<string, string> = { hostile: RED, strained: GOLD, warm: GREEN, calm: BLUE };

type Doc = PDFKit.PDFDocument;
interface Ctx { doc: Doc; r: NodesResult; meta: ReportMeta; pt: PageTexts; y: number; head: [string, string]; toc: { label: string; page: number; level: number }[]; reportPages?: number;
  /** the kind of page being drawn (what pageData reads), and whether it counts as a page of the body */ key?: string; body?: boolean; thin: { index: number; key?: string; y: number }[] }

/** a page that closes with nothing but its heading is noted, to be given its measured figures before the document is finished */
function noteIfThin(c: Ctx) { if (c.body && c.y - MT < 96) c.thin.push({ index: c.doc.bufferedPageRange().count - 1, key: c.key, y: c.y }); }
function newPage(c: Ctx, left: string, right = '') {
  noteIfThin(c); c.doc.addPage(); c.head = [left, right]; c.y = MT; c.key = undefined; c.body = true;
}
function ensure(c: Ctx, h: number) { if (c.y + h > BOTTOM) { newPage(c, c.head[0], c.head[1]); } }

// ── text ───────────────────────────────────────────────────────────────
function label(c: Ctx, text: string, color = GRAY) { ensure(c, 24); c.doc.font(SANSB).fontSize(7.6).fillColor(color).text(clean(text).toUpperCase(), ML, c.y, { width: CW, characterSpacing: 1.1 }); c.y = c.doc.y + 4; }
function h2(c: Ctx, text: string) { ensure(c, 40); c.doc.rect(ML, c.y + 1, 2.6, 14).fill(ACCENT); c.doc.font(SANSB).fontSize(12.5).fillColor(INK).text(clean(text), ML + 12, c.y, { width: CW - 12 }); c.y = c.doc.y + 7; }
function prose(c: Ctx, text: string, opts: { size?: number; italic?: boolean; color?: string; gap?: number } = {}) {
  const size = opts.size ?? 10.6;
  for (const raw of clean(text).split(/\n\s*\n/)) {
    const p = raw.trim(); if (!p) continue;
    if (/^- /m.test(p) && p.split('\n').every(l => /^- /.test(l.trim()))) { for (const l of p.split('\n')) bullet(c, l.replace(/^\s*- /, ''), size); c.y += 3; continue; }
    ensure(c, size * 3.4);
    c.doc.font(opts.italic ? SERIFI : SERIF).fontSize(size).fillColor(opts.color ?? DARK).text(p.replace(/\n/g, ' '), ML, c.y, { width: CW, align: 'justify', lineGap: 3.4 });
    c.y = c.doc.y + (opts.gap ?? 7);
  }
}
function bullet(c: Ctx, text: string, size = 10.2) { ensure(c, size * 2.6); c.doc.font(SERIF).fontSize(size).fillColor(DARK).text('•', ML + 4, c.y, { width: 10 }); c.doc.text(clean(text), ML + 18, c.y, { width: CW - 18, align: 'justify', lineGap: 3 }); c.y = c.doc.y + 3.5; }
function quote(c: Ctx, text: string, src = '') { if (!text) return; ensure(c, 56); const h = c.doc.font(SERIFI).fontSize(10.4).heightOfString(clean(text), { width: CW - 26, lineGap: 3 }); c.doc.rect(ML, c.y, 2.2, h + 4).fill(LIGHT); c.doc.font(SERIFI).fontSize(10.4).fillColor(GRAY).text(clean(text), ML + 12, c.y + 1, { width: CW - 26, lineGap: 3 }); c.y = c.doc.y + 2; if (src) { c.doc.font(SANS).fontSize(7.6).fillColor(LIGHT).text(clean(src), ML + 12, c.y, { width: CW - 26 }); c.y = c.doc.y; } c.y += 8; }
function note(c: Ctx, text: string) { ensure(c, 28); c.doc.font(SANS).fontSize(7.8).fillColor(LIGHT).text(clean(text), ML, c.y, { width: CW, lineGap: 2 }); c.y = c.doc.y + 6; }

// ── what the engine measured: every page carries it ──────────────────────────────────────────────────────────
/** a list of measured shares, each with its figure and a bar: the data of the page, whatever the model wrote */
function statPanel(c: Ctx, rows: Stat[], title = T('Datos medidos', 'Measured data', c.meta.lang)) {
  if (!rows.length) return;
  ensure(c, 44 + Math.min(rows.length, 2) * 28); label(c, title, ACCENT);
  for (const s of rows) {
    ensure(c, 30);
    c.doc.font(SERIFB).fontSize(15).fillColor(INK).text(`${s.pct}%`, ML, c.y, { width: 46, lineBreak: false });
    c.doc.font(SANS).fontSize(9).fillColor(DARK).text(clean(s.label), ML + 52, c.y + 2, { width: CW - 52 });
    const yb = Math.max(c.y + 21, c.doc.y + 3);
    c.doc.rect(ML + 52, yb, CW - 52, 2).fill(RULE); c.doc.rect(ML + 52, yb, (CW - 52) * s.pct / 100, 2).fill(ACCENT);
    c.y = yb + 9;
  }
  c.y += 4;
}
/** the figures of a page of the report (see doc-pipeline.ts) */
function dataPanel(c: Ctx, key: string) { c.key = key; statPanel(c, pageData(c.r, key, c.meta.lang)); }

// ── panels and tables ───────────────────────────────────────────────────────
function kv(c: Ctx, rows: [string, string][], cols = 2) {
  const w = CW / cols, rowsPer = Math.ceil(rows.length / cols), h = rowsPer * 17 + 14; ensure(c, h + 6);
  c.doc.roundedRect(ML, c.y, CW, h, 3).fill(CARD);
  rows.forEach(([k, v], i) => { const col = Math.floor(i / rowsPer), row = i % rowsPer, x = ML + 12 + col * w, y = c.y + 9 + row * 17; c.doc.font(SANS).fontSize(7.4).fillColor(LIGHT).text(clean(k).toUpperCase(), x, y, { width: w - 18, characterSpacing: 0.6, lineBreak: false }); c.doc.font(SANSB).fontSize(9).fillColor(INK).text(clean(v), x + (w - 18) * 0.46, y - 1, { width: (w - 18) * 0.54, lineBreak: false, ellipsis: true }); });
  c.y += h + 9;
}
function table(c: Ctx, head: string[], rows: string[][], widths: number[], opts: { colors?: (string | undefined)[][]; size?: number } = {}) {
  const size = opts.size ?? 8.6, tot = widths.reduce((a, b) => a + b, 0), W = widths.map(w => w / tot * CW);
  const drawHead = () => { ensure(c, 30); let x = ML; head.forEach((hd, i) => { c.doc.font(SANSB).fontSize(7.2).fillColor(GRAY).text(clean(hd).toUpperCase(), x, c.y, { width: W[i] - 6, characterSpacing: 0.5, lineBreak: false }); x += W[i]; }); c.y += 14; c.doc.moveTo(ML, c.y - 3).lineTo(ML + CW, c.y - 3).strokeColor(RULE).lineWidth(0.7).stroke(); };
  drawHead();
  rows.forEach((row, ri) => {
    const heights = row.map((cell, i) => c.doc.font(SANS).fontSize(size).heightOfString(clean(cell), { width: W[i] - 6 })), h = Math.max(...heights) + 7;
    if (c.y + h > BOTTOM) { newPage(c, c.head[0], c.head[1]); drawHead(); }
    if (ri % 2 === 0) c.doc.rect(ML - 3, c.y - 2, CW + 6, h).fill('#FAFAF8');
    let x = ML; row.forEach((cell, i) => { c.doc.font(i === 0 ? SANSB : SANS).fontSize(size).fillColor(opts.colors?.[ri]?.[i] ?? (i === 0 ? INK : DARK)).text(clean(cell), x, c.y + 1, { width: W[i] - 6 }); x += W[i]; });
    c.y += h;
  });
  c.y += 8;
}

// ── charts ────────────────────────────────────────────────────────────────
function lineChart(c: Ctx, series: { name: string; pts: number[]; color: string; dash?: boolean }[], opts: { h?: number; xLabels?: string[]; marks?: number[]; yMax?: number } = {}) {
  const h = opts.h ?? 120, w = CW; ensure(c, h + 34); const x0 = ML, y0 = c.y + 6, n = Math.max(...series.map(s => s.pts.length)), ymax = opts.yMax ?? 100;
  c.doc.rect(x0, y0, w, h).fill('#FBFBFA');
  for (const g of [0.25, 0.5, 0.75]) c.doc.moveTo(x0, y0 + h * g).lineTo(x0 + w, y0 + h * g).strokeColor(RULE).lineWidth(0.4).stroke();
  const px = (i: number) => x0 + 6 + (n > 1 ? i / (n - 1) : 0.5) * (w - 12), py = (v: number) => y0 + h - 4 - Math.max(0, Math.min(1, v / ymax)) * (h - 10);
  series.forEach((s, si) => {
    if (!s.pts.length) return;
    if (si === 0) { c.doc.moveTo(px(0), y0 + h - 4); s.pts.forEach((v, i) => c.doc.lineTo(px(i), py(v))); c.doc.lineTo(px(s.pts.length - 1), y0 + h - 4).closePath().fillOpacity(0.10).fill(s.color).fillOpacity(1); }
    c.doc.save(); if (s.dash) c.doc.dash(3, { space: 3 }); c.doc.moveTo(px(0), py(s.pts[0])); s.pts.forEach((v, i) => { if (i) c.doc.lineTo(px(i), py(v)); }); c.doc.lineWidth(s.dash ? 1 : 1.4).strokeColor(s.color).stroke(); c.doc.restore();
  });
  for (const m of opts.marks ?? []) { if (m < 0 || m >= n) continue; c.doc.circle(px(m), py(series[0].pts[m] ?? 0), 2.6).fill(RED); }
  let lx = x0; series.forEach(s => { c.doc.rect(lx, y0 + h + 7, 9, 3).fill(s.color); c.doc.font(SANS).fontSize(7.4).fillColor(GRAY).text(clean(s.name), lx + 13, y0 + h + 4, { lineBreak: false }); lx += 20 + c.doc.widthOfString(clean(s.name)) + 14; });
  if (opts.xLabels?.length) { c.doc.font(SANS).fontSize(7).fillColor(LIGHT).text(opts.xLabels[0], x0 + 2, y0 + h + 4, { width: w - 4, align: 'right', lineBreak: false }); }
  c.y = y0 + h + 24;
}
function barChart(c: Ctx, values: number[], labels: string[], opts: { h?: number; color?: string; max?: number } = {}) {
  const h = opts.h ?? 90, n = values.length; ensure(c, h + 30); const x0 = ML, y0 = c.y + 4, bw = (CW - 8) / n, mx = opts.max ?? 100;
  c.doc.rect(x0, y0, CW, h).fill('#FBFBFA');
  values.forEach((v, i) => { const bh = Math.max(1, v / mx * (h - 8)); c.doc.rect(x0 + 4 + i * bw + 1, y0 + h - 4 - bh, Math.max(1, bw - 2), bh).fill(opts.color ?? ACCENT); });
  const step = Math.max(1, Math.ceil(n / 15)); labels.forEach((l, i) => { if (i % step === 0) c.doc.font(SANS).fontSize(6.4).fillColor(LIGHT).text(l, x0 + 4 + i * bw - 4, y0 + h + 3, { width: bw * step, lineBreak: false }); });
  c.y = y0 + h + 18;
}
function strip(c: Ctx, dens: number[], color = ACCENT, h = 20) { ensure(c, h + 14); const mx = Math.max(...dens, 1), bw = CW / Math.max(1, dens.length); dens.forEach((v, i) => { const bh = v ? Math.max(1.5, v / mx * h) : 0.6; c.doc.rect(ML + i * bw + 0.5, c.y + h - bh, Math.max(0.8, bw - 1), bh).fill(v ? color : RULE); }); c.y += h + 10; }
function meter(c: Ctx, items: { name: string; v: number; color: string }[]) { ensure(c, 18); let x = ML; const total = items.reduce((a, b) => a + b.v, 0) || 1; items.forEach(it => { const w = Math.max(0, it.v / total * CW); c.doc.rect(x, c.y, w, 7).fill(it.color); x += w; }); c.y += 11; let lx = ML; items.forEach(it => { const t = `${it.name} ${Math.round(it.v / total * 100)}%`; c.doc.font(SANS).fontSize(7.4).fillColor(GRAY).text(t, lx, c.y, { lineBreak: false }); lx += c.doc.widthOfString(t) + 16; }); c.y += 16; }
function sociogram(c: Ctx, nodes: { name: string; w: number }[], edges: { a: string; b: string; w: number; color: string }[], h = 250) {
  ensure(c, h + 12); const cx = ML + CW / 2, cy = c.y + h / 2, R = Math.min(CW, h) / 2 - 34, pos = new Map<string, [number, number]>();
  c.doc.rect(ML, c.y, CW, h).fill('#FBFBFA');
  nodes.forEach((n, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / nodes.length; pos.set(n.name, [cx + Math.cos(a) * R, cy + Math.sin(a) * R]); });
  const mxw = Math.max(...edges.map(e => e.w), 1);
  edges.forEach(e => { const A = pos.get(e.a), B = pos.get(e.b); if (!A || !B) return; c.doc.moveTo(A[0], A[1]).quadraticCurveTo(cx + (A[0] + B[0] - 2 * cx) * 0.25, cy + (A[1] + B[1] - 2 * cy) * 0.25, B[0], B[1]).lineWidth(0.6 + e.w / mxw * 3).strokeColor(e.color).strokeOpacity(0.7).stroke().strokeOpacity(1); });
  const mxn = Math.max(...nodes.map(n => n.w), 1);
  nodes.forEach(n => { const [x, y] = pos.get(n.name)!; const r = 4 + n.w / mxn * 8; c.doc.circle(x, y, r).fill(INK); c.doc.font(SANSB).fontSize(7.6).fillColor(INK).text(clean(n.name), x - 46, y + r + 3, { width: 92, align: 'center', lineBreak: false }); });
  c.y += h + 10;
}

// ── content ────────────────────────────────────────────────────────────────
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** the sections the model wrote for a page, in the order asked; one it did not write is left out (never a placeholder), and a page left with none shows its measured figures */
function sections(c: Ctx, key: string, defs: { id: string; title: string }[]) {
  const got = c.pt.get(key) ?? []; let drawn = 0;
  for (const d of defs) { const s = got.find(x => x.id === d.id); if (!s) continue; h2(c, s.titulo || d.title); prose(c, s.texto); drawn++; }
  if (!drawn) dataPanel(c, key);
}
const pageSections = (c: Ctx, key: string) => c.pt.get(key) ?? [];

function sheetHeader(c: Ctx, kind: string, name: string, sub: string, pageNo: number, total: number) {
  c.doc.font(SANSB).fontSize(7.8).fillColor(GRAY).text(clean(kind).toUpperCase(), ML, c.y, { characterSpacing: 1.2, lineBreak: false }); if (total > 1) c.doc.font(SANS).fontSize(7.8).fillColor(LIGHT).text(`${pageNo} / ${total}`, ML, c.y, { width: CW, align: 'right', lineBreak: false }); c.y += 14;
  c.doc.font(SERIFB).fontSize(24).fillColor(INK).text(clean(name), ML, c.y, { width: CW }); c.y = c.doc.y + 1;
  if (sub) { c.doc.font(SANS).fontSize(9).fillColor(GRAY).text(clean(sub), ML, c.y, { width: CW }); c.y = c.doc.y; }
  c.doc.moveTo(ML, c.y + 6).lineTo(ML + CW, c.y + 6).strokeColor(RULE).lineWidth(0.8).stroke(); c.y += 18;
}
const dossierOf = (r: NodesResult, name: string) => r.dossiers.find(d => d.name === name)!;
const tocAdd = (c: Ctx, label: string, level = 0) => c.toc.push({ label, page: c.doc.bufferedPageRange().count, level });

function cover(c: Ctx) {
  const { doc, r, meta } = c, lang = meta.lang; c.head = ['', '']; c.y = 0;
  doc.rect(0, 0, PW, 6).fill(INK);
  doc.font(SANSB).fontSize(9).fillColor(GRAY).text('FILMLINK', ML, 96, { characterSpacing: 3 });
  doc.font(SANS).fontSize(9).fillColor(LIGHT).text(meta.kind === 'completion' ? T('INFORME DE FINALIZACIÓN DE OBRA', 'WORK COMPLETION REPORT', lang) : T('INFORME DE ANÁLISIS DE OBRA', 'WORK ANALYSIS REPORT', lang), ML, 112, { characterSpacing: 1.6 });
  doc.font(SERIFB).fontSize(54).fillColor(INK).text(clean(meta.title), ML, 190, { width: CW, lineGap: 2 });
  if (meta.subtitle) doc.font(SERIFI).fontSize(16).fillColor(GRAY).text(clean(meta.subtitle), ML, doc.y + 8, { width: CW });
  const y = 470; doc.moveTo(ML, y - 16).lineTo(ML + CW, y - 16).strokeColor(RULE).lineWidth(0.8).stroke();
  const stats: [string, string][] = [[T('Palabras', 'Words', lang), r.words.toLocaleString(lang)], [T('Páginas', 'Pages', lang), String(r.layers)], [T('Capítulos', 'Chapters', lang), String(r.chapters.filter(x => x.kind === 'chapter').length)], [T('Personajes', 'Characters', lang), String(r.nodes.filter(n => n.kind === 'character').length)], [T('Lugares', 'Places', lang), String(r.nodes.filter(n => n.kind === 'place').length)], [T('Informe', 'Report', lang), `${c.reportPages ?? ''}`.length ? `${c.reportPages} ${T('págs.', 'pp.', lang)}` : '—']];
  stats.forEach(([k, v], i) => { const x = ML + (i % 3) * (CW / 3), yy = y + Math.floor(i / 3) * 66; doc.font(SERIFB).fontSize(30).fillColor(INK).text(v, x, yy, { width: CW / 3 - 10 }); doc.font(SANS).fontSize(8).fillColor(GRAY).text(k.toUpperCase(), x, yy + 36, { characterSpacing: 1 }); });
}
function tocPage(c: Ctx) { newPage(c, T('Índice', 'Contents', c.meta.lang)); c.body = false; c.doc.font(SERIFB).fontSize(26).fillColor(INK).text(T('Índice', 'Contents', c.meta.lang), ML, c.y); c.y = c.doc.y + 14; }
function fillToc(c: Ctx, tocIndex: number) {
  const { doc } = c; doc.switchToPage(tocIndex); c.y = 110;
  for (const t of c.toc) { doc.font(t.level ? SERIF : SANSB).fontSize(t.level ? 10 : 10.4).fillColor(t.level ? DARK : INK).text(clean(t.label), ML + (t.level ? 18 : 0), c.y, { width: CW - 50, lineBreak: false, ellipsis: true }); doc.font(SANS).fontSize(9).fillColor(GRAY).text(String(t.page), ML, c.y, { width: CW, align: 'right', lineBreak: false }); c.y += t.level ? 15 : 22; if (c.y > BOTTOM - 20) break; }
}
function drawFooters(c: Ctx) {
  const { doc } = c, range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) { doc.switchToPage(range.start + i); if (i === 0) continue; doc.page.margins.bottom = 0;       // the footer lives in the bottom margin: without this PDFKit opens a new page for it
    doc.font(SANS).fontSize(7.4).fillColor(LIGHT); doc.text(`FILMLINK  ·  ${clean(c.meta.title)}`, ML, PH - 40, { width: CW / 2, lineBreak: false }); doc.text(String(i + 1), ML, PH - 40, { width: CW, align: 'right', lineBreak: false });
    doc.moveTo(ML, PH - 48).lineTo(ML + CW, PH - 48).strokeColor(RULE).lineWidth(0.5).stroke(); }
}

// ── pages of the analysis: blocks flow one after another; a block opens a new page only when the current one is mostly used ──
const FLOW_AT = BOTTOM - 0.38 * (BOTTOM - MT);
/** a block starts on this page when most of it is still free, otherwise on a fresh one */
function startBlock(c: Ctx, head: string, force = false) { if (force || c.y > FLOW_AT) newPage(c, head); else { c.head = [head, '']; c.y += 14; } }
/** sections in the order asked, then any others the model added; a missing one is left out, and the page always ends with what the engine measured of it */
function flow(c: Ctx, key: string, defs: { id: string; title: string }[], gap = 4, skip: string[] = []) {
  const got = (c.pt.get(key) ?? []).filter(x => !skip.includes(x.id));
  const rest = got.filter(s => !defs.some(d => d.id === s.id));
  for (const d of defs) { const s = got.find(x => x.id === d.id); if (!s) continue; ensure(c, 70); h2(c, s.titulo || d.title); prose(c, s.texto); c.y += gap; }
  for (const s of rest) { ensure(c, 70); h2(c, s.titulo || s.id); prose(c, s.texto); c.y += gap; }
  dataPanel(c, key);
}
const chapterStats = (r: NodesResult) => ({ ch: r.chapters.filter(x => x.kind === 'chapter').length, parts: r.chapters.filter(x => x.kind === 'part').length, untitled: r.chapters.filter(x => x.kind === 'untitled').length });

function pageTechnical(c: Ctx) {
  const { r, meta } = c, lang = meta.lang, k = chapterStats(r); newPage(c, T('Visión de conjunto', 'Overview', lang)); tocAdd(c, T('1. Visión de conjunto y resumen ejecutivo', '1. Overview and executive summary', lang));
  sheetHeader(c, T('Visión de conjunto', 'Overview', lang), meta.title, `${r.words.toLocaleString(lang)} ${T('palabras', 'words', lang)} · ${k.ch} ${T('capítulos titulados', 'titled chapters', lang)}${k.parts ? ` · ${k.parts} ${T('partes', 'parts', lang)}` : ''}`, 1, 1);
  label(c, T('La tensión de la obra, página a página', 'The tension of the work, page by page', lang));
  const curve = r.tension.curve; lineChart(c, [{ name: T('tensión', 'tension', lang), pts: curve.map(x => x.tension), color: RED }], { h: 96, marks: r.tension.peaks.map(p => curve.findIndex(x => x.page === p)) });
  const lg = (c.pt.get('technical//1') ?? []).find(s => s.id === 'logline'); if (lg) quote(c, lg.texto, 'Logline');
  flow(c, 'technical//1', [{ id: 'resumen', title: T('Resumen ejecutivo', 'Executive summary', lang) }, { id: 'queEs', title: T('Qué obra es esta', 'What this work is', lang) }, { id: 'recuerda', title: T('A qué recuerda', 'What it recalls', lang) }, { id: 'distingue', title: T('Lo que la distingue', 'What sets it apart', lang) }, { id: 'estilo', title: T('Voz y estilo', 'Voice and style', lang) }], 4, ['logline']);
}
function pageCompare(c: Ctx) {
  const lang = c.meta.lang; newPage(c, T('Análisis comparativo', 'Comparative analysis', lang)); tocAdd(c, T('2. Análisis comparativo y posicionamiento', '2. Comparative analysis and positioning', lang));
  sheetHeader(c, T('Posicionamiento', 'Positioning', lang), T('Análisis comparativo y posicionamiento', 'Comparative analysis and positioning', lang), T('Comparables, convenciones del género, lector y recorrido', 'Comparables, genre conventions, reader and path', lang), 1, 1);
  flow(c, 'compare//1', [{ id: 'comparables', title: T('Títulos comparables', 'Comparable titles', lang) }, { id: 'convenciones', title: T('Convenciones del género', 'Genre conventions', lang) }, { id: 'lector', title: T('A qué lector se dirige', 'Intended reader', lang) }, { id: 'potencial', title: T('Potencial y recorrido', 'Potential', lang) }]);
}
function pageCinema(c: Ctx) {
  const lang = c.meta.lang; newPage(c, T('Lectura cinematográfica', 'Cinematic reading', lang)); tocAdd(c, T('2b. Lectura cinematográfica', '2b. Cinematic reading', lang));
  sheetHeader(c, T('Cine', 'Cinema', lang), T('Lectura cinematográfica', 'Cinematic reading', lang), T('Adaptabilidad, escenas con fuerza visual, reparto y tono', 'Adaptability, visual scenes, cast and tone', lang), 1, 1);
  flow(c, 'cinema//1', [{ id: 'adaptacion', title: T('Adaptabilidad al cine', 'Adaptability to film', lang) }, { id: 'escenas', title: T('Las escenas con más fuerza visual', 'The most visual scenes', lang) }, { id: 'reparto', title: T('Reparto y tono visual', 'Cast and visual tone', lang) }]);
}
function pageSynopsis(c: Ctx) {
  const { r, meta } = c, lang = meta.lang; newPage(c, T('Sinopsis y escaleta', 'Synopsis and outline', lang)); tocAdd(c, T('3. Sinopsis extensa y escaleta dramática', '3. Extended synopsis and dramatic outline', lang));
  sheetHeader(c, T('Sinopsis', 'Synopsis', lang), T('Lo que cuenta lo escrito', 'What the text tells', lang), T('Hasta el punto donde se interrumpe', 'Up to the point where it stops', lang), 1, 1);
  flow(c, 'synopsis//1', [{ id: 'sinopsis', title: T('Sinopsis', 'Synopsis', lang) }]);
  startBlock(c, T('Sinopsis y escaleta', 'Synopsis and outline', lang)); label(c, T('Escaleta: capítulo a capítulo', 'Outline: chapter by chapter', lang));
  barChart(c, r.chapters.map(x => x.tension), r.chapters.map(x => String(x.index)), { h: 56, color: RED }); c.y += 4;
  const out = c.pt.get('synopsis//outline') ?? [];
  out.forEach(s => { ensure(c, 40); const n = Number(s.id); const ch = r.chapters[n - 1]; c.doc.font(SANSB).fontSize(8.8).fillColor(INK).text(clean(`${Number.isFinite(n) ? n + '. ' : ''}${s.titulo || ch?.title || ''}`), ML, c.y, { width: CW, continued: false }); c.y = c.doc.y + 1; c.doc.font(SERIF).fontSize(9.8).fillColor(DARK).text(clean(s.texto), ML, c.y, { width: CW, align: 'justify', lineGap: 2.4 }); c.y = c.doc.y + 5; });
  pageRhythm(c);
}
function pageRhythm(c: Ctx) {
  const { r, meta } = c, lang = meta.lang, rs = r.restructure; newPage(c, T('Ritmo', 'Rhythm', lang)); sheetHeader(c, T('Ritmo', 'Rhythm', lang), T('Dónde un bloque funcionaría mejor', 'Where a block would work better', lang), T('Lectura de la tensión y propuestas de cambio de sitio', 'Reading of the tension and proposed relocations', lang), 1, 1);
  lineChart(c, [{ name: T('tensión actual', 'current tension', lang), pts: rs.before.tension, color: RED }, { name: T('curva de una historia que crece y respira', 'curve of a story that rises and breathes', lang), pts: rs.target, color: LIGHT, dash: true }, { name: T('con los cambios propuestos', 'with the proposed changes', lang), pts: rs.after.tension, color: BLUE }], { h: 118 });
  flow(c, 'rhythm//1', [{ id: 'ritmo', title: T('Ritmo de la historia', 'Rhythm of the story', lang) }, { id: 'movimientos', title: T('Dónde un bloque funcionaría mejor', 'Where a block would work better', lang) }]);
}
function pagePrincipal(c: Ctx, name: string) {
  const { r, meta } = c, lang = meta.lang, d = dossierOf(r, name), kind = T('Personaje principal', 'Principal character', lang), head = `${T('Personajes principales', 'Principal characters', lang)} · ${name}`;
  const sub = `${d.aliases.length ? T('También: ', 'Also: ', lang) + d.aliases.slice(0, 3).join(', ') + ' · ' : ''}${T('presente en', 'present in', lang)} ${d.presence.chapters.length} ${T('de', 'of', lang)} ${r.chapters.length} ${T('tramos', 'stretches', lang)}`;
  newPage(c, head); tocAdd(c, name, 1); sheetHeader(c, kind, name, sub, 1, 1);
  strip(c, d.presence.density, ACCENT, 22); meter(c, [{ name: T('diálogo', 'dialogue', lang), v: d.voice.dialogue, color: ACCENT }, { name: T('acción', 'action', lang), v: d.voice.action, color: GOLD }, { name: T('narración', 'narration', lang), v: d.voice.narration, color: LIGHT }]);
  if (d.tone?.byChapter.length) { label(c, T('Su tensión, tramo a tramo', 'Its tension, stretch by stretch', lang)); barChart(c, d.tone.byChapter.map(x => x.tension), d.tone.byChapter.map(x => String(x.chapter)), { h: 58, color: RED }); }
  if (d.introduced.line) quote(c, d.introduced.line, `${T('Primera aparición', 'First appearance', lang)} · p. ${d.introduced.page}`);
  flow(c, `principals/${name}`, [{ id: 'anatomia', title: T('Quién es y cómo se le ve', 'Who it is and how it is seen', lang) }, { id: 'manierismos', title: T('Manierismos y registro de voz', 'Mannerisms and voice register', lang) }, { id: 'herida', title: T('Herida original', 'Original wound', lang) }, { id: 'mentira', title: T('La mentira', 'The lie', lang) }, { id: 'want', title: T('Lo que cree querer', 'What it believes it wants', lang) }, { id: 'need', title: T('Lo que necesita', 'What it needs', lang) }, { id: 'obstaculos', title: T('Obstáculos', 'Obstacles', lang) },
    { id: 'pasos', title: T('Evolución paso a paso', 'Step-by-step evolution', lang) }, { id: 'agencia', title: T('Decisiones y peso en la trama', 'Decisions and weight in the plot', lang) }, { id: 'ecos', title: T('Ecos y motivos', 'Echoes and motifs', lang) }, { id: 'referentes', title: T('Referentes: a quién recuerda', 'References: who it recalls', lang) }]);
  if (d.lastSeen.line) quote(c, d.lastSeen.line, `${T('Última aparición', 'Last appearance', lang)} · p. ${d.lastSeen.page}`);
}
function pageSecondary(c: Ctx, name: string) {
  const { r, meta } = c, lang = meta.lang, d = dossierOf(r, name), head = `${T('Personajes secundarios', 'Secondary characters', lang)} · ${name}`, kind = T('Personaje secundario', 'Secondary character', lang);
  newPage(c, head); tocAdd(c, name, 1); sheetHeader(c, kind, name, `${T('presente en', 'present in', lang)} ${d.presence.chapters.length} ${T('de', 'of', lang)} ${r.chapters.length} ${T('tramos', 'stretches', lang)}`, 1, 1);
  strip(c, d.presence.density, ACCENT, 18);
  if (d.introduced.line) quote(c, d.introduced.line, `${T('Primera aparición', 'First appearance', lang)} · p. ${d.introduced.page}`);
  flow(c, `secondaries/${name}`, [{ id: 'funcion', title: T('Función dramática', 'Dramatic function', lang) }, { id: 'perfil', title: T('Perfil', 'Profile', lang) }, { id: 'dinamica', title: T('Cómo afecta y le afectan', 'How it affects and is affected', lang) }, { id: 'subtrama', title: T('Subtrama y evolución', 'Subplot and evolution', lang) }, { id: 'referentes', title: T('Referentes', 'References', lang) }]);
  if (d.lastSeen.line) quote(c, d.lastSeen.line, `${T('Última aparición', 'Last appearance', lang)} · p. ${d.lastSeen.page}`);
}
function pageNetwork(c: Ctx) {
  const { r, meta } = c, lang = meta.lang, top = r.nodes.filter(n => n.kind === 'character').slice(0, 11).map(n => ({ name: n.name, w: n.mentions })), names = new Set(top.map(n => n.name)), pairs = r.tension.pairs.filter(p => names.has(p.a) && names.has(p.b));
  newPage(c, T('Mapa de relaciones', 'Relationship map', lang)); tocAdd(c, T('6. Mapa de relaciones y mecánicas de red', '6. Relationship map and network mechanics', lang));
  sheetHeader(c, T('Mapa de relaciones', 'Relationship map', lang), T('Los vínculos de la obra', 'The bonds of the work', lang), T('El grosor de la línea es cuánto comparten; el color, el tono del vínculo', 'Line thickness is how much they share; colour is the tone of the bond', lang), 1, 1);
  sociogram(c, top, pairs.map(p => ({ a: p.a, b: p.b, w: p.sentences, color: BONDC[p.bond] })), 270); let lx = ML; (['hostile', 'strained', 'warm', 'calm'] as const).forEach(k => { c.doc.rect(lx, c.y - 4, 10, 3).fill(BONDC[k]); c.doc.font(SANS).fontSize(8).fillColor(GRAY).text(BOND(k, lang), lx + 14, c.y - 7, { lineBreak: false }); lx += 70; }); c.y += 14;
  flow(c, 'network//1', [{ id: 'taxonomia', title: T('Los vínculos de la obra', 'The bonds of the work', lang) }, { id: 'sociograma', title: T('Grupos y circulación de información', 'Groups and flow of information', lang) }, { id: 'poder', title: T('Poder y puntos de fricción', 'Power and friction points', lang) }]);
}
function pageWorld(c: Ctx) {
  const { r, meta } = c, lang = meta.lang, sheets = r.reportPlan.blocks.find(b => b.id === 'world')?.sheets ?? [];
  newPage(c, T('Mundo y ubicaciones', 'World and locations', lang)); tocAdd(c, T('7. Mundo, ubicaciones y geografía humana', '7. World, locations and human geography', lang)); sheetHeader(c, T('Mundo', 'World', lang), T('Marco global', 'Global frame', lang), T('Geografía humana de la obra', 'Human geography of the work', lang), 1, 1);
  flow(c, 'world//frame', [{ id: 'marco', title: T('Reglas y atmósfera', 'Rules and atmosphere', lang) }]);
  sheets.forEach(sh => { const d = dossierOf(r, sh.name); startBlock(c, `${T('Ubicaciones', 'Locations', lang)} · ${sh.name}`); tocAdd(c, sh.name, 1); sheetHeader(c, T('Ubicación clave', 'Key location', lang), sh.name, `${T('presente en', 'present in', lang)} ${d.presence.chapters.length} ${T('tramos', 'stretches', lang)}`, 1, 1);
    strip(c, d.presence.density, ACCENT, 18); if (d.introduced.line) quote(c, d.introduced.line, `${T('Primera mención', 'First mention', lang)} · p. ${d.introduced.page}`);
    flow(c, `world/${sh.name}`, [{ id: 'sensorial', title: T('Descripción y simbolismo', 'Description and symbolism', lang) }, { id: 'habitantes', title: T('Quién vive o transita aquí', 'Who lives or passes through', lang) }, { id: 'eventos', title: T('Lo que ocurre aquí', 'What happens here', lang) }, { id: 'referentes', title: T('Referentes', 'References', lang) }]); });
}
/** themes, strengths, weaknesses: the model decided how many sections and what each is about; each starts on a page of its own when it is long */
function pageSynth(c: Ctx, key: string, kindLabel: string, tocLabel: string, fallbackTitle: (id: string) => string) {
  const { meta } = c, lang = meta.lang, got = c.pt.get(key) ?? []; newPage(c, kindLabel); tocAdd(c, tocLabel);
  if (!got.length) { sheetHeader(c, kindLabel, tocLabel.replace(/^\d+\.\s*/, ''), '', 1, 1); dataPanel(c, key); return; }
  got.forEach((s, i) => { if (i) startBlock(c, kindLabel, true); sheetHeader(c, `${kindLabel} · ${i + 1} ${T('de', 'of', lang)} ${got.length}`, s.titulo || fallbackTitle(s.id), '', i + 1, got.length); prose(c, s.texto); });
  dataPanel(c, key);
}
function pageConclusion(c: Ctx) {
  const { meta } = c, lang = meta.lang; newPage(c, T('Conclusiones', 'Conclusions', lang)); tocAdd(c, T('11. Conclusiones y valoración global', '11. Conclusions and global assessment', lang));
  sheetHeader(c, T('Conclusiones', 'Conclusions', lang), T('Valoración global', 'Global assessment', lang), T('Valor literario de lo escrito y lo que le falta', 'Literary value of what is written and what it lacks', lang), 1, 1);
  flow(c, 'conclusion//1', [{ id: 'valoracion', title: T('Valoración', 'Assessment', lang) }]);
}

/** a page that came out with only its heading gets the measured figures of what it is about before the document is closed */
function rescueThin(c: Ctx) {
  noteIfThin(c);
  for (const t of c.thin) { c.doc.switchToPage(t.index); c.y = t.y; statPanel(c, pageData(c.r, t.key ?? 'technical//1', c.meta.lang)); }
  c.doc.switchToPage(c.doc.bufferedPageRange().count - 1);
}

export async function generateNodeReportPdf(r: NodesResult, pt: PageTexts, meta: ReportMeta, outPath: string): Promise<{ pages: number }> {
  REPORT_LANG = meta.lang;
  mkdirSync(dirname(outPath), { recursive: true });
  const doc = new PDFDocument({ size: 'A4', margins: { top: MT, bottom: MB, left: ML, right: MR }, bufferPages: true, info: { Title: `${meta.title} — ${meta.lang === 'en' ? 'Analysis report' : 'Informe de análisis'}`, Author: 'Filmlink' } });
  const stream = createWriteStream(outPath); doc.pipe(stream);
  const c: Ctx = { doc, r, meta, pt, y: MT, head: ['', ''], toc: [], thin: [] }; const lang = meta.lang;
  const by = (id: string) => r.reportPlan.blocks.find(b => b.id === id);
  cover(c); tocPage(c); const tocIndex = doc.bufferedPageRange().count - 1;
  pageTechnical(c); pageCompare(c); if (pt.has('cinema//1')) pageCinema(c); pageSynopsis(c);
  const pb = by('principals')?.sheets ?? []; if (pb.length) { c.toc.push({ label: T('4. Personajes principales', '4. Principal characters', lang), page: doc.bufferedPageRange().count + 1, level: 0 }); pb.forEach(sh => pagePrincipal(c, sh.name)); }
  const sb = by('secondaries')?.sheets ?? []; if (sb.length) { c.toc.push({ label: T('5. Personajes secundarios', '5. Secondary characters', lang), page: doc.bufferedPageRange().count + 1, level: 0 }); sb.forEach(sh => pageSecondary(c, sh.name)); }
  pageNetwork(c); pageWorld(c);
  pageSynth(c, 'themes//all', T('Tema', 'Theme', lang), T('8. Temas, símbolos y subtexto profundo', '8. Themes, symbols and deep subtext', lang), id => id);
  pageSynth(c, 'strengths//all', T('Fortaleza', 'Strength', lang), T('9. Fortalezas y elementos potentes', '9. Strengths and powerful elements', lang), id => id);
  pageSynth(c, 'weaknesses//all', T('Debilidad', 'Weakness', lang), T('10. Debilidades, diagnóstico y plan de mejora', '10. Weaknesses, diagnosis and improvement plan', lang), id => id === 'plan' ? T('Plan de optimización y propuesta de reescritura', 'Optimisation plan and rewrite proposal', lang) : id);
  pageConclusion(c);
  rescueThin(c); fillToc(c, tocIndex); drawFooters(c); const pages = doc.bufferedPageRange().count; doc.end(); await new Promise<void>(res => stream.on('finish', () => res()));
  return { pages };
}

// ═══ the completion report: where the text stops, what is missing, and two pages per piece to fill ═══
export async function generateCompletionPdf(r: NodesResult, plan: FillPlan, texts: Map<string, FillText>, pt: PageTexts, meta: ReportMeta, outPath: string): Promise<{ pages: number }> {
  REPORT_LANG = meta.lang;
  mkdirSync(dirname(outPath), { recursive: true });
  const lang = meta.lang, doc = new PDFDocument({ size: 'A4', margins: { top: MT, bottom: MB, left: ML, right: MR }, bufferPages: true, info: { Title: `${meta.title} — ${T('Informe de finalización', 'Completion report', lang)}`, Author: 'Filmlink' } });
  const stream = createWriteStream(outPath); doc.pipe(stream);
  const c: Ctx = { doc, r, meta, pt, y: MT, head: ['', ''], toc: [], thin: [] };
  cover(c); tocPage(c); const tocIndex = doc.bufferedPageRange().count - 1; const cb = r.completion;
  // 1 — where the story stops, and what the pieces to fill have to do with the tension
  newPage(c, T('Dónde se detiene', 'Where it stops', lang)); tocAdd(c, T('1. Dónde se detiene la historia', '1. Where the story stops', lang));
  sheetHeader(c, T('Estado de la obra', 'State of the work', lang), T('Dónde se detiene la historia', 'Where the story stops', lang), `${T('capítulo', 'chapter', lang)} ${cb.endsAt.chapter} «${cb.endsAt.chapterTitle}» · ${T('página', 'page', lang)} ${cb.endsAt.page}`, 1, 3);
  label(c, T('Tensión: lo escrito y lo que la historia necesita', 'Tension: what is written and what the story needs', lang));
  lineChart(c, [{ name: T('lo escrito', 'what is written', lang), pts: r.chapters.map(x => x.tension), color: RED }, { name: T('con las piezas por escribir', 'with the pieces still to write', lang), pts: plan.extended.tension, color: BLUE, dash: true }], { h: 112 });
  sections(c, 'completion//state', [{ id: 'estado', title: T('Cómo se queda la historia', 'How the story is left', lang) }]);
  startBlock(c, T('Dónde se detiene', 'Where it stops', lang)); sheetHeader(c, T('Estado de la obra', 'State of the work', lang), T('Lo que quedó abierto', 'What was left open', lang), T('Los hilos que la historia empezó y no cerró', 'The threads the story started and did not close', lang), 2, 3);
  sections(c, 'completion//state', [{ id: 'hilos', title: T('Hilos abiertos', 'Open threads', lang) }, { id: 'ritmo', title: T('Ajustes de ritmo antes de seguir', 'Pacing adjustments before continuing', lang) }]);
  startBlock(c, T('Lo que falta', 'What is missing', lang)); sheetHeader(c, T('Estado de la obra', 'State of the work', lang), T('Mapa de lo que falta por escribir', 'Map of what is left to write', lang), T('Cada pieza lleva un plan y un borrador de su comienzo', 'Each piece takes a plan and a draft of its opening', lang), 3, 3);
  sections(c, 'completion//state', [{ id: 'mapa', title: T('Qué falta', 'What is missing', lang) }]);
  table(c, ['#', T('Pieza', 'Piece', lang), T('Va tras', 'Goes after', lang), T('Función', 'Function', lang)], plan.fills.map(f => { const p = texts.get(f.id)?.plan; return [String(f.order), p?.titulo ? `${f.label}: ${p.titulo}` : f.label, f.afterTitle ? `«${f.afterTitle}»` : '—', (p?.funcion ?? '').split(/(?<=\.)\s/)[0] ?? '']; }), [4, 30, 16, 50], { size: 8.4 });
  plan.fills.forEach((f, i) => { const ft = texts.get(f.id), pl = ft?.plan; const title = pl?.titulo ? `${f.label}: ${pl.titulo}` : f.label;
    startBlock(c, `${T('Pieza', 'Piece', lang)} ${f.order}/${f.of}`, i === 0); tocAdd(c, `${f.order}. ${title}`, i === 0 ? 0 : 1);   // a piece opens on the page where the last one ended when most of it is still free
    sheetHeader(c, `${f.kind === 'ending' ? T('Final', 'Ending', lang) : T('Parte que falta', 'Missing part', lang)} · ${T('plan', 'plan', lang)}`, pl?.titulo || f.label, `${f.label}${f.afterTitle ? ` · ${T('va tras', 'goes after', lang)} «${f.afterTitle}»` : ''}`, 1, 2);
    if (pl) { h2(c, T('Función en la estructura', 'Function in the structure', lang)); prose(c, pl.funcion);
      h2(c, T('Momentos, en orden', 'Beats, in order', lang)); pl.beats.forEach((b, k) => { ensure(c, 24); c.doc.font(SANSB).fontSize(8.6).fillColor(LIGHT).text(String(k + 1).padStart(2, '0'), ML, c.y + 1, { width: 20, lineBreak: false }); c.doc.font(SERIF).fontSize(10.2).fillColor(DARK).text(clean(b), ML + 24, c.y, { width: CW - 24, align: 'justify', lineGap: 2.8 }); c.y = c.doc.y + 3.5; });
      if (pl.hilos.some(h => !hasJargon(`${h.hilo} ${h.como}`))) { h2(c, T('Hilos que cierra o avanza', 'Threads it closes or advances', lang)); table(c, [T('Hilo', 'Thread', lang), T('Cómo', 'How', lang)], pl.hilos.filter(h => !hasJargon(`${h.hilo} ${h.como}`)).map(h => [h.hilo, h.como]), [30, 70], { size: 8.6 }); }
      if (pl.cierre) { h2(c, T('Con qué termina', 'How it ends', lang)); prose(c, pl.cierre, { size: 10.2 }); }
      if (pl.continuidad.length) { h2(c, T('Continuidad que hay que respetar', 'Continuity to respect', lang)); pl.continuidad.forEach(x => bullet(c, x, 9.8)); }
    }
    statPanel(c, fillData(r, f, lang), T('Datos de esta pieza', 'Data of this piece', lang));       // what the piece has to carry, whatever the model wrote
    if (ft?.draft) {                                                      // a draft the model did not write is not announced: the page keeps the data of the piece
      startBlock(c, `${T('Pieza', 'Piece', lang)} ${f.order}/${f.of}`); h2(c, T('Borrador del comienzo, en la voz del autor', "Draft of the opening, in the author's voice", lang));
      note(c, T('Borrador generado por el modelo a partir de lo escrito; es un punto de partida para revisar y reescribir, no un texto final.', 'Draft generated by the model from the written text; a starting point to revise and rewrite, not a final text.', lang));
      prose(c, ft.draft, { size: 11, gap: 8 });
    }
  });
  rescueThin(c); fillToc(c, tocIndex); drawFooters(c); const pages = doc.bufferedPageRange().count; doc.end(); await new Promise<void>(res => stream.on('finish', () => res()));
  return { pages };
}
