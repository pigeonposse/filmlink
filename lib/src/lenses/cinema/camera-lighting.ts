/**
 * camera-lighting.ts — Camera & Lighting Setup lens.
 *
 * Reads a script (schematised, not flat), captures every scene with its key
 * traits (Int/Ext, time of day, dramatic weight, moment type, characters, mood,
 * desired camera move, direction notes) and proposes the best camera + lighting
 * design to shoot it — conditioned by the user's budget, camera count, reference
 * style and technical constraints.
 *
 * Output is structured so the PDF can draw a real floor plan (positions on a
 * normalised 0..1 stage) and print the framing + gear breakdown tables.
 */

import { splitScenes } from '@/lib/storyboard/scene-splitter';
import { tagForPrompt } from '@/lib/utils/tagged-input';
import { detectLanguage } from '@/lib/utils/detect-language';
import { callClaudeJSON } from '@/lib/services/ai-client';

export type Budget = 'low' | 'medium' | 'high';
export type LightRole = 'key' | 'fill' | 'back' | 'practical' | 'ambient';

/** Angle convention across the floor plan: degrees, 0 = toward the TOP of the
 *  plan (background), 90 = right, 180 = toward the BOTTOM (foreground/viewer),
 *  270 = left. Cameras and lights use it to say where they AIM. */
export interface FloorActor { name: string; x: number; y: number; facing?: number }
export interface FloorCamera { id: string; x: number; y: number; angle: number; move: string }
export type LightFixture = 'softbox' | 'led_panel' | 'spot' | 'bounce';
export interface FloorLight {
  id: string;               // letter A, B, C… (assigned)
  role: LightRole; name: string; x: number; y: number; angle: number; power: string;
  color: string;            // 'tungsten 3200K' | 'daylight 5600K' | 'white' | a gel ('blue gel'…)
  intensity: number;        // 0-100 relative brightness/throw (drives the cone reach)
  fixture: LightFixture;    // the physical unit: softbox, LED panel, hard spot, or bounce/reflector
}
/** A set element seen in the scene: table, door, window, bed, counter… */
export interface FloorProp { label: string; kind: string; x: number; y: number; w: number; h: number }

export interface Framing {
  moment: string; shot_type: string; angle_height: string; movement: string; justification: string;
}
export interface GearSetup {
  setup: number; camera: string; lens: string; aperture_iso: string; filters: string;
  lights: string; accessories: string; notes: string;
}

export interface CLScene {
  scene_number: number;
  int_ext: string;            // INT / EXT / INT-EXT
  location: string;
  time_of_day: string;        // DAY / NIGHT / DAWN / DUSK
  nomenclature: string;       // e.g. "INT. COCINA - NIGHT · Escena 3"
  essence: string;            // tone, rhythm, director's intent
  moment_type: string;        // action / intimate dialogue / tension / comedy…
  dramatic_weight: number;    // 0-100
  characters: string[];
  mood: string;
  camera_movement: string;
  direction_notes: string;
  example_frame_prompt: string;
  floor_plan: { actors: FloorActor[]; cameras: FloorCamera[]; lights: FloorLight[]; props: FloorProp[] };
  framings: Framing[];
  gear: GearSetup[];
}

export interface CameraLightingReport {
  title: string;
  budget: Budget;
  cameras: number;
  visual_style: string;
  constraints: string;
  scenes: CLScene[];
}

export interface CLOptions {
  budget: Budget;
  cameras: number;            // 1, 2, 3 (or more = multicam)
  visualStyle?: string;
  constraints?: string;
  lang?: string;
  maxScenes?: number;
}

const LANG = (l: string) => (l.startsWith('es') ? 'español' : l.startsWith('fr') ? 'français' : 'English');
const BUDGET_BRIEF: Record<Budget, string> = {
  low:    'BUDGET: LOW (< $500). Recommend DSLR/mirrorless (e.g. Sony a7, Canon R), kit or affordable primes, 1-2 LED panels/reflectors, practicals, natural light. Simple setups, minimal grip.',
  medium: 'BUDGET: MEDIUM ($1,000–$5,000). Recommend a rented cinema/hybrid camera (FX6, C70, Komodo), a small set of cine primes, 2-4 lights (softboxes, a fresnel), flags/cutters, a slider/gimbal.',
  high:   'BUDGET: HIGH (> $10,000). Recommend ARRI/RED, full cine prime set, a complete lighting package (HMIs, LEDs, practicals), grip (flags, nets, diffusion frames), dolly/crane/steadicam, DIT.',
};

const CONCURRENCY = 3;

async function buildHeader(digest: string, lang: string, o: CLOptions): Promise<{ title: string; visual_style: string }> {
  try {
    return await callClaudeJSON<{ title: string; visual_style: string }>({
      label: 'cl-header', max_tokens: 600,
      prompt: `You are a cinematographer (DP) planning a shoot. Write EVERY value in ${LANG(lang)}.
${o.visualStyle ? `The director wants a ${o.visualStyle} look.` : ''}
${digest.slice(0, 5000)}
Return ONLY JSON: { "title": "project title", "visual_style": "the cinematography approach in 1-2 sentences (palette, contrast ratio, lens character, movement philosophy)" }`,
    });
  } catch { return { title: 'Proyecto', visual_style: o.visualStyle ?? '' }; }
}

async function analyzeScene(body: string, heading: string, idx: number, style: string, lang: string, o: CLOptions): Promise<CLScene | null> {
  try {
    const s = await callClaudeJSON<CLScene>({
      label: 'cl-scene', max_tokens: 4000,
      prompt: `You are a Director of Photography and gaffer designing the camera and lighting for ONE scene. Write EVERY value in ${LANG(lang)} (technical gear names stay standard).

${BUDGET_BRIEF[o.budget]}
CAMERAS AVAILABLE: ${o.cameras} ${o.cameras >= 3 ? '(multi-camera possible)' : ''}.
FILM LOOK: ${style || 'consistent and motivated'}.
${o.constraints ? `TECHNICAL CONSTRAINTS: ${o.constraints}.` : ''}

Detect the scene's weight and nature, then design the BEST coverage and lighting to portray it.

SCENE ${idx + 1} — ${heading}
"""
${body.slice(0, 4000)}
"""

Return ONLY JSON:
{
  "scene_number": ${idx + 1},
  "int_ext": "INT | EXT | INT-EXT",
  "location": "the place",
  "time_of_day": "DAY | NIGHT | DAWN | DUSK",
  "nomenclature": "e.g. INT. KITCHEN - NIGHT · Scene ${idx + 1}",
  "essence": "tone, rhythm and the director's intent in 1-2 sentences",
  "moment_type": "action | intimate dialogue | tension | comedy | transition | …",
  "dramatic_weight": 0-100,
  "characters": ["names present"],
  "mood": "emotional atmosphere",
  "camera_movement": "the desired camera movement for the scene",
  "direction_notes": "any staging/blocking note that drives the setup",
  "example_frame_prompt": "a rich image prompt for a representative frame (composition, light, palette, lens) in the film look",
  "floor_plan": {
    "actors":  [ { "name": "", "x": 0.0-1.0, "y": 0.0-1.0, "facing": 0-360 } ],
    "cameras": [ { "id": "1", "x": 0.0-1.0, "y": 0.0-1.0, "angle": 0-360, "move": "static|pan|dolly in|tracking|…" } ... ${o.cameras} camera(s), numbered 1,2,3 ],
    "lights":  [ { "id": "A", "role": "key|fill|back|practical|ambient", "fixture": "softbox | led_panel | spot | bounce", "name": "e.g. Aputure 600d in softbox", "x": 0.0-1.0, "y": 0.0-1.0, "angle": 0-360, "power": "e.g. 600W / 60% / 1/2 CTO", "color": "tungsten 3200K | daylight 5600K | white | a gel colour ONLY for an effect (e.g. 'blue gel')", "intensity": 0-100 } ... lettered A,B,C ],
    "props":   [ { "label": "Mesa", "kind": "table|door|window|bed|counter|sofa|desk|car|tree|rock|other", "x": 0.0-1.0, "y": 0.0-1.0, "w": 0.05-0.6, "h": 0.05-0.6 } ]
  },
  "framings": [ { "moment": "beat/action", "shot_type": "wide|full|medium|MCU|CU|insert", "angle_height": "eye-level|low|high|…", "movement": "static|pan|dolly|steadicam|…", "justification": "why this framing serves the beat" } ... one per key beat ],
  "gear": [ { "setup": 1, "camera": "", "lens": "focal", "aperture_iso": "e.g. T2.8 / ISO 800", "filters": "ND/pola/diffusion or none", "lights": "type, power, modifiers", "accessories": "tripod/slider/gimbal/monitor", "notes": "safety/rigging" } ... numbered, matching the setups ]
}
COORDINATES: x is left→right (0..1), y is far/background (0) → near/foreground (1).
ANGLES (for cameras and lights): 0 = aiming toward the TOP of the plan (background), 90 = aiming right, 180 = aiming toward the BOTTOM (foreground), 270 = left. A camera pointing at an actor should aim TOWARD that actor. A light's angle is the direction its beam travels.
PROPS: list the real set elements the scene implies — a table, door, window, bed, counter, sofa, a car or a tree if exterior — with position and size, so the floor plan reads as a real room/space, not abstract dots. If INT, imagine the room walls; if EXT, the open space.
CINEMATOGRAPHY RULES (obey them):
- Every light is MOTIVATED (a window, a practical, the sun, a fixture) — say what motivates it in its name. No floating magic lights.
- Lights are white/warm by default (tungsten 3200K or daylight 5600K). Use a coloured gel ONLY for a deliberate effect, and say so in "color".
- Give each light a realistic "intensity" (0-100): a key is strong, a fill soft, a practical low. They are NOT all equal.
- Pick the right "fixture": softbox (soft key/ambient), led_panel (even flat fill/ambient), spot (hard light / fresnel / practical), bounce (a reflector board for soft fill).
- Aim every light at the ACTOR it lights (or, for a back/rim, from behind the actor). NEVER aim a light at a camera or place it on a camera's lens axis. Keep key/fill ~30–60° off the lens axis, back/rim behind the subject.
- Cameras must FRAME the actors: each camera's angle points toward the actors it covers.
- Respect the 180° line: keep all cameras on the SAME side of the actors' line of action.
- Cover the scene by weight: a heavy beat earns more setups; a transition, fewer.
Place lights motivated by the scene's practicals and mood.`,
    });
    // Normalise/guard.
    s.scene_number = idx + 1;
    s.floor_plan = s.floor_plan ?? { actors: [], cameras: [], lights: [], props: [] };
    s.floor_plan.actors = s.floor_plan.actors ?? [];
    s.floor_plan.cameras = s.floor_plan.cameras ?? [];
    s.floor_plan.lights = s.floor_plan.lights ?? [];
    s.floor_plan.props = s.floor_plan.props ?? [];
    // Deterministic labels + light defaults (cameras = numbers, lights = letters).
    s.floor_plan.cameras.forEach((c, i) => { c.id = String(i + 1); });
    s.floor_plan.lights.forEach((l, i) => {
      l.id = String.fromCharCode(65 + (i % 26));
      if (!l.color) l.color = 'tungsten 3200K';
      if (typeof l.intensity !== 'number') l.intensity = l.role === 'key' ? 85 : l.role === 'back' ? 60 : l.role === 'fill' ? 40 : l.role === 'practical' ? 30 : 25;
      if (!l.fixture) l.fixture = l.role === 'key' ? 'softbox' : l.role === 'fill' ? 'bounce' : l.role === 'ambient' ? 'led_panel' : 'spot';
    });
    s.framings = s.framings ?? [];
    s.gear = s.gear ?? [];
    return s;
  } catch (e) {
    console.error(`[camera-lighting] scene "${heading}" failed:`, (e as Error).message);
    return null;
  }
}

export async function buildCameraLightingReport(
  text: string,
  o: CLOptions,
  onProgress?: (msg: string, pct: number) => void,
): Promise<CameraLightingReport> {
  const lang = o.lang ?? detectLanguage(text);
  const scenes = splitScenes(text);
  if (scenes.length === 0) throw new Error('No scenes detected in the document.');

  onProgress?.('Reading the work (schematised)…', 6);
  const digest = tagForPrompt(text, 5000);
  const header = await buildHeader(digest.block, lang, o);

  const list = o.maxScenes && o.maxScenes > 0 ? scenes.slice(0, o.maxScenes) : scenes;
  const out = new Array<CLScene | null>(list.length);
  let next = 0, done = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= list.length) return;
      out[i] = await analyzeScene(list[i].body, list[i].heading || `Scene ${i + 1}`, i, header.visual_style, lang, o);
      done++;
      onProgress?.(`Designing scene ${done}/${list.length}…`, 6 + Math.round((done / list.length) * 84));
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, worker));

  const clean = out.filter((s): s is CLScene => !!s);
  if (clean.length === 0) throw new Error('No scenes could be designed.');

  return {
    title: header.title || 'Proyecto',
    budget: o.budget, cameras: o.cameras,
    visual_style: header.visual_style || o.visualStyle || '',
    constraints: o.constraints ?? '',
    scenes: clean,
  };
}
