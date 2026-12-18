/**
 * scene-extraction.ts — the EXACT novel passage is the primary reference.
 *
 * The old pipeline illustrated from second-hand summaries ("Joseph attacks the
 * king…") produced by the chunk extractor — interpretation on top of
 * interpretation, so wrong elements leaked into the image and the real text
 * was never consulted again.
 *
 * This module goes back to the SOURCE: given the selected high-tension point,
 * it takes the novel's literal fragment and extracts PURE FACTS from it —
 * exactly who is present doing what, the setting as literally described, the
 * frozen moment as a textual quote, and explicit exclusions (what surrounds
 * the moment but must NOT be painted). Everything else in the novel is voided.
 */

import { callClaudeJSON }  from '@/lib/services/ai-client';
import { langInstruction } from '@/lib/services/prompt-quality';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SceneFactCharacter {
  name: string;
  action: string;      // the literal verb/action from the text
  emotion: string;     // as expressed in the text (or "no expresada")
  position: string;    // where they are, per the text
}

export interface SceneFacts {
  /** The literal fragment this scene was extracted from. */
  fragment: string;
  characters: SceneFactCharacter[];
  setting: {
    location: string;
    time: string;
    lighting: string;     // ONLY what the text states (or "no descrita")
    materials: string[];  // stone, iron, fire… as mentioned
  };
  frozen_moment: {
    quote: string;        // the textual sentence(s) of the exact instant
    description: string;  // that instant restated in one visual sentence
    before: string;       // what happens just before (context — NOT painted)
    after: string;        // what happens just after (context — NOT painted)
  };
  /**
   * Recurring visual subjects this instant contains — a forest, a portrait, a
   * sword, a house. Named so the collection can keep them consistent: the
   * forest of chapter 1 must look like the forest of chapter 12.
   */
  key_elements?: { name: string; description: string }[];
  /** Explicit exclusions: present in the chapter but NOT in this instant. */
  exclusions: string[];
}

// ── Extraction ────────────────────────────────────────────────────────────────

const MAX_FRAGMENT = 6000; // chars — a scene-sized passage, never a whole act

/**
 * Extract literal facts from the novel fragment containing the selected point.
 * The model is forbidden to invent: every fact must come from the words given.
 */
export async function extractSceneFacts(
  fragment: string,
  pointTitle: string,
  pointDescription: string,
  lang = 'es',
): Promise<SceneFacts> {
  const text = fragment.slice(0, MAX_FRAGMENT);

  const res = await callClaudeJSON<Omit<SceneFacts, 'fragment'>>({
    label: 'scene-extraction/facts',
    max_tokens: 3000,
    prompt: `${langInstruction(lang)}

You are extracting LITERAL FACTS from a novel passage so an illustrator can
paint ONE exact instant of it. Zero interpretation, zero invention: every fact
must be supported by the words below. If the text does not state something
(lighting, time, an emotion), say so explicitly instead of inventing it.

THE PASSAGE (the only source of truth):
"""
${text}
"""

THE MOMENT TO FREEZE (selected as the passage's peak):
Title: ${pointTitle}
Summary: ${pointDescription}

Rules:
- "characters": ONLY people physically present in the frozen instant, with the
  literal action, expressed emotion and position the text gives them.
- "frozen_moment.quote": copy the exact sentence(s) of the instant from the
  passage, verbatim.
- "before"/"after": one line each of what surrounds the instant — so the
  illustrator knows what NOT to paint.
- "key_elements": places, objects and motifs with visual weight that could
  RECUR elsewhere in the work — a forest, a house, a portrait, a weapon. Name
  them as the text names them. This is what keeps the same forest looking like
  itself across chapters, so err towards naming one rather than none.
- "exclusions": characters, objects and events that appear in the passage but
  are NOT part of this exact instant.

Return ONLY valid JSON:
{
  "characters": [ { "name": "", "action": "literal action", "emotion": "as expressed or 'no expresada'", "position": "per the text" } ],
  "setting": { "location": "", "time": "as stated or 'no descrita'", "lighting": "ONLY what the text states, or 'no descrita'", "materials": ["mentioned materials"] },
  "frozen_moment": { "quote": "verbatim from the passage", "description": "the instant in one visual sentence", "before": "", "after": "" },
  "key_elements": [ { "name": "the recurring subject as the text names it (a forest, a portrait, a sword)", "description": "how the text describes it, literally" } ],
  "exclusions": ["what is in the passage but NOT in this instant"]
}`,
  });

  return { fragment: text, ...res };
}

/**
 * Locate the fragment of the full text a chunk-indexed point belongs to.
 * Re-chunks with the SAME strategy used by extraction, so indexes align.
 */
export function fragmentForChunk(chunks: string[], chunkIndex: number, pad = 1): string {
  const lo = Math.max(0, chunkIndex - 0);
  const hi = Math.min(chunks.length - 1, chunkIndex + (pad - 1));
  return chunks.slice(lo, hi + 1).join('\n');
}
