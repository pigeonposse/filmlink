/**
 * NCA-TYPES.TS — Novel Comic Analyzer
 * Adapted from CTH Framework by Alejo Malia
 *
 * Instead of socio-historical dimensions, NCA measures:
 *   - DramaticTension  → peak moments for splash pages
 *   - CharacterWeight  → who drives the scene
 *   - DialogueDensity  → panels with speech bubbles vs action
 *   - NarrativeVelocity→ pace (slow/fast)
 *   - SceneImpact      → visual punch (butterfly equivalent)
 */

export const NCA_SCHEMA_VERSION = "1.0";

export const NCA_PHASES = ['setup', 'rising', 'climax', 'falling', 'resolution'] as const;
export type NarrativePhase = typeof NCA_PHASES[number];

// ── Raw segment output from LLM parsing ──────────────────────────────────────

export interface ParsedSegment {
  index: number;
  rawText: string;
  characters: string[];
  location: string;
  isDialogue: boolean;
  hasAction: boolean;
  emotionalKeywords: string[];
  estimatedPhase: NarrativePhase;
}

// ── Per-segment NCA scores ────────────────────────────────────────────────────

export interface SegmentScores {
  dramaticTension: number;     // 0–1: how tense/climactic
  characterWeight: number;     // 0–1: protagonist centrality
  dialogueDensity: number;     // 0–1: dialogue vs action ratio
  narrativeVelocity: number;   // 0–1: slow(0) → fast(1)
  sceneImpact: number;         // 0–1: visual punch potential
  synthesized: number;         // 0–1: final NCA score
}

// ── Comic page layout (from 80-layout catalog) ───────────────────────────────
// Re-exported here for consumers who only import from nca-types.
export type { ComicPageLayout } from './comic-layouts';
export type { PageLayoutDecision, PageWeights, NarrativePhaseLabel } from './page-decision-engine';

// ── Layout decision per segment ───────────────────────────────────────────────

export type PanelLayout =
  | 'splash'        // 1 full-page panel (climax > 0.85)
  | 'cinematic'     // 2 wide panels (action, tension > 0.7)
  | 'standard'      // 3–4 panels (normal pace)
  | 'grid'          // 6 small panels (dialogue-heavy, slow)
  | 'overlap';      // panels overlap each other (style choice)

export interface LayoutDecision {
  segmentIndex: number;
  layout: PanelLayout;
  panelCount: number;
  pageIndex: number;
  isSplashPage: boolean;
  dialogueBubbles: boolean;
  panelBorderStyle: 'thin' | 'none';
  gutterStyle: 'black' | 'white' | 'overlap';
  ncaScore: number;
  /** Rich layout decision from the 80-layout ComicPageDecisionEngine */
  pageLayout?: import('./comic-layouts').ComicPageLayout;
  /** Full decision record including candidates and justification */
  pageDecision?: import('./page-decision-engine').PageLayoutDecision;
}

// ── Full NCA analysis output ──────────────────────────────────────────────────

export interface NCAAnalysis {
  schemaVersion: string;
  totalSegments: number;
  totalPages: number;
  segments: ParsedSegment[];
  scores: SegmentScores[];
  layouts: LayoutDecision[];
  tensionMap: number[];          // normalized tension curve across all segments
  characterMap: Record<string, number>;  // character → cumulative weight
  peakIndices: number[];         // indices of the top dramatic peaks
  phaseBreaks: Record<NarrativePhase, number>;  // segment index where each phase starts
  policy: NCAPolicy;
}

// ── Policy (all numeric assumptions externalized) ────────────────────────────

export interface NCAPolicy {
  version: string;
  author: string;
  synthesis: {
    weights: {
      dramaticTension: number;
      characterWeight: number;
      dialogueDensity: number;
      narrativeVelocity: number;
      sceneImpact: number;
    };
    splashThreshold: number;     // synthesized > this → splash page
    cinematicThreshold: number;
    gridThreshold: number;       // synthesized < this → grid layout
    targetPagesPerSegment: number;
  };
  layout: {
    maxSplashRatio: number;      // max fraction of pages that can be splash
    minPanels: number;
    maxPanels: number;
  };
}

// ── Character description — plain string or LoRA-aware object ────────────────
export interface CharacterEntry {
  triggerWord?: string;
  prompt: string;
}
export type CharacterDescriptions = Record<string, CharacterEntry | string>;

// ── User project config ───────────────────────────────────────────────────────

export interface ProjectConfig {
  // Step 1
  manuscriptText: string;
  genre: string;
  tone: string;
  characterDescriptions: CharacterDescriptions;
  aspectRatio: '16:9' | '3:4' | '2:3' | '1:1';

  // Step 2
  artStyle: string;
  colorPalette: string[];
  customColors: string[];
  loraZipUrl?: string;
  panelBorder: 'thin' | 'none';
  gutterStyle: 'black' | 'white' | 'overlap';
  guidance?: string;

  // Pricing
  tier: 'comic' | 'comic_cover' | 'kit';
}

// ── Job state (Zustand store) ─────────────────────────────────────────────────

export type JobStatus =
  | 'idle'
  | 'parsing'
  | 'analyzing'
  | 'layouting'
  | 'rendering'
  | 'upscaling'
  | 'complete'
  | 'error';

export interface JobState {
  jobId: string | null;
  status: JobStatus;
  progress: number;          // 0–100
  statusMessage: string;
  analysis: NCAAnalysis | null;
  previewUrls: string[];     // watermarked previews
  downloadUrl: string | null;
  error: string | null;
}
