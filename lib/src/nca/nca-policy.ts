/**
 * NCA-POLICY.TS — Novel Comic Analyzer Policy
 * Adapted from CTH Framework by Alejo Malia
 *
 * All numeric assumptions externalized per the CTH Policy architecture.
 * Domain: Literary narrative → comic panel layout.
 */

import type { NCAPolicy } from './nca-types';

export const DEFAULT_NCA_POLICY: NCAPolicy = {
  version: "1.0-narrative",
  author: "Alejo Malia",

  synthesis: {
    weights: {
      dramaticTension:  0.35,  // primary driver of layout decisions
      characterWeight:  0.20,  // protagonist scenes get larger panels
      dialogueDensity:  0.15,  // high dialogue → grid; low → cinematic/splash
      narrativeVelocity: 0.15, // fast-paced → fewer, bigger panels
      sceneImpact:      0.15,  // visual punch potential
    },
    splashThreshold:    0.82,  // synthesized > 0.82 → full-page splash
    cinematicThreshold: 0.60,  // synthesized > 0.60 → 2-panel cinematic
    gridThreshold:      0.30,  // synthesized < 0.30 → 6-panel grid
    targetPagesPerSegment: 0.5, // avg pages per parsed segment (2 segments/page)
  },

  layout: {
    maxSplashRatio: 0.20,  // max 20% of pages can be splash
    minPanels: 1,
    maxPanels: 6,
  },
};

// ── Genre-specific policy overrides ──────────────────────────────────────────

export const GENRE_POLICIES: Record<string, Partial<NCAPolicy['synthesis']>> = {
  'cyberpunk': {
    weights: { dramaticTension: 0.40, characterWeight: 0.15, dialogueDensity: 0.10, narrativeVelocity: 0.25, sceneImpact: 0.10 },
    splashThreshold: 0.78,
    cinematicThreshold: 0.55,
  },
  'epic_fantasy': {
    weights: { dramaticTension: 0.30, characterWeight: 0.25, dialogueDensity: 0.15, narrativeVelocity: 0.15, sceneImpact: 0.15 },
    splashThreshold: 0.80,
    cinematicThreshold: 0.58,
  },
  'drama': {
    weights: { dramaticTension: 0.25, characterWeight: 0.30, dialogueDensity: 0.25, narrativeVelocity: 0.10, sceneImpact: 0.10 },
    splashThreshold: 0.88,
    cinematicThreshold: 0.65,
    gridThreshold: 0.40,  // drama uses more grids
  },
  'horror': {
    weights: { dramaticTension: 0.45, characterWeight: 0.15, dialogueDensity: 0.10, narrativeVelocity: 0.15, sceneImpact: 0.15 },
    splashThreshold: 0.75,
    cinematicThreshold: 0.52,
  },
  'shonen_manga': {
    weights: { dramaticTension: 0.35, characterWeight: 0.20, dialogueDensity: 0.15, narrativeVelocity: 0.20, sceneImpact: 0.10 },
    splashThreshold: 0.80,
    cinematicThreshold: 0.58,
  },
};

export function buildPolicy(genre: string): NCAPolicy {
  const override = GENRE_POLICIES[genre.toLowerCase().replace(' ', '_')] ?? {};
  return {
    ...DEFAULT_NCA_POLICY,
    synthesis: {
      ...DEFAULT_NCA_POLICY.synthesis,
      ...override,
      weights: {
        ...DEFAULT_NCA_POLICY.synthesis.weights,
        ...(override.weights ?? {}),
      },
    },
  };
}
