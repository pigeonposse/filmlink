/**
 * onomatopoeia-engine.ts — Motor Inteligente de Onomatopeyas
 *
 * Las onomatopeyas en los cómics tienen dos roles:
 *  1. SEMÁNTICO  — representan un sonido/acción real (BOOM, POW, KRAK)
 *  2. DECORATIVO — añaden energía visual de fondo (whoosh, thoom, psshh)
 *
 * Este motor determina:
 *  - Si la escena necesita una onomatopeya (o es solo decorativa)
 *  - Qué palabra exacta usar (por categoría de acción + idioma del cómic)
 *  - El peso visual: tamaño, color, sombra, rotación (proporcional al NCA score)
 *  - La zona del panel donde aparece (sin solapar bocadillos de diálogo)
 *
 * Integración:
 *  - El OnoSpec se inyecta en el prompt de Flux (Stage 1) y en el SVG overlay
 *  - La palabra aparece como texto grande superpuesto, NO como bocadillo
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export type OnoCategory =
  | 'IMPACT'      // golpes físicos — POW, BAM, WHAM
  | 'EXPLOSION'   // explosiones — BOOM, KA-BOOM, KABOOM
  | 'SHOT'        // disparos — BANG, BLAM, KRAK
  | 'CRASH'       // impactos / destrucción — CRUNCH, SLAM, SMASH
  | 'ELECTRIC'    // electricidad / energía — ZAP, BZZT, KZZT
  | 'MOVEMENT'    // velocidad / movimiento — WHOOSH, SWOOSH, FWOOOM
  | 'ANIMAL'      // gritos / animales — ROAR, GROWL, SNARL
  | 'PAIN'        // dolor / miedo — AAAH!, EEEK!, NOOO!
  | 'COMEDIC'     // comedia — BONK, PLOP, SPLAT
  | 'AMBIENT';    // ambiental / atmosférico — tick, drip, creak

export type OnoImportance =
  | 'MAJOR'       // Momento central de la escena — grande, colorido, con sombra 3D
  | 'STANDARD'    // Acción normal — tamaño medio, color sólido
  | 'DECORATIVE'; // Elemento de fondo — pequeño, semitransparente, sin 3D

export interface OnoVisualStyle {
  fontSize:    number;      // px relativo al panel (panel width * factor)
  fontFactor:  number;      // 0.08–0.22 de panel width
  color:       string;      // color principal
  outlineColor:string;      // borde exterior
  shadowColor: string;      // sombra 3D / drop shadow
  rotation:    number;      // grados de rotación (-20 a +20)
  opacity:     number;      // 0.7–1.0 (decorativas son más transparentes)
  hasThreeD:   boolean;     // sombra 3D gruesa (solo MAJOR)
  strokeWidth: number;      // grosor del outline
}

export interface OnoSpec {
  word:        string;
  category:    OnoCategory;
  importance:  OnoImportance;
  visualStyle: OnoVisualStyle;
  /** Position relative to panel (0-1 normalized) */
  posX:        number;
  posY:        number;
  /** Flux prompt fragment to include this as part of the composition */
  promptFragment: string;
}

// ── Word catalog by category (EN/ES mixed — comics are multilingual) ───────────

const CATALOG: Record<OnoCategory, { major: string[]; standard: string[]; decorative: string[] }> = {
  IMPACT: {
    major:      ['POW!!!', 'BAM!!!', 'WHAM!!!', 'KAPOW!!'],
    standard:   ['POW!', 'BAM!', 'WHAM!', 'THWACK!', 'SMACK!'],
    decorative: ['pow', 'bam', 'thump'],
  },
  EXPLOSION: {
    major:      ['KA-BOOM!!!', 'KABOOM!!!', 'KA-THOOM!!', 'KRAKATAK!!!'],
    standard:   ['BOOM!', 'BOOM!!', 'KOOM!', 'FOOM!', 'POOM!'],
    decorative: ['boom', 'thoom', 'foom'],
  },
  SHOT: {
    major:      ['BLAM!!!', 'KRAK!!!', 'KRAACK!!'],
    standard:   ['BANG!', 'BLAM!', 'KRAK!', 'CRACK!'],
    decorative: ['bang', 'blam', 'krak'],
  },
  CRASH: {
    major:      ['CRUNCH!!!', 'SMASH!!!', 'KRUNCH!!', 'SLAM!!!'],
    standard:   ['SLAM!', 'CRUNCH!', 'SMASH!', 'CRASH!', 'CLUNK!'],
    decorative: ['thud', 'clunk', 'thok'],
  },
  ELECTRIC: {
    major:      ['ZAP!!!', 'KZZZT!!!', 'BZZT!!'],
    standard:   ['ZAP!', 'BZZT!', 'KZZT!', 'SNAP!'],
    decorative: ['zap', 'bzzt', 'snap'],
  },
  MOVEMENT: {
    major:      ['WHOOOOOM!!!', 'FWOOOOM!!', 'SWOOOSH!!!'],
    standard:   ['WHOOSH!', 'SWOOSH!', 'FWOK!', 'WHRR!'],
    decorative: ['whoosh', 'fwok', 'swsh'],
  },
  ANIMAL: {
    major:      ['ROAARRR!!!', 'GRRRROAR!!!', 'RAAAARGH!!'],
    standard:   ['ROAR!', 'GROWL!', 'SNARL!', 'GRRR!'],
    decorative: ['grr', 'snarl', 'hiss'],
  },
  PAIN: {
    major:      ['AAAARGH!!!', 'NOOOOO!!!', 'EEEYAAH!!!', 'AAAIIEEE!!'],
    standard:   ['AAAH!', 'AAAHH!!', 'EEEK!', 'NOOOO!'],
    decorative: ['ugh', 'ah', 'ow'],
  },
  COMEDIC: {
    major:      ['BONK!!!', 'SPLAT!!', 'BOING!!!'],
    standard:   ['BONK!', 'PLOP!', 'SPLAT!', 'WHOMP!'],
    decorative: ['bonk', 'plop', 'thwip'],
  },
  AMBIENT: {
    major:      [],
    standard:   ['TICK-TICK', 'DRIP', 'CREAK'],
    decorative: ['tick', 'drip', 'creak', 'rustle', 'hum'],
  },
};

// ── Color palettes by category ────────────────────────────────────────────────

const CATEGORY_COLORS: Record<OnoCategory, { color: string; outline: string; shadow: string }> = {
  IMPACT:    { color: '#FF6B00', outline: '#1a1a1a', shadow: '#8B3A00' },
  EXPLOSION: { color: '#FF2200', outline: '#1a1a1a', shadow: '#8B0000' },
  SHOT:      { color: '#CC0033', outline: '#1a1a1a', shadow: '#660019' },
  CRASH:     { color: '#FF8C00', outline: '#1a1a1a', shadow: '#7A4400' },
  ELECTRIC:  { color: '#FFE500', outline: '#1a1a1a', shadow: '#998900' },
  MOVEMENT:  { color: '#00AAFF', outline: '#1a1a1a', shadow: '#005588' },
  ANIMAL:    { color: '#22AA00', outline: '#1a1a1a', shadow: '#115500' },
  PAIN:      { color: '#FF0055', outline: '#1a1a1a', shadow: '#880030' },
  COMEDIC:   { color: '#AA00FF', outline: '#1a1a1a', shadow: '#550080' },
  AMBIENT:   { color: '#888888', outline: '#444444', shadow: '#333333' },
};

// ── Importance → visual style ─────────────────────────────────────────────────

function buildVisualStyle(
  importance:  OnoImportance,
  category:    OnoCategory,
  tension:     number,
): OnoVisualStyle {
  const colors = CATEGORY_COLORS[category];

  switch (importance) {
    case 'MAJOR':
      return {
        fontFactor:  0.18 + (tension - 0.7) * 0.1,    // 0.18–0.22
        fontSize:    0,                                  // computed at render time
        color:       colors.color,
        outlineColor: colors.outline,
        shadowColor: colors.shadow,
        rotation:    (Math.random() * 14 - 7),          // -7 to +7 degrees
        opacity:     1.0,
        hasThreeD:   true,
        strokeWidth: 5,
      };
    case 'STANDARD':
      return {
        fontFactor:  0.11 + (tension - 0.4) * 0.05,   // 0.11–0.16
        fontSize:    0,
        color:       colors.color,
        outlineColor: colors.outline,
        shadowColor: colors.shadow,
        rotation:    (Math.random() * 10 - 5),          // -5 to +5 degrees
        opacity:     0.95,
        hasThreeD:   false,
        strokeWidth: 3,
      };
    case 'DECORATIVE':
    default:
      return {
        fontFactor:  0.06,
        fontSize:    0,
        color:       colors.shadow,
        outlineColor: colors.outline,
        shadowColor: 'transparent',
        rotation:    (Math.random() * 8 - 4),
        opacity:     0.55,
        hasThreeD:   false,
        strokeWidth: 1.5,
      };
  }
}

// ── Importance from NCA scores ────────────────────────────────────────────────

function determineImportance(
  tension:       number,
  narrativeVelocity: number,
  sceneImpact:   number,
): OnoImportance {
  const combined = tension * 0.4 + narrativeVelocity * 0.35 + sceneImpact * 0.25;

  if (combined >= 0.78) return 'MAJOR';
  if (combined >= 0.48) return 'STANDARD';
  return 'DECORATIVE';
}

// ── Action type → category mapping ───────────────────────────────────────────

function inferCategory(
  actionDescription: string,
  panelType:         string,
  genre:             string,
): OnoCategory | null {
  const text = (actionDescription + ' ' + panelType).toLowerCase();

  if (/explos|bomb|kaboom|detonat/.test(text))                return 'EXPLOSION';
  if (/shoot|shot|gun|blast|fire|bullet/.test(text))          return 'SHOT';
  if (/punch|hit|strike|slam|smash|crash|fight|battle/.test(text)) return 'IMPACT';
  if (/electr|zap|lightning|shock|spark/.test(text))          return 'ELECTRIC';
  if (/run|dash|fly|speed|rush|leap|jump|swoosh/.test(text))  return 'MOVEMENT';
  if (/roar|growl|beast|creature|animal|monster/.test(text))  return 'ANIMAL';
  if (/scream|cry|pain|hurt|wound|agony|death/.test(text))    return 'PAIN';
  if (/crash|crunch|break|shatter|destroy/.test(text))        return 'CRASH';

  // Genre fallbacks
  if (genre === 'horror')   return 'PAIN';
  if (genre === 'comedy')   return 'COMEDIC';
  if (panelType === 'action') return 'IMPACT';

  return null;  // no onomatopoeia needed
}

// ── Position selection (avoids dialogue bubble zones) ────────────────────────

function choosePosition(
  importance:    OnoImportance,
  usedPositions: Array<{ x: number; y: number }>,
): { posX: number; posY: number } {
  // Candidates: primarily center-to-center where action happens
  // MAJOR: center-ish (action zone)
  // STANDARD: slightly off-center
  // DECORATIVE: edges / corners

  const candidates: Array<{ x: number; y: number }> = importance === 'MAJOR'
    ? [{ x: 0.45, y: 0.45 }, { x: 0.52, y: 0.38 }, { x: 0.40, y: 0.55 }]
    : importance === 'STANDARD'
      ? [{ x: 0.55, y: 0.35 }, { x: 0.38, y: 0.42 }, { x: 0.60, y: 0.55 }]
      : [{ x: 0.82, y: 0.25 }, { x: 0.15, y: 0.75 }, { x: 0.75, y: 0.78 }];

  // Pick the candidate farthest from existing positions
  let best = candidates[0];
  let bestDist = 0;
  for (const c of candidates) {
    const minDist = usedPositions.reduce(
      (min, p) => Math.min(min, Math.hypot(c.x - p.x, c.y - p.y)),
      Infinity
    );
    if (minDist > bestDist) { bestDist = minDist; best = c; }
  }

  return { posX: best.x, posY: best.y };
}

// ── Word picker ────────────────────────────────────────────────────────────────

function pickWord(
  category:   OnoCategory,
  importance: OnoImportance,
): string {
  const pool = CATALOG[category];
  const list = importance === 'MAJOR'
    ? (pool.major.length > 0 ? pool.major : pool.standard)
    : importance === 'STANDARD'
      ? pool.standard
      : pool.decorative;

  if (list.length === 0) return importance === 'MAJOR' ? 'BOOM!!' : 'boom';
  return list[Math.floor(Math.random() * list.length)];
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface OnoDecideInput {
  actionDescription:  string;
  panelType:          string;
  genre:              string;
  tension:            number;
  narrativeVelocity:  number;
  sceneImpact:        number;
  /** Positions already occupied by speech bubbles (normalized 0-1) */
  usedPositions?:     Array<{ x: number; y: number }>;
}

/**
 * Decides whether a panel needs an onomatopoeia and returns the full spec.
 * Returns null if the panel doesn't warrant one (e.g. pure dialogue, low action).
 */
export function decideOnomatopoeia(input: OnoDecideInput): OnoSpec | null {
  const category = inferCategory(input.actionDescription, input.panelType, input.genre);

  // Non-action panels → no onomatopoeia
  if (!category) return null;

  // Dialogue-only panels with low action → no onomatopoeia
  if (input.panelType === 'dialogue' && input.narrativeVelocity < 0.35) return null;
  if (input.panelType === 'emotional' && input.tension < 0.50) return null;

  const importance  = determineImportance(input.tension, input.narrativeVelocity, input.sceneImpact);
  const visualStyle = buildVisualStyle(importance, category, input.tension);
  const word        = pickWord(category, importance);
  const { posX, posY } = choosePosition(importance, input.usedPositions ?? []);

  // Build Flux prompt fragment: tells the model there's an action sound in the scene
  const sizeDesc     = importance === 'MAJOR' ? 'large' : importance === 'STANDARD' ? 'medium' : 'small';
  const promptFragment = `${sizeDesc} comic book onomatopoeia "${word}" in ${CATEGORY_COLORS[category].color} with bold black outline in the ${importance === 'MAJOR' ? 'center' : 'background'} of the panel`;

  return {
    word,
    category,
    importance,
    visualStyle,
    posX,
    posY,
    promptFragment,
  };
}

/**
 * Builds an SVG group for the onomatopoeia overlay on a panel.
 *
 * @param spec    OnoSpec from decideOnomatopoeia()
 * @param panelW  Panel width in pixels
 * @param panelH  Panel height in pixels
 */
export function buildOnoSvg(spec: OnoSpec, panelW: number, panelH: number): string {
  const cx       = spec.posX * panelW;
  const cy       = spec.posY * panelH;
  const fontSize = Math.round(spec.visualStyle.fontFactor * panelW);
  const rot      = spec.visualStyle.rotation.toFixed(1);
  const opacity  = spec.visualStyle.opacity;
  const color    = spec.visualStyle.color;
  const outline  = spec.visualStyle.outlineColor;
  const shadow   = spec.visualStyle.shadowColor;
  const sw       = spec.visualStyle.strokeWidth;
  const word     = spec.word;

  const transform = `translate(${cx}, ${cy}) rotate(${rot})`;

  if (spec.visualStyle.hasThreeD) {
    // 3D effect: shadow layer + main layer + highlight
    const offsetX = Math.round(fontSize * 0.06);
    const offsetY = Math.round(fontSize * 0.07);

    return `
<g opacity="${opacity}" transform="${transform}">
  <!-- 3D shadow -->
  <text text-anchor="middle" dominant-baseline="central"
    font-family="'ClassicComic','Comic Sans MS',sans-serif"
    font-size="${fontSize}" font-weight="bold" font-style="italic"
    fill="${shadow}" stroke="${shadow}" stroke-width="${sw + 2}" stroke-linejoin="round"
    transform="translate(${offsetX},${offsetY})">${spec.word}</text>
  <!-- Outline -->
  <text text-anchor="middle" dominant-baseline="central"
    font-family="'ClassicComic','Comic Sans MS',sans-serif"
    font-size="${fontSize}" font-weight="bold" font-style="italic"
    fill="${outline}" stroke="${outline}" stroke-width="${sw + 3}" stroke-linejoin="round">${word}</text>
  <!-- Main color -->
  <text text-anchor="middle" dominant-baseline="central"
    font-family="'ClassicComic','Comic Sans MS',sans-serif"
    font-size="${fontSize}" font-weight="bold" font-style="italic"
    fill="${color}" stroke="${outline}" stroke-width="${sw - 1}">${word}</text>
</g>`;
  }

  // Standard / Decorative: single text with outline stroke
  return `
<g opacity="${opacity}" transform="${transform}">
  <text text-anchor="middle" dominant-baseline="central"
    font-family="'ClassicComic','Comic Sans MS',sans-serif"
    font-size="${fontSize}" font-weight="bold" font-style="italic"
    fill="${outline}" stroke="${outline}" stroke-width="${sw + 2}" stroke-linejoin="round"
    paint-order="stroke">${word}</text>
  <text text-anchor="middle" dominant-baseline="central"
    font-family="'ClassicComic','Comic Sans MS',sans-serif"
    font-size="${fontSize}" font-weight="bold" font-style="italic"
    fill="${color}">${word}</text>
</g>`;
}

/** Returns the Flux prompt suffix for all onomatopoeias in a panel. */
export function buildOnoPromptFragment(specs: OnoSpec[]): string {
  if (specs.length === 0) return '';
  return specs.map(s => s.promptFragment).join(', ');
}
