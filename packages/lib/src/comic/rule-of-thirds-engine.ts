/**
 * rule-of-thirds-engine.ts — Sistema de Composición y Posicionamiento de Bocadillos
 *
 * Implementa la Regla de los Tercios aplicada al posicionamiento de speech bubbles:
 *
 *  1. Divide el panel en una cuadrícula 3×3 (9 zonas)
 *  2. Define 21 tipos de plano cinematográfico → zonas prohibidas / recomendadas
 *  3. Define 13 tipos de diálogo → pesos por zona
 *  4. Combina pesos: plano (0.4) + diálogo (0.4) + longitud (0.2)
 *  5. Selecciona la posición óptima sin solapamiento entre bocadillos
 *
 * Uso:
 *   const composer = new SpeechBubbleComposer(panelW, panelH);
 *   const positions = composer.compose(shotType, dialogues);
 */

// ── Grid zones (3×3, Rule of Thirds) ─────────────────────────────────────────
//
//   TL | TC | TR
//   ───┼────┼───
//   ML | MC | MR
//   ───┼────┼───
//   BL | BC | BR
//
// Intersection hotspots (⅓, ⅓), (⅓, ⅔), (⅔, ⅓), (⅔, ⅔)
// These are the visually strongest points in classical composition.

export type GridZone =
  | 'TL' | 'TC' | 'TR'
  | 'ML' | 'MC' | 'MR'
  | 'BL' | 'BC' | 'BR';

// ── Shot types (21) ───────────────────────────────────────────────────────────

export type ShotType =
  // Distance-based
  | 'EXTREME_CLOSE_UP'   // ECU: eyes/mouth only — max intimacy
  | 'CLOSE_UP'           // CU: face from chin to forehead
  | 'MEDIUM_CLOSE_UP'    // MCU: from chest up
  | 'MEDIUM_SHOT'        // MS: from waist up
  | 'MEDIUM_LONG_SHOT'   // MLS: from knees up (cowboy shot)
  | 'LONG_SHOT'          // LS: full body visible
  | 'EXTREME_LONG_SHOT'  // ELS: tiny figure in large environment
  // Angle-based
  | 'HIGH_ANGLE'         // Bird-eye tendency — subject looks small/vulnerable
  | 'LOW_ANGLE'          // Worm-eye tendency — subject looks powerful
  | 'EYE_LEVEL'          // Neutral, direct
  | 'DUTCH_ANGLE'        // Tilted frame — tension/disorientation
  | 'AERIAL'             // Top-down overhead
  | 'WORMS_EYE'          // Extreme low angle, looking up
  // POV / special
  | 'POV'                // Character point-of-view — viewer is the character
  | 'OVER_THE_SHOULDER'  // OTS: behind one character facing another
  | 'TWO_SHOT'           // Two characters in frame
  | 'GROUP_SHOT'         // Three or more characters
  | 'INSERT'             // Extreme close-up of object/detail
  | 'REACTION_SHOT'      // Character reaction, minimal action
  | 'ESTABLISHING_SHOT'  // Wide, sets the scene
  | 'CUTAWAY';           // Environmental detail cutaway

// ── Dialogue types (13) ───────────────────────────────────────────────────────

export type DialogueType =
  | 'SPEECH'             // Normal spoken dialogue
  | 'INTERNAL_MONOLOGUE' // Character's thoughts (non-spoken)
  | 'SHOUT'              // Loud, urgent speech
  | 'WHISPER'            // Quiet, intimate speech
  | 'THOUGHT_BUBBLE'     // Visual thought cloud
  | 'NARRATIVE_CAPTION'  // Third-person narrator box
  | 'ONOMATOPOEIA'       // Sound effects (BANG, CRASH, etc.)
  | 'ASIDE'              // Character breaks 4th wall / sidebar comment
  | 'EXCLAMATION'        // Single word/short burst of emotion
  | 'QUESTION'           // Interrogative dialogue
  | 'RADIO_COMM'         // Comm device, distorted voice (robot-style box)
  | 'FLASHBACK_CAPTION'  // Past-tense narrative caption
  | 'OFF_PANEL';         // Voice from outside the frame

// ── Bubble positions (15) ─────────────────────────────────────────────────────

export type BubblePositionFull =
  | 'TOP_LEFT'           // Zone TL
  | 'TOP_CENTER'         // Zone TC
  | 'TOP_RIGHT'          // Zone TR
  | 'MID_LEFT'           // Zone ML
  | 'CENTER'             // Zone MC (avoid for bubbles — blocks action)
  | 'MID_RIGHT'          // Zone MR
  | 'BOTTOM_LEFT'        // Zone BL
  | 'BOTTOM_CENTER'      // Zone BC
  | 'BOTTOM_RIGHT'       // Zone BR
  | 'UPPER_THIRD_LEFT'   // Between TL and ML (⅓ intersection)
  | 'UPPER_THIRD_RIGHT'  // Between TR and MR (⅓ intersection)
  | 'LOWER_THIRD_LEFT'   // Between ML and BL (⅔ intersection)
  | 'LOWER_THIRD_RIGHT'  // Between MR and BR (⅔ intersection)
  | 'CAPTION_TOP'        // Full-width caption bar at top
  | 'OUTSIDE_FRAME';     // Arrow/pointer indicating off-panel voice

// ── Zone weight map ───────────────────────────────────────────────────────────

export interface ZoneWeightMap {
  TL: number; TC: number; TR: number;
  ML: number; MC: number; MR: number;
  BL: number; BC: number; BR: number;
}

const ZERO_WEIGHTS: ZoneWeightMap = {
  TL: 0, TC: 0, TR: 0,
  ML: 0, MC: 0, MR: 0,
  BL: 0, BC: 0, BR: 0,
};

// ── Shot type → forbidden + preferred zone weights ─────────────────────────────
//
// weight = 0.0 → forbidden (character face fills this zone)
// weight = 1.0 → ideal bubble placement
// weight = 0.5 → acceptable

interface ShotPlacementRule {
  /** Zones completely blocked by the character/action */
  forbidden: GridZone[];
  /** Zone weight map (0.0–1.0), forbidden zones auto-zeroed */
  preferred:  ZoneWeightMap;
  /** Maximum number of simultaneous bubbles recommended for this shot */
  maxBubbles: number;
}

const SHOT_RULES: Record<ShotType, ShotPlacementRule> = {
  EXTREME_CLOSE_UP: {
    forbidden: ['MC', 'TC', 'BC', 'ML', 'MR'],
    preferred: { TL: 0.9, TC: 0.0, TR: 0.9, ML: 0.0, MC: 0.0, MR: 0.0, BL: 0.7, BC: 0.0, BR: 0.7 },
    maxBubbles: 2,
  },
  CLOSE_UP: {
    forbidden: ['MC', 'TC'],
    preferred: { TL: 0.9, TC: 0.0, TR: 0.9, ML: 0.5, MC: 0.0, MR: 0.5, BL: 0.8, BC: 0.8, BR: 0.8 },
    maxBubbles: 2,
  },
  MEDIUM_CLOSE_UP: {
    forbidden: ['MC'],
    preferred: { TL: 1.0, TC: 0.8, TR: 1.0, ML: 0.4, MC: 0.0, MR: 0.4, BL: 0.7, BC: 0.6, BR: 0.7 },
    maxBubbles: 3,
  },
  MEDIUM_SHOT: {
    forbidden: [],
    preferred: { TL: 1.0, TC: 0.9, TR: 1.0, ML: 0.5, MC: 0.3, MR: 0.5, BL: 0.7, BC: 0.6, BR: 0.7 },
    maxBubbles: 3,
  },
  MEDIUM_LONG_SHOT: {
    forbidden: [],
    preferred: { TL: 0.9, TC: 0.9, TR: 0.9, ML: 0.7, MC: 0.4, MR: 0.7, BL: 0.5, BC: 0.4, BR: 0.5 },
    maxBubbles: 4,
  },
  LONG_SHOT: {
    forbidden: ['MC', 'BC'],
    preferred: { TL: 0.9, TC: 0.9, TR: 0.9, ML: 0.7, MC: 0.0, MR: 0.7, BL: 0.4, BC: 0.0, BR: 0.4 },
    maxBubbles: 3,
  },
  EXTREME_LONG_SHOT: {
    forbidden: [],
    preferred: { TL: 1.0, TC: 0.7, TR: 1.0, ML: 0.5, MC: 0.2, MR: 0.5, BL: 0.8, BC: 0.6, BR: 0.8 },
    maxBubbles: 2,
  },
  HIGH_ANGLE: {
    forbidden: ['TC', 'TL', 'TR'],
    preferred: { TL: 0.0, TC: 0.0, TR: 0.0, ML: 0.8, MC: 0.6, MR: 0.8, BL: 1.0, BC: 0.9, BR: 1.0 },
    maxBubbles: 3,
  },
  LOW_ANGLE: {
    forbidden: ['BC', 'BL', 'BR'],
    preferred: { TL: 1.0, TC: 1.0, TR: 1.0, ML: 0.8, MC: 0.5, MR: 0.8, BL: 0.0, BC: 0.0, BR: 0.0 },
    maxBubbles: 3,
  },
  EYE_LEVEL: {
    forbidden: ['MC'],
    preferred: { TL: 1.0, TC: 0.8, TR: 1.0, ML: 0.5, MC: 0.0, MR: 0.5, BL: 0.9, BC: 0.7, BR: 0.9 },
    maxBubbles: 4,
  },
  DUTCH_ANGLE: {
    forbidden: [],
    preferred: { TL: 0.6, TC: 0.5, TR: 0.9, ML: 0.4, MC: 0.3, MR: 0.7, BL: 0.8, BC: 0.5, BR: 0.6 },
    maxBubbles: 2,
  },
  AERIAL: {
    forbidden: ['MC', 'TC', 'BC'],
    preferred: { TL: 1.0, TC: 0.0, TR: 1.0, ML: 0.5, MC: 0.0, MR: 0.5, BL: 1.0, BC: 0.0, BR: 1.0 },
    maxBubbles: 2,
  },
  WORMS_EYE: {
    forbidden: ['BC', 'BL', 'BR', 'MC'],
    preferred: { TL: 1.0, TC: 1.0, TR: 1.0, ML: 0.7, MC: 0.0, MR: 0.7, BL: 0.0, BC: 0.0, BR: 0.0 },
    maxBubbles: 2,
  },
  POV: {
    forbidden: ['MC', 'ML', 'MR'],
    preferred: { TL: 0.9, TC: 1.0, TR: 0.9, ML: 0.0, MC: 0.0, MR: 0.0, BL: 0.8, BC: 0.6, BR: 0.8 },
    maxBubbles: 2,
  },
  OVER_THE_SHOULDER: {
    forbidden: ['ML'],
    preferred: { TL: 0.6, TC: 0.8, TR: 1.0, ML: 0.0, MC: 0.5, MR: 0.9, BL: 0.6, BC: 0.7, BR: 0.8 },
    maxBubbles: 3,
  },
  TWO_SHOT: {
    forbidden: ['MC'],
    preferred: { TL: 1.0, TC: 0.9, TR: 1.0, ML: 0.6, MC: 0.0, MR: 0.6, BL: 0.8, BC: 0.7, BR: 0.8 },
    maxBubbles: 4,
  },
  GROUP_SHOT: {
    forbidden: ['BC', 'BL', 'BR'],
    preferred: { TL: 0.9, TC: 1.0, TR: 0.9, ML: 0.6, MC: 0.5, MR: 0.6, BL: 0.0, BC: 0.0, BR: 0.0 },
    maxBubbles: 5,
  },
  INSERT: {
    forbidden: ['MC', 'BC'],
    preferred: { TL: 1.0, TC: 0.9, TR: 1.0, ML: 0.4, MC: 0.0, MR: 0.4, BL: 0.5, BC: 0.0, BR: 0.5 },
    maxBubbles: 1,
  },
  REACTION_SHOT: {
    forbidden: ['TC', 'MC'],
    preferred: { TL: 0.9, TC: 0.0, TR: 0.9, ML: 0.5, MC: 0.0, MR: 0.5, BL: 1.0, BC: 0.8, BR: 1.0 },
    maxBubbles: 2,
  },
  ESTABLISHING_SHOT: {
    forbidden: ['MC', 'ML', 'MR', 'BC', 'BL', 'BR'],
    preferred: { TL: 1.0, TC: 1.0, TR: 1.0, ML: 0.0, MC: 0.0, MR: 0.0, BL: 0.0, BC: 0.0, BR: 0.0 },
    maxBubbles: 2,
  },
  CUTAWAY: {
    forbidden: [],
    preferred: { TL: 0.7, TC: 0.7, TR: 0.7, ML: 0.5, MC: 0.4, MR: 0.5, BL: 0.7, BC: 0.7, BR: 0.7 },
    maxBubbles: 1,
  },
};

// ── Dialogue type → zone weight multipliers ───────────────────────────────────
//
// These modulate the shot-based weights based on the type of speech.

const DIALOGUE_WEIGHTS: Record<DialogueType, ZoneWeightMap> = {
  SPEECH: {
    TL: 1.0, TC: 0.9, TR: 1.0,
    ML: 0.6, MC: 0.4, MR: 0.6,
    BL: 0.8, BC: 0.7, BR: 0.8,
  },
  INTERNAL_MONOLOGUE: {
    // Thoughts float — prefer upper zones
    TL: 1.0, TC: 0.8, TR: 1.0,
    ML: 0.5, MC: 0.3, MR: 0.5,
    BL: 0.3, BC: 0.2, BR: 0.3,
  },
  SHOUT: {
    // Shouts dominate — allow center-ish, prefer top
    TL: 0.9, TC: 1.0, TR: 0.9,
    ML: 0.6, MC: 0.5, MR: 0.6,
    BL: 0.4, BC: 0.3, BR: 0.4,
  },
  WHISPER: {
    // Whispers hide in corners
    TL: 1.0, TC: 0.4, TR: 1.0,
    ML: 0.5, MC: 0.1, MR: 0.5,
    BL: 1.0, BC: 0.4, BR: 1.0,
  },
  THOUGHT_BUBBLE: {
    // Clouds float upper areas
    TL: 1.0, TC: 0.9, TR: 1.0,
    ML: 0.7, MC: 0.4, MR: 0.7,
    BL: 0.2, BC: 0.1, BR: 0.2,
  },
  NARRATIVE_CAPTION: {
    // Captions go top or bottom edges
    TL: 1.0, TC: 1.0, TR: 1.0,
    ML: 0.1, MC: 0.1, MR: 0.1,
    BL: 0.9, BC: 0.9, BR: 0.9,
  },
  ONOMATOPOEIA: {
    // Sound effects anywhere — slight center preference
    TL: 0.7, TC: 0.9, TR: 0.7,
    ML: 0.8, MC: 1.0, MR: 0.8,
    BL: 0.6, BC: 0.7, BR: 0.6,
  },
  ASIDE: {
    // Aside: edge zones, away from main action
    TL: 0.8, TC: 0.3, TR: 0.8,
    ML: 0.7, MC: 0.1, MR: 0.7,
    BL: 0.8, BC: 0.3, BR: 0.8,
  },
  EXCLAMATION: {
    // Short burst — can be anywhere, slight upper preference
    TL: 0.9, TC: 1.0, TR: 0.9,
    ML: 0.7, MC: 0.6, MR: 0.7,
    BL: 0.5, BC: 0.4, BR: 0.5,
  },
  QUESTION: {
    // Questions prefer upper center and corners
    TL: 0.9, TC: 1.0, TR: 0.9,
    ML: 0.5, MC: 0.4, MR: 0.5,
    BL: 0.7, BC: 0.6, BR: 0.7,
  },
  RADIO_COMM: {
    // Radio/comm: edges and corners, never center
    TL: 1.0, TC: 0.5, TR: 1.0,
    ML: 0.8, MC: 0.0, MR: 0.8,
    BL: 0.9, BC: 0.5, BR: 0.9,
  },
  FLASHBACK_CAPTION: {
    // Flashback: top-center banner or bottom
    TL: 0.7, TC: 1.0, TR: 0.7,
    ML: 0.2, MC: 0.3, MR: 0.2,
    BL: 0.6, BC: 0.9, BR: 0.6,
  },
  OFF_PANEL: {
    // Off-panel: always near an edge
    TL: 1.0, TC: 0.8, TR: 1.0,
    ML: 0.9, MC: 0.0, MR: 0.9,
    BL: 1.0, BC: 0.8, BR: 1.0,
  },
};

// ── Zone → pixel rectangle (normalized 0–1) ────────────────────────────────────

interface ZoneRect { x: number; y: number; w: number; h: number }

const ZONE_RECTS: Record<GridZone, ZoneRect> = {
  TL: { x: 0.00, y: 0.00, w: 0.333, h: 0.333 },
  TC: { x: 0.333, y: 0.00, w: 0.333, h: 0.333 },
  TR: { x: 0.666, y: 0.00, w: 0.333, h: 0.333 },
  ML: { x: 0.00, y: 0.333, w: 0.333, h: 0.333 },
  MC: { x: 0.333, y: 0.333, w: 0.333, h: 0.333 },
  MR: { x: 0.666, y: 0.333, w: 0.333, h: 0.333 },
  BL: { x: 0.00, y: 0.666, w: 0.333, h: 0.333 },
  BC: { x: 0.333, y: 0.666, w: 0.333, h: 0.333 },
  BR: { x: 0.666, y: 0.666, w: 0.333, h: 0.333 },
};

const ALL_ZONES: GridZone[] = ['TL','TC','TR','ML','MC','MR','BL','BC','BR'];

// ── Zone adjacency (for overlap avoidance) ─────────────────────────────────────

const ADJACENT: Record<GridZone, GridZone[]> = {
  TL: ['TC', 'ML', 'MC'],
  TC: ['TL', 'TR', 'ML', 'MC', 'MR'],
  TR: ['TC', 'MC', 'MR'],
  ML: ['TL', 'TC', 'MC', 'BL', 'BC'],
  MC: ['TL', 'TC', 'TR', 'ML', 'MR', 'BL', 'BC', 'BR'],
  MR: ['TC', 'TR', 'MC', 'BC', 'BR'],
  BL: ['ML', 'MC', 'BC'],
  BC: ['ML', 'MC', 'MR', 'BL', 'BR'],
  BR: ['MC', 'MR', 'BC'],
};

// ── Pixel coordinates for zone centers ───────────────────────────────────────

export interface PlacedBubble {
  /** Grid zone assigned */
  zone:   GridZone;
  /** Pixel coordinates of bubble center */
  cx:     number;
  cy:     number;
  /** Tail endpoint (toward subject — center of panel offset by bias) */
  tailX:  number;
  tailY:  number;
  /** Recommended bubble width */
  bubbleW: number;
  /** Recommended bubble height */
  bubbleH: number;
}

// ── Weight computation helpers ────────────────────────────────────────────────

function applyForbidden(weights: ZoneWeightMap, forbidden: GridZone[]): ZoneWeightMap {
  const out = { ...weights };
  for (const z of forbidden) out[z] = 0;
  return out;
}

function multiplyWeights(a: ZoneWeightMap, b: ZoneWeightMap): ZoneWeightMap {
  const zones = ALL_ZONES;
  const out = { ...ZERO_WEIGHTS };
  for (const z of zones) out[z] = a[z] * b[z];
  return out;
}

function addWeightedMaps(
  planeW: ZoneWeightMap, planeWeight: number,
  dialogW: ZoneWeightMap, dialogWeight: number,
  lengthW: ZoneWeightMap, lengthWeight: number,
): ZoneWeightMap {
  const out = { ...ZERO_WEIGHTS };
  for (const z of ALL_ZONES) {
    out[z] = planeW[z] * planeWeight + dialogW[z] * dialogWeight + lengthW[z] * lengthWeight;
  }
  return out;
}

/** Weight map based on text length: longer text → lower zones (more room) */
function lengthWeightMap(textLen: number): ZoneWeightMap {
  // Short ≤20 chars: anywhere; Medium 21–60: prefer top+bottom; Long >60: prefer bottom
  if (textLen <= 20) {
    return { TL: 1.0, TC: 1.0, TR: 1.0, ML: 0.8, MC: 0.6, MR: 0.8, BL: 1.0, BC: 1.0, BR: 1.0 };
  }
  if (textLen <= 60) {
    return { TL: 0.9, TC: 0.7, TR: 0.9, ML: 0.5, MC: 0.3, MR: 0.5, BL: 0.9, BC: 0.8, BR: 0.9 };
  }
  // Long text: lower + edges
  return { TL: 0.7, TC: 0.4, TR: 0.7, ML: 0.5, MC: 0.2, MR: 0.5, BL: 1.0, BC: 0.9, BR: 1.0 };
}

function bestZone(weights: ZoneWeightMap, blockedZones: Set<GridZone>): GridZone | null {
  let best: GridZone | null = null;
  let bestScore = -1;

  for (const z of ALL_ZONES) {
    if (blockedZones.has(z)) continue;
    if (weights[z] > bestScore) {
      bestScore = weights[z];
      best = z;
    }
  }
  return best;
}

// ── Pixel placement within zone ───────────────────────────────────────────────

function zoneToBubble(
  zone: GridZone,
  panelW: number,
  panelH: number,
  bubbleW: number,
  bubbleH: number,
): Omit<PlacedBubble, 'zone' | 'bubbleW' | 'bubbleH'> {
  const rect = ZONE_RECTS[zone];
  const margin = 10;

  // Center of zone in pixels
  const zoneCX = (rect.x + rect.w / 2) * panelW;
  const zoneCY = (rect.y + rect.h / 2) * panelH;

  // Clamp so bubble doesn't exceed panel bounds
  const cx = Math.max(bubbleW / 2 + margin, Math.min(panelW - bubbleW / 2 - margin, zoneCX));
  const cy = Math.max(bubbleH / 2 + margin, Math.min(panelH - bubbleH / 2 - margin, zoneCY));

  // Tail points toward the panel center (characters are usually there)
  // Add slight bias based on zone — tail comes from character region
  const panelCX = panelW / 2;
  const panelCY = panelH * 0.55; // slightly below center (character body mass)

  const tailX = cx + (panelCX - cx) * 0.55;
  const tailY = cy + (panelCY - cy) * 0.55;

  return { cx, cy, tailX, tailY };
}

// ── PanelSpec field → ShotType mapper ─────────────────────────────────────────

/**
 * Maps `PanelSpec.perspective` + `PanelSpec.cameraAngle` strings
 * (as generated by PageBreakdownEngine) to a ShotType enum value.
 */
export function inferShotType(perspective: string, cameraAngle: string): ShotType {
  const p = (perspective ?? '').toLowerCase();
  const c = (cameraAngle ?? '').toLowerCase();
  const combined = `${p} ${c}`;

  if (combined.includes('extreme close') || combined.includes('ecu')) return 'EXTREME_CLOSE_UP';
  if (combined.includes('close up') || combined.includes('close-up') || combined.includes(' cu ')) return 'CLOSE_UP';
  if (combined.includes('medium close') || combined.includes('mcu')) return 'MEDIUM_CLOSE_UP';
  if (combined.includes('medium long') || combined.includes('cowboy') || combined.includes('mls')) return 'MEDIUM_LONG_SHOT';
  if (combined.includes('medium') || combined.includes(' ms ')) return 'MEDIUM_SHOT';
  if (combined.includes('extreme long') || combined.includes('els')) return 'EXTREME_LONG_SHOT';
  if (combined.includes('long shot') || combined.includes(' ls ')) return 'LONG_SHOT';
  if (combined.includes('establishing')) return 'ESTABLISHING_SHOT';
  if (combined.includes('aerial') || combined.includes('top-down') || combined.includes('overhead')) return 'AERIAL';
  if (combined.includes('worm') || combined.includes('worms eye')) return 'WORMS_EYE';
  if (combined.includes('low angle') || combined.includes('low-angle')) return 'LOW_ANGLE';
  if (combined.includes('high angle') || combined.includes('high-angle') || combined.includes('bird')) return 'HIGH_ANGLE';
  if (combined.includes('dutch') || combined.includes('tilted')) return 'DUTCH_ANGLE';
  if (combined.includes('pov') || combined.includes('point of view')) return 'POV';
  if (combined.includes('over the shoulder') || combined.includes('ots')) return 'OVER_THE_SHOULDER';
  if (combined.includes('two shot') || combined.includes('two-shot')) return 'TWO_SHOT';
  if (combined.includes('group') || combined.includes('ensemble')) return 'GROUP_SHOT';
  if (combined.includes('insert') || combined.includes('detail')) return 'INSERT';
  if (combined.includes('reaction')) return 'REACTION_SHOT';
  if (combined.includes('cutaway')) return 'CUTAWAY';
  return 'MEDIUM_SHOT'; // sensible default
}

/**
 * Maps emotion/bubble type string → DialogueType for weight calculation.
 */
export function inferDialogueType(
  text: string,
  bubbleType: string,
  emotion: string,
): DialogueType {
  const bt = (bubbleType ?? '').toLowerCase();
  const em = (emotion ?? '').toLowerCase();

  if (bt === 'thinking' || bt === 'internal_monologue') return 'THOUGHT_BUBBLE';
  if (bt === 'caption' || bt === 'narrative') return 'NARRATIVE_CAPTION';
  if (bt === 'off_panel') return 'OFF_PANEL';
  if (bt === 'robot') return 'RADIO_COMM';
  if (bt === 'whisper' || bt === 'weak') return 'WHISPER';
  if (bt === 'loud' || bt === 'angry' || bt === 'shout') return 'SHOUT';
  if (bt === 'onomatopoeia') return 'ONOMATOPOEIA';

  if (em.includes('think') || em.includes('thought') || em.includes('internal')) return 'INTERNAL_MONOLOGUE';
  if (em.includes('scared') || em.includes('rage') || em.includes('shout')) return 'SHOUT';

  const t = text.trim();
  if (t.endsWith('?')) return 'QUESTION';
  if (t.endsWith('!') || t.length <= 5) return 'EXCLAMATION';
  if (t.toUpperCase() === t && t.length > 4) return 'SHOUT';

  return 'SPEECH';
}

// ── BubbleSpec → simple BubblePosition mapper ─────────────────────────────────
// (for back-compatibility with speech-bubble-engine's BubblePosition type)

const ZONE_TO_POSITION: Record<GridZone, string> = {
  TL: 'top-left',
  TC: 'top-center',
  TR: 'top-right',
  ML: 'top-left',    // no mid-left in old enum — map to nearest
  MC: 'top-center',
  MR: 'top-right',
  BL: 'bottom-left',
  BC: 'bottom-center',
  BR: 'bottom-right',
};

// ── Main composer class ───────────────────────────────────────────────────────

export interface CompositionInput {
  text:        string;
  bubbleType:  string;   // from BubbleSpec.bubbleType
  emotion:     string;
  speaker?:    string;
}

export interface ComposedBubble extends PlacedBubble {
  /** Legacy string position for backward-compat with speech-bubble-overlay.ts */
  legacyPosition: string;
  /** Computed final weight (0–1) */
  weight: number;
}

/**
 * Composes speech bubble placements for an entire panel using:
 *  - Shot type (from PanelSpec)
 *  - Dialogue type (inferred per bubble)
 *  - Text length (weight component)
 *  - Overlap avoidance (blocks adjacent zones for successive bubbles)
 */
export class SpeechBubbleComposer {
  private readonly panelW: number;
  private readonly panelH: number;

  constructor(panelW: number, panelH: number) {
    this.panelW = panelW;
    this.panelH = panelH;
  }

  /**
   * Computes bubble placements for all dialogues in a panel.
   *
   * @param shotType    The shot type of the panel
   * @param dialogues   Array of bubble inputs (text, type, emotion)
   * @returns           Array of ComposedBubble with pixel coords + zone
   */
  compose(shotType: ShotType, dialogues: CompositionInput[]): ComposedBubble[] {
    const shotRule = SHOT_RULES[shotType];
    const maxBubbles = Math.min(dialogues.length, shotRule.maxBubbles);
    const results: ComposedBubble[] = [];
    const usedZones = new Set<GridZone>();

    for (let i = 0; i < maxBubbles; i++) {
      const input = dialogues[i];
      const dialogueType = inferDialogueType(input.text, input.bubbleType, input.emotion);

      // ── Stage 1: shot-based plane weights (with forbidden zones zeroed) ──────
      const planeWeights = applyForbidden(shotRule.preferred, shotRule.forbidden);

      // ── Stage 2: dialogue-type weights ────────────────────────────────────────
      const dialogWeights = DIALOGUE_WEIGHTS[dialogueType];

      // ── Stage 3: length-based weights ─────────────────────────────────────────
      const lenWeights = lengthWeightMap(input.text.length);

      // ── Stage 4: combine (weighted sum) ───────────────────────────────────────
      const combined = addWeightedMaps(
        planeWeights,  0.40,
        dialogWeights, 0.40,
        lenWeights,    0.20,
      );

      // ── Stage 5: block already-used zones and their neighbors ─────────────────
      const blocked = new Set<GridZone>(usedZones);
      for (const z of usedZones) {
        for (const adj of ADJACENT[z]) blocked.add(adj);
      }

      // ── Stage 6: pick best zone ────────────────────────────────────────────────
      const zone = bestZone(combined, blocked) ?? bestZone(combined, usedZones) ?? 'TL';
      usedZones.add(zone);

      // ── Stage 7: compute bubble size from text ─────────────────────────────────
      const lines     = this.estimateLines(input.text);
      const lineH     = 19;
      const bubbleH   = Math.max(50, lines * lineH + 30);
      const bubbleW   = Math.min(this.panelW * 0.44, Math.max(110, input.text.length * 7.5 + 30));

      // ── Stage 8: pixel placement ───────────────────────────────────────────────
      const { cx, cy, tailX, tailY } = zoneToBubble(zone, this.panelW, this.panelH, bubbleW, bubbleH);

      results.push({
        zone,
        cx,
        cy,
        tailX,
        tailY,
        bubbleW,
        bubbleH,
        legacyPosition: ZONE_TO_POSITION[zone],
        weight: combined[zone],
      });
    }

    return results;
  }

  private estimateLines(text: string, charsPerLine = 36): number {
    return Math.ceil(text.length / charsPerLine);
  }

  /**
   * Suggests a placement hint string for the Flux prompt (Stage 1).
   * Used by buildSafeZonePrompt() to tell the image model to leave space.
   */
  static describeSafeZones(shotType: ShotType, bubbleCount: number): string {
    const rule = SHOT_RULES[shotType];
    const goodZones = ALL_ZONES
      .filter(z => !rule.forbidden.includes(z) && rule.preferred[z] >= 0.8)
      .slice(0, 3);

    if (goodZones.length === 0) return '';

    const descriptions: Record<GridZone, string> = {
      TL: 'top-left',  TC: 'top-center',  TR: 'top-right',
      ML: 'mid-left',  MC: 'center',       MR: 'mid-right',
      BL: 'bottom-left', BC: 'bottom-center', BR: 'bottom-right',
    };

    const zoneNames = goodZones.map(z => descriptions[z]).join(' and ');
    return `Leave ${zoneNames} area${bubbleCount > 1 ? 's' : ''} clear for dialogue overlay.`;
  }
}
