/**
 * render-queue.ts — Prioritized Rendering Queue (#7)
 *
 * Builds a priority-ordered list of segments to render.
 * High-impact pages (Climax, Jaw Drop, splash) render first
 * so the user sees the most impressive pages in live previews.
 *
 * Priority tiers (higher = renders sooner):
 *   5 — Absolute climax / single-panel splash in Climax phase
 *   4 — Jaw Drop category, high ncaScore
 *   3 — Action fights (Lucha), Act2_Mid high tension
 *   2 — Act2_Rising, standard tension
 *   1 — Setup (Act1) and Resolution — world-building and wrap-up
 */

import type { LayoutDecision } from '@/lib/nca/nca-types';
import type { ParsedSegment }  from '@/lib/nca/nca-types';
import type { NarrativePhaseLabel } from '@/lib/nca/page-decision-engine';
import { getPhaseIndex, phaseLabel } from '@/lib/nca/page-decision-engine';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RenderQueueEntry {
  /** Original segment index (for re-ordering output). */
  segmentIndex: number;
  /** Priority score — higher renders first. */
  priority: number;
  /** Priority tier label for logging. */
  tier: 'climax' | 'jaw-drop' | 'action' | 'rising' | 'setup';
  layout: LayoutDecision;
  segment: ParsedSegment;
  /** Composite prompt ready for the render client. */
  prompt: string;
  negativePrompt: string;
}

// ── Priority calculator ───────────────────────────────────────────────────────

function calculatePriority(
  layout: LayoutDecision,
  segIndex: number,
  totalSegs: number
): { priority: number; tier: RenderQueueEntry['tier'] } {
  const phaseIdx  = getPhaseIndex(segIndex, totalSegs);
  const phase     = phaseLabel(phaseIdx) as NarrativePhaseLabel;
  const ncaScore  = layout.ncaScore;
  const category  = layout.pageLayout?.category ?? '';
  const isSplash  = layout.isSplashPage;

  // Tier 5 — absolute climax splash
  if (phase === 'Climax' && isSplash) {
    return { priority: 5.0 + ncaScore, tier: 'climax' };
  }

  // Tier 4 — Jaw Drop category (any phase)
  if (category === 'Jaw Drop') {
    return { priority: 4.0 + ncaScore, tier: 'jaw-drop' };
  }

  // Tier 3 — Fight/action heavy segments
  if (category === 'Lucha' || (ncaScore >= 0.75 && phase === 'Act2_Mid')) {
    return { priority: 3.0 + ncaScore, tier: 'action' };
  }

  // Tier 2 — Rising action
  if (phase === 'Act2_Rising' || phase === 'Act2_Mid') {
    return { priority: 2.0 + ncaScore, tier: 'rising' };
  }

  // Tier 1 — Setup and resolution
  return { priority: 1.0 + ncaScore, tier: 'setup' };
}

// ── Queue builder ─────────────────────────────────────────────────────────────

/**
 * Builds a priority-sorted render queue from layouts, segments, and prompts.
 * Call this after all prompts are built to get the optimal render order.
 *
 * After rendering in this order, use `sortBySegmentIndex()` to restore
 * the original story order for the final output.
 */
export function buildRenderQueue(
  layouts:        LayoutDecision[],
  segments:       ParsedSegment[],
  prompts:        string[],
  negativePrompts: string[]
): RenderQueueEntry[] {
  const total = layouts.length;

  const entries: RenderQueueEntry[] = layouts.map((layout, i) => {
    const { priority, tier } = calculatePriority(layout, i, total);

    return {
      segmentIndex:  i,
      priority,
      tier,
      layout,
      segment:       segments[i],
      prompt:        prompts[i] ?? '',
      negativePrompt: negativePrompts[i] ?? '',
    };
  });

  // Sort by priority descending (highest renders first)
  entries.sort((a, b) => b.priority - a.priority);

  return entries;
}

/**
 * Re-sorts a rendered queue back into story order.
 * Call after all rendering is complete.
 */
export function sortBySegmentIndex(queue: RenderQueueEntry[]): RenderQueueEntry[] {
  return [...queue].sort((a, b) => a.segmentIndex - b.segmentIndex);
}

/** Returns the distribution of tiers for logging. */
export function queueSummary(queue: RenderQueueEntry[]): string {
  const counts: Record<string, number> = {};
  for (const entry of queue) {
    counts[entry.tier] = (counts[entry.tier] ?? 0) + 1;
  }
  return Object.entries(counts)
    .map(([tier, n]) => `${tier}:${n}`)
    .join('  ');
}
