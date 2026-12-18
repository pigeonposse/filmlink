/**
 * key-moment-selector.ts — NCA-Powered Key Moment Selector
 *
 * Selects the N best moments for illustration using NCA scores.
 *
 * Algorithm (smarter than the Python evenly-spaced approach):
 *  1. Score every segment with a weighted illustration score.
 *  2. Divide the narrative into N equal windows.
 *  3. Pick the highest-scoring segment inside each window.
 *  4. Enforce minimum spacing (no two illustrations within
 *     MIN_SPACING_FRACTION of total length).
 *  5. If a window produces no valid candidate, shift to the nearest
 *     available peak.
 *
 * This guarantees:
 *  - Coverage of the full narrative arc (Act 1 → Resolution)
 *  - Each illustration falls on a genuine dramatic/visual peak
 *  - No clustering at a single tension spike
 */

import type { ParsedSegment, SegmentScores } from '@/lib/nca/nca-types';
import type { IllustrationPoint }             from './illustration-types';
import { getPhaseIndex, phaseLabel }          from '@/lib/nca/page-decision-engine';

// ── Weights for the combined illustration score ───────────────────────────────

const SCORE_WEIGHTS = {
  tension:   0.30,
  impact:    0.35,
  visual:    0.20,
  composite: 0.15,
} as const;

/** Minimum fraction of total segments that must separate two illustrations. */
const MIN_SPACING_FRACTION = 0.04; // ~4% of the book

// ── Score calculation ─────────────────────────────────────────────────────────

function scoreSegment(scores: SegmentScores): {
  tensionScore:    number;
  plotImportance:  number;
  emotionalImpact: number;
  visualPotential: number;
  combinedScore:   number;
} {
  const tensionScore    = scores.dramaticTension;
  const plotImportance  = scores.synthesized;
  const emotionalImpact = scores.sceneImpact;
  const visualPotential = scores.sceneImpact * 0.6 + scores.narrativeVelocity * 0.4;

  const combinedScore =
    tensionScore    * SCORE_WEIGHTS.tension   +
    emotionalImpact * SCORE_WEIGHTS.impact    +
    visualPotential * SCORE_WEIGHTS.visual    +
    plotImportance  * SCORE_WEIGHTS.composite;

  return { tensionScore, plotImportance, emotionalImpact, visualPotential, combinedScore };
}

// ── Justification builder ─────────────────────────────────────────────────────

function buildJustification(
  segment:   ParsedSegment,
  scores:    SegmentScores,
  phase:     string,
  combined:  number
): string {
  const parts: string[] = [];

  const phaseLabels: Record<string, string> = {
    Act1:        'mundo en calma',
    Act2_Rising: 'tensión creciente',
    Act2_Mid:    'conflicto central',
    Climax:      'clímax dramático',
    Resolution:  'desenlace',
  };

  parts.push(`Momento de ${phaseLabels[phase] ?? phase} (puntuación visual: ${combined.toFixed(2)}).`);

  if (segment.characters.length > 0) {
    parts.push(`Presencia de ${segment.characters.slice(0, 3).join(', ')}.`);
  }

  if (segment.emotionalKeywords.length > 0) {
    parts.push(`Carga emocional: ${segment.emotionalKeywords.slice(0, 4).join(', ')}.`);
  }

  if (segment.hasAction)  parts.push('Escena de acción intensa.');
  if (segment.isDialogue) parts.push('Confrontación o diálogo clave.');

  if (scores.sceneImpact >= 0.85)   parts.push('Máximo impacto visual.');
  if (scores.dramaticTension >= 0.8) parts.push('Tensión narrativa extrema.');

  return parts.join(' ');
}

// ── Main selector ─────────────────────────────────────────────────────────────

/**
 * Selects `numIllustrations` key moments from the scored NCA analysis.
 * Returns an array sorted in narrative order (ascending segmentIndex).
 */
export function selectKeyMoments(
  segments:          ParsedSegment[],
  scores:            SegmentScores[],
  numIllustrations:  number,
  /** Estimated total pages of the novel (for estimatedPage mapping). */
  estimatedTotalPages: number = 300
): IllustrationPoint[] {
  const total = segments.length;
  if (total === 0 || numIllustrations <= 0) return [];

  const n         = Math.min(numIllustrations, total);
  const minSpacing = Math.max(1, Math.floor(total * MIN_SPACING_FRACTION));

  // ── Step 1: pre-score every segment ────────────────────────────────────────
  type ScoredEntry = {
    segIdx:   number;
    combined: number;
    detail:   ReturnType<typeof scoreSegment>;
  };

  const scored: ScoredEntry[] = segments.map((_, i) => ({
    segIdx:  i,
    combined: scoreSegment(scores[i]).combinedScore,
    detail:  scoreSegment(scores[i]),
  }));

  // ── Step 2: divide into N windows ──────────────────────────────────────────
  const windowSize = total / n;
  const selected: IllustrationPoint[] = [];
  const usedIndices = new Set<number>();

  for (let w = 0; w < n; w++) {
    const winStart = Math.floor(w       * windowSize);
    const winEnd   = Math.floor((w + 1) * windowSize);

    // Candidates: inside window, not too close to already-selected
    const candidates = scored
      .slice(winStart, winEnd)
      .filter(e => {
        for (const used of usedIndices) {
          if (Math.abs(e.segIdx - used) < minSpacing) return false;
        }
        return true;
      })
      .sort((a, b) => b.combined - a.combined);

    // If no valid candidate inside window, expand search outward
    let winner: ScoredEntry | null = candidates[0] ?? null;

    if (!winner) {
      // Search outside window for nearest available peak
      const fallback = scored
        .filter(e => {
          for (const used of usedIndices) {
            if (Math.abs(e.segIdx - used) < minSpacing) return false;
          }
          return !usedIndices.has(e.segIdx);
        })
        .sort((a, b) => {
          // Sort by distance to window center then by score
          const center = (winStart + winEnd) / 2;
          const da = Math.abs(a.segIdx - center);
          const db = Math.abs(b.segIdx - center);
          return da !== db ? da - db : b.combined - a.combined;
        });
      winner = fallback[0] ?? null;
    }

    if (!winner) continue;

    usedIndices.add(winner.segIdx);

    const seg     = segments[winner.segIdx];
    const sc      = scores[winner.segIdx];
    const phaseIdx = getPhaseIndex(winner.segIdx, total);
    const phase    = phaseLabel(phaseIdx);

    const { tensionScore, plotImportance, emotionalImpact, visualPotential, combinedScore } = winner.detail;

    // Map segment index to an estimated page number
    const estimatedPage = Math.round((winner.segIdx / Math.max(total - 1, 1)) * estimatedTotalPages) + 1;

    selected.push({
      segmentIndex:    winner.segIdx,
      estimatedPage,
      tensionScore,
      plotImportance,
      emotionalImpact,
      visualPotential,
      combinedScore,
      justification:   buildJustification(seg, sc, phase, combinedScore),
      characters:      seg.characters,
      location:        seg.location,
    });
  }

  // Return in story order
  return selected.sort((a, b) => a.segmentIndex - b.segmentIndex);
}
