/**
 * page-decision-engine.ts — Comic Page Decision Engine
 * Ported from Python ComicPageDecisionEngine.
 *
 * Receives NCA per-segment scores and returns a rich PageLayoutDecision
 * that includes:
 *  - The chosen ComicPageLayout (from the 80-layout catalog)
 *  - Top-3 candidate layouts with scores
 *  - A plain-English justification string
 *  - A composite score (0-1) for the page
 *  - The narrative phase label
 *
 * This feeds directly into buildScenePrompt() to give the image model
 * precise composition instructions for each page.
 */

import type { SegmentScores } from './nca-types';
import {
  type ComicPageLayout,
  selectPageLayout,
  getBestGeneralLayout,
  getSpecializedLayouts,
  GENRE_CATEGORY_HINTS,
  SPECIALIZED_LAYOUTS,
} from './comic-layouts';

// ── Types ─────────────────────────────────────────────────────────────────────

export type NarrativePhaseLabel =
  | 'Act1'
  | 'Act2_Rising'
  | 'Act2_Mid'
  | 'Climax'
  | 'Resolution';

export interface PageWeights {
  pageNumber: number;
  tension: number;            // 0-1 (NCA dramaticTension)
  action: number;             // 0-1 (NCA narrativeVelocity)
  dialogueDensity: number;    // 0-1 (NCA dialogueDensity)
  emotionalImpact: number;    // 0-1 (NCA characterWeight)
  visualPotential: number;    // 0-1 (NCA sceneImpact)
  phase: NarrativePhaseLabel;
}

export interface LayoutCandidate {
  layoutId: number;
  name: string;
  score: number;
  bestFor: string;
  structure: string;
}

export interface PageLayoutDecision {
  pageNumber: number;
  phase: NarrativePhaseLabel;
  compositeScore: number;          // 0-1
  candidateLayouts: LayoutCandidate[];  // top 3
  chosenLayout: ComicPageLayout;
  justification: string;
}

// ── Phase index helpers ───────────────────────────────────────────────────────

/**
 * Maps a segment index to a 0-4 phase index using the same thresholds
 * as the Python ComicPageDecisionEngine._get_phase_index().
 */
export function getPhaseIndex(segmentIndex: number, totalSegments: number): number {
  const progress = segmentIndex / Math.max(totalSegments, 1);
  if (progress < 0.20) return 0;       // Act1
  if (progress < 0.45) return 1;       // Act2 Rising
  if (progress < 0.70) return 2;       // Act2 Mid
  if (progress < 0.90) return 3;       // Climax
  return 4;                            // Resolution
}

export function phaseLabel(phaseIndex: number): NarrativePhaseLabel {
  const labels: NarrativePhaseLabel[] = [
    'Act1', 'Act2_Rising', 'Act2_Mid', 'Climax', 'Resolution',
  ];
  return labels[phaseIndex] ?? 'Act2_Mid';
}

// ── Composite score ───────────────────────────────────────────────────────────
// Mirrors Python _calculate_composite_score().

export function calculateCompositeScore(weights: PageWeights): number {
  return Math.min(1,
    weights.tension         * 0.40 +
    weights.action          * 0.25 +
    weights.emotionalImpact * 0.20 +
    weights.visualPotential * 0.15
  );
}

// ── Candidate scoring (independent of selectPageLayout) ───────────────────────

function candidateScore(layout: ComicPageLayout, tension10: number, action10: number): number {
  return (
    layout.recommendedTension * 0.35 +
    layout.recommendedAction  * 0.30 +
    layout.visualImpact       * 0.35 -
    Math.abs(layout.recommendedTension - tension10) * 0.20 -
    Math.abs(layout.recommendedAction  - action10)  * 0.15
  );
}

// ── Justification builder ─────────────────────────────────────────────────────

function buildJustification(weights: PageWeights, layout: ComicPageLayout): string {
  const reasons: string[] = [];

  if (weights.tension >= 0.8)         reasons.push('high dramatic tension');
  if (weights.action >= 0.75)         reasons.push('high action density');
  if (weights.emotionalImpact >= 0.8) reasons.push('strong emotional impact');
  if (weights.visualPotential >= 0.85) reasons.push('high visual potential');
  if (weights.dialogueDensity >= 0.7) reasons.push('dialogue-heavy scene');

  const reasonStr = reasons.length > 0
    ? reasons.join(', ')
    : 'balanced narrative moment';

  return `Layout "${layout.name}" selected for ${reasonStr} in phase ${weights.phase}. `
       + `Structure: ${layout.structure}. Best for: ${layout.bestFor}.`;
}

// ── Main decision function ────────────────────────────────────────────────────

/**
 * Decides the best ComicPageLayout for a single page given its NCA scores.
 *
 * @param scores    - Full NCA SegmentScores for the segment (0-1 scale)
 * @param segIndex  - Segment index in the full story
 * @param totalSegs - Total number of segments
 * @param genre     - Project genre string
 * @returns         PageLayoutDecision with chosen layout + candidates
 */
export function decidePageLayout(
  scores: SegmentScores,
  segIndex: number,
  totalSegs: number,
  genre: string
): PageLayoutDecision {
  const pIndex = getPhaseIndex(segIndex, totalSegs);
  const phase  = phaseLabel(pIndex);

  const weights: PageWeights = {
    pageNumber:      segIndex,
    tension:         scores.dramaticTension,
    action:          scores.narrativeVelocity,
    dialogueDensity: scores.dialogueDensity,
    emotionalImpact: scores.characterWeight,
    visualPotential: scores.sceneImpact,
    phase,
  };

  // Composite score
  const compositeScore = calculateCompositeScore(weights);

  // Choose the best layout via the main selector
  const chosen = selectPageLayout(
    scores.dramaticTension,
    scores.narrativeVelocity,
    scores.dialogueDensity,
    scores.sceneImpact,
    genre,
    pIndex
  );

  // Build top-3 candidate list from genre-hinted pool + chosen
  const tension10 = scores.dramaticTension  * 10;
  const action10  = scores.narrativeVelocity * 10;

  const genreHints = GENRE_CATEGORY_HINTS[genre.toLowerCase()] ?? [];
  const specializedCats = genreHints.filter(h =>
    SPECIALIZED_LAYOUTS.some(l => l.category === h)
  );

  const candidatePool = specializedCats.length > 0
    ? getSpecializedLayouts(tension10, action10, specializedCats[0], 5)
    : [];

  // Also include the general best
  const generalBest = getBestGeneralLayout(tension10, action10, scores.dialogueDensity * 10);
  const poolWithGeneral = [...candidatePool, generalBest, chosen];

  // Deduplicate by layoutId and sort by candidateScore
  const unique = Array.from(
    new Map(poolWithGeneral.map(l => [l.layoutId, l])).values()
  );

  const topCandidates: LayoutCandidate[] = unique
    .sort((a, b) => candidateScore(b, tension10, action10) - candidateScore(a, tension10, action10))
    .slice(0, 3)
    .map(l => ({
      layoutId: l.layoutId,
      name:     l.name,
      score:    parseFloat(candidateScore(l, tension10, action10).toFixed(3)),
      bestFor:  l.bestFor,
      structure: l.structure,
    }));

  return {
    pageNumber: segIndex,
    phase,
    compositeScore: parseFloat(compositeScore.toFixed(3)),
    candidateLayouts: topCandidates,
    chosenLayout: chosen,
    justification: buildJustification(weights, chosen),
  };
}

/**
 * Batch version: decides layouts for every segment in the story.
 */
export function decideAllPageLayouts(
  allScores: SegmentScores[],
  genre: string
): PageLayoutDecision[] {
  return allScores.map((scores, i) =>
    decidePageLayout(scores, i, allScores.length, genre)
  );
}
