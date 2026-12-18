/**
 * elevation.ts — targeted "how to strengthen your work" recommendations.
 *
 * The analysis already knows every weight: chapter scores, tension valleys, flat
 * subplots, under-used characters. This turns those WEAK SIGNALS into concrete,
 * actionable editorial advice tied to the specific weak point — not generic
 * praise. E.g. "raise the stakes in chapter 7", "withhold this reveal", "give
 * character X more presence in act II", "make this beat more radical".
 *
 * Shared by the narrative and cinema lenses: each builds its own weak-signal
 * digest and calls buildElevationPlan().
 */

import { callClaude } from '@/lib/services/ai-client';
import { parseJSON }  from '@/lib/utils/parse-json';

export interface ElevationPoint {
  location:       string;                    // where: chapter / act / subplot / character
  issue:          string;                    // what is weak and why
  recommendation: string;                    // exactly what to do to strengthen it
  technique:      string;                    // the narrative lever (raise stakes, withhold info, radicalise…)
  priority:       'alta' | 'media' | 'baja';
}

export interface ElevationPlan {
  summary: string;          // the dominant weakness pattern + how to lift the work
  points:  ElevationPoint[];
}

const LANG_NAME: Record<string, string> = { es: 'Spanish', en: 'English', fr: 'French', ca: 'Catalan', pt: 'Portuguese' };

/**
 * Turn a digest of WEAK SIGNALS into a prioritised, concrete elevation plan.
 * One focused call — the model only reasons about how to strengthen the weak
 * points, so the advice is specific and editorial, never generic.
 */
export async function buildElevationPlan(weakSignals: string, lang = 'es'): Promise<ElevationPlan | null> {
  const langName = LANG_NAME[lang] ?? 'Spanish';
  const prompt = `You are a senior developmental editor. Below are the WEAK SIGNALS detected in a work — the low-tension stretches, the weakest chapters/sequences, the flat subplots, the under-used characters. For EACH meaningful weak point, give ONE concrete, actionable way to STRENGTHEN it. Be specific and editorial — name the lever and what exactly to change. Examples of the register expected: "raise the stakes by making the failure irreversible in chapter 7", "withhold the reveal here so the midpoint hits harder", "give character X an active goal in act II instead of reacting", "make this confrontation more radical — let the protagonist cross a line", "thin out the exposition in this scene so the tension survives".

Do NOT be generic ("improve pacing"). Tie every recommendation to its specific location and give the precise move.

Write ALL text in ${langName}.

WEAK SIGNALS:
"""
${weakSignals}
"""

Return ONLY a valid JSON object (no markdown fences):
{
  "summary": "1-2 sentences: the dominant weakness pattern and the single biggest opportunity to elevate the work",
  "points": [
    {
      "location": "the exact place: e.g. 'Capítulo 7', 'Acto II — punto medio', 'Trama de Iris', 'Personaje: Volkov'",
      "issue": "what is weak here and why it costs the reader (1 sentence)",
      "recommendation": "the precise change to make — concrete and actionable (1-2 sentences)",
      "technique": "the narrative lever in 2-4 words: e.g. 'subir la apuesta', 'retener información', 'radicalizar el conflicto', 'cruzar tramas', 'dar objetivo activo'",
      "priority": "alta | media | baja"
    }
    ... 5-8 points, ordered by priority (alta first)
  ]
}`;

  try {
    const raw = await callClaude({ prompt, max_tokens: 4000 });
    const plan = parseJSON<ElevationPlan>(raw);
    if (plan && Array.isArray(plan.points) && plan.points.length) return plan;
    console.error('[elevation] parse failed or empty. Preview:', raw.slice(0, 300));
    return null;
  } catch (err) {
    console.error('[elevation] failed:', (err as Error).message);
    return null;
  }
}
