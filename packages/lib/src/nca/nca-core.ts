/**
 * NCA-CORE.TS — Novel Comic Analyzer v1.0
 * Author: Alejo Malia
 *
 * Adapted from the CTH Framework architecture.
 * Replaces socio-historical dimensions with literary narrative dimensions:
 *
 *   CTH Foundation     → DramaticTensionEngine
 *   CTH Token Dynamics → CharacterWeightEngine
 *   CTH Temporal       → NarrativeArcEngine
 *   CTH Chaos          → DialogueDensityEngine
 *   CTH Butterfly      → SceneImpactEngine
 *
 * Input:  ParsedSegment[] from LLM adapter
 * Output: NCAAnalysis with tension map, layout decisions, character map
 *
 * Deterministic: same input + same policy = same output (SHA-256 verifiable).
 * No Math.random() — all noise is trigonometric.
 */

import { createHash } from 'crypto';
import type {
  ParsedSegment, SegmentScores, LayoutDecision,
  NCAAnalysis, NCAPolicy, PanelLayout, NarrativePhase
} from './nca-types';
import { NCA_SCHEMA_VERSION, NCA_PHASES } from './nca-types';
import { decidePageLayout } from './page-decision-engine';

// ── Utilities ─────────────────────────────────────────────────────────────────

const clamp = (v: number, lo = 0, hi = 1) =>
  Math.max(lo, Math.min(hi, isNaN(v) ? 0 : v));

function deterministicNoise(seed1: number, seed2: number, scale: number): number {
  return scale * Math.sin(seed1 * 997.13 + seed2 * 7.41);
}

function computeHash(segments: ParsedSegment[], policy: NCAPolicy, scores: SegmentScores[]): string {
  const payload = JSON.stringify({
    segmentCount: segments.length,
    policyVersion: policy.version,
    firstSegmentText: segments[0]?.rawText?.slice(0, 80) ?? '',
    scores: scores.map(s => s.synthesized.toFixed(4)),
  });
  return createHash('sha256').update(payload).digest('hex');
}

// ── Engine 1: DramaticTensionEngine ──────────────────────────────────────────
// Equivalent to CTH Foundation Engine. Measures raw dramatic intensity.

function dramaticTensionEngine(segment: ParsedSegment, index: number, total: number): number {
  const positionFactor = Math.sin((index / total) * Math.PI);  // bell curve: peaks in middle
  const actionBonus = segment.hasAction ? 0.25 : 0;
  const keywordBonus = Math.min(0.3, segment.emotionalKeywords.length * 0.06);
  const phaseMultiplier: Record<NarrativePhase, number> = {
    setup: 0.3, rising: 0.6, climax: 1.0, falling: 0.5, resolution: 0.2
  };
  const phaseBonus = phaseMultiplier[segment.estimatedPhase] ?? 0.5;
  const noise = deterministicNoise(index, segment.characters.length, 0.04);

  return clamp(positionFactor * 0.30 + actionBonus + keywordBonus + phaseBonus * 0.40 + noise);
}

// ── Engine 2: CharacterWeightEngine ──────────────────────────────────────────
// Equivalent to CTH Token Dynamics. Measures protagonist centrality in scene.

function characterWeightEngine(segment: ParsedSegment, totalCharacters: number): number {
  if (totalCharacters === 0) return 0.3;
  const characterDensity = clamp(segment.characters.length / Math.max(1, totalCharacters) * 2);
  const dialogueBonus = segment.isDialogue ? 0.2 : 0;
  const uniquenessFactor = 1 / Math.max(1, segment.characters.length); // fewer chars = stronger focus
  return clamp(characterDensity * 0.4 + dialogueBonus + uniquenessFactor * 0.4);
}

// ── Engine 3: DialogueDensityEngine ──────────────────────────────────────────
// High dialogue → grid layout; low → cinematic. Equivalent to Chaos Engine.

function dialogueDensityEngine(segment: ParsedSegment): number {
  const base = segment.isDialogue ? 0.75 : 0.25;
  const actionPenalty = segment.hasAction ? -0.15 : 0;
  const keywordModifier = segment.emotionalKeywords.length > 3 ? 0.1 : 0;
  return clamp(base + actionPenalty + keywordModifier);
}

// ── Engine 4: NarrativeVelocityEngine ────────────────────────────────────────
// How fast-paced the segment is. Equivalent to CTH Temporal Engine.

function narrativeVelocityEngine(segment: ParsedSegment, index: number, total: number): number {
  const phaseVelocity: Record<NarrativePhase, number> = {
    setup: 0.2, rising: 0.55, climax: 0.95, falling: 0.45, resolution: 0.15
  };
  const base = phaseVelocity[segment.estimatedPhase] ?? 0.5;
  const actionBonus = segment.hasAction ? 0.15 : 0;
  const dialoguePenalty = segment.isDialogue ? -0.10 : 0;
  // Short segments = fast pace
  const lengthFactor = clamp(1 - segment.rawText.length / 2000);
  const noise = deterministicNoise(index * 1.3, total, 0.03);

  return clamp(base * 0.5 + actionBonus + dialoguePenalty + lengthFactor * 0.35 + noise);
}

// ── Engine 5: SceneImpactEngine ───────────────────────────────────────────────
// Visual punch potential. Equivalent to CTH Butterfly Engine.

function sceneImpactEngine(segment: ParsedSegment, tensionScore: number, velocityScore: number): number {
  const combinedBase = (tensionScore * 0.6 + velocityScore * 0.4);
  const settingBonus = segment.location.length > 0 ? 0.1 : 0;
  const emotionalAmplifier = clamp(segment.emotionalKeywords.length / 8);
  const noise = deterministicNoise(tensionScore * 100, velocityScore * 100, 0.05);

  return clamp(combinedBase * 0.7 + settingBonus + emotionalAmplifier * 0.15 + noise);
}

// ── Synthesis ─────────────────────────────────────────────────────────────────

function synthesize(engines: Omit<SegmentScores, 'synthesized'>, policy: NCAPolicy): number {
  const { weights } = policy.synthesis;
  return clamp(
    engines.dramaticTension  * weights.dramaticTension +
    engines.characterWeight  * weights.characterWeight +
    engines.dialogueDensity  * weights.dialogueDensity +
    engines.narrativeVelocity* weights.narrativeVelocity +
    engines.sceneImpact      * weights.sceneImpact
  );
}

// ── Layout Decision ───────────────────────────────────────────────────────────

function decideLayout(
  scores: SegmentScores,
  policy: NCAPolicy,
  pageIndex: number,
  totalSplashSoFar: number,
  totalPages: number,
  segmentIndex: number,
  totalSegments: number,
  genre: string
): LayoutDecision {
  const { splashThreshold, cinematicThreshold, gridThreshold } = policy.synthesis;
  const maxSplashAllowed = Math.floor(totalPages * policy.layout.maxSplashRatio);

  let layout: PanelLayout;
  let panelCount: number;
  let isSplashPage = false;

  if (scores.synthesized >= splashThreshold && totalSplashSoFar < maxSplashAllowed) {
    layout = 'splash';
    panelCount = 1;
    isSplashPage = true;
  } else if (scores.synthesized >= cinematicThreshold) {
    layout = 'cinematic';
    panelCount = 2;
  } else if (scores.synthesized <= gridThreshold) {
    layout = 'grid';
    panelCount = 6;
  } else {
    layout = 'standard';
    panelCount = scores.dialogueDensity > 0.6 ? 4 : 3;
  }

  // ── Rich layout decision from the 80-layout ComicPageDecisionEngine ──────
  const pageDecision = decidePageLayout(scores, segmentIndex, totalSegments, genre);

  return {
    segmentIndex: 0, // set by caller
    layout,
    panelCount,
    pageIndex,
    isSplashPage,
    dialogueBubbles: scores.dialogueDensity > 0.45,
    panelBorderStyle: 'thin',
    gutterStyle: 'black',
    ncaScore: scores.synthesized,
    pageLayout: pageDecision.chosenLayout,
    pageDecision,
  };
}

// ── Phase detection ───────────────────────────────────────────────────────────

function detectPhaseBreaks(segments: ParsedSegment[]): Record<NarrativePhase, number> {
  const breaks: Record<NarrativePhase, number> = {
    setup: 0, rising: 0, climax: 0, falling: 0, resolution: 0
  };
  let lastPhase: NarrativePhase | null = null;
  for (let i = 0; i < segments.length; i++) {
    const phase = segments[i].estimatedPhase;
    if (phase !== lastPhase) {
      breaks[phase] = i;
      lastPhase = phase;
    }
  }
  return breaks;
}

// ── Peak detection ────────────────────────────────────────────────────────────

function findPeaks(tensionMap: number[], topN = 5): number[] {
  return tensionMap
    .map((v, i) => ({ v, i }))
    .filter(({ v, i }) => {
      if (i === 0 || i === tensionMap.length - 1) return false;
      return v > tensionMap[i - 1] && v > tensionMap[i + 1];
    })
    .sort((a, b) => b.v - a.v)
    .slice(0, topN)
    .map(({ i }) => i);
}

// ── Character map ─────────────────────────────────────────────────────────────

function buildCharacterMap(segments: ParsedSegment[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const seg of segments) {
    for (const char of seg.characters) {
      map[char] = (map[char] ?? 0) + 1;
    }
  }
  // normalize to 0–1
  const max = Math.max(...Object.values(map), 1);
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v / max]));
}

// ── Master Analyzer ───────────────────────────────────────────────────────────

export function analyzeNovel(segments: ParsedSegment[], policy: NCAPolicy, genre = 'fantasy'): NCAAnalysis {
  const total = segments.length;
  const uniqueCharacters = new Set(segments.flatMap(s => s.characters)).size;

  const scores: SegmentScores[] = [];
  const layouts: LayoutDecision[] = [];
  let pageIndex = 0;
  let splashCount = 0;

  // Two-pass: first compute all scores (needed for splash budget)
  for (let i = 0; i < total; i++) {
    const seg = segments[i];
    const tension   = dramaticTensionEngine(seg, i, total);
    const charWeight= characterWeightEngine(seg, uniqueCharacters);
    const dialogue  = dialogueDensityEngine(seg);
    const velocity  = narrativeVelocityEngine(seg, i, total);
    const impact    = sceneImpactEngine(seg, tension, velocity);
    const synth     = synthesize({ dramaticTension: tension, characterWeight: charWeight, dialogueDensity: dialogue, narrativeVelocity: velocity, sceneImpact: impact }, policy);

    scores.push({ dramaticTension: tension, characterWeight: charWeight, dialogueDensity: dialogue, narrativeVelocity: velocity, sceneImpact: impact, synthesized: synth });
  }

  // Estimate total pages for splash budget
  const estimatedPages = Math.ceil(total * policy.synthesis.targetPagesPerSegment) + 10;

  // Second pass: layout decisions
  for (let i = 0; i < total; i++) {
    const layout = decideLayout(scores[i], policy, pageIndex, splashCount, estimatedPages, i, total, genre);
    layout.segmentIndex = i;
    if (layout.isSplashPage) splashCount++;
    layouts.push(layout);
    // Advance page index (roughly — final page count determined at render time)
    pageIndex += layout.isSplashPage ? 1 : 0.5;
  }

  const tensionMap = scores.map(s => s.dramaticTension);
  const characterMap = buildCharacterMap(segments);
  const peakIndices = findPeaks(tensionMap);
  const phaseBreaks = detectPhaseBreaks(segments);

  return {
    schemaVersion: NCA_SCHEMA_VERSION,
    totalSegments: total,
    totalPages: Math.ceil(pageIndex) + 5,
    segments,
    scores,
    layouts,
    tensionMap,
    characterMap,
    peakIndices,
    phaseBreaks,
    policy,
  };
}

export { computeHash };
