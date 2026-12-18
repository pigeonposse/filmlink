/**
 * comic-layouts.ts — Comic Panel Layout Catalog
 * Ported from the Python ComicLayoutSystem + SpecializedLayoutSystem.
 *
 * Two catalogs of 40 layouts each:
 *   GENERAL_LAYOUTS   — tension/action/dialogue-driven (numbered 1-40)
 *   SPECIALIZED_LAYOUTS — category-driven (Paisaje, Viaje, Lucha, Misterio,
 *                         Crudeza, Crepitud, Jaw Drop) numbered 101-140
 *
 * All scores are on a 0-10 scale (matching the Python source).
 * NCA scores (0-1) must be multiplied by 10 before querying.
 */

export interface ComicPageLayout {
  layoutId: number;
  system: 'general' | 'specialized';
  category: string;
  name: string;
  description: string;
  recommendedTension: number;  // 0-10
  recommendedAction: number;   // 0-10
  dialogueDensity: number;     // 0-10
  maxPanels: number;
  structure: string;
  bestFor: string;
  eyeFlow: string;
  visualImpact: number;        // 0-10
}

// ── General Layout Catalog (1-40) ─────────────────────────────────────────────
// Mirrors ComicLayoutSystem._load_all_layouts()

export const GENERAL_LAYOUTS: ComicPageLayout[] = [
  // ── 1-10: High impact & action ──────────────────────────────────────────────
  { layoutId: 1,  system: 'general', category: 'action',   name: 'Epic Splash',          description: 'Single full-page panel for a powerful moment',                    recommendedTension: 9.0, recommendedAction: 8.0, dialogueDensity: 2.0, maxPanels: 1,  structure: '1 full-page panel',               bestFor: 'Climax, revelations, turning points', eyeFlow: 'Central focal',    visualImpact: 10.0 },
  { layoutId: 2,  system: 'general', category: 'action',   name: 'Dynamic Action Grid',  description: 'Irregular overlapping panels for frantic action',                  recommendedTension: 8.5, recommendedAction: 9.5, dialogueDensity: 3.0, maxPanels: 8,  structure: '6-8 diagonal panels',             bestFor: 'Fights, chases',               eyeFlow: 'Zigzag',            visualImpact: 9.3  },
  { layoutId: 3,  system: 'general', category: 'action',   name: 'Vertical Speed Lines', description: 'Tall narrow panels for vertical movement',                         recommendedTension: 7.5, recommendedAction: 8.5, dialogueDensity: 2.5, maxPanels: 5,  structure: '5-6 vertical panels',             bestFor: 'Falls, jumps, ascents',        eyeFlow: 'Vertical descending', visualImpact: 8.7 },
  { layoutId: 4,  system: 'general', category: 'action',   name: 'Dutch Angle Mayhem',   description: 'Multiple tilted angles for disorientation',                        recommendedTension: 8.2, recommendedAction: 8.0, dialogueDensity: 4.0, maxPanels: 7,  structure: '7 rotated panels',               bestFor: 'Madness, horror, confusion',   eyeFlow: 'Chaotic',           visualImpact: 9.0  },
  { layoutId: 5,  system: 'general', category: 'action',   name: 'Hero Centerpiece',     description: 'Large central panel surrounded by small ones',                     recommendedTension: 8.5, recommendedAction: 7.0, dialogueDensity: 4.5, maxPanels: 5,  structure: '1 large + 4 small',              bestFor: 'Heroic moments',               eyeFlow: 'Center outward',    visualImpact: 9.2  },
  { layoutId: 6,  system: 'general', category: 'action',   name: 'Explosion Layout',     description: 'Central explosive panel with fragmented surrounding panels',        recommendedTension: 8.8, recommendedAction: 9.0, dialogueDensity: 2.0, maxPanels: 6,  structure: '1 large central + 5 fragments',  bestFor: 'Explosions, impacts',          eyeFlow: 'Radial',            visualImpact: 9.5  },
  { layoutId: 7,  system: 'general', category: 'action',   name: 'Chase Sequence',       description: 'Diagonal descending panels for pursuit',                           recommendedTension: 7.8, recommendedAction: 9.2, dialogueDensity: 3.5, maxPanels: 6,  structure: '6 diagonal panels',              bestFor: 'Long chases',                  eyeFlow: 'Diagonal',          visualImpact: 8.8  },
  { layoutId: 8,  system: 'general', category: 'action',   name: 'Power Up Montage',     description: 'Progressive transformation sequence',                              recommendedTension: 7.5, recommendedAction: 8.0, dialogueDensity: 3.0, maxPanels: 8,  structure: '8 progressive panels',           bestFor: 'Transformations, power-ups',   eyeFlow: 'Ascending',         visualImpact: 8.5  },
  { layoutId: 9,  system: 'general', category: 'action',   name: 'Battle Royale',        description: 'Multiple simultaneous action foci on one page',                    recommendedTension: 8.7, recommendedAction: 9.5, dialogueDensity: 4.0, maxPanels: 9,  structure: '9-12 overlapping panels',        bestFor: 'Mass battles',                 eyeFlow: 'Multiple chaotic', visualImpact: 9.4  },
  { layoutId: 10, system: 'general', category: 'action',   name: 'Final Strike',         description: 'Massive final panel with buildup sequence above',                  recommendedTension: 9.0, recommendedAction: 8.5, dialogueDensity: 3.0, maxPanels: 4,  structure: '3 small + 1 large final',        bestFor: 'Killing blow, death moments',  eyeFlow: 'Down-right',        visualImpact: 9.6  },

  // ── 11-20: Dialogue & emotion ────────────────────────────────────────────────
  { layoutId: 11, system: 'general', category: 'dialogue', name: 'Close-Up Dialogue',    description: 'Focus on faces and expressions',                                   recommendedTension: 5.5, recommendedAction: 3.0, dialogueDensity: 8.5, maxPanels: 6,  structure: '6 close-up panels',              bestFor: 'Key conversations',            eyeFlow: 'Z-flow',            visualImpact: 7.0  },
  { layoutId: 12, system: 'general', category: 'dialogue', name: 'Emotional Peak',       description: 'Large close-up panel with emotional weight',                       recommendedTension: 7.8, recommendedAction: 4.0, dialogueDensity: 7.0, maxPanels: 4,  structure: '1 large + 3 small',              bestFor: 'Crying, rage, love',           eyeFlow: 'Top to bottom',     visualImpact: 8.9  },
  { layoutId: 13, system: 'general', category: 'dialogue', name: 'Silent Emotional',     description: 'Near-wordless page, pure visual storytelling',                     recommendedTension: 6.5, recommendedAction: 4.5, dialogueDensity: 1.5, maxPanels: 4,  structure: '4 large panels',                 bestFor: 'Introspective moments',        eyeFlow: 'Free',              visualImpact: 8.2  },
  { layoutId: 14, system: 'general', category: 'dialogue', name: 'Argument Grid',        description: 'Alternating panels between two characters',                        recommendedTension: 6.8, recommendedAction: 5.0, dialogueDensity: 9.0, maxPanels: 6,  structure: '2-column grid',                  bestFor: 'Intense arguments',            eyeFlow: 'Zigzag',            visualImpact: 7.8  },
  { layoutId: 15, system: 'general', category: 'dialogue', name: 'Flashback Layout',     description: 'Panels with irregular or tinted borders for memories',              recommendedTension: 6.0, recommendedAction: 4.0, dialogueDensity: 6.0, maxPanels: 5,  structure: '5 panels with special frames',   bestFor: 'Memories, flashbacks',         eyeFlow: 'Fragmented',        visualImpact: 8.0  },

  // ── 16-20: Tension building ──────────────────────────────────────────────────
  { layoutId: 16, system: 'general', category: 'tension',  name: 'Slow Burn',            description: 'Progressively smaller and darker panels',                         recommendedTension: 7.5, recommendedAction: 3.5, dialogueDensity: 5.0, maxPanels: 7,  structure: 'Decreasing panels',              bestFor: 'Psychological suspense',       eyeFlow: 'Descending',        visualImpact: 7.5  },
  { layoutId: 17, system: 'general', category: 'tension',  name: 'Countdown Grid',       description: 'Regular grid with temporal progression',                          recommendedTension: 8.0, recommendedAction: 6.0, dialogueDensity: 4.5, maxPanels: 9,  structure: '3x3 grid',                       bestFor: 'Countdowns, bombs',            eyeFlow: 'Z-flow',            visualImpact: 8.3  },
  { layoutId: 18, system: 'general', category: 'tension',  name: 'Claustrophobic',       description: 'Very small crowded panels',                                        recommendedTension: 7.2, recommendedAction: 4.0, dialogueDensity: 3.0, maxPanels: 12, structure: '12+ small panels',               bestFor: 'Anxiety, confinement',         eyeFlow: 'Chaotic',           visualImpact: 7.8  },
  { layoutId: 19, system: 'general', category: 'tension',  name: 'Stalking Layout',      description: 'Alternating panels of hunter and prey',                           recommendedTension: 7.8, recommendedAction: 5.5, dialogueDensity: 4.0, maxPanels: 6,  structure: 'Vertical alternating',           bestFor: 'Psychological chase',          eyeFlow: 'Alternating',       visualImpact: 8.1  },
  { layoutId: 20, system: 'general', category: 'tension',  name: 'Revelation Splash',    description: 'Near-full-page reveal with small preceding panel',                 recommendedTension: 8.5, recommendedAction: 4.5, dialogueDensity: 6.0, maxPanels: 2,  structure: '1 splash + 1 small',             bestFor: 'Plot twists',                  eyeFlow: 'Center',            visualImpact: 9.4  },

  // ── 21-30: Advanced / cinematic ──────────────────────────────────────────────
  { layoutId: 21, system: 'general', category: 'cinematic', name: 'Cinematic Wide Shot', description: 'Mix of wide establishing shots and close details',                  recommendedTension: 7.0, recommendedAction: 7.5, dialogueDensity: 5.0, maxPanels: 5,  structure: '2 wide + 3 close',               bestFor: 'Epic scenes',                  eyeFlow: 'Horizontal',        visualImpact: 9.0  },
  { layoutId: 22, system: 'general', category: 'cinematic', name: 'Symmetrical Power',   description: 'Perfectly symmetrical composition',                                recommendedTension: 7.5, recommendedAction: 5.0, dialogueDensity: 6.0, maxPanels: 4,  structure: 'Central symmetry',               bestFor: 'Ceremonial moments',           eyeFlow: 'Center',            visualImpact: 8.7  },
  { layoutId: 23, system: 'general', category: 'cinematic', name: 'Fractured Mind',      description: 'Broken or fragmented panels suggesting shattered reality',          recommendedTension: 8.5, recommendedAction: 6.0, dialogueDensity: 5.5, maxPanels: 8,  structure: 'Irregular fragments',            bestFor: 'Madness, dreams',              eyeFlow: 'Chaotic',           visualImpact: 9.3  },
  { layoutId: 24, system: 'general', category: 'cinematic', name: 'Time Jump Montage',   description: 'Panels showing passage of time',                                   recommendedTension: 6.0, recommendedAction: 5.0, dialogueDensity: 4.0, maxPanels: 12, structure: '12 small panels',                bestFor: 'Time montages',                eyeFlow: 'Free',              visualImpact: 7.5  },
  { layoutId: 25, system: 'general', category: 'cinematic', name: 'Double Page Spread',  description: 'Double-page layout for an epic moment',                            recommendedTension: 9.5, recommendedAction: 8.5, dialogueDensity: 3.0, maxPanels: 2,  structure: 'Full double page',               bestFor: 'Final climax',                 eyeFlow: 'Panoramic',         visualImpact: 10.0 },
  { layoutId: 26, system: 'general', category: 'cinematic', name: 'Rotating Panels',     description: 'Panels orbiting a central image',                                  recommendedTension: 7.8, recommendedAction: 6.5, dialogueDensity: 4.5, maxPanels: 6,  structure: 'Circular',                       bestFor: 'Chaotic moments',              eyeFlow: 'Radial',            visualImpact: 8.9  },
  { layoutId: 27, system: 'general', category: 'cinematic', name: 'Minimalist Impact',   description: 'Very few panels with heavy negative space',                        recommendedTension: 6.5, recommendedAction: 4.0, dialogueDensity: 3.5, maxPanels: 3,  structure: '3 large panels',                 bestFor: 'Emotional impact',             eyeFlow: 'Minimalist',        visualImpact: 8.4  },
  { layoutId: 28, system: 'general', category: 'cinematic', name: 'Overlapping Action',  description: 'Overlapping panels for dynamic kinetics',                          recommendedTension: 8.0, recommendedAction: 9.0, dialogueDensity: 3.0, maxPanels: 7,  structure: 'Overlapping layers',             bestFor: 'Fast action',                  eyeFlow: 'Overlapping',       visualImpact: 9.1  },
  { layoutId: 29, system: 'general', category: 'cinematic', name: 'Mirror Layout',       description: 'Symmetrical page with reflections',                                recommendedTension: 7.0, recommendedAction: 4.5, dialogueDensity: 7.0, maxPanels: 4,  structure: 'Mirror symmetry',                bestFor: 'Mental duels, duality',        eyeFlow: 'Symmetric',         visualImpact: 8.6  },
  { layoutId: 30, system: 'general', category: 'cinematic', name: 'Finale Cascade',      description: 'Panels cascading down toward a final revelation',                  recommendedTension: 8.8, recommendedAction: 7.5, dialogueDensity: 5.0, maxPanels: 6,  structure: 'Descending cascade',             bestFor: 'Epic resolutions',             eyeFlow: 'Cascade',           visualImpact: 9.2  },

  // ── 31-40: Bonus / special ───────────────────────────────────────────────────
  { layoutId: 31, system: 'general', category: 'cinematic', name: 'God View',            description: 'Full bird\'s-eye establishing shot',                              recommendedTension: 6.5, recommendedAction: 6.0, dialogueDensity: 4.0, maxPanels: 3,  structure: 'Overhead general view',          bestFor: 'Strategic battles',            eyeFlow: 'Overhead',          visualImpact: 8.8  },
  { layoutId: 32, system: 'general', category: 'tension',   name: 'Extreme Close-Up Seq',description: 'Only extreme close-up details',                                    recommendedTension: 7.2, recommendedAction: 5.0, dialogueDensity: 6.5, maxPanels: 8,  structure: '8 extreme close-ups',            bestFor: 'Psychological tension',        eyeFlow: 'Micro',             visualImpact: 7.9  },
  { layoutId: 33, system: 'general', category: 'dialogue',  name: 'Weather Emotion',     description: 'Page where weather reflects emotion (pathetic fallacy)',            recommendedTension: 7.0, recommendedAction: 4.5, dialogueDensity: 5.5, maxPanels: 5,  structure: 'Weather-integrated panels',      bestFor: 'Emotional atmosphere',         eyeFlow: 'Atmospheric',       visualImpact: 8.3  },
  { layoutId: 34, system: 'general', category: 'tension',   name: 'Zoom Progression',    description: 'From wide shot to extreme close-up',                               recommendedTension: 7.5, recommendedAction: 6.0, dialogueDensity: 5.0, maxPanels: 4,  structure: 'Progressive zoom',               bestFor: 'Revelations',                  eyeFlow: 'Zoom in',           visualImpact: 8.7  },
  { layoutId: 35, system: 'general', category: 'cinematic', name: 'Multi-POV Split',     description: 'Page split showing multiple simultaneous viewpoints',               recommendedTension: 7.8, recommendedAction: 5.5, dialogueDensity: 7.0, maxPanels: 6,  structure: 'Split-screen 4-6 sections',      bestFor: 'Complex multi-thread scenes',  eyeFlow: 'Split screen',      visualImpact: 8.5  },
  { layoutId: 36, system: 'general', category: 'dialogue',  name: 'Dream Sequence',      description: 'Soft ethereal borders and hazy transitions',                       recommendedTension: 6.0, recommendedAction: 4.0, dialogueDensity: 4.5, maxPanels: 5,  structure: 'Dreamy soft panels',             bestFor: 'Dreams and visions',           eyeFlow: 'Fluid',             visualImpact: 8.4  },
  { layoutId: 37, system: 'general', category: 'action',    name: 'War Grid',            description: 'Strict military grid layout',                                      recommendedTension: 8.0, recommendedAction: 8.5, dialogueDensity: 5.0, maxPanels: 9,  structure: '3x3 or 4x4 grid',               bestFor: 'War scenes',                   eyeFlow: 'Structured',        visualImpact: 8.9  },
  { layoutId: 38, system: 'general', category: 'dialogue',  name: 'Love & Hate',         description: 'Two contrasting columns showing opposing emotions',                 recommendedTension: 7.5, recommendedAction: 5.0, dialogueDensity: 8.0, maxPanels: 6,  structure: 'Two opposing columns',           bestFor: 'Conflicted relationships',     eyeFlow: 'Contrast',          visualImpact: 8.6  },
  { layoutId: 39, system: 'general', category: 'tension',   name: 'Rising Action Stair', description: 'Panels arranged in ascending staircase for rising tension',         recommendedTension: 7.8, recommendedAction: 7.0, dialogueDensity: 4.5, maxPanels: 5,  structure: 'Ascending staircase',            bestFor: 'Tension escalation',           eyeFlow: 'Ascending',         visualImpact: 8.8  },
  { layoutId: 40, system: 'general', category: 'action',    name: 'Absolute Climax',     description: 'Full-page splash with multiple overlay layers',                    recommendedTension: 9.8, recommendedAction: 9.0, dialogueDensity: 4.0, maxPanels: 1,  structure: 'Splash with overlays',           bestFor: 'Absolute climax',              eyeFlow: 'Total',             visualImpact: 10.0 },
];

// ── Specialized Layout Catalog (101-140) ──────────────────────────────────────
// Mirrors SpecializedLayoutSystem._load_specialized_layouts()

export const SPECIALIZED_LAYOUTS: ComicPageLayout[] = [
  // Paisaje
  { layoutId: 101, system: 'specialized', category: 'Paisaje',    name: 'Wide Epic Landscape',      description: 'Full-page majestic landscape splash',                      recommendedTension: 4.0, recommendedAction: 2.0, dialogueDensity: 0.0, maxPanels: 1,  structure: '1 landscape splash',             bestFor: 'World presentation',          eyeFlow: 'Panoramic',        visualImpact: 9.5  },
  { layoutId: 102, system: 'specialized', category: 'Paisaje',    name: 'Landscape with Foreground', description: 'Wide landscape + character in foreground',                 recommendedTension: 5.5, recommendedAction: 3.0, dialogueDensity: 0.0, maxPanels: 3,  structure: '1 large + 2 small',              bestFor: 'Scale and solitude',           eyeFlow: 'Depth layers',     visualImpact: 9.2  },
  { layoutId: 103, system: 'specialized', category: 'Paisaje',    name: 'Layered Background',        description: 'Multiple depth planes in a rich landscape',               recommendedTension: 4.5, recommendedAction: 2.5, dialogueDensity: 0.0, maxPanels: 4,  structure: '3-4 horizontal depth layers',    bestFor: 'Atmospheric immersion',        eyeFlow: 'Depth',            visualImpact: 8.8  },
  { layoutId: 104, system: 'specialized', category: 'Paisaje',    name: 'Golden Hour Vista',         description: 'Sunset/sunrise landscape with silhouettes',               recommendedTension: 6.0, recommendedAction: 3.0, dialogueDensity: 0.0, maxPanels: 2,  structure: '1 splash + details',             bestFor: 'Poetic moments',               eyeFlow: 'Horizontal',       visualImpact: 9.0  },
  { layoutId: 105, system: 'specialized', category: 'Paisaje',    name: 'Destroyed Landscape',       description: 'Devastated landscape showing brutality',                  recommendedTension: 7.5, recommendedAction: 4.0, dialogueDensity: 0.0, maxPanels: 4,  structure: 'Irregular shattered panels',     bestFor: 'Post-apocalypse',              eyeFlow: 'Fragmented',       visualImpact: 9.3  },

  // Viaje
  { layoutId: 106, system: 'specialized', category: 'Viaje',      name: 'Travel Montage',            description: 'Montage of journey through different landscapes',          recommendedTension: 4.0, recommendedAction: 5.0, dialogueDensity: 2.0, maxPanels: 12, structure: '8-12 small panels',              bestFor: 'Long journeys',                eyeFlow: 'Free montage',     visualImpact: 8.5  },
  { layoutId: 107, system: 'specialized', category: 'Viaje',      name: 'Journey Progression',       description: 'Visual progression of travel through day/night',          recommendedTension: 5.0, recommendedAction: 4.5, dialogueDensity: 2.0, maxPanels: 6,  structure: 'Horizontal sequence panels',     bestFor: 'Temporal transitions',         eyeFlow: 'Left to right',    visualImpact: 8.7  },
  { layoutId: 108, system: 'specialized', category: 'Transición', name: 'Portal Transition',         description: 'Page split between two worlds',                           recommendedTension: 7.0, recommendedAction: 5.5, dialogueDensity: 2.0, maxPanels: 2,  structure: 'Vertical split',                 bestFor: 'Reality shifts',               eyeFlow: 'Through portal',   visualImpact: 9.1  },
  { layoutId: 109, system: 'specialized', category: 'Transición', name: 'Fade Through Environment',  description: 'Soft transition through overlapping environments',          recommendedTension: 5.5, recommendedAction: 4.0, dialogueDensity: 1.5, maxPanels: 4,  structure: 'Overlapping transitional panels', bestFor: 'Emotional journey',            eyeFlow: 'Fluid overlap',    visualImpact: 8.4  },
  { layoutId: 110, system: 'specialized', category: 'Viaje',      name: 'Long Road Shot',            description: 'Single horizontal panoramic road panel',                  recommendedTension: 4.5, recommendedAction: 3.5, dialogueDensity: 1.0, maxPanels: 1,  structure: '1 panoramic horizontal panel',   bestFor: 'Journey feeling',              eyeFlow: 'Left to right',    visualImpact: 8.6  },

  // Lucha
  { layoutId: 111, system: 'specialized', category: 'Lucha',      name: 'Brutal Fight Grid',         description: 'Dynamic grid for intense hand-to-hand combat',            recommendedTension: 8.5, recommendedAction: 9.5, dialogueDensity: 1.0, maxPanels: 8,  structure: '8 aggressive panels',            bestFor: 'Intense fights',               eyeFlow: 'Zigzag aggressive', visualImpact: 9.4 },
  { layoutId: 112, system: 'specialized', category: 'Lucha',      name: 'Power Clash',               description: 'Two large characters facing off',                         recommendedTension: 8.8, recommendedAction: 9.0, dialogueDensity: 1.5, maxPanels: 3,  structure: '2-3 large clash panels',         bestFor: 'Epic confrontations',          eyeFlow: 'Collision',        visualImpact: 9.6  },
  { layoutId: 113, system: 'specialized', category: 'Lucha',      name: 'Melee Chaos',               description: 'Chaotic page with multiple combatants',                   recommendedTension: 8.0, recommendedAction: 9.8, dialogueDensity: 2.0, maxPanels: 12, structure: '10+ overlapping panels',         bestFor: 'Group battles',                eyeFlow: 'Chaos multi',       visualImpact: 9.5 },
  { layoutId: 114, system: 'specialized', category: 'Lucha',      name: 'One Hit Impact',            description: 'Decisive blow panel with buildup',                        recommendedTension: 8.7, recommendedAction: 8.5, dialogueDensity: 1.0, maxPanels: 4,  structure: '1 splash + buildup',             bestFor: 'Final blow',                   eyeFlow: 'Down to impact',   visualImpact: 9.7  },

  // Misterio
  { layoutId: 115, system: 'specialized', category: 'Misterio',   name: 'Shadow Mystery',            description: 'Dark panels with silhouettes and shadows',                recommendedTension: 7.5, recommendedAction: 3.5, dialogueDensity: 3.5, maxPanels: 5,  structure: 'High-contrast shadow panels',    bestFor: 'Investigation',                eyeFlow: 'Dark descent',     visualImpact: 8.9  },
  { layoutId: 116, system: 'specialized', category: 'Misterio',   name: 'Clue Reveal',               description: 'Sequential visual clue progression',                     recommendedTension: 7.0, recommendedAction: 4.0, dialogueDensity: 4.0, maxPanels: 6,  structure: 'Sequential evidence panels',     bestFor: 'Discovery',                    eyeFlow: 'Deductive',        visualImpact: 8.8  },
  { layoutId: 117, system: 'specialized', category: 'Misterio',   name: 'Hidden Detail',             description: 'Page with subtly hidden visual information',              recommendedTension: 6.5, recommendedAction: 3.0, dialogueDensity: 2.5, maxPanels: 5,  structure: 'Detail-rich observation panels', bestFor: 'Subtle mystery',               eyeFlow: 'Searching',        visualImpact: 8.5  },

  // Crudeza
  { layoutId: 118, system: 'specialized', category: 'Crudeza',    name: 'Gritty Decay',              description: 'Dirty, degraded textures suggesting decay',               recommendedTension: 7.8, recommendedAction: 5.0, dialogueDensity: 2.5, maxPanels: 5,  structure: 'Irregular distressed panels',    bestFor: 'Oppressive atmosphere',        eyeFlow: 'Oppressive',       visualImpact: 9.0  },
  { layoutId: 119, system: 'specialized', category: 'Crepitud',   name: 'Horror Close-Up',           description: 'Extreme close-ups of body horror',                        recommendedTension: 8.5, recommendedAction: 4.5, dialogueDensity: 1.5, maxPanels: 6,  structure: '4-6 extreme close-ups',          bestFor: 'Visceral horror',              eyeFlow: 'Micro horror',     visualImpact: 9.3  },
  { layoutId: 120, system: 'specialized', category: 'Crudeza',    name: 'Blood & Rain',              description: 'Dark wet page with rain and violence',                    recommendedTension: 8.0, recommendedAction: 6.0, dialogueDensity: 2.0, maxPanels: 5,  structure: 'Rain-drenched panels',           bestFor: 'Raw brutal scenes',            eyeFlow: 'Downpour',         visualImpact: 9.1  },
  { layoutId: 121, system: 'specialized', category: 'Crepitud',   name: 'Abandoned Decay',           description: 'Ruinous landscape with abandonment and melancholy',       recommendedTension: 7.2, recommendedAction: 3.5, dialogueDensity: 1.5, maxPanels: 3,  structure: '1 splash + detail panels',       bestFor: 'Gothic atmosphere',            eyeFlow: 'Desolate',         visualImpact: 8.9  },

  // Jaw Drop
  { layoutId: 122, system: 'specialized', category: 'Jaw Drop',   name: 'Massive Reveal Splash',     description: 'Full-page reveal — the reader will gasp',                 recommendedTension: 9.0, recommendedAction: 6.0, dialogueDensity: 2.0, maxPanels: 1,  structure: '1 full-page splash',             bestFor: 'Major plot twists',            eyeFlow: 'Total impact',     visualImpact: 10.0 },
  { layoutId: 123, system: 'specialized', category: 'Jaw Drop',   name: 'Monster Emergence',         description: 'Creature or threat rising from the background',           recommendedTension: 9.2, recommendedAction: 7.5, dialogueDensity: 1.0, maxPanels: 2,  structure: 'Ascending emergence panel',      bestFor: 'Creature appearances',         eyeFlow: 'Bottom to top',    visualImpact: 9.8  },
  { layoutId: 124, system: 'specialized', category: 'Jaw Drop',   name: 'Betrayal Close-Up',         description: 'Giant close-up of betrayal face',                         recommendedTension: 8.5, recommendedAction: 4.0, dialogueDensity: 5.0, maxPanels: 2,  structure: '1 extreme close-up + reaction',  bestFor: 'Betrayals',                    eyeFlow: 'Face impact',      visualImpact: 9.4  },
  { layoutId: 125, system: 'specialized', category: 'Jaw Drop',   name: 'World Destruction',         description: 'Landscape being destroyed',                               recommendedTension: 9.5, recommendedAction: 8.0, dialogueDensity: 1.0, maxPanels: 1,  structure: '1 panoramic splash',             bestFor: 'End of world',                 eyeFlow: 'Panoramic chaos',  visualImpact: 10.0 },
  { layoutId: 126, system: 'specialized', category: 'Jaw Drop',   name: 'Transformation Horror',     description: 'Body transformation across multiple sequential phases',    recommendedTension: 8.8, recommendedAction: 6.5, dialogueDensity: 1.5, maxPanels: 5,  structure: '4-5 transformation phases',      bestFor: 'Metamorphosis',                eyeFlow: 'Phase sequence',   visualImpact: 9.6  },
  { layoutId: 127, system: 'specialized', category: 'Jaw Drop',   name: 'Celestial Event',           description: 'Cosmic or celestial event in the sky',                    recommendedTension: 8.0, recommendedAction: 5.0, dialogueDensity: 1.5, maxPanels: 1,  structure: '1 vertical splash',              bestFor: 'Epic cosmic moments',          eyeFlow: 'Skyward',          visualImpact: 9.7  },
  { layoutId: 128, system: 'specialized', category: 'Jaw Drop',   name: 'Sacrifice Moment',          description: 'Heroic sacrifice in large central panel',                 recommendedTension: 9.0, recommendedAction: 7.0, dialogueDensity: 3.0, maxPanels: 2,  structure: 'Central large sacrifice panel',  bestFor: 'Heroic sacrifices',            eyeFlow: 'Upward sacrifice', visualImpact: 9.5  },
  { layoutId: 129, system: 'specialized', category: 'Jaw Drop',   name: 'Twist Reveal',              description: 'Final reveal with dramatic zoom',                         recommendedTension: 8.7, recommendedAction: 5.5, dialogueDensity: 4.0, maxPanels: 3,  structure: 'Progressive zoom panels',        bestFor: 'Plot twists',                  eyeFlow: 'Zoom in shock',    visualImpact: 9.6  },
  { layoutId: 130, system: 'specialized', category: 'Jaw Drop',   name: 'Apocalyptic Vista',         description: 'Massive post-apocalyptic vista',                          recommendedTension: 8.5, recommendedAction: 4.5, dialogueDensity: 1.0, maxPanels: 1,  structure: '1 splash',                       bestFor: 'Epic scale',                   eyeFlow: 'Horizon',          visualImpact: 9.8  },
  { layoutId: 131, system: 'specialized', category: 'Jaw Drop',   name: 'God-like Presence',         description: 'Imposing godlike figure dominating the page',             recommendedTension: 8.8, recommendedAction: 6.0, dialogueDensity: 2.0, maxPanels: 1,  structure: '1 imposing splash',              bestFor: 'Gods, deities, entities',      eyeFlow: 'Imposing vertical', visualImpact: 9.7 },
  { layoutId: 132, system: 'specialized', category: 'Misterio',   name: 'Silent Observation',        description: 'Character watching from the shadows unseen',              recommendedTension: 7.0, recommendedAction: 3.0, dialogueDensity: 1.0, maxPanels: 4,  structure: 'Shadow-observer panels',         bestFor: 'Stalking, surveillance',       eyeFlow: 'Watching',         visualImpact: 8.6  },
  { layoutId: 133, system: 'specialized', category: 'Crudeza',    name: 'Torture Scene',             description: 'Raw scene of suffering',                                  recommendedTension: 8.5, recommendedAction: 5.0, dialogueDensity: 4.0, maxPanels: 5,  structure: 'Close-up brutal panels',         bestFor: 'Brutality scenes',             eyeFlow: 'Closing in',       visualImpact: 9.2  },
  { layoutId: 134, system: 'specialized', category: 'Paisaje',    name: 'Ethereal Landscape',        description: 'Magical ethereal landscape with soft glow',               recommendedTension: 5.5, recommendedAction: 2.5, dialogueDensity: 1.5, maxPanels: 1,  structure: '1 soft splash',                  bestFor: 'Magical realism',              eyeFlow: 'Floating',         visualImpact: 9.0  },
  { layoutId: 135, system: 'specialized', category: 'Viaje',      name: 'Dimensional Shift',         description: 'Transition between dimensions or planes of existence',    recommendedTension: 7.5, recommendedAction: 6.0, dialogueDensity: 2.0, maxPanels: 4,  structure: 'Split dimensional page',         bestFor: 'Interdimensional travel',      eyeFlow: 'Through rift',     visualImpact: 9.3  },
  { layoutId: 136, system: 'specialized', category: 'Lucha',      name: 'Final Duel',                description: 'Final duel with maximum dramatic stakes',                 recommendedTension: 9.0, recommendedAction: 9.0, dialogueDensity: 2.5, maxPanels: 5,  structure: 'Dynamic duel panels',            bestFor: 'Final confrontations',         eyeFlow: 'Clash center',     visualImpact: 9.8  },
  { layoutId: 137, system: 'specialized', category: 'Crepitud',   name: 'Decaying World',            description: 'World in decomposition and decay',                        recommendedTension: 7.8, recommendedAction: 4.0, dialogueDensity: 1.5, maxPanels: 5,  structure: 'Broken distorted panels',        bestFor: 'Hostile decaying environments', eyeFlow: 'Crumbling',       visualImpact: 9.1  },
  { layoutId: 138, system: 'specialized', category: 'Jaw Drop',   name: 'Resurrection',              description: 'Resurrection or dramatic return moment',                  recommendedTension: 8.5, recommendedAction: 5.5, dialogueDensity: 2.5, maxPanels: 3,  structure: 'Ascending resurrection panel',   bestFor: 'Returns, resurrections',       eyeFlow: 'Rising upward',    visualImpact: 9.6  },
  { layoutId: 139, system: 'specialized', category: 'Misterio',   name: 'Hidden Truth',              description: 'Revelation of a hidden truth',                            recommendedTension: 8.0, recommendedAction: 4.5, dialogueDensity: 5.0, maxPanels: 3,  structure: 'Central revelation panel',       bestFor: 'Hidden truths',                eyeFlow: 'Unveiling',        visualImpact: 9.4  },
  { layoutId: 140, system: 'specialized', category: 'Jaw Drop',   name: 'Ultimate Cliffhanger',      description: 'Chapter-ending cliffhanger splash',                       recommendedTension: 9.5, recommendedAction: 6.5, dialogueDensity: 2.0, maxPanels: 1,  structure: '1 final splash',                 bestFor: 'Chapter endings',              eyeFlow: 'Final freeze',     visualImpact: 10.0 },
];

// All layouts combined
export const ALL_LAYOUTS = [...GENERAL_LAYOUTS, ...SPECIALIZED_LAYOUTS];

// ── Genre → preferred specialized categories ──────────────────────────────────

export const GENRE_CATEGORY_HINTS: Record<string, string[]> = {
  horror:              ['Crepitud', 'Misterio', 'Crudeza'],
  horror_cosmic:       ['Jaw Drop', 'Crepitud', 'Misterio'],
  thriller:            ['Misterio', 'Lucha', 'tension'],
  mystery:             ['Misterio', 'tension'],
  dark_fantasy:        ['Jaw Drop', 'Paisaje', 'Lucha'],
  gothic:              ['Crepitud', 'Paisaje', 'Misterio'],
  cyberpunk:           ['Lucha', 'action', 'cinematic'],
  post_apocalyptic:    ['Crudeza', 'Paisaje', 'Jaw Drop'],
  dystopian:           ['Crudeza', 'Paisaje', 'Misterio'],
  urban_fantasy:       ['Paisaje', 'Jaw Drop', 'cinematic'],
  magical_realism:     ['Paisaje', 'Jaw Drop', 'dialogue'],
  fantasy:             ['Paisaje', 'Jaw Drop', 'Lucha'],
  romantasy:           ['Paisaje', 'dialogue', 'Jaw Drop'],
  drama:               ['dialogue', 'tension', 'Misterio'],
  literary_fiction:    ['dialogue', 'cinematic'],
  historical_fiction:  ['Paisaje', 'Viaje', 'dialogue'],
  western:             ['Paisaje', 'Lucha', 'cinematic'],
  black_comedy:        ['dialogue', 'cinematic'],
  shonen:              ['Lucha', 'action', 'Jaw Drop'],
  noir:                ['Misterio', 'Crepitud', 'cinematic'],
  scifi:               ['Paisaje', 'cinematic', 'Jaw Drop'],
  romance:             ['dialogue', 'Paisaje', 'cinematic'],
};

// ── Scoring functions ─────────────────────────────────────────────────────────

/** Match score for a layout against target tension/action/dialogue (all 0-10). */
function matchScore(
  layout: ComicPageLayout,
  tension: number,
  action: number,
  dialogue: number
): number {
  return (
    (1 - Math.abs(layout.recommendedTension - tension) / 10) * 0.40 +
    (1 - Math.abs(layout.recommendedAction  - action)  / 10) * 0.35 +
    (1 - Math.abs(layout.dialogueDensity    - dialogue) / 10) * 0.25
  );
}

/**
 * Returns the best layout from the general catalog.
 * tension / action / dialogue are on a 0-10 scale.
 */
export function getBestGeneralLayout(
  tension: number,
  action: number,
  dialogue = 5.0
): ComicPageLayout {
  return GENERAL_LAYOUTS.reduce((best, layout) => {
    return matchScore(layout, tension, action, dialogue) >
           matchScore(best,   tension, action, dialogue)
      ? layout : best;
  });
}

/**
 * Returns up to `limit` specialized layouts filtered by optional category.
 * tension / action are on a 0-10 scale.
 */
export function getSpecializedLayouts(
  tension: number,
  action: number,
  category?: string,
  limit = 3
): ComicPageLayout[] {
  const pool = category
    ? SPECIALIZED_LAYOUTS.filter(l => l.category.toLowerCase() === category.toLowerCase())
    : SPECIALIZED_LAYOUTS;

  return [...pool]
    .sort((a, b) =>
      ((10 - Math.abs(b.recommendedTension - tension)) * 0.5 + (10 - Math.abs(b.recommendedAction - action)) * 0.5) -
      ((10 - Math.abs(a.recommendedTension - tension)) * 0.5 + (10 - Math.abs(a.recommendedAction - action)) * 0.5)
    )
    .slice(0, limit);
}

/**
 * Main entry point: returns the single best layout for a page
 * given its NCA scores (0-1 scale) and the project genre.
 *
 * Strategy:
 *  - At high tension/impact → prefer specialized Jaw Drop or Lucha
 *  - Low tension → prefer Paisaje / Viaje / general cinematic
 *  - Otherwise → pick from the genre hint list
 */
export function selectPageLayout(
  tension01: number,   // NCA dramaticTension 0-1
  action01: number,    // NCA narrativeVelocity 0-1
  dialogue01: number,  // NCA dialogueDensity 0-1
  impact01: number,    // NCA sceneImpact 0-1
  genre: string,
  phaseIndex: number   // 0=setup 1=rising 2=mid 3=climax 4=resolution
): ComicPageLayout {
  // Scale to 0-10
  const t = tension01 * 10;
  const a = action01  * 10;
  const d = dialogue01 * 10;
  const imp = impact01 * 10;

  const genreHints = GENRE_CATEGORY_HINTS[genre.toLowerCase()] ?? [];

  // Very high impact / climax → always specialized
  if (imp >= 8.5 || (t >= 8.5 && phaseIndex >= 3)) {
    const jawDropLayouts = getSpecializedLayouts(t, a, 'Jaw Drop', 3);
    if (jawDropLayouts.length > 0) return jawDropLayouts[0];
  }

  // Very high action → fight layouts
  if (a >= 8.5) {
    const fightLayouts = getSpecializedLayouts(t, a, 'Lucha', 3);
    if (fightLayouts.length > 0) return fightLayouts[0];
  }

  // Low tension / setup phase → prefer landscape or travel
  if (t <= 3.5 || phaseIndex === 0) {
    const categories = ['Paisaje', 'Viaje'];
    for (const cat of categories) {
      if (genreHints.some(h => h === cat) || t <= 3.5) {
        const layouts = getSpecializedLayouts(t, a, cat, 2);
        if (layouts.length > 0) return layouts[0];
      }
    }
  }

  // Genre-hinted specialized category
  for (const hint of genreHints) {
    const isSpecializedCat = SPECIALIZED_LAYOUTS.some(l => l.category === hint);
    if (isSpecializedCat) {
      const candidates = getSpecializedLayouts(t, a, hint, 3);
      if (candidates.length > 0) return candidates[0];
    }
  }

  // Fallback: best from general catalog
  return getBestGeneralLayout(t, a, d);
}

// ── Hybrid Layout System (#8) ─────────────────────────────────────────────────
// Smarter selector that considers act context and recent layout history
// to prevent repetition and enforce arc-based compositional variety.

export interface HybridLayoutContext {
  /** Last 3 layout names used (most recent last). */
  recentLayoutNames: string[];
  phaseIndex: number;       // 0-4
  genre: string;
  characterCount: number;
  isDialogueHeavy: boolean; // dialogueDensity > 0.6
}

/**
 * Hybrid layout selector — combines GENERAL + SPECIALIZED intelligently
 * based on act position, recent history, character density, and genre.
 *
 * Rules:
 *  Act1  (0-20%)   → Paisaje/Viaje for world-building, general cinematic
 *  Act2R (20-45%)  → Lucha/Misterio as tension rises, some general action
 *  Act2M (45-70%)  → Mix: specialized tension + general cinematic
 *  Climax(70-90%)  → Jaw Drop priority, alternating with general action
 *  Res   (90-100%) → Paisaje/Viaje again, general minimalist
 */
export function selectHybridLayout(
  tension01:   number,
  action01:    number,
  dialogue01:  number,
  impact01:    number,
  ctx: HybridLayoutContext
): ComicPageLayout {
  const { recentLayoutNames, phaseIndex, genre, characterCount, isDialogueHeavy } = ctx;

  const t   = tension01 * 10;
  const a   = action01  * 10;
  const d   = dialogue01 * 10;
  const imp = impact01  * 10;

  const genreHints = GENRE_CATEGORY_HINTS[genre.toLowerCase()] ?? [];

  // Detect if last N layouts were all specialized (inject a general for variety)
  const lastThreeAllSpecialized = recentLayoutNames.slice(-3).length >= 3 &&
    recentLayoutNames.slice(-3).every(name =>
      SPECIALIZED_LAYOUTS.some(l => l.name === name)
    );

  const lastThreeAllGeneral = recentLayoutNames.slice(-3).length >= 3 &&
    recentLayoutNames.slice(-3).every(name =>
      GENERAL_LAYOUTS.some(l => l.name === name)
    );

  // Avoid the exact same layout appearing consecutively
  const lastLayoutName = recentLayoutNames[recentLayoutNames.length - 1];

  function notSameName(l: ComicPageLayout): boolean {
    return l.name !== lastLayoutName;
  }

  // ── Act 1 (setup) — world-building and introduction ──────────────────────
  if (phaseIndex === 0) {
    if (!lastThreeAllSpecialized) {
      const pool = [...getSpecializedLayouts(t, a, 'Paisaje', 3),
                    ...getSpecializedLayouts(t, a, 'Viaje', 2)];
      const pick = pool.find(notSameName);
      if (pick) return pick;
    }
    return getBestGeneralLayout(t, a, d);
  }

  // ── Act 2 Rising — tension building ──────────────────────────────────────
  if (phaseIndex === 1) {
    if (isDialogueHeavy) {
      const misterio = getSpecializedLayouts(t, a, 'Misterio', 3).find(notSameName);
      if (misterio) return misterio;
    }
    if (a >= 6.0) {
      const lucha = getSpecializedLayouts(t, a, 'Lucha', 3).find(notSameName);
      if (lucha && !lastThreeAllSpecialized) return lucha;
    }
    // Alternate with general layouts
    if (lastThreeAllSpecialized) return getBestGeneralLayout(t, a, d);
    const genreHintLayouts = genreHints
      .flatMap(h => SPECIALIZED_LAYOUTS.filter(l => l.category === h))
      .filter(notSameName);
    if (genreHintLayouts.length > 0) return genreHintLayouts[0];
    return getBestGeneralLayout(t, a, d);
  }

  // ── Act 2 Mid — crisis / dark night ───────────────────────────────────────
  if (phaseIndex === 2) {
    // Inject a general layout for variety if we've had too many specialized
    if (lastThreeAllSpecialized) return getBestGeneralLayout(t, a, d);

    // High impact → Jaw Drop
    if (imp >= 7.5) {
      const jawDrop = getSpecializedLayouts(t, a, 'Jaw Drop', 3).find(notSameName);
      if (jawDrop) return jawDrop;
    }
    // Genre-specific category
    for (const hint of genreHints) {
      const candidates = SPECIALIZED_LAYOUTS.filter(l => l.category === hint).filter(notSameName);
      if (candidates.length > 0) return candidates[0];
    }
    return getBestGeneralLayout(t, a, d);
  }

  // ── Climax ────────────────────────────────────────────────────────────────
  if (phaseIndex === 3) {
    // Alternate: Jaw Drop → general action → Jaw Drop → general action
    const lastWasJawDrop = SPECIALIZED_LAYOUTS.find(l => l.name === lastLayoutName)?.category === 'Jaw Drop';

    if (!lastWasJawDrop) {
      const jawDrop = getSpecializedLayouts(t, a, 'Jaw Drop', 5).find(notSameName);
      if (jawDrop) return jawDrop;
    }
    // General action as separator
    const generalAction = GENERAL_LAYOUTS
      .filter(l => l.category === 'action' && l.name !== lastLayoutName)
      .sort((a2, b2) => b2.visualImpact - a2.visualImpact);
    if (generalAction.length > 0) return generalAction[0];
    return getBestGeneralLayout(t, a, d);
  }

  // ── Resolution ────────────────────────────────────────────────────────────
  if (phaseIndex === 4) {
    // Many characters in resolution = group shot
    if (characterCount >= 4 && !lastThreeAllGeneral) {
      return getBestGeneralLayout(Math.min(t, 4), a, d);
    }
    if (!lastThreeAllSpecialized) {
      const paisaje = getSpecializedLayouts(t, a, 'Paisaje', 3).find(notSameName);
      if (paisaje) return paisaje;
    }
    return getBestGeneralLayout(t, a, d);
  }

  // Final fallback
  return selectPageLayout(tension01, action01, dialogue01, impact01, genre, phaseIndex);
}
