/**
 * storyboard-generator.ts — Script → Storyboard orchestrator.
 *
 *   script text  →  extractShots() (AI, full coverage)  →  generateStoryboardPdf()
 *
 * The only step that spends credit is extractShots() (text-only, cheap). The PDF
 * step is free. Pass a ready-made shot list to generateStoryboardPdf() directly
 * to skip the AI entirely (e.g. for layout testing).
 */

import { extractBreakdown }      from './script-to-shots';
import { generateStoryboardPdf } from './generate-storyboard-pdf';
import { renderStoryboardFrames } from './storyboard-frames';
import type { StoryboardOptions } from './storyboard-types';
import type { CoverageReport } from './coverage-audit';

export interface StoryboardResult {
  pdf: Buffer;
  shotCount: number;
  sceneCount: number;
  /** Scenes the analyser could not read; their frames are absent from the board. */
  failedScenes: number[];
  /** True when the shot cap cut the board short of the whole script. */
  truncated: boolean;
  /** Metrics and the per-scene gap check. */
  coverage: CoverageReport;
  /** Frames actually drawn. Below shotCount means some renders failed. */
  drawnCount: number;
  /** Shot numbers with no drawing, so the caller can report them by name. */
  missing: number[];
  /** What the plan still breaks after its repair (empty when it obeys its bible). */
  planIssues: import('./production-bible').PlanIssue[];
}

export async function generateStoryboardFromScript(
  scriptText: string,
  options: StoryboardOptions,
  onProgress?: (msg: string, pct: number) => void,
): Promise<StoryboardResult> {
  // NO cap: the tool boards the WHOLE script — every scene, every shot,
  // whatever its length. The per-scene frame budget (3–18, weighted) keeps the
  // total proportional to the script, so a complete board is the deliverable.
  const maxShots = undefined;

  // 1. Cut on sluglines, weigh each scene, and let the weights decide how many
  //    frames it earns — every beat, not a fixed ration.
  const { shots, scenes, truncated, coverage, bibles, planIssues } = await extractBreakdown(scriptText, {
    maxShots, notes: options.notes,
    onProgress: (m, p) => onProgress?.(m, Math.round(p * 0.2)),
  });
  const failedScenes = scenes.filter(s => s.shots.length === 0).map(s => s.index);

  // 2. One drawing per shot, in order, none skipped.
  const frames = await renderStoryboardFrames(
    shots,
    { orientation: options.orientation, bibles },
    (m, p) => onProgress?.(m, 20 + Math.round(p * 0.72)),
  );

  // 3. Fetch the drawings and lay the board out.
  onProgress?.('Maquetando el storyboard…', 94);
  const byShot = new Map<number, Buffer>();
  await Promise.all(frames.map(async f => {
    if (!f.url) return;
    try {
      byShot.set(f.shotNumber, Buffer.from(await (await fetch(f.url)).arrayBuffer()));
    } catch (e) {
      console.error(`[storyboard] could not fetch frame ${f.shotNumber}:`, (e as Error).message);
    }
  }));

  const pdf = await generateStoryboardPdf(shots, options, byShot, coverage);
  const missing = shots.map(s => s.shotNumber).filter(n => !byShot.has(n));

  return {
    pdf, shotCount: shots.length, sceneCount: scenes.length,
    failedScenes, truncated, coverage, drawnCount: byShot.size, missing, planIssues,
  };
}

export { extractShots, extractBreakdown } from './script-to-shots';
export { splitScenes } from './scene-splitter';
export { analyzeScene, frameBudget } from './scene-analyzer';
export { renderStoryboardFrames } from './storyboard-frames';
export { generateStoryboardPdf } from './generate-storyboard-pdf';
export type { Shot, StoryboardOptions } from './storyboard-types';
