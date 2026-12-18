/**
 * style-detector.ts — Manuscript Style Analyzer
 *
 * Analyzes an existing manuscript fragment and returns:
 *   • The closest matching author style from our 65-author database
 *   • Detected genre, characters, and themes
 *   • Estimated story progress (0.0–1.0) to know which beats remain
 *   • Voice notes so continuation prompts preserve the author's tone
 *   • Synopsis of what's already written
 */

import { callClaude }      from '@/lib/services/ai-client';
import { parseJSON }       from '@/lib/utils/parse-json';
import { listAuthorNames } from './author-styles';
import { BEATS }           from './beat-structure';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DetectedNovelStyle {
  /** Key into AUTHOR_STYLES — e.g. "Franz Kafka" */
  closestAuthor:  string;
  /** Detected or inferred genre slug */
  genre:          string;
  /** Characters extracted from the manuscript */
  characters:     { name: string; role: string; arc: string }[];
  /** Central themes detected (2–4 items) */
  themes:         string[];
  /**
   * Estimated story progress 0.0–1.0.
   * 0.0 = barely started, 1.0 = finished.
   * Used to compute which STC beats remain.
   */
  storyProgress:  number;
  /**
   * Prose style description for use in continuation prompts.
   * Written as instructions: "Use short declarative sentences…"
   */
  voiceNotes:     string;
  /** 2–3 sentence synopsis of what has been written */
  synopsis:       string;
  /** Last meaningful scene: setting + characters + mood */
  lastScene:      string;
  /** Detected language ('es' | 'en' | other) */
  language:       string;
  /** Inferred or detected novel title (may be empty) */
  detectedTitle:  string;
}

// ── Detector ──────────────────────────────────────────────────────────────────

/**
 * Analyzes up to the first 6 000 words + last 1 000 words of the manuscript.
 * Sending the entire text for very long documents wastes tokens — head+tail
 * captures style, characters, and story position well.
 */
function buildAnalysisWindow(text: string): string {
  const words = text.split(/\s+/);
  if (words.length <= 8000) return text;

  const head = words.slice(0, 6000).join(' ');
  const tail = words.slice(-1000).join(' ');
  return `${head}\n\n[…texto omitido…]\n\n${tail}`;
}

export async function detectNovelStyle(
  text: string,
): Promise<DetectedNovelStyle> {
  const authorList = listAuthorNames().join(', ');
  const window     = buildAnalysisWindow(text);

  const prompt = `You are a literary analyst. Analyze this manuscript fragment carefully.

MANUSCRIPT:
"""
${window}
"""

AVAILABLE AUTHORS (you MUST pick one from this exact list):
${authorList}

Return ONLY a valid JSON object (no markdown, no code fences):
{
  "closestAuthor": string (exact name from the list above — the author whose style this most resembles),
  "genre": string (one of: literary_fiction, magical_realism, thriller, mystery, horror, sci_fi, fantasy, romance, historical_fiction, noir, cyberpunk, dystopian, contemporary, philosophical_fiction, western, dark_fantasy, romantasy, post_apocalyptic),
  "characters": [
    { "name": string, "role": string (hero/mentor/antagonist/ally/other), "arc": string (1 sentence about their journey so far) }
  ],
  "themes": [string] (2-4 central themes as short phrases, e.g. "la memoria como traición"),
  "storyProgress": number (0.0–1.0 — how much of the story arc is complete: 0.0=just started, 0.25=end of Act1, 0.5=midpoint, 0.75=near climax, 1.0=finished),
  "voiceNotes": string (3-5 sentences describing the writing style AS INSTRUCTIONS for continuing it, e.g. "Use second person. Keep sentences under 15 words. Avoid adverbs. The narrator is unreliable…"),
  "synopsis": string (2-3 sentences: what has happened so far, where characters are emotionally),
  "lastScene": string (1-2 sentences: the most recent setting, who is present, the mood),
  "language": string ("es", "en", or ISO code),
  "detectedTitle": string (if a title is evident from the text, otherwise empty string)
}`;

  let raw = '{}';
  try {
    raw = await callClaude({ prompt, max_tokens: 2000 });
  } catch {
    // Return safe fallback if API fails
  }

  const parsed: Partial<DetectedNovelStyle> = parseJSON<Partial<DetectedNovelStyle>>(raw) ?? {};

  return {
    closestAuthor: parsed.closestAuthor ?? 'Gabriel García Márquez',
    genre:         parsed.genre         ?? 'literary_fiction',
    characters:    parsed.characters    ?? [],
    themes:        parsed.themes        ?? [],
    storyProgress: clamp(typeof parsed.storyProgress === 'number' ? parsed.storyProgress : 0.0, 0, 0.95),
    voiceNotes:    parsed.voiceNotes    ?? 'Maintain the narrative style of the uploaded text.',
    synopsis:      parsed.synopsis      ?? '',
    lastScene:     parsed.lastScene     ?? '',
    language:      parsed.language      ?? 'es',
    detectedTitle: parsed.detectedTitle ?? '',
  };
}

// ── Beat continuation helpers ─────────────────────────────────────────────────

/**
 * Given a story progress (0–1), return the index of the first beat
 * that has not yet been written.  The minimum returned is 1 (always
 * generate at least one beat).
 */
export function firstRemainingBeatIndex(storyProgress: number): number {
  for (let i = 0; i < BEATS.length; i++) {
    const beatStartFraction = BEATS[i].pageStart / 110;
    if (beatStartFraction >= storyProgress) return i;
  }
  // Everything seems written — still generate the Final Image
  return BEATS.length - 1;
}

/**
 * Human-readable label for a story progress value.
 */
export function progressLabel(progress: number): string {
  if (progress < 0.10) return 'inicio de la historia';
  if (progress < 0.25) return 'final del Acto I';
  if (progress < 0.50) return 'Acto II — primera mitad';
  if (progress < 0.75) return 'Acto II — segunda mitad';
  if (progress < 0.90) return 'inicio del Acto III';
  return 'casi concluida';
}

// ── Util ──────────────────────────────────────────────────────────────────────

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
