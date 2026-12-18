/**
 * professional-assessment.ts — the deep "professional axes" of a literary work.
 *
 * Covers the assessment dimensions a professional report must include and that
 * the core analysis did not yet break out on their own: climax & resolution,
 * suspense/anticipation/payoff, recurring motifs & symbols, time handling,
 * prose balance (description vs action vs dialogue), literary devices,
 * originality, internal coherence, emotional & intellectual impact, and
 * artistic/commercial/literary value (scored 0–100).
 *
 * Shared by the narrative and cinema lenses: each builds a digest of its work
 * and calls buildProfessionalAssessment().
 */

import { callClaude } from '@/lib/services/ai-client';
import { parseJSON }  from '@/lib/utils/parse-json';

export interface ProfessionalAssessment {
  climax_resolution:    string;   // how the climax lands and how the work resolves
  suspense_payoff:      string;   // how anticipation is built and paid off (or not)
  recurring_motifs:     string;   // motifs, symbols and recurring images and their meaning
  time_handling:        string;   // linear / non-linear / flashbacks / flashforwards
  prose_balance:        string;   // balance of description vs action vs dialogue
  literary_devices:     string;   // rhetorical figures and literary resources used
  originality:          string;   // how fresh the premise, voice and execution are
  internal_coherence:   string;   // whether every element holds together as a whole
  impact:               string;   // emotional and intellectual impact on the reader
  value:                string;   // artistic / literary / commercial value
  scores: {                       // 0–100, for a small comparative bar chart
    originality: number;
    coherence:   number;
    impact:      number;
    commercial:  number;
  };
}

const LANG_NAME: Record<string, string> = { es: 'Spanish', en: 'English', fr: 'French', ca: 'Catalan', pt: 'Portuguese' };

/**
 * Build the professional assessment from a digest of the work's signals
 * (synopsis, characters, themes, structure, voice…). One focused call.
 */
export async function buildProfessionalAssessment(digest: string, lang = 'es'): Promise<ProfessionalAssessment | null> {
  const langName = LANG_NAME[lang] ?? 'Spanish';
  const prompt = `You are a senior literary critic and developmental editor writing the professional-assessment section of a paid report. From the digest of the work below, assess each axis with specific, substantiated judgement (reference concrete elements of the work, never generic filler). Be honest about weaknesses. Write ALL prose in ${langName}.

WORK DIGEST:
"""
${digest}
"""

Return ONLY a valid JSON object (no markdown fences):
{
  "climax_resolution": "2-3 sentences: how the climax lands and how the work resolves; is the resolution earned?",
  "suspense_payoff": "2-3 sentences: how anticipation/tension is built and whether the payoffs satisfy",
  "recurring_motifs": "2-3 sentences: motifs, symbols and recurring images, and what they mean in the work",
  "time_handling": "1-2 sentences: linear / non-linear / flashbacks / flashforwards and how well it serves the story",
  "prose_balance": "1-2 sentences: the balance of description vs action vs dialogue and its effect on pace",
  "literary_devices": "1-2 sentences: the rhetorical figures and literary resources used and how effectively",
  "originality": "2 sentences: how fresh the premise, voice and execution are versus the genre",
  "internal_coherence": "2 sentences: whether every element holds together as a unified whole; name any breaks",
  "impact": "2 sentences: the emotional and intellectual impact on the reader",
  "value": "2 sentences: the artistic, literary and commercial value and where it could sit in the market",
  "scores": { "originality": 0-100, "coherence": 0-100, "impact": 0-100, "commercial": 0-100 }
}`;

  try {
    const raw = await callClaude({ prompt, max_tokens: 3500 });
    const parsed = parseJSON<ProfessionalAssessment>(raw);
    if (parsed && parsed.scores) return parsed;
    console.error('[professional-assessment] parse failed. Preview:', raw.slice(0, 300));
    return null;
  } catch (err) {
    console.error('[professional-assessment] failed:', (err as Error).message);
    return null;
  }
}
