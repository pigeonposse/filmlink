/**
 * character-expression-engine.ts — Sistema de 25 Expresiones Faciales
 *
 * Mapea el estado emocional de un personaje (+ tensión de la escena +
 * tipo de panel) a una expresión facial precisa con su `visualPromptSuffix`.
 *
 * El suffix se inyecta en el Stage 2 (Characters) del prompt engine para que
 * Flux / SDXL renderice la expresión correcta en el personaje correcto.
 *
 * Uso:
 *   const expr = getCharacterExpression('scared', 0.85, 'action');
 *   // → { name: 'terror', intensity: 0.9, visualPromptSuffix: 'wide eyes...' }
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CharacterExpression {
  name:              string;
  intensity:         number;   // 0.0 – 1.0
  description:       string;   // descripción en español
  bestForSituations: string[]; // etiquetas de situación compatible
  /** Appended to character description in panel prompt */
  visualPromptSuffix: string;
}

// ── 25-Expression catalog ─────────────────────────────────────────────────────

const EXPRESSION_CATALOG: CharacterExpression[] = [
  {
    name: 'happy',
    intensity: 0.65,
    description: 'Sonrisa amplia y genuina, ojos brillantes',
    bestForSituations: ['victory', 'relief', 'reunion', 'celebration'],
    visualPromptSuffix: 'smiling warmly, bright joyful eyes, relaxed face',
  },
  {
    name: 'sad',
    intensity: 0.70,
    description: 'Mirada baja, comisuras caídas, expresión melancólica',
    bestForSituations: ['loss', 'farewell', 'disappointment'],
    visualPromptSuffix: 'sad eyes, downturned mouth, subtle tears',
  },
  {
    name: 'angry',
    intensity: 0.80,
    description: 'Ceño fruncido, mirada intensa, mandíbula apretada',
    bestForSituations: ['confrontation', 'betrayal', 'argument'],
    visualPromptSuffix: 'furious expression, furrowed brow, clenched teeth, intense glare',
  },
  {
    name: 'scared',
    intensity: 0.80,
    description: 'Ojos muy abiertos, boca entreabierta, palidez',
    bestForSituations: ['danger', 'threat', 'horror'],
    visualPromptSuffix: 'wide terrified eyes, open mouth, pale shocked face',
  },
  {
    name: 'surprised',
    intensity: 0.75,
    description: 'Ojos y boca abiertos, cejas alzadas',
    bestForSituations: ['reveal', 'unexpected', 'shock'],
    visualPromptSuffix: 'shocked open mouth, raised eyebrows, wide eyes',
  },
  {
    name: 'confident',
    intensity: 0.70,
    description: 'Sonrisa ladeada, postura erguida, mirada directa',
    bestForSituations: ['triumph', 'challenge', 'leadership'],
    visualPromptSuffix: 'smug confident smirk, steady eyes, slight upward chin',
  },
  {
    name: 'tired',
    intensity: 0.55,
    description: 'Ojos semicerrados, expresión exhausta, hombros caídos',
    bestForSituations: ['long_journey', 'aftermath', 'post_battle'],
    visualPromptSuffix: 'exhausted half-closed eyes, heavy eyelids, worn expression',
  },
  {
    name: 'rage',
    intensity: 0.95,
    description: 'Cara tensa, venas marcadas, ojos rojos de ira',
    bestForSituations: ['betrayal', 'climax_fight', 'ultimate_anger'],
    visualPromptSuffix: 'extreme rage expression, veins visible, bared teeth, bloodshot eyes',
  },
  {
    name: 'neutral',
    intensity: 0.30,
    description: 'Sin expresión marcada, observador, reservado',
    bestForSituations: ['exposition', 'observation', 'stealth'],
    visualPromptSuffix: 'calm neutral expression, attentive eyes',
  },
  {
    name: 'determined',
    intensity: 0.78,
    description: 'Mirada fija al frente, mandíbula apretada, resolución',
    bestForSituations: ['decision', 'charge', 'sacrifice'],
    visualPromptSuffix: 'steely determined look, set jaw, focused forward gaze',
  },
  {
    name: 'suspicious',
    intensity: 0.60,
    description: 'Ojos entrecerrados, una ceja alzada, desconfianza',
    bestForSituations: ['mystery', 'investigation', 'doubt'],
    visualPromptSuffix: 'narrowed suspicious eyes, one raised eyebrow, slight frown',
  },
  {
    name: 'disgusted',
    intensity: 0.65,
    description: 'Nariz arrugada, labio superior levantado, rechazo',
    bestForSituations: ['horror', 'moral_conflict', 'revulsion'],
    visualPromptSuffix: 'disgusted expression, wrinkled nose, curled lip',
  },
  {
    name: 'hopeful',
    intensity: 0.65,
    description: 'Ojos brillantes hacia arriba, leve sonrisa expectante',
    bestForSituations: ['setup', 'hope_moment', 'new_beginning'],
    visualPromptSuffix: 'hopeful eyes looking slightly upward, gentle smile',
  },
  {
    name: 'desperate',
    intensity: 0.90,
    description: 'Expresión tensa, ojos húmedos, desperation visible',
    bestForSituations: ['final_chance', 'loss', 'crisis'],
    visualPromptSuffix: 'desperate pleading expression, tears forming, panic in eyes',
  },
  {
    name: 'mischievous',
    intensity: 0.60,
    description: 'Sonrisa torcida, un ojo ligeramente cerrado, picardía',
    bestForSituations: ['scheme', 'joke', 'trick'],
    visualPromptSuffix: 'mischievous grin, sly wink, playful eyes',
  },
  {
    name: 'grief',
    intensity: 0.90,
    description: 'Cara hundida, llanto contenido, desolación profunda',
    bestForSituations: ['death', 'deep_loss', 'mourning'],
    visualPromptSuffix: 'grief-stricken face, red rimmed eyes, silent tears',
  },
  {
    name: 'proud',
    intensity: 0.72,
    description: 'Cabeza alta, pecho expandido, satisfacción genuina',
    bestForSituations: ['achievement', 'victory', 'recognition'],
    visualPromptSuffix: 'proud expression, chin up, subtle satisfied smile',
  },
  {
    name: 'embarrassed',
    intensity: 0.55,
    description: 'Mejillas rosadas, mirada baja, incomodidad visible',
    bestForSituations: ['awkward', 'exposure', 'mistake'],
    visualPromptSuffix: 'flushed embarrassed cheeks, averted gaze, sheepish expression',
  },
  {
    name: 'contemplative',
    intensity: 0.45,
    description: 'Mirada perdida, reflexión profunda, ceño ligeramente fruncido',
    bestForSituations: ['decision', 'memory', 'philosophy'],
    visualPromptSuffix: 'thoughtful distant gaze, slightly furrowed brow, introspective',
  },
  {
    name: 'menacing',
    intensity: 0.88,
    description: 'Sonrisa fría, ojos entrecerrados, amenaza silenciosa',
    bestForSituations: ['villain_moment', 'threat', 'power'],
    visualPromptSuffix: 'cold menacing smile, half-lidded threatening eyes, sinister calm',
  },
  {
    name: 'vulnerable',
    intensity: 0.72,
    description: 'Guardia baja, ojos sinceros, apertura emocional',
    bestForSituations: ['confession', 'intimacy', 'forgiveness'],
    visualPromptSuffix: 'vulnerable open expression, sincere eyes, soft unguarded face',
  },
  {
    name: 'ecstatic',
    intensity: 0.88,
    description: 'Sonrisa enorme, ojos brillantes, alegría desbordante',
    bestForSituations: ['ultimate_win', 'reunion', 'epiphany'],
    visualPromptSuffix: 'ecstatic beaming smile, sparkling eyes, radiant joy',
  },
  {
    name: 'broken',
    intensity: 0.92,
    description: 'Expresión vacía, mirada perdida, espíritu roto',
    bestForSituations: ['trauma', 'defeat', 'loss_of_will'],
    visualPromptSuffix: 'hollow broken expression, empty thousand-yard stare, emotional collapse',
  },
  {
    name: 'resolute',
    intensity: 0.83,
    description: 'Serenidad bajo presión, mirada fija, decisión tomada',
    bestForSituations: ['sacrifice', 'final_stand', 'acceptance'],
    visualPromptSuffix: 'calm resolute expression, steady gaze, quiet inner strength',
  },
  {
    name: 'shocked',
    intensity: 0.85,
    description: 'Golpe emocional visible, todo el cuerpo paralizado',
    bestForSituations: ['revelation', 'betrayal_reveal', 'death_witnessed'],
    visualPromptSuffix: 'visibly shocked frozen expression, eyes wide, mouth agape',
  },
];

// ── Emotion → expression map ──────────────────────────────────────────────────

/** Fast lookup: emotion string → catalog entry name */
const EMOTION_MAP: Record<string, string> = {
  // English
  happy: 'happy', joy: 'happy', elated: 'ecstatic', ecstatic: 'ecstatic',
  sad: 'sad', sorrowful: 'sad', grief: 'grief', mourning: 'grief',
  angry: 'angry', anger: 'angry', rage: 'rage', furious: 'rage',
  scared: 'scared', fear: 'scared', terror: 'scared', panic: 'scared',
  surprised: 'surprised', shock: 'shocked', shocked: 'shocked',
  confident: 'confident', proud: 'proud', determined: 'determined',
  tired: 'tired', exhausted: 'tired', weak: 'tired',
  suspicious: 'suspicious', doubt: 'suspicious',
  disgusted: 'disgusted', repulsed: 'disgusted',
  hopeful: 'hopeful', hope: 'hopeful',
  desperate: 'desperate', desperation: 'desperate',
  mischievous: 'mischievous', playful: 'mischievous',
  embarrassed: 'embarrassed', ashamed: 'embarrassed',
  contemplative: 'contemplative', thoughtful: 'contemplative',
  menacing: 'menacing', evil: 'menacing', sinister: 'menacing',
  vulnerable: 'vulnerable', open: 'vulnerable',
  broken: 'broken', hollow: 'broken',
  resolute: 'resolute', calm: 'neutral',
  neutral: 'neutral',
  // Spanish
  feliz: 'happy', alegría: 'happy', alegre: 'happy',
  triste: 'sad', tristeza: 'sad', pena: 'grief',
  enojado: 'angry', ira: 'rage', rabia: 'rage', furioso: 'rage',
  miedo: 'scared', panico: 'scared',
  sorprendido: 'surprised', sorpresa: 'surprised',
  confiado: 'confident', orgulloso: 'proud',
  cansado: 'tired', exhausto: 'tired', débil: 'tired',
  sospechoso: 'suspicious', desconfiado: 'suspicious',
  asqueado: 'disgusted', asco: 'disgusted',
  esperanzador: 'hopeful', esperanza: 'hopeful',
  desesperado: 'desperate', desesperación: 'desperate',
  pícaro: 'mischievous', travieso: 'mischievous',
  avergonzado: 'embarrassed',
  pensativo: 'contemplative', reflexivo: 'contemplative',
  amenazante: 'menacing', malvado: 'menacing',
  vulnerableEs: 'vulnerable',
  roto: 'broken', vacío: 'broken',
  resuelto: 'resolute', determinado: 'determined',
  neutro: 'neutral',
};

// ── Expression catalog map ────────────────────────────────────────────────────

const CATALOG_MAP = new Map<string, CharacterExpression>(
  EXPRESSION_CATALOG.map(e => [e.name, e])
);

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Returns the best expression for a character given their emotion, the scene's
 * tension level, and the panel type.
 */
export function getCharacterExpression(
  emotion:   string,
  tension:   number,
  panelType: string = 'emotional',
): CharacterExpression {
  const emoKey  = emotion.toLowerCase().trim();
  const mapped  = EMOTION_MAP[emoKey];
  const found   = mapped ? CATALOG_MAP.get(mapped) : undefined;

  if (found) return found;

  // Fallback: infer from tension + panel type
  if (tension > 0.85) return CATALOG_MAP.get('scared') ?? CATALOG_MAP.get('angry')!;
  if (tension > 0.70) return CATALOG_MAP.get('determined')!;
  if (panelType === 'dialogue') return CATALOG_MAP.get('neutral')!;
  return CATALOG_MAP.get('neutral')!;
}

/**
 * Returns a short visual prompt suffix for the character expression.
 * Ready to append to a character description in a panel prompt.
 *
 * Example output:
 *   "Valentina: lean build, dark hair — furious expression, furrowed brow, clenched teeth"
 */
export function buildExpressionSuffix(
  characterName: string,
  emotion:       string,
  tension:       number,
  panelType:     string = 'emotional',
): string {
  const expr = getCharacterExpression(emotion, tension, panelType);
  return `${characterName} expression: ${expr.visualPromptSuffix}`;
}

/** Returns all 25 expressions (for debugging / front-end display). */
export function getAllExpressions(): CharacterExpression[] {
  return [...EXPRESSION_CATALOG];
}
