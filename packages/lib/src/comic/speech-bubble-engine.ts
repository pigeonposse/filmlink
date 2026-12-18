/**
 * speech-bubble-engine.ts — Sistema Inteligente de Bocadillos
 *
 * 12 tipos de bocadillo, seleccionados automáticamente a partir de:
 *  - Contenido del texto (longitud, puntuación, palabras clave)
 *  - Estado emocional del hablante
 *  - Nivel de tensión de la escena (0–1)
 *
 * Cada BubbleSpec incluye:
 *  - Tipo, estilo visual y de trazo
 *  - Posición sugerida en el panel (para el overlay)
 *  - `safeZonePrompt`: fragmento de prompt que le dice a Flux
 *    qué zona dejar libre para el bocadillo
 *
 * Uso:
 *   const spec = decideBubble({ text, speaker, emotion, tension, panelIndex, totalInPanel });
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export type BubbleType =
  | 'normal'        // diálogo estándar
  | 'loud'          // grito, énfasis extremo
  | 'whisper'       // susurro, secreto
  | 'thinking'      // pensamiento interno
  | 'evil'          // villano, amenaza
  | 'scared'        // miedo, pánico
  | 'angry'         // rabia, confrontación
  | 'off_panel'     // hablante fuera de cuadro
  | 'weak'          // personaje exhausto, agonizante
  | 'robot'         // voz mecánica, sistema, radio
  | 'asymmetrical'  // emoción compleja, ambigua
  | 'fancy';        // narrador, estilo literario

export type BubblePosition =
  | 'top-left' | 'top-right' | 'top-center'
  | 'bottom-left' | 'bottom-right' | 'bottom-center';

export interface BubbleSpec {
  bubbleType:     BubbleType;
  text:           string;
  speaker:        string;
  strokeStyle:    string;   // e.g. "solid 3px black"
  fillColor:      string;   // hex
  textColor:      string;   // hex
  fontSize:       number;   // px
  fontWeight:     'normal' | 'bold';
  position:       BubblePosition;
  /** Prompt fragment for Flux: "leave {region} clear for dialogue overlay" */
  safeZonePrompt: string;
  /** Short visual description for debugging / logs */
  visualStyle:    string;
  /**
   * COMPOSITE ("siamese") bubble: when a line is long (or a split/crossing
   * exchange), it is rendered as 2–3 joined balloons sharing one tail. Holds the
   * text segments, one per joined balloon. Absent for normal single bubbles.
   */
  composite?:     string[];
}

// ── Bubble style catalog ──────────────────────────────────────────────────────

interface BubbleStyle {
  strokeWidth: number;
  strokeColor: string;
  fillColor:   string;
  textColor:   string;
  strokeDash:  string;   // "none" | "5,3" | etc.
  fontSize:    number;
  fontWeight:  'normal' | 'bold';
  visualStyle: string;
}

const BUBBLE_STYLES: Record<BubbleType, BubbleStyle> = {
  normal:      { strokeWidth: 2,   strokeColor: '#1a1a1a', fillColor: '#ffffff', textColor: '#1a1a1a', strokeDash: 'none',  fontSize: 14, fontWeight: 'bold',   visualStyle: 'oval suave, borde negro sólido' },
  loud:        { strokeWidth: 4,   strokeColor: '#1a1a1a', fillColor: '#fffde7', textColor: '#1a1a1a', strokeDash: 'none',  fontSize: 17, fontWeight: 'bold',   visualStyle: 'bordes dentados, relleno amarillo pálido' },
  whisper:     { strokeWidth: 1.5, strokeColor: '#555555', fillColor: '#f5f5f5', textColor: '#444444', strokeDash: '5,3',   fontSize: 12, fontWeight: 'normal', visualStyle: 'borde discontinuo, trazo fino' },
  thinking:    { strokeWidth: 2,   strokeColor: '#888888', fillColor: '#fafafa', textColor: '#333333', strokeDash: '4,2',   fontSize: 13, fontWeight: 'normal', visualStyle: 'forma de nube, borde punteado' },
  evil:        { strokeWidth: 3,   strokeColor: '#1a1a1a', fillColor: '#1a1a1a', textColor: '#ff2222', strokeDash: 'none',  fontSize: 14, fontWeight: 'bold',   visualStyle: 'fondo negro, texto rojo, bordes angulares' },
  scared:      { strokeWidth: 2,   strokeColor: '#cc0000', fillColor: '#fff0f0', textColor: '#cc0000', strokeDash: '3,2',   fontSize: 13, fontWeight: 'bold',   visualStyle: 'bordes irregulares, tono rojo' },
  angry:       { strokeWidth: 3,   strokeColor: '#cc0000', fillColor: '#fff0f0', textColor: '#cc0000', strokeDash: 'none',  fontSize: 15, fontWeight: 'bold',   visualStyle: 'forma dentada, rojo y blanco' },
  off_panel:   { strokeWidth: 2,   strokeColor: '#444444', fillColor: '#f8f8f8', textColor: '#222222', strokeDash: '6,3',   fontSize: 14, fontWeight: 'bold',   visualStyle: 'borde discontinuo, cola señalando al borde' },
  weak:        { strokeWidth: 1,   strokeColor: '#aaaaaa', fillColor: '#fafafa', textColor: '#666666', strokeDash: '3,3',   fontSize: 12, fontWeight: 'normal', visualStyle: 'oval muy fino, textura débil' },
  robot:       { strokeWidth: 2,   strokeColor: '#336633', fillColor: '#e8f5e9', textColor: '#1b5e20', strokeDash: 'none',  fontSize: 13, fontWeight: 'bold',   visualStyle: 'rectangular, esquinas cuadradas, verde' },
  asymmetrical:{ strokeWidth: 2,   strokeColor: '#333333', fillColor: '#ffffff', textColor: '#1a1a1a', strokeDash: 'none',  fontSize: 14, fontWeight: 'bold',   visualStyle: 'forma irregular, asimétrica' },
  fancy:       { strokeWidth: 2,   strokeColor: '#5d4037', fillColor: '#fdf8e1', textColor: '#3e2723', strokeDash: 'none',  fontSize: 13, fontWeight: 'normal', visualStyle: 'doble borde, tono cálido, narrador' },
};

// ── Safe zone prompts ─────────────────────────────────────────────────────────

const SAFE_ZONE_HINTS: Record<BubblePosition, string> = {
  'top-left':      'upper-left corner clear for dialogue text',
  'top-right':     'upper-right corner clear for dialogue text',
  'top-center':    'top area clear for dialogue text',
  'bottom-left':   'lower-left area clear for dialogue text',
  'bottom-right':  'lower-right area clear for dialogue text',
  'bottom-center': 'bottom area clear for dialogue text',
};

// ── Position assignment ───────────────────────────────────────────────────────

/**
 * Assigns panel positions to a list of bubbles avoiding overlap.
 * Order: top-left → top-right → bottom-left → bottom-right → top-center → bottom-center
 */
const POSITION_SEQUENCE: BubblePosition[] = [
  'top-left', 'top-right',
  'bottom-left', 'bottom-right',
  'top-center', 'bottom-center',
];

function assignPosition(bubbleIndex: number, _totalInPanel: number): BubblePosition {
  return POSITION_SEQUENCE[bubbleIndex % POSITION_SEQUENCE.length];
}

// ── Bubble type decision logic ────────────────────────────────────────────────

const THINK_WORDS = [
  'pienso', 'creo', 'me pregunto', 'i think', 'i wonder', 'perhaps', 'maybe',
  'quizás', 'tal vez', 'supongo', 'imagino', 'me parece',
];

const ROBOT_MARKERS = ['[', ']', 'ERROR:', 'WARNING:', 'SISTEMA:', 'SYSTEM:'];

const WEAK_EMOTIONS   = ['tired', 'exhausted', 'dying', 'weak', 'faint', 'agony', 'cansado', 'agonía'];
const EVIL_EMOTIONS   = ['evil', 'malevolent', 'dark', 'menacing', 'sinister', 'cruel', 'malvado'];
const SCARED_EMOTIONS = ['scared', 'fear', 'terror', 'panic', 'horrified', 'miedo', 'terror', 'pánico'];
const ANGRY_EMOTIONS  = ['angry', 'rage', 'furious', 'enraged', 'wrath', 'rabia', 'ira', 'furioso'];

function decideBubbleType(
  text:    string,
  emotion: string,
  tension: number,
): BubbleType {
  const lower  = text.toLowerCase();
  const emoLow = emotion.toLowerCase();

  // Robot / mechanical speech
  if (ROBOT_MARKERS.some(m => text.includes(m))) return 'robot';

  // Thinking
  if (THINK_WORDS.some(w => lower.includes(w))) return 'thinking';

  // Weak / agonizing
  if (WEAK_EMOTIONS.some(e => emoLow.includes(e))) return 'weak';

  // Evil
  if (EVIL_EMOTIONS.some(e => emoLow.includes(e))) return 'evil';

  // Scared
  if (SCARED_EMOTIONS.some(e => emoLow.includes(e))) return 'scared';

  // Angry
  if (ANGRY_EMOTIONS.some(e => emoLow.includes(e))) return 'angry';

  // Loud — text length + punctuation signals
  const exclamationCount = (text.match(/[!¡]/g) ?? []).length;
  if (text.length > 60 || exclamationCount >= 2 || text.includes('!!!')) return 'loud';

  // Whisper — short or trailing
  if (text.length < 15 || text.includes('...') || text.includes('…')) return 'whisper';

  // High tension → asymmetrical
  if (tension > 0.8) return 'asymmetrical';

  // Default
  return 'normal';
}

// ── Composite ("siamese") bubbles ──────────────────────────────────────────────

/** Bubble types rendered as joined ovals when composite (others keep their shape). */
const COMPOSITE_TYPES: BubbleType[] = [
  'normal', 'loud', 'angry', 'whisper', 'weak', 'off_panel', 'asymmetrical', 'fancy', 'scared',
];

/**
 * Split a long line into 2–3 BALANCED segments, one per joined balloon.
 * Returns a single-element array when the text is short enough for one balloon.
 */
export function splitForComposite(text: string, maxPerBubble = 85): string[] {
  const clean = text.trim();
  if (clean.length <= maxPerBubble) return [clean];
  const n = Math.min(3, Math.ceil(clean.length / maxPerBubble));
  const target = Math.ceil(clean.length / n);
  const words = clean.split(/\s+/);
  const out: string[] = [];
  let cur: string[] = [], len = 0;
  for (const w of words) {
    cur.push(w); len += w.length + 1;
    if (len >= target && out.length < n - 1) { out.push(cur.join(' ')); cur = []; len = 0; }
  }
  if (cur.length) out.push(cur.join(' '));
  return out.filter(Boolean);
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface DecideBubbleInput {
  text:         string;
  speaker:      string;
  emotion:      string;   // e.g. "angry", "scared", "neutral"
  tension:      number;   // 0–1
  bubbleIndex:  number;   // index of this bubble within the panel (0-based)
  totalInPanel: number;   // total bubbles in this panel
  isOffPanel?:  boolean;  // speaker not visible in frame
}

/**
 * Returns a complete BubbleSpec for a single dialogue line.
 */
export function decideBubble(input: DecideBubbleInput): BubbleSpec {
  const { text, speaker, emotion, tension, bubbleIndex, totalInPanel, isOffPanel } = input;

  const type = (isOffPanel ? 'off_panel' : decideBubbleType(text, emotion, tension)) as BubbleType;
  const style    = BUBBLE_STYLES[type];
  const position = assignPosition(bubbleIndex, totalInPanel);

  // Long lines on oval-family bubbles become composite ("siamese") balloons.
  const segments = COMPOSITE_TYPES.includes(type) ? splitForComposite(text) : [text];
  const composite = segments.length > 1 ? segments : undefined;

  return {
    bubbleType:     type,
    text,
    speaker,
    strokeStyle:    `solid ${style.strokeWidth}px ${style.strokeColor}`,
    fillColor:      style.fillColor,
    textColor:      style.textColor,
    fontSize:       style.fontSize,
    fontWeight:     style.fontWeight,
    position,
    safeZonePrompt: SAFE_ZONE_HINTS[position],
    visualStyle:    style.visualStyle,
    composite,
  };
}

/** Returns bubble specs for all dialogue lines in a panel. */
export function decidePanelBubbles(
  dialogues: { text: string; speaker: string }[],
  emotion:   string,
  tension:   number,
): BubbleSpec[] {
  return dialogues.map((d, i) =>
    decideBubble({
      text:         d.text,
      speaker:      d.speaker,
      emotion,
      tension,
      bubbleIndex:  i,
      totalInPanel: dialogues.length,
    })
  );
}

/** Builds a safe-zone prompt fragment from all bubbles in a panel. */
export function buildSafeZonePrompt(bubbles: BubbleSpec[]): string {
  if (bubbles.length === 0) return '';
  const zones = [...new Set(bubbles.map(b => b.safeZonePrompt))];
  return `Leave ${zones.join(' and ')} for dialogue overlay.`;
}
