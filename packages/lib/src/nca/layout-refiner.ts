/**
 * layout-refiner.ts — Layout Refinement Engine (#3)
 *
 * Post-processes a chosen ComicPageLayout AFTER the decision engine picks it.
 * Adjusts panel counts, avoids repetition, and matches the layout
 * to fine-grained scene signals that the broad scoring misses.
 *
 * Rules applied (in order):
 *  1. Repetition guard  — avoid 3+ identical layouts in a row
 *  2. Panel count sync  — match panelCount to character count + dialogue density
 *  3. Phase enforcement — guarantee at least one splash in the Climax window
 *  4. Transition buffer — never put two Jaw Drop splash pages back-to-back
 *  5. Character density — many characters force grid; single char allows splash
 */

import type { ComicPageLayout } from './comic-layouts';
import {
  GENERAL_LAYOUTS,
  SPECIALIZED_LAYOUTS,
  getBestGeneralLayout,
  getSpecializedLayouts,
} from './comic-layouts';
import type { NarrativePhaseLabel } from './page-decision-engine';

// ── Context passed in from the generator ─────────────────────────────────────

export interface RefinementContext {
  /** The last 1-3 layout names that were used (most recent last). */
  recentLayoutNames: string[];
  /** How many named characters appear in this segment. */
  characterCount: number;
  /** Raw dialogue density 0-1. */
  dialogueDensity: number;
  /** Approximate word count for this segment. */
  segmentWordCount: number;
  /** Current narrative phase. */
  phase: NarrativePhaseLabel;
  /** Has the climax splash already been placed? */
  climaxSplashPlaced: boolean;
  /** NCA scores (0-1) for this segment. */
  tension: number;
  action: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function countRepetitions(name: string, recentNames: string[]): number {
  let count = 0;
  for (let i = recentNames.length - 1; i >= 0; i--) {
    if (recentNames[i] === name) count++;
    else break;
  }
  return count;
}

function findAlternative(
  current: ComicPageLayout,
  tension10: number,
  action10: number,
  excludeNames: string[]
): ComicPageLayout {
  // Try specialized first, then general
  const allCandidates = [
    ...getSpecializedLayouts(tension10, action10, current.category, 5),
    ...GENERAL_LAYOUTS.filter(l => l.category === current.category).slice(0, 5),
  ].filter(l => !excludeNames.includes(l.name) && l.name !== current.name);

  if (allCandidates.length > 0) return allCandidates[0];
  return getBestGeneralLayout(tension10, action10);
}

// ── Main refiner ──────────────────────────────────────────────────────────────

export interface RefinedLayout {
  layout: ComicPageLayout;
  adjustedPanelCount: number;
  refinements: string[];  // list of applied rule names for debug
}

export function refineLayout(
  chosen: ComicPageLayout,
  ctx: RefinementContext
): RefinedLayout {
  let layout = chosen;
  let panelCount = chosen.maxPanels;
  const refinements: string[] = [];

  const tension10 = ctx.tension * 10;
  const action10  = ctx.action  * 10;

  // ── Rule 1: Repetition guard ────────────────────────────────────────────────
  // Avoid the same layout name 3+ times in a row
  const reps = countRepetitions(layout.name, ctx.recentLayoutNames);
  if (reps >= 2) {
    const alt = findAlternative(layout, tension10, action10, ctx.recentLayoutNames);
    layout = alt;
    refinements.push(`repetition-guard: swapped "${chosen.name}" → "${alt.name}"`);
  }

  // ── Rule 2: Back-to-back Jaw Drop guard ────────────────────────────────────
  // Never have two Jaw Drop splash pages in sequence
  const lastWasJawDrop = ctx.recentLayoutNames.slice(-1)[0]
    && SPECIALIZED_LAYOUTS.find(l => l.name === ctx.recentLayoutNames.slice(-1)[0])?.category === 'Jaw Drop';

  if (lastWasJawDrop && layout.category === 'Jaw Drop') {
    const alt = getBestGeneralLayout(tension10, action10, ctx.dialogueDensity * 10);
    layout = alt;
    refinements.push(`jaw-drop-buffer: inserted "${alt.name}" between Jaw Drop pages`);
  }

  // ── Rule 3: Force climax splash ────────────────────────────────────────────
  // If we're in the Climax phase and no splash has been placed yet, force one
  if (ctx.phase === 'Climax' && !ctx.climaxSplashPlaced && layout.maxPanels > 1) {
    const splashCandidates = SPECIALIZED_LAYOUTS.filter(
      l => l.category === 'Jaw Drop' && l.maxPanels === 1
    );
    if (splashCandidates.length > 0) {
      layout = splashCandidates[0];
      refinements.push(`climax-splash: forced splash "${layout.name}" (first climax page)`);
    }
  }

  // ── Rule 4: Character density adjustment ───────────────────────────────────
  // Single character + high tension → prefer splash / cinematic (fewer panels)
  // Many characters → prefer grid / standard (more panels to show everyone)
  if (ctx.characterCount === 1 && ctx.tension >= 0.75 && layout.maxPanels > 3) {
    // Try to find a layout with fewer panels
    const reduced = [...SPECIALIZED_LAYOUTS, ...GENERAL_LAYOUTS]
      .filter(l => l.maxPanels <= 2 && l.name !== layout.name)
      .sort((a, b) => Math.abs(a.recommendedTension - tension10) - Math.abs(b.recommendedTension - tension10));
    if (reduced.length > 0) {
      layout = reduced[0];
      refinements.push(`single-char-focus: reduced to "${layout.name}" (max ${layout.maxPanels} panels)`);
    }
  }

  if (ctx.characterCount >= 5 && layout.maxPanels < 4) {
    const gridCandidates = GENERAL_LAYOUTS.filter(l => l.maxPanels >= 4 && l.maxPanels <= 9);
    if (gridCandidates.length > 0) {
      layout = getBestGeneralLayout(tension10, action10, ctx.dialogueDensity * 10);
      refinements.push(`crowd-grid: many characters → "${layout.name}"`);
    }
  }

  // ── Rule 5: Panel count adjustment ─────────────────────────────────────────
  // Fine-tune panelCount within the layout's allowed max

  // Short segment (< 50 words) → use fewer panels for breathing room
  if (ctx.segmentWordCount < 50 && panelCount > 3) {
    panelCount = Math.min(panelCount, 3);
    refinements.push(`short-segment: capped panelCount to ${panelCount}`);
  }

  // Heavy dialogue → more panels for back-and-forth
  if (ctx.dialogueDensity > 0.7 && panelCount < 4 && layout.maxPanels >= 4) {
    panelCount = Math.min(layout.maxPanels, 6);
    refinements.push(`dialogue-panels: expanded to ${panelCount} panels`);
  }

  // High action → fewer panels (each one carries more weight)
  if (ctx.action >= 0.85 && panelCount > 4) {
    panelCount = Math.min(panelCount, 4);
    refinements.push(`action-impact: capped panelCount to ${panelCount}`);
  }

  // Setup phase → at least 3 panels (world-building needs space)
  if (ctx.phase === 'Act1' && panelCount < 3 && layout.maxPanels >= 3) {
    panelCount = 3;
    refinements.push(`setup-space: minimum 3 panels in Act 1`);
  }

  // Resolution → max 4 panels (quiet, not rushed)
  if (ctx.phase === 'Resolution' && panelCount > 4) {
    panelCount = 4;
    refinements.push(`resolution-quiet: capped to 4 panels`);
  }

  return {
    layout,
    adjustedPanelCount: Math.max(1, Math.min(panelCount, layout.maxPanels)),
    refinements,
  };
}
