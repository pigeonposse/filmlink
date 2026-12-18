/**
 * illustration-types.ts — Book Illustration System
 *
 * Types for the novel illustration pipeline.
 * Mirrors the Python models.py (IllustrationPoint, StyleBible,
 * FinalIllustration) but expressed as TypeScript interfaces and
 * mapped to the NCA scoring system already in place.
 */

import type { CharacterDescriptions } from '@/lib/nca/nca-types';

// ── Input config ───────────────────────────────────────────────────────────────

export interface IllustrationConfig {
  manuscriptText:       string;
  genre:                string;
  tone:                 string;
  numIllustrations:     number;         // 5–20
  artStyle:             string;         // same keys as comic generator
  colorPalette:         string[];
  characterDescriptions: CharacterDescriptions;
  aspectRatio:          '16:9' | '3:4' | '2:3' | '1:1';
  loraZipUrl?:          string;
  /** standard = no post-processing; premium = face-restore + ×4 upscale */
  tier:                 'standard' | 'premium';
  /** Unified style guidance from reference image analysis — appended to every prompt */
  styleGuidance?:       string;
  /** image model ID selected by model-router (overrides default Seedream 4.5) */
  preferredModelId?:    string;
}

// ── NCA-scored illustration moment ────────────────────────────────────────────

export interface IllustrationPoint {
  /** Index in the segments array. */
  segmentIndex:   number;
  /** Estimated page number (segments are mapped to pages linearly). */
  estimatedPage:  number;

  // ── NCA-derived scores (all 0-1) ──────────────────────────────────────────
  tensionScore:   number;   // dramaticTension
  plotImportance: number;   // synthesized composite
  emotionalImpact: number;  // sceneImpact
  visualPotential: number;  // (sceneImpact*0.6 + narrativeVelocity*0.4)
  /** Weighted sum used for final ranking. */
  combinedScore:  number;

  /** Auto-generated from segment keywords, characters, location. */
  justification:  string;
  characters:     string[];
  location:       string;
}

// ── Output ────────────────────────────────────────────────────────────────────

export interface FinalIllustration {
  /** 1-based index in the output set. */
  index:            number;
  /** Estimated page in the novel. */
  pageReference:    number;
  segmentIndex:     number;
  sceneDescription: string;
  fullPrompt:       string;
  negativePrompt:   string;
  imageUrl:         string;
  styleBibleSummary: string;
  scores: {
    tension:   number;
    emotional: number;
    visual:    number;
    combined:  number;
  };
}

export interface IllustrationJobResult {
  totalIllustrations: number;
  illustrations:      FinalIllustration[];
  styleBibleLabel:    string;
  genre:              string;
}
