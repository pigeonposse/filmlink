/**
 * cover-types.ts — Tipos del Sistema de Diseño de Portadas
 *
 * Una portada de libro tiene tres superficies:
 *  ┌──────────────┬───────────┬──────────────┐
 *  │ CONTRAPORTADA│   LOMO    │   PORTADA    │
 *  │  (back)      │  (spine)  │   (front)    │
 *  └──────────────┴───────────┴──────────────┘
 *
 * El sistema genera cada superficie de forma independiente
 * y las ensambla en una imagen wraparound lista para imprenta.
 */

// ── Book formats (standard publishing dimensions) ─────────────────────────────

export type BookFormat =
  | 'us_trade'         // 6" × 9"  — novela comercial estándar USA
  | 'mass_market'      // 4.19" × 6.75" — bolsillo / paperback pequeño
  | 'hardcover_standard' // 6.14" × 9.21" — tapa dura estándar
  | 'a5'               // 5.83" × 8.27" — A5 europeo
  | 'a4'               // 8.27" × 11.69" — cuadernos / ediciones especiales
  | 'custom';          // dimensiones propias

export interface BookDimensions {
  /** Formato base */
  format:      BookFormat;
  /** Anchura de la portada en pulgadas (sin bleed) */
  widthIn:     number;
  /** Altura de la portada en pulgadas (sin bleed) */
  heightIn:    number;
  /** Anchura del lomo en pulgadas (calculado desde páginas × gramaje) */
  spineWidthIn: number;
  /** Páginas estimadas de la novela (para calcular lomo) */
  estimatedPages: number;
}

/** Pre-defined dimensions for each format */
export const BOOK_FORMAT_DIMS: Record<Exclude<BookFormat, 'custom'>, Omit<BookDimensions, 'spineWidthIn' | 'estimatedPages' | 'format'>> = {
  us_trade:           { widthIn: 6.00,  heightIn: 9.00  },
  mass_market:        { widthIn: 4.19,  heightIn: 6.75  },
  hardcover_standard: { widthIn: 6.14,  heightIn: 9.21  },
  a5:                 { widthIn: 5.83,  heightIn: 8.27  },
  a4:                 { widthIn: 8.27,  heightIn: 11.69 },
};

/** Spine width formula: pages × 0.00225" (for 60lb white paper) */
export function estimateSpineWidth(pages: number): number {
  return Math.max(0.25, pages * 0.00225);
}

// ── Typography specification ───────────────────────────────────────────────────

export type TypographyPersonality =
  | 'classic_serif'      // Garamond, Times — literario, elegante
  | 'bold_display'       // Impact, Bebas — thriller, acción
  | 'elegant_script'     // Playlist, Pacifico — romántico, lírico
  | 'modern_sans'        // Futura, Gill Sans — ciencia ficción, moderno
  | 'distressed'         // fuentes envejecidas — horror, misterio
  | 'handwritten'        // fuentes manuscritas — íntimo, personal
  | 'art_deco'           // fuentes geométricas — histórico, noir
  | 'fantasy_ornate';    // fuentes decorativas — fantasía, épica

export interface CoverTypography {
  titlePersonality:    TypographyPersonality;
  titleSizePt:         number;      // puntos tipográficos
  titleColor:          string;      // hex
  titleOutlineColor:   string;      // hex — "none" si no lleva
  titlePlacement:      'top' | 'center' | 'bottom';
  titleAlignment:      'left' | 'center' | 'right';

  authorPersonality:   TypographyPersonality;
  authorSizePt:        number;
  authorColor:         string;
  authorPlacement:     'above_title' | 'below_title' | 'bottom';

  tagline?:            string;      // frase corta para portada
  taglinePersonality?: TypographyPersonality;
  taglineSizePt?:      number;

  synopsisPersonality: TypographyPersonality;
  synopsisSizePt:      number;
  synopsisColor:       string;

  spineLayout:         'vertical_title_author' | 'vertical_title_only' | 'horizontal';
}

// ── Color palette ─────────────────────────────────────────────────────────────

export interface CoverColorPalette {
  primary:    string;   // color dominante de la portada
  secondary:  string;   // color de apoyo
  accent:     string;   // color de acento (título, detalles)
  background: string;   // fondo de contraportada y lomo
  text:       string;   // color del texto general
}

// ── Cover illustration concept ────────────────────────────────────────────────

export interface CoverIllustrationConcept {
  /** Main visual: what scene/character/symbol goes on the front */
  frontConcept:    string;
  /** Camera and composition directive for Flux */
  composition:     string;
  /** Zones to leave clear for title text */
  clearZones:      string;
  /** Back cover: background texture/scene (usually muted) */
  backConcept:     string;
  /** Style directive: art style, rendering, mood */
  styleDirective:  string;
  /** Reference image URLs (user-supplied) */
  referenceImages: string[];
}

// ── Novel analysis for cover ───────────────────────────────────────────────────

export interface NovelCoverAnalysis {
  /** Extracted title (from text or user-supplied) */
  title:               string;
  /** Extracted author name */
  author:              string;
  /** Confirmed genre */
  genre:               string;
  /** Detected language */
  language:            string;
  /** Estimated page count from word count */
  estimatedPages:      number;
  /** The single most visual, cover-worthy moment of the story */
  keyVisualMoment:     string;
  /** Protagonist description for cover illustration */
  protagonistDesc:     string;
  /** Setting description for cover background */
  settingDesc:         string;
  /** Overall tone (0=light/hopeful, 1=dark/heavy) */
  toneScore:           number;
  /** Narrative intensity (0=quiet, 1=explosive) */
  intensityScore:      number;
  /** 3-5 key thematic symbols in the story */
  thematicSymbols:     string[];
  /** Auto-generated synopsis (used if user doesn't provide their own) */
  autoSynopsis:        string;
  /** Typography recommendation derived from genre + tone */
  typography:          CoverTypography;
  /** Color palette recommendation */
  colorPalette:        CoverColorPalette;
  /** Illustration concept */
  illustrationConcept: CoverIllustrationConcept;
}

// ── Cover generation config (API input) ───────────────────────────────────────

export interface CoverGenerationConfig {
  /** Full novel text */
  manuscriptText:     string;
  /** User-confirmed genre (overrides auto-detection) */
  confirmedGenre:     string;
  /** User's own synopsis for the back cover (optional — uses auto if not provided) */
  customSynopsis?:    string;
  /** Book format / dimensions */
  bookFormat:         BookFormat;
  /** Custom dimensions (only if bookFormat === 'custom') */
  customDimensions?:  { widthIn: number; heightIn: number };
  /** Reference illustration URLs (user-supplied) */
  referenceImages?:   string[];
  /** Language override */
  language?:          string;
  /** Author name (if not detected) */
  authorName?:        string;
}

// ── Cover generation result ───────────────────────────────────────────────────

export interface CoverGenerationResult {
  /** Full wraparound cover (front + spine + back) as PNG Buffer */
  wraparoundBuffer:   Buffer;
  /** Front cover only as PNG Buffer */
  frontCoverBuffer:   Buffer;
  /** Back cover only as PNG Buffer */
  backCoverBuffer:    Buffer;
  /** Spine only as PNG Buffer */
  spineBuffer:        Buffer;
  /** Analysis used to generate (for transparency / report) */
  analysis:           NovelCoverAnalysis;
  /** Dimensions of the final wraparound image in pixels */
  dimensions:         { totalWidth: number; height: number; frontWidth: number; spineWidth: number; backWidth: number };
  /** Flux prompts used (for debugging) */
  prompts:            { front: string; back: string };
}
