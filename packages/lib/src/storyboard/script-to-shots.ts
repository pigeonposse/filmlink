/**
 * script-to-shots.ts — script → ordered shot list, scene by scene.
 *
 * The script is cut on its own sluglines and each scene is analysed WHOLE and
 * ALONE (see scene-analyzer). That replaced a fixed-size chunker whose seams
 * both split scenes mid-way and duplicated the ones that straddled them.
 *
 * Scenes are analysed with bounded concurrency because they are independent —
 * unlike the drawing stage, where order and continuity are the product.
 */

import { engineHints } from './engine-hints';
import { splitScenes, isSlugline } from './scene-splitter';
import { parseScript, statsFor, type ScriptStats } from './script-parser';
import { auditCoverage, expectedMinFrames, type CoverageReport } from './coverage-audit';
import { fillGaps } from './fill-gaps';
import { buildBible, type Bible, type PlanIssue } from './production-bible';
import { checkAndRepair } from './plan-repair';
import { measureScript } from './script-length';
import { analyzeScene, languageNameFor, type AnalyzedScene } from './scene-analyzer';
import type { Shot } from './storyboard-types';

export interface ExtractShotsOptions {
  /** Hard cap so a huge script cannot queue thousands of panels. */
  maxShots?: number;
  /** The author's production notes (the set, who is present, what is never seen, how to shoot it). */
  notes?: string;
  onProgress?: (msg: string, pct: number) => void;
}

export interface ShotBreakdown {
  shots: Shot[];
  scenes: AnalyzedScene[];
  /** True when the cap cut the board short of the full script. */
  truncated: boolean;
  /** Metrics + the gap check, computed from the script itself. */
  coverage: CoverageReport;
  /** What was fixed before planning, by scene heading, and what the plan still breaks after its repair. */
  bibles: Record<string, Bible>;
  planIssues: PlanIssue[];
}

/** Parallel scene analyses. Above this, the provider starts throttling. */
const CONCURRENCY = Math.max(1, Number(process.env.STORYBOARD_CONCURRENCY ?? 8));

export async function extractBreakdown(
  scriptText: string,
  opts: ExtractShotsOptions = {},
): Promise<ShotBreakdown> {
  const langName = languageNameFor(scriptText);
  const raw = splitScenes(scriptText);
  if (raw.length === 0) {
    throw new Error('No scenes were detected in this script. Does the document have readable content?');
  }

  // The engine weighs every scene and finds its moments without a model; the model only frames them. STORYBOARD_ENGINE=0 brings back the model's own weighing.
  const hints = process.env.STORYBOARD_ENGINE === '0' ? new Map() : engineHints(scriptText, raw, langName);
  const bibles = new Map<number, Bible>(raw.map(sc => [sc.index, buildBible(sc.body, sc.heading, opts.notes ?? '')]));   // the cast, the set and what stays out of sight, fixed before any frame
  const analyzed = new Array<AnalyzedScene>(raw.length);
  let done = 0, next = 0;

  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= raw.length) return;
      try {
        analyzed[i] = await analyzeScene(raw[i], langName, hints.get(raw[i].index), bibles.get(raw[i].index));
      } catch (e) {
        // One unreadable scene must not lose the whole board. It is recorded
        // with no frames and reported, rather than vanishing silently.
        console.error(`[script-to-shots] scene ${raw[i].index} failed:`, (e as Error).message);
        analyzed[i] = {
          index: raw[i].index, heading: raw[i].heading, location: '', time: '',
          weights: { tension: 0, action_density: 0, dialogue_weight: 0, visual_richness: 0, character_count: 0, overall_importance: 0 },
          rationale: `Analysis failed: ${(e as Error).message}`,
          shots: [],
        };
      }
      done++;
      opts.onProgress?.(`Analysing scene ${done} of ${raw.length}…`, Math.round((done / raw.length) * 100));
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, raw.length) }, worker));

  const ordered = analyzed.filter(Boolean).sort((a, b) => a.index - b.index);

  // What each scene actually CONTAINS, counted without AI — the yardstick the
  // model's frame counts are measured against.
  const statsByScene = new Map<number, ScriptStats>(
    raw.map(sc => [sc.index, statsFor(parseScript(sc.body, isSlugline))]),
  );
  // second pass: a scene thinner than what it contains (the audit's own minimum) gets the moments it left out, before the board is audited
  await Promise.all(ordered.map(async (sc, i) => { const rawScene = raw.find(r => r.index === sc.index), st = statsByScene.get(sc.index); if (!rawScene || !st || sc.shots.length === 0) return; const need = expectedMinFrames(st); if (sc.shots.length >= need) return; try { ordered[i] = await fillGaps(rawScene, sc, need, langName, bibles.get(sc.index)); } catch (e) { console.error(`[script-to-shots] gap pass failed for scene ${sc.index}:`, (e as Error).message); } }));
  // the plan is checked against its bible and mended where it breaks it (people who are not there, what must stay out of sight, three faces in a row)
  const planIssues: PlanIssue[] = [];
  await Promise.all(ordered.map(async (sc, i) => { const b = bibles.get(sc.index); if (!b || !sc.shots.length) return; const numbered = sc.shots.map((s, k) => ({ ...s, shotNumber: k + 1 })); try { const r = await checkAndRepair(numbered, b, langName, raw.find(x => x.index === sc.index)?.body); ordered[i] = { ...sc, shots: r.shots }; planIssues.push(...r.after.map(x => ({ ...x, detail: `scene ${sc.index}: ${x.detail}` }))); } catch (e) { console.error(`[script-to-shots] plan check failed for scene ${sc.index}:`, (e as Error).message); } }));
  const pages = measureScript(undefined, scriptText).pages;
  const all = ordered.flatMap(s => s.shots);

  if (all.length === 0) {
    throw new Error('No shots could be extracted from this script.');
  }

  const truncated = !!opts.maxShots && all.length > opts.maxShots;
  const capped = opts.maxShots ? all.slice(0, opts.maxShots) : all;

  return {
    shots: capped.map((s, i) => ({ ...s, shotNumber: i + 1 })),
    scenes: ordered,
    truncated,
    coverage: auditCoverage(ordered, statsByScene, pages),
    bibles: Object.fromEntries(ordered.map(sc => [sc.heading, bibles.get(sc.index)!]).filter(([, b]) => b)),
    planIssues,
  };
}

/** Back-compatible shape for callers that only need the flat list. */
export async function extractShots(scriptText: string, opts: ExtractShotsOptions = {}): Promise<Shot[]> {
  return (await extractBreakdown(scriptText, opts)).shots;
}
