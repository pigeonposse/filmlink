/**
 * coverage-audit.ts — did the breakdown actually cover the script?
 *
 * THE PROBLEM
 * The frame count per scene is decided by a model weighing that scene. That is
 * the right way to do it — a transition and a confrontation are not the same
 * job — but it is also unverifiable on its own: nothing stops the model from
 * quietly giving a nine-block action scene two frames, and nobody notices until
 * a director is on set looking for a shot that was never boarded.
 *
 * THE CHECK
 * The parser counts what each scene actually CONTAINS — action blocks, dialogue
 * lines, inserts — deterministically, with no AI involved. This module compares
 * that against what the breakdown produced and flags scenes whose coverage does
 * not add up.
 *
 * It is a smoke alarm, not a judge: it cannot tell whether a frame is any good,
 * only whether a scene got conspicuously fewer than its content implies. That
 * is deliberately the only claim it makes.
 */

import type { AnalyzedScene } from './scene-analyzer';
import type { ScriptStats } from './script-parser';

export type GapSeverity = 'ok' | 'thin' | 'uncovered';

export interface SceneCoverage {
  index: number;
  heading: string;
  /** Share of the whole script this scene represents, 0-100. */
  weightPercent: number;
  importance: number;
  frames: number;
  /** Frames the scene's own content suggests as a floor. */
  expectedMin: number;
  actionBlocks: number;
  dialogueLines: number;
  severity: GapSeverity;
  note: string;
}

export interface CoverageReport {
  pages: number;
  scenes: number;
  frames: number;
  /** Frames per page — a sanity figure a director recognises. */
  framesPerPage: number;
  perScene: SceneCoverage[];
  /** Scenes needing a second look, worst first. */
  gaps: SceneCoverage[];
  /** True when nothing was flagged. */
  clean: boolean;
}

/**
 * The floor a scene's own content implies.
 *
 * An action block is a distinct thing to stage, so it needs a frame. Dialogue
 * does not need one line per frame — a two-shot covers an exchange — so it is
 * counted in groups of four. An insert is by definition its own shot.
 *
 * These are minimums, not targets: going above them is the model doing its job.
 */
export function expectedMinFrames(stats: ScriptStats): number {
  const fromAction   = stats.actionBlocks;
  const fromDialogue = Math.ceil(stats.dialogueLines / 4);
  const fromInserts  = stats.inserts;
  return Math.max(2, Math.min(24, fromAction + fromDialogue + fromInserts));
}

export function auditCoverage(
  scenes: AnalyzedScene[],
  statsByScene: Map<number, ScriptStats>,
  pages: number,
): CoverageReport {
  const totalFrames = scenes.reduce((n, s) => n + s.shots.length, 0);
  const totalWeight = scenes.reduce((n, s) => n + Math.max(0.1, s.weights.overall_importance), 0);

  const perScene: SceneCoverage[] = scenes.map(s => {
    const stats = statsByScene.get(s.index) ?? {
      actionBlocks: 0, dialogueLines: 0, speeches: 0, speakers: [], transitions: 0,
      sfx: 0, music: 0, inserts: 0, dialogueRatio: 0,
    };
    const expectedMin = expectedMinFrames(stats);
    const frames = s.shots.length;

    let severity: GapSeverity = 'ok';
    let note = '';
    if (frames === 0) {
      severity = 'uncovered';
      note = 'No frames at all — this scene is missing from the board.';
    } else if (frames < expectedMin * 0.5) {
      severity = 'uncovered';
      note = `${frames} frames for ${stats.actionBlocks} action blocks and ${stats.dialogueLines} dialogue lines — far below what this scene contains.`;
    } else if (frames < expectedMin) {
      severity = 'thin';
      note = `${frames} frames where the content suggests at least ${expectedMin}.`;
    }

    return {
      index: s.index,
      heading: s.heading || `Scene ${s.index}`,
      weightPercent: Number(((Math.max(0.1, s.weights.overall_importance) / totalWeight) * 100).toFixed(1)),
      importance: s.weights.overall_importance,
      frames,
      expectedMin,
      actionBlocks: stats.actionBlocks,
      dialogueLines: stats.dialogueLines,
      severity,
      note,
    };
  });

  const rank: Record<GapSeverity, number> = { uncovered: 0, thin: 1, ok: 2 };
  const gaps = perScene
    .filter(s => s.severity !== 'ok')
    .sort((a, b) => rank[a.severity] - rank[b.severity] || (b.expectedMin - b.frames) - (a.expectedMin - a.frames));

  return {
    pages,
    scenes: scenes.length,
    frames: totalFrames,
    framesPerPage: pages > 0 ? Number((totalFrames / pages).toFixed(1)) : 0,
    perScene,
    gaps,
    clean: gaps.length === 0,
  };
}
