/**
 * model-router.ts — Smart Image Model Router
 *
 * TypeScript implementation of the Python ImageModelRouter.
 * Selects the optimal the provider image model based on:
 *   - Literary metrics (emotionalImpact, dramaticTension, visualPotential, genre)
 *   - Visual style analysis (art_styles_ranked, darkness_percent, texture_type, mood_intensity)
 *
 * Scoring formula (mirrors Python _deep_match_score weights):
 *   literary style keyword match  → 0.45 per hit
 *   art style from image refs     → style.score/100 × 0.35
 *   darkness bonus (dark genres)  → 0.40 × emotionalWeight
 *   character consistency bonus   → 0.30
 *
 * All model IDs are real model deployments used in production.
 */

import type { LiteraryMatchData, DeepStyleSynthesis } from '@/lib/utils/analyze-style-images';

// ── Model catalogue ───────────────────────────────────────────────────────────

export type PriceLevel = 'low' | 'medium' | 'high';
export type SpeedTier  = 'very_fast' | 'fast' | 'medium' | 'slow';

export interface ModelSpec {
  /** image model identifier used in runtime.run() */
  modelId: string;
  /** Human-readable name */
  name:        string;
  /** Characteristics this model excels at — used for keyword matching */
  best_for:    string[];
  price_level: PriceLevel;
  speed:       SpeedTier;
  /** Steps / guidance tuned for this model */
  params: {
    num_inference_steps: number;
    guidance_scale:      number;
    output_quality:      number;
  };
}

export interface ModelRecommendation {
  model:      ModelSpec;
  /** Composite score 0–∞ (not capped — can exceed 1 when multiple bonuses stack) */
  score:      number;
  /** Human-readable reasons for selection */
  reasons:    string[];
}

// ── Model definitions ─────────────────────────────────────────────────────────
//
// Only models that are confirmed available on the provider as of 2025/2026.
// Add new entries here to expand the catalogue — no other code needs changing.

const MODEL_CATALOGUE: Record<string, ModelSpec> = {

  'flux-1-1-pro': {
    modelId: 'black-forest-labs/flux-1.1-pro',
    name:        'FLUX 1.1 Pro',
    best_for:    ['dramatic', 'cinematic', 'dark', 'gothic', 'horror', 'high_detail',
                  'photorealistic', 'consistency', 'atmospheric', 'professional'],
    price_level: 'medium',
    speed:       'fast',
    params:      { num_inference_steps: 28, guidance_scale: 3.5, output_quality: 95 },
  },

  'seedream-45': {
    modelId: 'bytedance/seedream-4.5',
    name:        'Seedream 4.5',
    best_for:    ['painterly', 'literary', 'watercolor', 'book', 'portrait',
                  'soft', 'lyrical', 'nature', 'romantic', 'illustration'],
    price_level: 'medium',
    speed:       'medium',
    params:      { num_inference_steps: 30, guidance_scale: 4.0, output_quality: 100 },
  },

  'flux-dev': {
    modelId: 'black-forest-labs/flux-dev',
    name:        'FLUX Dev',
    best_for:    ['artistic', 'creative', 'experimental', 'surrealist', 'conceptual',
                  'abstract', 'expressive', 'fantasy', 'sci_fi'],
    price_level: 'low',
    speed:       'fast',
    params:      { num_inference_steps: 28, guidance_scale: 3.5, output_quality: 95 },
  },

  'recraft-v3': {
    modelId: 'recraft-ai/recraft-v3',
    name:        'Recraft V3',
    best_for:    ['editorial', 'design', 'commercial', 'vector', 'clean',
                  'magazine', 'minimalist', 'graphic', 'article'],
    price_level: 'medium',
    speed:       'fast',
    params:      { num_inference_steps: 28, guidance_scale: 3.5, output_quality: 95 },
  },

  'ideogram-v2': {
    modelId: 'ideogram-ai/ideogram-v2-turbo',
    name:        'Ideogram V2 Turbo',
    best_for:    ['poster', 'typography', 'text_heavy', 'title', 'cover', 'lettering'],
    price_level: 'medium',
    speed:       'very_fast',
    params:      { num_inference_steps: 20, guidance_scale: 3.0, output_quality: 90 },
  },

  'seedream-5-lite': {
    modelId: 'bytedance/seedream-5-lite',
    name:        'Seedream 5 Lite',
    best_for:    ['portrait', 'character', 'detail', 'manga', 'anime', 'ink'],
    price_level: 'low',
    speed:       'fast',
    params:      { num_inference_steps: 20, guidance_scale: 3.5, output_quality: 90 },
  },

};

// ── Default fallback when nothing matches ──────────────────────────────────────
const DEFAULT_MODEL_KEY = 'flux-dev';

// ── Scoring ───────────────────────────────────────────────────────────────────

/**
 * Scores a single model against the literary and visual data.
 * Mirrors Python ImageModelRouter.recommend_best_models() weights exactly.
 */
function scoreModel(
  spec:           ModelSpec,
  literary:       LiteraryMatchData,
  synthesis:      DeepStyleSynthesis | null,
): { score: number; reasons: string[] } {
  let score   = 0;
  const reasons: string[] = [];

  const keywords = [
    ...(literary.style_keywords ?? []),
    ...(literary.mood?.split(/[\s,]+/) ?? []),
    literary.genre ?? '',
  ].map(k => k.toLowerCase()).filter(Boolean);

  const emotionalWeight = (literary.emotionalImpact ?? 0.75) * 1.4;

  // 1. Literary keyword → model best_for match (0.45 per hit)
  for (const strength of spec.best_for) {
    const strengthWords = strength.replace(/_/g, ' ').split(' ');
    if (keywords.some(kw => strengthWords.some(sw => kw.includes(sw) || sw.includes(kw)))) {
      score += 0.45;
      reasons.push(`"${strength}" matches literary keywords`);
    }
  }

  // 2. Art style from image references (score/100 × 0.35 per match)
  if (synthesis?.scored_images?.length) {
    const topImage = synthesis.scored_images[0];
    for (const artStyle of (topImage.analysis.art_styles_ranked ?? [])) {
      const styleWords = artStyle.style.toLowerCase().split(/[\s_,]+/);
      if (spec.best_for.some(b => styleWords.some(sw => b.includes(sw) || sw.includes(b)))) {
        const contrib = (artStyle.score / 100) * 0.35;
        score += contrib;
        reasons.push(`image style "${artStyle.style}" (${artStyle.score}%) matches model strength`);
      }
    }
  }

  // 3. Dark genre bonus — mirrors Python darkness_level > 60 check
  const darknessPct = synthesis?.scored_images?.[0]?.analysis?.darkness_percent ?? 0;
  const darkBestFor = ['dark', 'gothic', 'cinematic', 'atmospheric', 'horror'];
  if (darknessPct > 60 && spec.best_for.some(b => darkBestFor.includes(b))) {
    const bonus = 0.40 * emotionalWeight;
    score += bonus;
    reasons.push(`dark atmosphere (${darknessPct.toFixed(0)}% dark) + emotional weight ${emotionalWeight.toFixed(2)}`);
  }

  // 4. Character consistency bonus
  const facesDetected = synthesis?.scored_images?.[0]?.analysis?.faces_count ?? 0;
  if (facesDetected > 0 && spec.best_for.includes('consistency')) {
    score += 0.30;
    reasons.push(`${facesDetected} face(s) detected → consistency bonus`);
  }

  // 5. Tension-based boost for cinematic/dramatic models
  const tension = literary.dramaticTension ?? 0;
  if (tension > 0.80 && spec.best_for.some(b => ['dramatic', 'cinematic', 'high_detail'].includes(b))) {
    score += 0.25;
    reasons.push(`high dramatic tension (${(tension * 100).toFixed(0)}%) boosts cinematic models`);
  }

  // 6. Visual complexity boost for detail-heavy models
  const edgeDensity = synthesis?.scored_images?.[0]?.analysis?.edge_density ?? 50;
  const visual = literary.visualPotential ?? 0.75;
  if (edgeDensity > 60 && visual > 0.75 && spec.best_for.includes('high_detail')) {
    score += 0.20;
    reasons.push(`high edge density (${edgeDensity.toFixed(0)}) + visual potential (${(visual * 100).toFixed(0)}%)`);
  }

  return { score: Math.round(score * 10000) / 10000, reasons };
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Selects the top N image models for the given literary + visual context.
 *
 * @param literary   Metrics from the literary work (NCA / poem axes / article axes)
 * @param synthesis  Output of analyzeAndMatchStyleImages (may be null)
 * @param topN       How many ranked recommendations to return (default 3)
 */
export function selectBestModels(
  literary:  LiteraryMatchData,
  synthesis: DeepStyleSynthesis | null,
  topN       = 3,
): ModelRecommendation[] {
  const scored: ModelRecommendation[] = Object.values(MODEL_CATALOGUE).map(spec => {
    const { score, reasons } = scoreModel(spec, literary, synthesis);
    return { model: spec, score, reasons };
  });

  const ranked = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topN);

  console.log(
    '[model-router] Rankings: ' +
    ranked.map(r => `${r.model.name}=${r.score.toFixed(3)}`).join(', ')
  );

  return ranked;
}

/**
 * Convenience: returns the single best model for immediate use.
 * Falls back to flux-dev if nothing scores above 0.
 */
export function selectBestModel(
  literary:  LiteraryMatchData,
  synthesis: DeepStyleSynthesis | null,
): ModelRecommendation {
  const top = selectBestModels(literary, synthesis, 1);
  if (top[0]?.score > 0) return top[0];

  return {
    model:   MODEL_CATALOGUE[DEFAULT_MODEL_KEY],
    score:   0,
    reasons: ['fallback to default model (no strong match found)'],
  };
}

/**
 * Returns all models in the catalogue (useful for UI display / override).
 */
export function getAllModels(): ModelSpec[] {
  return Object.values(MODEL_CATALOGUE);
}
