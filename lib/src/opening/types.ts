/**
 * opening/types.ts — the data model for the Opening Generator.
 *
 * PHASE 1 (this file + weights.ts + the lens) is the AGENTIC BRAIN: it turns the
 * user's inputs into an editable Master Escaleta + Editing Plan — pure text, NO
 * video generation, so it is cheap and the user reviews/edits the shot list
 * BEFORE any expensive render (the user's own "ahorra muchísimo dinero" point).
 *
 * Later phases attach: real music DSP (Phase 2), storyboard keyframes (reusing the
 * illustration engine), and video (reusing src/lib/video/runway-client.ts).
 */

// ── User inputs (the interface accepts any combination) ───────────────────────

export type Aspect = '16:9' | '9:16' | '2.39:1' | '4:3' | '1:1';
export type CreativeIntensity = 'faithful' | 'balanced' | 'bold';
export type QualityMode = 'draft' | 'balanced' | 'cinematic';

/** A comment carries WEIGHT: the LLM treats these as the director's orders. */
export interface OpeningComment {
  scope: 'global' | 'section' | 'shot' | 'asset';
  /** shot id / section label / asset name the comment targets (empty for global). */
  target?: string;
  /** e.g. "at 0:32 the logo must hit harder" */
  text: string;
  priority: 'high' | 'normal';
}

/** Music given either as extracted features (Phase 2 DSP) or a text brief. */
export interface MusicInput {
  /** From a real analyzer when available; optional in Phase 1. */
  bpm?: number;
  key?: string;
  durationSec?: number;
  /** Coarse sections with timestamps, if already analyzed. */
  sections?: { label: string; start: number; end: number; energy?: number }[];
  /** Free-text description when no audio analysis is available yet. */
  brief?: string;
}

export interface ReferenceImage {
  /** Data URI or URL. */
  src: string;
  /** What the user wants taken from it. */
  note?: string;
  /** 'style' | 'character' | 'location' | 'typography' | 'color' */
  kind?: string;
}

export interface OpeningInputs {
  /** The music is the spine — everything is built around it (Music-First). */
  music?: MusicInput;
  /** Script / synopsis (extracted text). */
  script?: string;
  /** The user's OWN escaleta — HIGHEST priority; the system enriches, never ignores. */
  userEscaleta?: string;
  /** Idea document (text; embedded-image captions folded in upstream). */
  ideaDocument?: string;
  /** Up to 20 reference images. */
  references?: ReferenceImage[];
  /** Names / credits for kinetic typography. */
  names?: string[];
  /** Comments — global + per-section/shot/asset, re-injected on every regen. */
  comments?: OpeningComment[];
  /** Parameters. */
  targetDurationSec?: number;
  style?: string;                 // dropdown value or custom
  aspect?: Aspect;
  intensity?: CreativeIntensity;
  quality?: QualityMode;
  /** Logo present? (its handling is planned in the editing plan.) */
  hasLogo?: boolean;
}

// ── Stage 2 output: the Music Map (the spine) ─────────────────────────────────

export interface MusicSection {
  label: string;                  // intro | build | drop | verse | chorus | bridge | outro
  start: number;
  end: number;
  energy: number;                 // 0..1
  pacing: string;                 // visual pacing recommendation for this section
}

export interface MusicMap {
  bpm: number;
  key: string;
  durationSec: number;
  sections: MusicSection[];
  strongBeats: number[];          // timestamps (s) where cuts/hits should land
  energyCurve: { t: number; energy: number }[];
  emotionalArc: string;
}

// ── Stage 3 output: the Master Escaleta (the heart) ───────────────────────────

export interface ShotCamera {
  angle: string;                  // low | high | eye | dutch | overhead …
  movement: string;               // slow push-in | whip pan | orbit | static …
  lens: string;                   // 35mm anamorphic …
}

export interface Shot {
  id: string;                     // shot_01
  start: number;
  end: number;
  musicSection: string;
  beatAligned: boolean;
  description: string;
  camera: ShotCamera;
  lighting: string;
  elements: string[];             // logo_appear | name_01 | character_A …
  mood: string;
  userComments: string[];         // comments that pinned to this shot
  priority: 'high' | 'normal';
  /** Per-dimension 0..1 scores + weighted total (filled by the weight engine). */
  score?: number;
}

export interface MasterEscaleta {
  title: string;
  durationSec: number;
  style: string;
  aspect: Aspect;
  musicSync: { bpm: number; sections: MusicSection[] };
  shots: Shot[];
  /** Which user elements were treated as sacred (priority ledger). */
  sacredElements: string[];
}

// ── Stage 6/7 output: the Editing Plan ────────────────────────────────────────

export interface EditingPlan {
  transitions: { fromShot: string; toShot: string; type: string; onBeat: boolean }[];
  typography: { name: string; shotId: string; animation: string; onBeat: boolean }[];
  logo: { appearShot: string; behaviour: string; exitShot: string } | null;
  colorGrade: string;
  qualityChecklist: string[];
  regenerationNotes: string;      // how selective regeneration should work
}

// ── The full project object ───────────────────────────────────────────────────

export interface OpeningProject {
  musicMap: MusicMap;
  creativeVision: string;
  masterEscaleta: MasterEscaleta;
  editingPlan: EditingPlan;
  /** Weighted scores per agent, for traceability + A/B. */
  scores: Record<string, { total: number; breakdown: Record<string, { raw: number; weight: number; contribution: number }> }>;
}
