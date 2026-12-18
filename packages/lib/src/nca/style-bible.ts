/**
 * style-bible.ts — Style Consistency Master Prompt (#6)
 *
 * Builds a single "Style Bible" object at job start time that is injected
 * as a prefix into every panel prompt.  Guarantees visual coherence across
 * all pages: same lighting direction, shadow style, line weight, palette
 * temperature, etc.
 */

export interface StyleBible {
  // Visual characteristics
  lightingDirection: string;
  shadowStyle: string;
  colorTemperature: string;
  lineWeight: string;
  shadingTechnique: string;
  textureStyle: string;
  depthOfField: string;
  // Per-phase palette modifiers (injected when phase changes)
  phaseModifiers: Record<string, string>;
  // The ready-to-inject string prefix for every prompt
  masterPrefix: string;
  // Short summary for debug / display
  label: string;
}

// ── Genre presets ─────────────────────────────────────────────────────────────

interface StylePreset {
  lighting: string;
  shadows: string;
  colorTemp: string;
  lineWeight: string;
  shading: string;
  texture: string;
  dof: string;
  phaseModifiers: Record<string, string>;
}

const STYLE_PRESETS: Record<string, StylePreset> = {
  dark_fantasy: {
    lighting:   'dramatic side-lighting, god rays through darkness',
    shadows:    'deep inky shadows, sharp shadow edges, high contrast',
    colorTemp:  'cold desaturated blues and deep purples with amber highlights',
    lineWeight: 'bold variable ink lines, thick borders, expressive stroke weight',
    shading:    'cel-shading with rough brush crosshatch in shadows',
    texture:    'gritty aged parchment texture overlay, worn stone surfaces',
    dof:        'sharp foreground subjects, atmospheric haze on backgrounds',
    phaseModifiers: {
      Act1:        'muted tones, dawn light, world feels large and unknown',
      Act2_Rising: 'increasing contrast, midday harsh light, tense atmosphere',
      Act2_Mid:    'storm light, heavy clouds, oppressive color grading',
      Climax:      'explosive high contrast, crimson and black, maximum drama',
      Resolution:  'golden hour warmth breaking through, subdued and reflective',
    },
  },
  horror: {
    lighting:   'single harsh top-light or candle glow from below',
    shadows:    'overwhelmingly dark, shadows feel alive, 80% of panel in darkness',
    colorTemp:  'desaturated greens and greys with sickly yellow accents',
    lineWeight: 'scratchy anxious lines, irregular stroke weight, trembling edges',
    shading:    'dense crosshatch, no smooth gradients, uncomfortable textures',
    texture:    'film grain, wet surfaces, decaying materials',
    dof:        'shallow focus, important details sharp, edges bleed into darkness',
    phaseModifiers: {
      Act1:        'false sense of normalcy, warm light that feels slightly wrong',
      Act2_Rising: 'shadows deepen, light sources flicker and fail',
      Act2_Mid:    'darkness encroaches on every panel border',
      Climax:      'absolute black except for one horrifying focal point',
      Resolution:  'cold grey dawn, nothing is fully resolved',
    },
  },
  horror_cosmic: {
    lighting:   'impossible light from sourceless geometry, eldritch luminescence',
    shadows:    'shadows that move independently, non-euclidean darkness',
    colorTemp:  'alien violets, sickly greens, colors that should not exist',
    lineWeight: 'lines that seem to vibrate, forms that are almost but not quite right',
    shading:    'smooth surfaces interrupted by impossible angles',
    texture:    'slick organic textures, scale-like patterns, something wet',
    dof:        'nothing fully in focus, reality itself is blurred',
    phaseModifiers: {
      Act1:        'normal world with barely perceptible wrongness',
      Act2_Rising: 'geometry begins to distort, colors shift slightly',
      Act2_Mid:    'space folds, impossible architecture visible',
      Climax:      'reality is irrelevant, cosmic scale overwhelms all',
      Resolution:  'survivor looks at a world they can no longer fully see',
    },
  },
  thriller: {
    lighting:   'high-contrast noir lighting, strong single-source harsh shadows',
    shadows:    'venetian blind shadow patterns, hard-edged cast shadows',
    colorTemp:  'desaturated cool tones, blue-grey palette, occasional hot accent',
    lineWeight: 'clean precise lines, controlled stroke weight',
    shading:    'flat areas of shadow with sharp transitions, minimal gradient',
    texture:    'rain-slicked surfaces, concrete, glass, metal',
    dof:        'deep focus, everything visible and meaningful',
    phaseModifiers: {
      Act1:        'blue-grey mundane world, something feels watched',
      Act2_Rising: 'increasing tension, more shadows, faster cuts',
      Act2_Mid:    'paranoia palette — green-grey, no safe spaces',
      Climax:      'maximum contrast, black and blinding white',
      Resolution:  'flat exhausted light, resolution feels hollow',
    },
  },
  cyberpunk: {
    lighting:   'neon rim-lighting, holographic glow, rain-refracted light pools',
    shadows:    'deep urban shadows cut by neon colour bleed',
    colorTemp:  'magenta and cyan neon against near-black, acid green accents',
    lineWeight: 'clean technical lines, circuitry-like precision, angular forms',
    shading:    'flat colour blocks with sharp neon-glow gradients',
    texture:    'rain, chrome, carbon fibre, holographic surfaces, static noise',
    dof:        'sharp neon elements, middle distance blurred by rain',
    phaseModifiers: {
      Act1:        'wide establishing shots, overwhelming scale of the city',
      Act2_Rising: 'tighter framing, more neon, rain intensifies',
      Act2_Mid:    'system-failure palette, flicker and static',
      Climax:      'data-overload visuals, maximum neon saturation',
      Resolution:  'rain stops, city lights reflect on wet asphalt, quieter neon',
    },
  },
  post_apocalyptic: {
    lighting:   'harsh dusty sunlight, orange-grey smog diffusion',
    shadows:    'long shadows from ruined structures, heat shimmer distortion',
    colorTemp:  'desaturated ochre and rust, bleached whites, ash grey',
    lineWeight: 'rough weathered lines, sand-blasted edges',
    shading:    'heavy hatching suggesting heat and dust',
    texture:    'cracked earth, rust, decayed concrete, torn fabric, ash',
    dof:        'everything sharp and unforgiving, no beauty in soft focus',
    phaseModifiers: {
      Act1:        'vast empty landscapes, scale of loss',
      Act2_Rising: 'signs of other survivors, danger on the horizon',
      Act2_Mid:    'conflict and scarcity, worn and desperate',
      Climax:      'violence in the dust, brutal and unglamorous',
      Resolution:  'pale hope in a broken world, golden dust in fading light',
    },
  },
  fantasy: {
    lighting:   'magical ambient light, enchanted glow, heroic golden light',
    shadows:    'soft painterly shadows, ambient occlusion, no pure black',
    colorTemp:  'warm golden tones, jewel-like saturation, lush greens',
    lineWeight: 'confident clean lines, heroic proportions, flowing curves',
    shading:    'smooth cel-shading, watercolour washes in backgrounds',
    texture:    'stone, bark, fabric, magical light particles',
    dof:        'painterly background blur, heroic subjects in sharp focus',
    phaseModifiers: {
      Act1:        'wide wonder-filled establishing shots, world feels magical',
      Act2_Rising: 'danger enters, colours become slightly more intense',
      Act2_Mid:    'stakes are high, warmth giving way to tension',
      Climax:      'explosive magical energy, maximum visual drama',
      Resolution:  'warm golden hour, earned peace',
    },
  },
  romantasy: {
    lighting:   'soft golden hour light, candle glow, luminous soft focus',
    shadows:    'gentle soft shadows, romantic blurred edges, warm core',
    colorTemp:  'warm rose-gold tones, lavender, cream, deep crimson accents',
    lineWeight: 'fluid romantic lines, expressive gestural strokes',
    shading:    'smooth soft gradients, impressionistic background washes',
    texture:    'silk, stone, petal-soft surfaces, magical sparkle',
    dof:        'heavy background blur in intimate scenes, sharp on faces',
    phaseModifiers: {
      Act1:        'yearning and distance, softly lit separation',
      Act2_Rising: 'growing closeness, warmer palette, softer lighting',
      Act2_Mid:    'tension between heart and duty, sharper contrast',
      Climax:      'emotional peak, maximum colour saturation, faces fill the page',
      Resolution:  'quiet warm light, togetherness and peace',
    },
  },
  manga: {
    lighting:   'flat cel lighting with sharp screen-tone shading',
    shadows:    'clean geometric screen-tone patterns, speed lines in action',
    colorTemp:  'black and white with spot colour, or full anime saturation',
    lineWeight: 'clean confident manga lines, expressive weight variation',
    shading:    'screen-tone dots and lines, clean hatching',
    texture:    'minimal backgrounds in key moments, detailed in establishing shots',
    dof:        'selective focus for emotion, backgrounds simplified in key moments',
    phaseModifiers: {
      Act1:        'clean and bright, world-building panels',
      Act2_Rising: 'speed lines increase, panels tilt slightly',
      Act2_Mid:    'larger panel gutters in tense moments',
      Climax:      'panel borders shatter, speed lines everywhere',
      Resolution:  'quiet clean panels, breathing space restored',
    },
  },
  historical: {
    lighting:   'candlelight and torchlight, flickering warm amber glow, dramatic chiaroscuro',
    shadows:    'deep inkwell shadows, candlelit penumbra, pooling darkness in stone corners',
    colorTemp:  'aged parchment yellows, deep crimson, iron grey, oxidised gold, sepia washes',
    lineWeight: 'bold ink lines with calligraphic variation, woodcut-influenced strokes',
    shading:    'dense hatching and crosshatch in shadow areas, wood-engraving aesthetic',
    texture:    'rough stone, heavy wool, aged leather, worn wood, tallow candle smoke',
    dof:        'sharp foreground figures against atmospheric stone-blur backgrounds',
    phaseModifiers: {
      Act1:        'wide establishing shots of architecture, period world-building details',
      Act2_Rising: 'tighter frames, torchlight flicker, sense of impending danger',
      Act2_Mid:    'claustrophobic stone corridors, shadows overwhelming light',
      Climax:      'dramatic torch-lit confrontation, crimson and black, maximum contrast',
      Resolution:  'dawn light through narrow windows, exhausted survivors, golden relief',
    },
  },
  thriller_historico: {
    lighting:   'candlelight conspiracy, single torch casting hard secrets-and-shadows',
    shadows:    'venetian-blind-style dungeon-bar shadows, conspiratorial darkness',
    colorTemp:  'cold iron-grey with warm amber lantern accents, blood-red focal points',
    lineWeight: 'precise controlled lines with calligraphic flourishes on key elements',
    shading:    'sharp shadow transitions, flat shadow areas, woodcut-like contrast',
    texture:    'aged stone, rough linen, iron chains, candlewax, parchment crackling',
    dof:        'deep focus, every threatening detail visible, no safety in soft edges',
    phaseModifiers: {
      Act1:        'cold stone corridors, secrets visible in architectural detail',
      Act2_Rising: 'torchlight flickers, paranoia palette of greens and cold greys',
      Act2_Mid:    'shadows dominate, light is untrustworthy, faces hidden',
      Climax:      'maximum contrast — black stone and blinding torch-white',
      Resolution:  'grey dawn through arrow slits, nothing fully resolved',
    },
  },
  default: {
    lighting:   'dramatic directional lighting with clear shadow definition',
    shadows:    'strong value contrast, defined shadow shapes',
    colorTemp:  'balanced palette appropriate to genre and tone',
    lineWeight: 'clean professional comic lines with expressive variation',
    shading:    'cel-shading with smooth shadow transitions',
    texture:    'appropriate environmental textures',
    dof:        'sharp subjects against atmospheric backgrounds',
    phaseModifiers: {
      Act1:        'establishing tone, measured and deliberate',
      Act2_Rising: 'increasing visual energy',
      Act2_Mid:    'heightened tension in composition and colour',
      Climax:      'maximum visual impact',
      Resolution:  'resolved and reflective palette',
    },
  },
};

// ── Genre aliases — maps alternate/compound genre names to a preset key ────────

const GENRE_ALIASES: Record<string, string> = {
  thriller_historico:          'thriller_historico',
  thriller_historico_medieval: 'thriller_historico',
  historical_thriller:         'thriller_historico',
  historical_mystery:          'thriller_historico',
  medieval_thriller:           'thriller_historico',
  historical:                  'historical',
  medieval:                    'historical',
  period:                      'historical',
  suspense:                    'thriller',
  mystery:                     'thriller',
  crime:                       'thriller',
  noir:                        'thriller',
  sci_fi:                      'cyberpunk',
  science_fiction:             'cyberpunk',
  space_opera:                 'cyberpunk',
  romance:                     'romantasy',
  adventure:                   'fantasy',
  epic_fantasy:                'dark_fantasy',
  grimdark:                    'dark_fantasy',
  supernatural:                'horror',
  gothic:                      'horror',
  cosmic_horror:               'horror_cosmic',
};

// ── Art style additions ────────────────────────────────────────────────────────

const ART_STYLE_ADDITIONS: Record<string, string> = {
  ink_line:    'black ink line art, bold outlines, clean comic style, professional inking',
  watercolor:  'watercolor painting, soft washes, fluid brushwork, pigment blooms',
  pop_art:     'pop art aesthetic, Ben-Day dots, bold primary colors, Andy Warhol influence',
  manga:       'manga style, screen tones, expressive eyes, clean inking, anime influence',
  cyberpunk:   'cyberpunk neon aesthetic, digital glitch elements, chrome surfaces',
  realism:     'detailed painterly realism, natural lighting, anatomical accuracy',
  noir:        'noir graphic novel, high contrast black and white, deep shadows',
  retro_comic: 'retro golden age comics, halftone dots, vintage printing artifacts',
};

// ── Builder ───────────────────────────────────────────────────────────────────

/** Resolves a raw genre string to the matching preset key (handles aliases). */
export function resolveGenrePreset(genre: string): string {
  const key = genre.toLowerCase();
  return GENRE_ALIASES[key] ?? key;
}

export function buildStyleBible(
  genre: string,
  artStyle: string,
  tone: string,
  customPalette: string[] = [],
  guidance?: string,
): StyleBible {
  const resolvedKey = resolveGenrePreset(genre);
  const preset = STYLE_PRESETS[resolvedKey] ?? STYLE_PRESETS.default;
  const artAddition = ART_STYLE_ADDITIONS[artStyle] ?? artStyle;

  const paletteNote = customPalette.length > 0
    ? `Consistent color palette: ${customPalette.join(', ')}.`
    : '';

  const guidanceNote = guidance?.trim()
    ? `Author's creative direction: ${guidance.trim()}.`
    : '';

  const masterPrefix = [
    `STYLE BIBLE — maintain these visual rules throughout:`,
    `Lighting: ${preset.lighting}.`,
    `Shadows: ${preset.shadows}.`,
    `Color temperature: ${preset.colorTemp}.`,
    `Line weight: ${preset.lineWeight}.`,
    `Shading: ${preset.shading}.`,
    `Texture: ${preset.texture}.`,
    `Depth of field: ${preset.dof}.`,
    `Art style: ${artAddition}.`,
    `Overall tone: ${tone}.`,
    paletteNote,
    guidanceNote,
  ].filter(Boolean).join(' ');

  return {
    lightingDirection:  preset.lighting,
    shadowStyle:        preset.shadows,
    colorTemperature:   preset.colorTemp,
    lineWeight:         preset.lineWeight,
    shadingTechnique:   preset.shading,
    textureStyle:       preset.texture,
    depthOfField:       preset.dof,
    phaseModifiers:     preset.phaseModifiers,
    masterPrefix,
    label: `${resolvedKey}/${artStyle} — ${tone}`,
  };
}

/** Returns the phase-specific modifier string to append for a given phase. */
export function getPhaseModifier(bible: StyleBible, phase: string): string {
  return bible.phaseModifiers[phase] ?? '';
}
