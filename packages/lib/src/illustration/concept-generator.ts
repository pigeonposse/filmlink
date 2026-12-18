/**
 * concept-generator.ts — the VISUAL CONCEPT: create, never copy.
 *
 * The generator's failure mode was binary: either it ignored the references
 * (house style) or it traced them (the user's knight painted into every
 * scene). The missing piece is the layer in between: a VISUAL CONCEPT — an
 * abstract visual idea derived from the narrative moment, executed in the
 * canon's technique.
 *
 *   Text:    "he enters the hall and sees the empty throne"
 *   Idea:    "absent power"
 *   Concept: "hollow composition + light with no centre + lines converging
 *             on nothing"
 *
 * The image model receives the concept (WHAT idea to communicate and HOW,
 * spatially and chromatically) + the canon (the technique) + the literal
 * scene facts (the ground truth) — and is instructed to CREATE.
 */

import { callClaudeJSON }  from '@/lib/services/ai-client';
import { langInstruction } from '@/lib/services/prompt-quality';
import type { CanonStyle } from '@/lib/extraction/canonical-style';
import type { SceneFacts } from './scene-extraction';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface VisualConcept {
  /** One sentence: the visual idea this image exists to communicate. */
  concept_statement: string;
  visual_translation: {
    composition: string;     // how space is organised to serve the idea
    color_strategy: string;  // how the palette carries the emotion
    form_treatment: string;  // sharp vs round, dense vs empty
    movement_flow: string;   // where the energy runs, where the eye goes
  };
  mandatory: {
    elements: string[];      // what MUST be present for the idea to land
    mood: string;
    narrative: string;       // the story this single frame tells
  };
  /** Patterns to draw from the canon/satellites WITHOUT copying them. */
  inspiration_patterns: { take: string; avoid: string; reason: string }[];
}

// ── Generation ────────────────────────────────────────────────────────────────

export async function generateVisualConcept(
  facts: SceneFacts,
  canon: CanonStyle | undefined,
  workTheme: string,
  lang = 'es',
): Promise<VisualConcept> {
  const canonHint = canon
    ? `THE COLLECTION'S CANON TECHNIQUE (the concept will be executed in it):\n${JSON.stringify(canon.immutable).slice(0, 1200)}`
    : '';

  return callClaudeJSON<VisualConcept>({
    label: 'concept-generator/visual-concept',
    max_tokens: 2500,
    prompt: `${langInstruction(lang)}

You are a visual concept artist. Turn ONE narrative instant into a VISUAL
CONCEPT — an abstract visual idea that, when painted, communicates the
instant's meaning. A concept is NOT a list of things to draw; it is HOW the
image works (space, colour, form, movement) to make the viewer FEEL the moment.

Example:
  Text:    "he enters the hall and sees the empty throne"
  Idea:    "absent power"
  Concept: "hollow composition, light with no centre, lines converging on nothing"

THE INSTANT (literal facts from the novel — the ground truth):
Frozen moment: "${facts.frozen_moment.quote.slice(0, 500)}"
Visual restatement: ${facts.frozen_moment.description}
Characters present: ${facts.characters.map(c => `${c.name} (${c.action}, ${c.emotion})`).join('; ') || 'ninguno'}
Setting: ${facts.setting.location} — lighting per text: ${facts.setting.lighting}
WORK THEME: ${workTheme}
${canonHint}

Rules:
- The concept serves THIS instant, not a generic cover.
- mandatory.elements: only what the idea NEEDS (3-5 items max, drawn from the
  facts — never invent characters or objects absent from the instant).
- inspiration_patterns: what to TAKE from the canon technique (how it handles
  contrast, texture, light) and what to AVOID copying (exact subjects, poses,
  compositions of any reference).

Return ONLY valid JSON:
{
  "concept_statement": "one sentence — the visual idea",
  "visual_translation": { "composition": "", "color_strategy": "", "form_treatment": "", "movement_flow": "" },
  "mandatory": { "elements": [""], "mood": "", "narrative": "" },
  "inspiration_patterns": [ { "take": "", "avoid": "", "reason": "" } ]
}`,
  });
}
