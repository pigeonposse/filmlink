/**
 * world-taxonomy.ts — the master "production bible" taxonomy.
 *
 * The full catalogue of world-building categories an illustrated work can need.
 * The World Builder conditions this list by the work's genre (only relevant
 * blocks activate) and then scores each active section by reference-coverage and
 * novel-importance to decide what is already defined and what must be built.
 */

export type Genre =
  | 'space_scifi' | 'cyberpunk' | 'fantasy' | 'dark_fantasy' | 'horror'
  | 'historical' | 'contemporary' | 'post_apocalyptic' | 'noir' | 'western'
  | 'romance' | 'literary' | 'thriller' | 'mystery' | 'dystopian';

export interface TaxonomyItem { id: string; label: string }
export interface TaxonomyBlock {
  id: string;
  title: string;
  items: TaxonomyItem[];
  /** Genres for which this block is typically relevant. 'all' = always. */
  genres: (Genre | 'all')[];
}

export const WORLD_TAXONOMY: TaxonomyBlock[] = [
  {
    id: 'geography', title: 'Geografía y entorno natural',
    genres: ['all'],
    items: [
      { id: 'topography', label: 'Topografía y mapas de elevación' },
      { id: 'biomes', label: 'Biomas principales y zonas de transición' },
      { id: 'hydrography', label: 'Hidrografía (ríos, lagos, océanos, acuíferos)' },
      { id: 'caves', label: 'Sistemas de cuevas y geología subterránea' },
      { id: 'geo_anomalies', label: 'Anomalías geológicas / formaciones únicas' },
      { id: 'weather_visual', label: 'Meteorología visual (nubes, fenómenos, tormentas)' },
      { id: 'astronomy', label: 'Astronomía visible (soles, lunas, anillos, constelaciones)' },
      { id: 'flora', label: 'Flora endémica' },
      { id: 'fauna', label: 'Fauna endémica' },
      { id: 'raw_materials', label: 'Materiales naturales en crudo (minerales, cristales, maderas)' },
    ],
  },
  {
    id: 'architecture', title: 'Arquitectura y urbanismo',
    genres: ['space_scifi', 'cyberpunk', 'fantasy', 'dark_fantasy', 'historical', 'contemporary', 'post_apocalyptic', 'noir', 'western', 'dystopian', 'horror'],
    items: [
      { id: 'urban_plan', label: 'Planimetría urbana y zonificación' },
      { id: 'residential', label: 'Arquitectura residencial (clases sociales)' },
      { id: 'institutional', label: 'Arquitectura gubernamental e institucional' },
      { id: 'religious', label: 'Arquitectura religiosa y lugares de culto' },
      { id: 'industrial', label: 'Arquitectura industrial y agrícola' },
      { id: 'military_arch', label: 'Arquitectura militar (murallas, torres, búnkeres)' },
      { id: 'build_materials', label: 'Materiales de construcción y texturas' },
      { id: 'struct_elements', label: 'Elementos estructurales recurrentes (arcos, columnas, ventanas)' },
      { id: 'civil_infra', label: 'Infraestructura civil (puentes, alcantarillado, pavimentos)' },
      { id: 'urban_furniture', label: 'Paisajismo y mobiliario urbano' },
    ],
  },
  {
    id: 'characters', title: 'Diseño de personajes y biología',
    genres: ['all'],
    items: [
      { id: 'phenotypes', label: 'Fenotipos de especies / razas' },
      { id: 'anatomy_skeleton', label: 'Anatomía comparada y esqueletos' },
      { id: 'proportions', label: 'Proporciones y cánones de medida' },
      { id: 'dimorphism', label: 'Dimorfismo sexual' },
      { id: 'age_markers', label: 'Marcadores de edad y desarrollo' },
      { id: 'body_mods', label: 'Modificaciones corporales (tatuajes, implantes, prótesis)' },
      { id: 'mutations', label: 'Enfermedades o mutaciones con impacto visual' },
      { id: 'kinematics', label: 'Cinemática de movimiento y posturas de reposo' },
      { id: 'micro_expressions', label: 'Microexpresiones faciales' },
    ],
  },
  {
    id: 'clothing', title: 'Indumentaria y diseño textil',
    genres: ['all'],
    items: [
      { id: 'civil_wear', label: 'Indumentaria civil por estrato y clima' },
      { id: 'work_wear', label: 'Ropa de trabajo por oficio' },
      { id: 'military_uniform', label: 'Uniformes militares (rango, división)' },
      { id: 'ceremonial', label: 'Indumentaria religiosa, ceremonial o de luto' },
      { id: 'textiles', label: 'Materias primas textiles (telas, cueros, sintéticos)' },
      { id: 'patterns_dyes', label: 'Patrones, estampados y paletas de tintes' },
      { id: 'footwear', label: 'Calzado y protecciones de extremidades' },
      { id: 'accessories', label: 'Accesorios (sombreros, guantes, gafas)' },
      { id: 'jewelry', label: 'Joyería y ornamentos' },
      { id: 'fastenings', label: 'Sistemas de sujeción (hebillas, cremalleras, cierres)' },
    ],
  },
  {
    id: 'props', title: 'Props y vida cotidiana',
    genres: ['all'],
    items: [
      { id: 'hand_tools', label: 'Herramientas manuales (construcción, agricultura)' },
      { id: 'housewares', label: 'Menaje del hogar (vajilla, recipientes)' },
      { id: 'furniture', label: 'Mobiliario de interiores y almacenaje' },
      { id: 'lighting_devices', label: 'Sistemas de iluminación portátil y fija' },
      { id: 'medical', label: 'Instrumental médico/quirúrgico/alquímico' },
      { id: 'instruments', label: 'Instrumentos musicales' },
      { id: 'toys_games', label: 'Juguetes y entretenimiento' },
      { id: 'consumables', label: 'Parafernalia de consumo (envases, bebidas)' },
      { id: 'hygiene', label: 'Artículos de aseo personal' },
    ],
  },
  {
    id: 'transport', title: 'Transporte y vehículos',
    genres: ['space_scifi', 'cyberpunk', 'fantasy', 'historical', 'contemporary', 'post_apocalyptic', 'western', 'dystopian', 'thriller'],
    items: [
      { id: 'animal_traction', label: 'Vehículos de tracción biológica/animal' },
      { id: 'mounts', label: 'Monturas, arneses y enganches' },
      { id: 'ground_vehicles', label: 'Vehículos terrestres motorizados' },
      { id: 'watercraft', label: 'Vehículos acuáticos y submarinos' },
      { id: 'aircraft', label: 'Vehículos aéreos o espaciales (naves)' },
      { id: 'transport_infra', label: 'Infraestructura (estaciones, puertos, hangares)' },
    ],
  },
  {
    id: 'weapons', title: 'Armamento y equipamiento táctico',
    genres: ['space_scifi', 'cyberpunk', 'fantasy', 'dark_fantasy', 'historical', 'post_apocalyptic', 'western', 'dystopian', 'thriller', 'horror'],
    items: [
      { id: 'melee', label: 'Armas blancas y contundentes' },
      { id: 'ranged', label: 'Armas a distancia, de fuego o de energía' },
      { id: 'artillery', label: 'Artillería pesada y equipo de asedio' },
      { id: 'armor_light', label: 'Armaduras de infantería ligera y pesada' },
      { id: 'exo_armor', label: 'Exoesqueletos o armaduras mecanizadas' },
      { id: 'shields', label: 'Escudos y protecciones pasivas' },
      { id: 'survival_gear', label: 'Equipo de supervivencia y mochilas tácticas' },
      { id: 'ammo', label: 'Munición y sistemas de recarga' },
    ],
  },
  {
    id: 'culture', title: 'Cultura, comunicación y economía',
    genres: ['all'],
    items: [
      { id: 'writing', label: 'Sistemas de escritura (alfabetos, pictogramas)' },
      { id: 'typography', label: 'Tipografía, caligrafía y rotulación' },
      { id: 'heraldry', label: 'Heráldica e iconografía (banderas, emblemas)' },
      { id: 'signage', label: 'Señalética (tráfico, comercio, peligro)' },
      { id: 'reading_media', label: 'Soportes de lectura (pergaminos, pantallas, hologramas)' },
      { id: 'currency', label: 'Moneda (monedas, billetes, tokens, créditos)' },
      { id: 'comms', label: 'Dispositivos de comunicación a distancia' },
    ],
  },
  {
    id: 'tech_magic', title: 'Magia, ciencia y tecnología',
    genres: ['space_scifi', 'cyberpunk', 'fantasy', 'dark_fantasy', 'post_apocalyptic', 'dystopian', 'horror'],
    items: [
      { id: 'energy', label: 'Fuentes de energía y almacenamiento (baterías, cristales)' },
      { id: 'ui_ux', label: 'Interfaces de usuario (paneles, pantallas, diales)' },
      { id: 'machinery', label: 'Maquinaria industrial y de manufactura' },
      { id: 'waste', label: 'Gestión de residuos y chatarra' },
      { id: 'magic_implements', label: 'Implementos mágicos (báculos, grimorios, talismanes)' },
      { id: 'vfx', label: 'Efectos visuales de magia/energía/emisiones' },
      { id: 'runes', label: 'Círculos rúnicos, sellos o diagramas' },
    ],
  },
  {
    id: 'art_direction', title: 'Dirección de arte y estilo visual',
    genres: ['all'],
    items: [
      { id: 'shape_language', label: 'Lenguaje de formas por cultura/facción' },
      { id: 'palettes', label: 'Paletas de color (general, por región, por facción)' },
      { id: 'lighting_moods', label: 'Esquemas de iluminación (atmósferas, horas del día)' },
      { id: 'texture_guides', label: 'Guías de texturas (roughness, desgaste, metálicos)' },
      { id: 'line_ink', label: 'Grosores de línea y estilo de entintado' },
      { id: 'scale', label: 'Gráficos de escala (line-ups personaje vs entorno)' },
    ],
  },
];

/** Blocks relevant to a genre (genre-conditioned list). */
export function taxonomyForGenre(genre: Genre): TaxonomyBlock[] {
  return WORLD_TAXONOMY.filter(b => b.genres.includes('all') || b.genres.includes(genre));
}

// ── Asymmetric weighting matrix (priors) ──────────────────────────────────────
// Per-genre importance prior (0-100) for each block. Missing entries fall back to
// DEFAULT (relevant) / LOW (not relevant per the block's genre tags). The AI then
// refines these priors against the actual novel (regla de tres).

const DEFAULT_WEIGHT = 45;   // relevant block, no explicit prior
const LOW_WEIGHT     = 10;   // block not tagged for this genre → below threshold
export const ACTIVE_THRESHOLD = 15;

const GENRE_BLOCK_WEIGHTS: Partial<Record<Genre, Partial<Record<string, number>>>> = {
  space_scifi:     { geography: 55, architecture: 60, characters: 70, clothing: 75, props: 45, transport: 90, weapons: 70, culture: 50, tech_magic: 90, art_direction: 85 },
  cyberpunk:       { geography: 35, architecture: 85, characters: 70, clothing: 80, props: 55, transport: 70, weapons: 65, culture: 75, tech_magic: 90, art_direction: 85 },
  fantasy:         { geography: 85, architecture: 75, characters: 80, clothing: 80, props: 60, transport: 45, weapons: 80, culture: 75, tech_magic: 80, art_direction: 80 },
  dark_fantasy:    { geography: 80, architecture: 75, characters: 80, clothing: 75, props: 55, transport: 40, weapons: 80, culture: 65, tech_magic: 80, art_direction: 85 },
  horror:          { geography: 70, architecture: 75, characters: 80, clothing: 60, props: 65, transport: 30, weapons: 50, culture: 45, tech_magic: 55, art_direction: 90 },
  post_apocalyptic:{ geography: 80, architecture: 70, characters: 70, clothing: 75, props: 70, transport: 70, weapons: 80, culture: 50, tech_magic: 55, art_direction: 80 },
  historical:      { geography: 70, architecture: 85, characters: 75, clothing: 90, props: 75, transport: 60, weapons: 65, culture: 80, tech_magic: 10, art_direction: 75 },
  western:         { geography: 80, architecture: 65, characters: 75, clothing: 80, props: 70, transport: 65, weapons: 75, culture: 55, tech_magic: 10, art_direction: 75 },
  contemporary:    { geography: 50, architecture: 70, characters: 75, clothing: 75, props: 70, transport: 60, weapons: 30, culture: 70, tech_magic: 20, art_direction: 70 },
  dystopian:       { geography: 45, architecture: 80, characters: 70, clothing: 75, props: 55, transport: 60, weapons: 60, culture: 80, tech_magic: 70, art_direction: 85 },
};

/** Order in which blocks are resolved so earlier decisions constrain later ones. */
export const DEPENDENCY_ORDER: string[] = [
  'art_direction', // the unified style/palette governs everything
  'geography',     // the land/biome routes materials & climate
  'architecture',  // built from the land's materials
  'tech_magic',    // the world's energy/tech rules
  'transport',     // depends on tech + geography
  'weapons',       // depends on tech + materials
  'clothing',      // depends on materials, climate, culture
  'props',         // depends on materials & tech
  'characters',    // inhabit the above
  'culture',       // emerges from the whole
];

export interface WeightedBlock { block: TaxonomyBlock; weight: number; order: number }

function blockWeight(block: TaxonomyBlock, genre: Genre): number {
  const override = GENRE_BLOCK_WEIGHTS[genre]?.[block.id];
  if (typeof override === 'number') return override;
  const relevant = block.genres.includes('all') || block.genres.includes(genre);
  return relevant ? DEFAULT_WEIGHT : LOW_WEIGHT;
}

/**
 * Genre-conditioned taxonomy with priors: active blocks (weight ≥ threshold)
 * sorted in dependency-resolution order, plus the deactivated ones.
 */
export function conditionTaxonomy(genre: Genre, threshold = ACTIVE_THRESHOLD): {
  active: WeightedBlock[];
  inactive: WeightedBlock[];
} {
  const scored: WeightedBlock[] = WORLD_TAXONOMY.map(block => ({
    block,
    weight: blockWeight(block, genre),
    order: DEPENDENCY_ORDER.indexOf(block.id),
  }));
  const active = scored
    .filter(s => s.weight >= threshold)
    .sort((a, b) => (a.order < 0 ? 99 : a.order) - (b.order < 0 ? 99 : b.order));
  const inactive = scored.filter(s => s.weight < threshold);
  return { active, inactive };
}

/** Prompt form of the weighted, dependency-ordered active blocks. */
export function weightedTaxonomyToPrompt(active: WeightedBlock[]): string {
  return active
    .map((w, i) => `${i + 1}. [peso prior ${w.weight}] ${w.block.id} — ${w.block.title}: ${w.block.items.map(it => it.label).join('; ')}`)
    .join('\n');
}

/** Compact text form of the (optionally genre-filtered) taxonomy for prompts. */
export function taxonomyToPrompt(blocks: TaxonomyBlock[]): string {
  return blocks.map(b => `${b.id} — ${b.title}: ${b.items.map(i => i.label).join('; ')}`).join('\n');
}

/** Map a free-text genre/summary to the closest taxonomy Genre. */
export function normalizeGenre(raw: string): Genre {
  const s = (raw || '').toLowerCase();
  if (/espac|space|nave|estación|astronaut|interestelar|sci-?fi|ciencia ficción|cienciaficción/.test(s)) return 'space_scifi';
  if (/cyberpunk|ciberpunk|neon|distop/.test(s)) return s.includes('distop') ? 'dystopian' : 'cyberpunk';
  if (/post-?apocal|apocalíp|wasteland|páramo/.test(s)) return 'post_apocalyptic';
  if (/dark fantasy|fantasía oscura|grimdark/.test(s)) return 'dark_fantasy';
  if (/fantas|mágic|magic|dragón|medieval/.test(s)) return 'fantasy';
  if (/horror|terror/.test(s)) return 'horror';
  if (/históric|histor|victoria|medieval/.test(s)) return 'historical';
  if (/noir/.test(s)) return 'noir';
  if (/western|oeste/.test(s)) return 'western';
  if (/thriller|suspense/.test(s)) return 'thriller';
  if (/mystery|misterio|detective/.test(s)) return 'mystery';
  if (/romance|romántic/.test(s)) return 'romance';
  return 'literary';
}
