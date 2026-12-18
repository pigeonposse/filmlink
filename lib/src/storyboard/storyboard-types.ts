/**
 * storyboard-types.ts — Script → Storyboard shared types.
 */

export interface Shot {
  shotNumber: number;
  /** Scene slug, e.g. "INT. CAFÉ — DÍA". */
  scene?:     string;
  /** Shot size, e.g. "Plano general", "Primer plano", "Plano detalle". */
  shotType?:  string;
  /** Camera / movement, e.g. "Travelling", "Picado", "Cámara al hombro". */
  camera?:    string;
  /** What happens in frame (the drawable action). */
  action:     string;
  /** Key dialogue line for this shot (optional). */
  dialogue?:  string;
  /** Who is in frame. */
  characters?: string[];
  /** The feeling this frame carries — printed under the panel. */
  emotionalBeat?: string;
  /** 0-10. Why this moment earned a frame; drives nothing, informs everyone. */
  visualWeight?: number;
  /** The analyst's justification for this frame. */
  reason?: string;
  /** Where the camera is: behind whom, at what height, looking toward what. */
  cameraPosition?: string;
  /** How the frame is composed: who is where in it, foreground and background, eyelines. */
  composition?: string;
}

export interface StoryboardOptions {
  orientation:    'horizontal' | 'vertical';
  annotations:    boolean;          // show per-shot notes under each frame
  panelsPerPage:  4 | 6;
  projectTitle?:  string;
  /** Style / references note for the project (printed on the cover/header). */
  styleNote?:     string;
  /**
   * Draw two ruled lines under each panel so notes can be written by hand on
   * the printed board. Directors mark timing, lens and blocking on paper while
   * standing on set; without a ruled space they write over the drawing.
   */
  writingLines?:  boolean;
  /** The author's production notes: the set, who is present, what is never seen, how it should be shot. The board is closed around them. */
  notes?:         string;
}
