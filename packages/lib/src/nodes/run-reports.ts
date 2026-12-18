/**
 * run-reports.ts — the two reports of the node engine as jobs of the web: analysis and completion.
 *
 * The engine reads the work (about a second, no model), the model writes the prose from the engine's JSON, and the result is delivered as PDF AND Word. While the model
 * writes, the status line shows what the engine found in the author's own work (see facts.ts), so the wait is spent learning something about the book.
 * Every call is priced before it is made and the job stops at its budget; a failed section leaves a quiet placeholder, never an empty file.
 */
import { join } from 'path';
import { analyzeNodes } from './engine';
import { buildJobs, runJobs, Ledger, parseSections, CHARS_PER_TOKEN, GEMINI_FLASH, GPT41_MINI, type PageTexts } from './report-writer';
import { planFills, writeFills, stateJob, type FillText } from './completion-writer';
import { deliverReport } from '@/lib/pdf/generate-node-report-docx';
import type { ReportLang } from '@/lib/pdf/generate-node-report-pdf';
import { guidanceBlock } from '@/lib/lenses/analysis-guidance';
import { measureProse } from '@/lib/lenses/prose-metrics';
import { callClaude } from '@/lib/services/ai-client';

export const WRITER_MODEL = 'google/gemini-2.5-flash', FAST_MODEL = 'openai/gpt-4.1-mini';
type Progress = (msg: string, pct: number) => void;
export interface RunOpts { text: string; title: string; lang: ReportLang; jobId: string; outDir: string; onProgress?: Progress; /** USD; the job stops before spending more */ budget?: number; route?: string;
  /** the reader's notes and the sections to deepen */ guidance?: { notes?: string; focus?: string[] }; /** optional layers: 'cinema' adds the cinematic reading */ layers?: string[];
  /** completion: what the author wants (« I want it to end with… »), the pages to add, and how much the voice may be lifted (0 = the author's own, 1 = improved) */ direction?: string; targetPages?: number; authorBlend?: number }
export const reportLang = (code: string): ReportLang => (['es', 'en', 'fr', 'de', 'pt', 'it'].includes(code.slice(0, 2).toLowerCase()) ? code.slice(0, 2).toLowerCase() : 'en') as ReportLang;
export interface RunResult { files: string[]; pages: number; calls: number; usd: number; ms: { engine: number; model: number } }

/** shows one sentence about the author's work every few seconds while `work` runs; the percentage moves between `from` and `to` as `progress()` reports */
async function withFacts<T>(facts: string[], onProgress: Progress | undefined, from: number, to: number, work: (progress: (done: number, of: number) => void) => Promise<T>): Promise<T> {
  let i = 0, pct = from; const say = () => onProgress?.(facts[i++ % Math.max(1, facts.length)] ?? '', Math.round(pct));
  say(); const tick = facts.length ? setInterval(say, 5000) : undefined;
  try { return await work((done, of) => { pct = from + (to - from) * (done / Math.max(1, of)); }); } finally { if (tick) clearInterval(tick); }
}
const call = (tier: 'deep' | 'fast' | undefined) => (o: { system: string; prompt: string; max_tokens: number }) => callClaude({ system: o.system, prompt: o.prompt, max_tokens: o.max_tokens, model: tier === 'fast' ? FAST_MODEL : WRITER_MODEL, noBrief: true });

export async function runNodeAnalysis(o: RunOpts): Promise<RunResult> {
  const t0 = Date.now(); o.onProgress?.(o.lang === 'es' ? 'Leyendo la obra…' : 'Reading the work…', 8);
  const r = analyzeNodes(o.text, { keepPages: true }), engine = Date.now() - t0;
  const m = measureProse(o.text, o.lang === 'es' ? 'es' : 'en');
  const prose = { frases: m.sentences, palabrasPorFrase: m.avgSentenceWords, frasesLargasPct: m.longSentencePct, frasesCortasPct: m.shortSentencePct, dialogoPct: m.dialoguePct, pasivasPorMilPalabras: m.passivePer1000, adverbiosPorMilPalabras: m.adverbPer1000, diversidadLexicaPct: m.lexicalDiversityPct, palabrasRepetidas: m.overusedWords.slice(0, 8) };
  const jobs = buildJobs(r, { title: o.title, lang: o.lang, guidance: guidanceBlock(o.guidance), prose, cinema: !!o.layers?.includes('cinema') }, { principalsPerCall: 1 }), ledger = new Ledger(o.budget ?? 2.5, GEMINI_FLASH);
  const feed = [o.lang === 'es' ? 'Escribiendo el informe…' : 'Writing the report…'];   // the sentences about the work travel on the job (job-facts.ts)
  const t1 = Date.now(); let doneJobs = 0;
  const pt = await withFacts(feed, o.onProgress, 12, 86, progress => runJobs(jobs, x => call(x.tier)(x), ledger, { concurrency: 10, onDone: () => progress(++doneJobs, jobs.length) }));
  // a report with holes is not delivered as if it were whole: if most calls failed, the job fails and the author is not charged for an empty file
  const okCalls = ledger.rows.filter(x => x.ok).length;
  if (!pt.size || okCalls < Math.ceil(jobs.length * 0.6)) throw new Error(`The model could not write the report (${okCalls} of ${jobs.length} parts). Nothing was delivered.`);
  o.onProgress?.(o.lang === 'es' ? 'Maquetando el informe…' : 'Laying out the report…', 90);
  const files = await deliverReport('analysis', 'pdf', join(o.outDir, `${o.jobId}-analysis`), { r, pt: pt as PageTexts, meta: { title: o.title, subtitle: o.lang === 'es' ? 'Informe de análisis' : 'Analysis report', lang: o.lang } });
  const tot = ledger.totals;
  return { files, pages: r.reportPlan.allocated, calls: tot.calls, usd: tot.usd, ms: { engine, model: Date.now() - t1 } };
}

export async function runNodeCompletion(o: RunOpts): Promise<RunResult> {
  const t0 = Date.now(); o.onProgress?.(o.lang === 'es' ? 'Leyendo la obra…' : 'Reading the work…', 8);
  const r = analyzeNodes(o.text, { keepPages: true }), engine = Date.now() - t0, plan = planFills(r), ledger = new Ledger(o.budget ?? 1.5, GEMINI_FLASH);
  const feed = [o.lang === 'es' ? 'Escribiendo el plan y el comienzo de cada pieza…' : 'Writing the plan and the opening of each piece…'];
  let stop = false;
  const priced = async (x: { system: string; prompt: string; max_tokens: number }) => {
    const inChars = x.system.length + x.prompt.length;
    if (stop || ledger.spent + ledger.worst(inChars, x.max_tokens) > ledger.budget) { stop = true; throw new Error('budget'); }
    const t = Date.now(), out = await call('deep')(x), usd = ledger.cost(inChars, out.length); ledger.spent += usd;
    ledger.rows.push({ key: `call${ledger.rows.length + 1}`, inTok: Math.round(inChars / CHARS_PER_TOKEN), outTok: Math.round(out.length / CHARS_PER_TOKEN), usd, ms: Date.now() - t, ok: true }); return out;
  };
  const t1 = Date.now(); const pt: PageTexts = new Map(); let fills = new Map<string, FillText>();
  await withFacts(feed, o.onProgress, 12, 86, async progress => {
    const total = plan.fills.length + 1; let done = 0; const bump = () => progress(++done, total);
    const run = async (jobs: (() => Promise<void>)[]) => { const q = jobs.slice(); await Promise.all(Array.from({ length: 10 }, async () => { while (q.length) { const j = q.shift()!; try { await j(); } catch (e) { if ((e as Error).message === 'budget') break; console.error('[run-reports] piece failed:', (e as Error).message.slice(0, 120)); } bump(); } })); };
    const sj = stateJob(r, plan, o.title, { direction: o.direction });
    const [state, f] = await Promise.all([priced({ system: sj.system, prompt: sj.prompt, max_tokens: sj.maxTokens }).catch(() => ''), writeFills(r, plan, priced, o.title, run, { direction: o.direction, targetPages: o.targetPages, authorBlend: o.authorBlend })]);
    fills = f; if (state) pt.set('completion//state', parseSections(state));
  });
  const written = [...fills.values()].filter(x => x.draft).length;
  if (plan.fills.length && written < Math.ceil(plan.fills.length * 0.6)) throw new Error(`The model could not write the pieces (${written} of ${plan.fills.length}). Nothing was delivered.`);
  o.onProgress?.(o.lang === 'es' ? 'Maquetando el informe…' : 'Laying out the report…', 90);
  const files = await deliverReport('completion', 'pdf', join(o.outDir, `${o.jobId}-completion`), { r, pt, plan, fills, meta: { title: o.title, subtitle: o.lang === 'es' ? 'Propuesta para terminarla' : 'Proposal to finish it', lang: o.lang, kind: 'completion' } });
  return { files, pages: plan.fills.length * 2 + 4, calls: ledger.rows.length, usd: ledger.spent, ms: { engine, model: Date.now() - t1 } };
}
void GPT41_MINI;
