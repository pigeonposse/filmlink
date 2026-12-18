/**
 * templates.ts — Genre × Phase prompt templates (#5)
 *
 * Pre-written structural templates for each genre/phase combination.
 * The Prompt Engine selects the matching template and fills in variables.
 * This avoids generic repetitive prompts and gives each page
 * a genre-appropriate compositional direction.
 */

import type { NarrativePhaseLabel } from '@/lib/nca/page-decision-engine';

export interface PromptTemplate {
  compositionHint: string;    // What to emphasise in the composition
  lightingHint: string;       // Specific lighting direction for this moment
  cameraAngle: string;        // Suggested camera angle
  emotionalBeat: string;      // The emotional note this page should land
}

type TemplateMap = Partial<Record<NarrativePhaseLabel, PromptTemplate>>;

const DEFAULT_TEMPLATE: PromptTemplate = {
  compositionHint: 'balanced composition with clear focal point',
  lightingHint:    'dramatic directional lighting',
  cameraAngle:     'eye-level shot',
  emotionalBeat:   'narrative moment',
};

export const GENRE_PHASE_TEMPLATES: Record<string, TemplateMap> = {

  dark_fantasy: {
    Act1:        { compositionHint: 'wide establishing shot revealing vast and dangerous world', lightingHint: 'overcast diffused light, shadows lurk at edges', cameraAngle: 'low-angle establishing shot making world feel large', emotionalBeat: 'wonder tinged with unease' },
    Act2_Rising: { compositionHint: 'medium shots, tension building between characters and environment', lightingHint: 'harsh sidelight cutting across faces', cameraAngle: 'dutch angle suggesting instability', emotionalBeat: 'dread building beneath surface calm' },
    Act2_Mid:    { compositionHint: 'tight framing, characters feel trapped by their surroundings', lightingHint: 'single harsh source, deep inky shadows', cameraAngle: 'overhead angle suggesting fate closing in', emotionalBeat: 'no way out, consequences arriving' },
    Climax:      { compositionHint: 'explosive full-page or near-full-page with maximum visual chaos', lightingHint: 'dramatic chiaroscuro, explosive light vs deep darkness', cameraAngle: 'dynamic extreme angle, reality-bending perspective', emotionalBeat: 'everything on the line, no going back' },
    Resolution:  { compositionHint: 'open composition, space to breathe, survivors in a changed world', lightingHint: 'golden hour light breaking through dark clouds', cameraAngle: 'eye-level humanising shot', emotionalBeat: 'earned rest, the cost of victory visible' },
  },

  horror: {
    Act1:        { compositionHint: 'deceptively normal scene with something subtly wrong in a corner', lightingHint: 'overly warm and safe lighting that feels slightly wrong', cameraAngle: 'normal eye-level that will shift as horror escalates', emotionalBeat: 'false safety, the audience knows something the character does not' },
    Act2_Rising: { compositionHint: 'shadows begin to dominate the lower half of each panel', lightingHint: 'light sources starting to fail, candles flickering', cameraAngle: 'slightly low angle, threat appears larger', emotionalBeat: 'growing dread, isolation increasing' },
    Act2_Mid:    { compositionHint: 'character dwarfed by darkness, small against vast dark space', lightingHint: 'single weak light source barely holding back darkness', cameraAngle: 'extreme wide shot making character tiny', emotionalBeat: 'the horror is real, rationality is collapsing' },
    Climax:      { compositionHint: 'the horror fully revealed, nowhere to look away from it', lightingHint: 'absolute darkness with one terrible illuminated focal point', cameraAngle: 'close-up on the horror and the face confronting it', emotionalBeat: 'maximum dread, screaming silence' },
    Resolution:  { compositionHint: 'survivor in empty aftermath, horror gone but its mark remains', lightingHint: 'cold grey dawn light, lifeless and exhausted', cameraAngle: 'eye-level, looking directly at damaged survivor', emotionalBeat: 'survival without triumph, cost visible on face and body' },
  },

  thriller: {
    Act1:        { compositionHint: 'precise geometry, clean lines establishing order before it breaks', lightingHint: 'professional cool light, everything visible, deceptively safe', cameraAngle: 'eye-level establishing surveillance-style', emotionalBeat: 'ordinary world, audience knows it will shatter' },
    Act2_Rising: { compositionHint: 'tighter frames, information hidden at panel edges', lightingHint: 'shadows cut across faces, venetian blind effect', cameraAngle: 'slightly elevated angle, protagonist being watched', emotionalBeat: 'paranoia setting in, who can be trusted' },
    Act2_Mid:    { compositionHint: 'claustrophobic tight shots, no escape room in frame', lightingHint: 'harsh cool fluorescent or harsh daylight, no hiding', cameraAngle: 'close-ups on faces and hands, deception in details', emotionalBeat: 'the trap is closing, protagonist realises the scope' },
    Climax:      { compositionHint: 'maximum tension, race against time visible in composition', lightingHint: 'high contrast black and stark white, no grey areas', cameraAngle: 'extreme close on key moment, split-second decision', emotionalBeat: 'everything hinges on this exact moment' },
    Resolution:  { compositionHint: 'wider composition, space returning, but world is permanently changed', lightingHint: 'flat exhausted light, no drama left', cameraAngle: 'medium shot, protagonist visible in full for first time in a while', emotionalBeat: 'victory feels hollow, the cost was real' },
  },

  fantasy: {
    Act1:        { compositionHint: 'breathtaking wide landscape establishing the magical world', lightingHint: 'golden magical light, world feels abundant and full of possibility', cameraAngle: 'sweeping low angle with sky prominent', emotionalBeat: 'wonder and the call to adventure' },
    Act2_Rising: { compositionHint: 'medium action shots as quest encounters first challenges', lightingHint: 'variable light as environments change', cameraAngle: 'dynamic angles following action', emotionalBeat: 'excitement mixed with first taste of real danger' },
    Act2_Mid:    { compositionHint: 'tighter shots as stakes rise and choices narrow', lightingHint: 'harder light, less magic in the world', cameraAngle: 'eye-level or slightly low as burden accumulates', emotionalBeat: 'the cost of heroism becoming clear' },
    Climax:      { compositionHint: 'maximum magical energy and scale, hero against impossible odds', lightingHint: 'explosive magical illumination, maximum contrast', cameraAngle: 'extreme angles, reality straining under the weight of the moment', emotionalBeat: 'the prophecy or trial fully realised' },
    Resolution:  { compositionHint: 'hero and allies in warm landscape, world changed but at peace', lightingHint: 'warm golden hour, the long-fought-for peace', cameraAngle: 'wide establishing shot of earned peace', emotionalBeat: 'triumph and transformation complete' },
  },

  cyberpunk: {
    Act1:        { compositionHint: 'overwhelming city scale, protagonist tiny against megastructures', lightingHint: 'neon rain, thousand light sources, no natural light', cameraAngle: 'extreme wide overhead establishing the crushing scale of the city', emotionalBeat: 'the world is beautiful and suffocating in equal measure' },
    Act2_Rising: { compositionHint: 'medium shots in rain, action beginning, system is being challenged', lightingHint: 'neon reflecting off wet surfaces, dynamic colour', cameraAngle: 'eye-level, protagonist entering dangerous territory', emotionalBeat: 'rebellion crystallising' },
    Act2_Mid:    { compositionHint: 'tight urban chase and confrontation framing', lightingHint: 'flickering failing lights, neon sputtering', cameraAngle: 'low angles under infrastructure, protagonist hunted', emotionalBeat: 'the system fights back' },
    Climax:      { compositionHint: 'data-overload visual chaos, digital and physical reality colliding', lightingHint: 'maximum neon saturation, everything on fire', cameraAngle: 'extreme vertiginous angle, reality itself in question', emotionalBeat: 'the system must fall or the protagonist does' },
    Resolution:  { compositionHint: 'quieter city, neon fewer, protagonist in aftermath', lightingHint: 'rain clearing, reflected lights on wet asphalt', cameraAngle: 'medium shot, city at human scale for first time', emotionalBeat: 'something changed, something remains' },
  },

};

// ── Getter ────────────────────────────────────────────────────────────────────

export function getTemplate(
  genre: string,
  phase: NarrativePhaseLabel
): PromptTemplate {
  return GENRE_PHASE_TEMPLATES[genre.toLowerCase()]?.[phase] ?? DEFAULT_TEMPLATE;
}
