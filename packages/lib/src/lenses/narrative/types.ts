/**
 * lenses/narrative/types.ts — the narrative analysis report schema.
 *
 * Moved here from services/novel-analysis.ts so the narrative DOMAIN owns its
 * report shape. The service re-exports these for backward compatibility.
 */

import type { CinematicLayer } from '@/lib/lenses/cinema/layer';
import type { PoeticLayer }    from '@/lib/lenses/poetry/layer';
import type { ElevationPlan }  from '@/lib/lenses/elevation';
import type { ProfessionalAssessment } from '@/lib/lenses/professional-assessment';
import type { CraftDiagnostic } from '@/lib/lenses/craft-diagnostic';

/** Optional cross-lens layers that can be added on top of a narrative report. */
export type CrossLens = 'cinema' | 'poetry';

export interface DramaticArc {
  current_state: string;
  strengths: string[];
  weaknesses: string[];
  recommended_improvements: string[];
}

export interface CharacterBalance {
  protagonists: { name: string; role: string; arc: string }[];
  antagonists: { name: string; motivation: string }[];
  supporting: { name: string; function: string }[];
  balance_score: number;
  recommendations: string[];
}

export interface TensionMap {
  tension_curve: { page: number; tension: number }[];
  peaks: number[];
  valleys: number[];
  pacing_issues: string[];
}

export interface VoiceAndStyle {
  narrative_perspective: string;
  prose_quality: string;
  dialogue_quality: string;
  strengths: string[];
  weaknesses: string[];
  recommended_improvements: string[];
}

export interface ThemeAnalysis {
  central_theme: string;
  secondary_themes: string[];
  symbolic_elements: { symbol: string; meaning: string }[];
  thematic_coherence: string;
}

export interface PivotalScene {
  act: string;
  page_range: string;
  title: string;
  description: string;
  narrative_purpose: string;
  tension: number;
}

export interface SceneBreakdown {
  pivotal_scenes: PivotalScene[];
}

export interface OpeningAssessment {
  hook_strength: number;
  hook_verdict: string;
  first_chapter_pacing: string;
  reader_contract: string;
}

export interface CompTitle {
  title: string;
  author: string;
  similarity: string;
}

export interface ComparativeAnalysis {
  comp_titles: CompTitle[];
  market_positioning: string;
  target_audience: string;
  genre_conventions_followed: string[];
  genre_conventions_subverted: string[];
}

export interface RewriteActionPlan {
  immediate_priorities: { action: string; expected_impact: string }[];
  structural_rewrites: string[];
  line_edit_focus_areas: string[];
  scenes_to_strengthen: string[];
}

// ── Deep-dive interfaces (Part 3: characters, subplots, settings, rhythm) ──────

export interface CharacterProfile {
  name: string;
  role: string;
  description: string;
  motivation: string;
  arc: string;
  relationships: string;
  assessment: string;
}

export interface Subplot {
  name: string;
  thread: string;
  characters: string;
  integration: string;
  payoff: string;
  recommendation: string;
}

export interface SettingAnalysis {
  name: string;
  description: string;
  atmosphere: string;
  narrative_function: string;
  vividness: number;
}

export interface RhythmAnalysis {
  overall_assessment: string;
  fast_sections: string[];
  slow_sections: string[];
  chapter_flow: string;
  recommendations: string[];
}

/** Per-chapter quality assessment. */
export interface ChapterScore {
  chapter: string;            // chapter title / label
  score: number;              // 0-100
  verdict: string;            // what works and what is weak (2-3 sentences)
  improvement_idea?: string;  // one concrete way to improve this chapter
}

// ── Full report interface ─────────────────────────────────────────────────────

export interface AnalysisReport {
  // Core (always present)
  dramatic_arc: DramaticArc;
  character_balance: CharacterBalance;
  tension_map: TensionMap;
  key_improvement_opportunities: string[];
  overall_score: number;
  summary: string;

  // Extended deep analysis (present when the model returns them)
  voice_and_style?: VoiceAndStyle;
  theme_analysis?: ThemeAnalysis;
  scene_breakdown?: SceneBreakdown;
  opening_assessment?: OpeningAssessment;
  comparative_analysis?: ComparativeAnalysis;
  rewrite_action_plan?: RewriteActionPlan;

  // Deep dive (Part 3)
  character_profiles?: CharacterProfile[];
  subplots?: Subplot[];
  settings?: SettingAnalysis[];
  rhythm_analysis?: RhythmAnalysis;

  // Per-chapter assessment (Part 4)
  chapter_scores?: ChapterScore[];

  // Targeted elevation plan (Part 5): how to strengthen the weak points
  elevation_plan?: ElevationPlan;

  // Professional assessment (Part 6): climax, motifs, time, devices, originality, value…
  professional_assessment?: ProfessionalAssessment;

  // Craft audit (Part 7): premise/theme, genre, beat map, ending, protagonist, prose discipline
  craft_diagnostic?: CraftDiagnostic;

  // Cross-lens layers (optional add-ons: the same novel seen through other domains)
  cinema_layer?: CinematicLayer;
  poetry_layer?: PoeticLayer;
}
