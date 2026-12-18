/**
 * document-facts.ts — the normalized fact set produced once per document.
 *
 * This is the neutral substrate every domain lens (narrative / cinema / poetry)
 * reads from. Extract once, view through many lenses. It is deliberately a
 * SUPERSET: prose/script documents fill `chunks`; verse documents fill `poems`;
 * `styleDNA` is filled on demand for the generators (style-cloning).
 */

import type { DocumentFormat } from './format';
import type { VerseUnit, ChapterMark } from './chunking';

/** A named character as observed in one chunk. */
export interface ChunkCharacter {
  name: string;
  role: string; // their function / how they appear in this section
}

/** A dramatically significant event in one chunk. */
export interface ChunkEvent {
  estimatedPage: number;
  event: string;
  tension: number; // 0-100
}

/** A scene that reads like a structural or emotional turning point. */
export interface ChunkScene {
  title: string;
  description: string;
  purpose: string;
  tension: number; // 0-100
}

/**
 * Per-chunk extracted facts. Superset across lenses:
 *  - narrative: characters, events, settings, subplotHints, pivotalScenes
 *  - cinema:    events (tension), pivotalScenes, settings, dialogueNotes
 *  - poetry:    images, symbols, themeHints, proseObservations
 */
export interface ChunkFacts {
  index: number;
  startPage: number;
  endPage: number;
  characters: ChunkCharacter[];
  events: ChunkEvent[];
  settings: string[];        // places/locations + brief atmosphere
  subplotHints: string[];    // secondary threads detected here
  proseObservations: string; // voice, rhythm, word choice
  themeHints: string[];      // thematic motifs with evidence
  strengths: string[];       // craft strengths of this section (narrative lens)
  weaknesses: string[];      // craft weaknesses of this section (narrative lens)
  images: string[];          // vivid sensory images (poetry lens on prose)
  symbols: string[];         // symbolic / metaphoric elements
  dialogueNotes: string;     // how dialogue works in this section
  pivotalScenes: ChunkScene[];
  avgTension: number;        // 0-100 honest average for this section
}

/**
 * Author "style DNA" — the voice fingerprint used both to PRESERVE voice
 * (proofreader) and to IMITATE it (generators). Unifies the old
 * `DetectedNovelStyle` (style-detector) and `StyleDna` (style-proofreader).
 */
export interface StyleDNA {
  language:            string;
  register:            string;   // formal / colloquial / literary / …
  sentence_rhythm:     string;
  punctuation_style:   string;
  pov_and_tense:       string;
  dialogue_style:      string;
  paragraph_structure: string;
  idiosyncrasies:      string[]; // deliberate non-standard choices to keep
  voice_notes:         string;   // written AS instructions for continuation
  closest_author:      string;   // nearest match from the author database (may be '')
  genre:               string;
}

/** Everything known about a document after a single extraction pass. */
export interface DocumentFacts {
  format:    DocumentFormat;
  language:  string;
  wordCount: number;
  pageCount: number;

  /** Filled for prose & script documents. */
  chunks: ChunkFacts[];

  /** Detected chapter headings (best-effort; empty if none found). */
  chapters?: ChapterMark[];

  /** Filled for verse documents. */
  poems?: VerseUnit[];

  /** Filled on demand (generators / proofreader). */
  styleDNA?: StyleDNA;

  /** Extraction coverage 0-1 (chunks successfully analysed / total). */
  coverage: number;
}
