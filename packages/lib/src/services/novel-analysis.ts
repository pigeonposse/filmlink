/**
 * novel-analysis.ts — thin wrapper over the extraction core + narrative lens,
 * with optional cross-lens layers (cinema / poetry) over the same facts.
 *
 * The heavy lifting moved out of here:
 *   • per-document extraction → src/lib/extraction/extract.ts
 *   • report synthesis        → src/lib/lenses/narrative/index.ts
 *   • cinematic layer         → src/lib/lenses/cinema/layer.ts
 *   • poetic layer            → src/lib/lenses/poetry/layer.ts
 *
 * Preserves the public API the API route and PDF generator depend on.
 */

import { extractFacts }     from '@/lib/extraction/extract';
import { analyzeNarrative } from '@/lib/lenses/narrative';
import { cinematicLayer }   from '@/lib/lenses/cinema/layer';
import type { AnalysisReport, CrossLens } from '@/lib/lenses/narrative/types';
import type { AnalysisGuidance } from '@/lib/lenses/analysis-guidance';
import { measureProse } from '@/lib/lenses/prose-metrics';

// Backward-compat: PDF generator and dev route import the report types from here.
export type * from '@/lib/lenses/narrative/types';

export async function analyzeNovel(
  text: string,
  filename: string,
  pageCount: number,
  onProgress?: (msg: string, pct: number) => void,
  jobId?: string,
  layers: CrossLens[] = [],
  guidance?: AnalysisGuidance,
): Promise<AnalysisReport> {
  // 1. Extract once (cheap, cached, multi-language) — shared with every lens.
  const tExtract = Date.now();
  const facts = await extractFacts(text, { format: 'prose', pageCount, filename, onProgress });
  console.log(`[timing] extraction: ${((Date.now() - tExtract) / 1000).toFixed(1)}s`);

  // 2. Synthesise the narrative report from the facts (steered by the reader's
  //    notes + "deepen these sections" picks, when given).
  const tNarr = Date.now();
  // Exact prose figures measured by code (sentences, dialogue, passive, adverbs…): the
  // model is given them as ground truth instead of being asked to estimate them.
  const measured = measureProse(text, facts.language);
  const report = await analyzeNarrative(facts, filename, facts.language, onProgress, jobId, guidance, measured);
  console.log(`[timing] narrative synthesis (all parts): ${((Date.now() - tNarr) / 1000).toFixed(1)}s`);
  if (!report) {
    throw new Error('La síntesis del análisis falló. Revisa los logs del servidor para ver la respuesta del modelo.');
  }

  // 3. Optional cross-lens cinematic layer over the SAME facts (no re-extraction).
  //    (The poetic layer is intentionally NOT offered for novel analysis.)
  if (layers.includes('cinema')) {
    onProgress?.('Aplicando capa cinematográfica…', 97);
    const cl = await cinematicLayer(facts, filename, facts.language);
    if (cl) report.cinema_layer = cl;
  }

  onProgress?.('Análisis completo.', 100);
  return report;
}
