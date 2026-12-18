/**
 * world-gating.ts — Zero-Gating by technology/era (coherence guard).
 *
 * The era variable (E) acts as a hard filter over materials / energy / lighting,
 * so the invented 80% of the world never introduces anachronisms (no holograms in
 * a medieval world, no magic in hard sci-fi…).
 *
 * IMPORTANT — reference-aware: the gate is a guardrail, NOT a straitjacket. If the
 * user's references deliberately establish an aesthetic (e.g. OLIMPO's analog
 * dials aboard spaceships = retro-futurism), those materials are UNLOCKED so the
 * gate doesn't reject an intentional hybrid.
 */

export type EraTier =
  | 'prehistoric' | 'ancient' | 'medieval' | 'renaissance'
  | 'industrial' | 'modern' | 'near_future' | 'far_future';

interface EraRule {
  allowed_materials: string;
  allowed_energy:    string;
  allowed_lighting:  string;
  /** Things that would be anachronistic for this tier (forbidden unless referenced). */
  forbidden:         string[];
}

const ERA_RULES: Record<EraTier, EraRule> = {
  prehistoric: {
    allowed_materials: 'stone, bone, wood, hide, fibre, raw mineral',
    allowed_energy:    'fire, muscle',
    allowed_lighting:  'sun, moon, firelight, embers',
    forbidden:         ['metal machinery', 'electricity', 'plastic', 'gunpowder', 'screens', 'neon', 'holograms', 'circuitry'],
  },
  ancient: {
    allowed_materials: 'stone, bronze, early iron, ceramic, wood, textile, leather',
    allowed_energy:    'fire, muscle, wind, water',
    allowed_lighting:  'sun, oil lamps, torches, braziers',
    forbidden:         ['electricity', 'plastic', 'firearms', 'screens', 'neon', 'holograms', 'engines'],
  },
  medieval: {
    allowed_materials: 'wrought iron, steel, stone, wood, leather, wool, glass (rare)',
    allowed_energy:    'fire, muscle, wind, water mills',
    allowed_lighting:  'sun, candles, torches, lanterns, hearths',
    forbidden:         ['electricity', 'plastic', 'combustion engines', 'screens', 'neon', 'holograms', 'circuitry', 'firearms (early only if late-medieval)'],
  },
  renaissance: {
    allowed_materials: 'forged steel, brass, stone, fine wood, glass, fabric',
    allowed_energy:    'fire, muscle, water, early mechanisms, black powder',
    allowed_lighting:  'sun, candelabra, oil lamps, lanterns',
    forbidden:         ['electricity', 'plastic', 'engines', 'screens', 'neon', 'holograms', 'circuitry'],
  },
  industrial: {
    allowed_materials: 'cast iron, steel, brass, glass, brick, early rubber, wood',
    allowed_energy:    'steam, coal, early electricity, gas',
    allowed_lighting:  'gas lamps, early bulbs, sun, oil',
    forbidden:         ['plastic', 'digital screens', 'neon', 'holograms', 'microchips', 'energy weapons'],
  },
  modern: {
    allowed_materials: 'steel, aluminium, glass, concrete, plastic, rubber, composites',
    allowed_energy:    'electricity, combustion, batteries',
    allowed_lighting:  'electric (incandescent, fluorescent, LED), neon, sunlight',
    forbidden:         ['holograms', 'energy weapons', 'antigravity', 'faster-than-light tech', 'magic'],
  },
  near_future: {
    allowed_materials: 'advanced alloys, carbon fibre, smart polymers, ceramics, glass, plastic, steel',
    allowed_energy:    'high-capacity batteries, fusion (early), solar, electric',
    allowed_lighting:  'LED, neon, holographic UI, electric, sunlight',
    forbidden:         ['true magic', 'medieval-only construction as the norm'],
  },
  far_future: {
    allowed_materials: 'exotic alloys, nanomaterials, energy fields, carbon/graphene, ceramics, metal',
    allowed_energy:    'fusion, antimatter, exotic energy, solar, batteries',
    allowed_lighting:  'holographic, volumetric, plasma, LED, stellar light',
    forbidden:         ['true magic (unless science-clarke)'],
  },
};

const TIER_ORDER: EraTier[] = ['prehistoric','ancient','medieval','renaissance','industrial','modern','near_future','far_future'];

/** Heuristic: map free text (genre/summary/settings) to an era tier. */
export function inferEraTier(text: string): EraTier {
  const s = (text || '').toLowerCase();
  if (/far future|lejano futuro|interestelar|galác|fusión|antimater|naves? espacial|estación espacial|astronaut|colonia espacial/.test(s)) return 'far_future';
  if (/cyberpunk|ciberpunk|near future|futuro cercano|drone|holograma|neón|implant|ciborg|androide|robot/.test(s)) return 'near_future';
  if (/sci-?fi|ciencia ficción|espacial|space/.test(s)) return 'far_future';
  if (/industrial|steampunk|victorian|victoriano|locomotora|vapor|siglo xix/.test(s)) return 'industrial';
  if (/renacim|renaissance|mosquete|siglo xvi|xvii/.test(s)) return 'renaissance';
  if (/medieval|castillo|espada|caballero|reino|feudal|fantasy|fantasía|dragón/.test(s)) return 'medieval';
  if (/antigua|ancient|imperio romano|grecia|egipto|bronce/.test(s)) return 'ancient';
  if (/prehist|caverna|tribu|edad de piedra/.test(s)) return 'prehistoric';
  return 'modern';
}

export interface Gate {
  tier: EraTier;
  allowed_materials: string;
  allowed_energy:    string;
  allowed_lighting:  string;
  forbidden:         string[];   // anachronistic (after reference unlocks removed)
  unlocked:          string[];   // deliberately allowed because references establish them
  note:              string;
}

/**
 * Build the era gate. `referenceMaterials` are the materials/aesthetics the user's
 * references actually establish — anything matching is UNLOCKED (deliberate hybrid)
 * and removed from the forbidden list.
 */
export function buildGate(tier: EraTier, referenceMaterials: string[]): Gate {
  const rule = ERA_RULES[tier];
  const refText = referenceMaterials.join(' ').toLowerCase();

  const unlocked: string[] = [];
  const forbidden = rule.forbidden.filter(f => {
    const key = f.split(' ')[0].toLowerCase();
    const isEstablished = refText.includes(key);
    if (isEstablished) { unlocked.push(f); return false; }
    return true;
  });

  const note = unlocked.length
    ? `Las referencias establecen deliberadamente: ${unlocked.join(', ')} → permitidos como híbrido intencional (p. ej. retro-futurismo).`
    : 'Sin desbloqueos: se respeta estrictamente el nivel tecnológico de la obra.';

  return {
    tier,
    allowed_materials: rule.allowed_materials,
    allowed_energy:    rule.allowed_energy,
    allowed_lighting:  rule.allowed_lighting,
    forbidden,
    unlocked,
    note,
  };
}

export function tierIndex(t: EraTier): number { return TIER_ORDER.indexOf(t); }
