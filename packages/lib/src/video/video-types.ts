/**
 * video-types.ts — shared types for the internal shortfilm pipeline.
 *
 * The tool turns a script + reference images into a finished shortfilm: it
 * schematises the text (not flat prose), breaks it into video SHOTS, writes a
 * prompt per shot, generates each clip and stitches them into one piece.
 *
 * Not wired to the web yet — internal engine + a dev route.
 */

/** A character the user defines: a name + reference/style images (inspire, not copy). */
export interface CharacterRef {
  name: string;
  images: Buffer[];   // style/appearance references for this character
}

/** One shot of the shortfilm — the video equivalent of a storyboard frame. */
export interface VideoShot {
  index: number;
  sceneIndex: number;
  heading: string;             // scene slugline
  /** 0..1 position in the whole work (weight-selected). */
  position: number;
  /** What literally happens in this shot (ground truth from the text). */
  action: string;
  /** Shot grammar. */
  shotType: string;            // wide / medium / close-up / insert…
  cameraMove: string;          // static / pan / dolly / handheld…
  mood: string;
  /** Characters present in this shot (names match CharacterRef). */
  characters: string[];
  /** Seconds this shot should last (2–10, aleph accepts 2–30 total). */
  durationSec: number;
  /** The keyframe image prompt (what the first frame depicts). */
  keyframePrompt: string;
  /** The motion/edit prompt (what moves and how). */
  videoPrompt: string;
}

export interface ShortfilmPlan {
  title: string;
  logline: string;
  style: string;               // overall visual style distilled from references + text
  shots: VideoShot[];
  totalSeconds: number;
}

export interface ShortfilmOptions {
  /** Aspect ratio for the film. */
  aspect?: '16:9' | '9:16';
  /** Refine each base clip with Runway Aleph (character/style consistency). */
  refineWithAleph?: boolean;
  /** Max shots (safety ceiling; 0 = the whole script). */
  maxShots?: number;
  /** Language of the source, for the breakdown prompts. */
  lang?: string;
}

export interface ShotResult {
  shot: VideoShot;
  keyframeUrl?: string;
  baseClipUrl?: string;
  finalClipUrl?: string;
  clipPath?: string;           // downloaded local mp4
  error?: string;
}

export interface ShortfilmResult {
  plan: ShortfilmPlan;
  shots: ShotResult[];
  filmPath?: string;           // the stitched final film
  durationSec: number;
  rendered: number;            // clips actually produced
  failed: number[];            // shot indices that failed
}
