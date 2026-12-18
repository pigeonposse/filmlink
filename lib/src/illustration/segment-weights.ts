/**
 * segment-weights.ts — measure how action, description and dialogue INTERACT.
 *
 * WHY THIS EXISTS
 * The prose parser can tell dialogue from narration typographically, and I said
 * that was the honest limit: separating "action" from "description" needs to
 * understand the verbs, not the layout, so a deterministic parser guessing at it
 * would produce confident labels that are wrong.
 *
 * That was the right conclusion about a PARSER and the wrong conclusion about
 * the problem. In a novel the three are interwoven inside one paragraph — "Ana
 * corrió por el pasillo oscuro. —¿Dónde estás?— gritó" is action and
 * description and dialogue at once — so the answer is not to separate them
 * harder. It is to score all three where they sit and describe how they relate.
 *
 * WHAT THE RELATIONSHIP BUYS
 * The relationship is the part that changes the picture. Action followed by
 * dialogue is two frames; action DURING dialogue is one frame that has to carry
 * a body in motion and a face mid-sentence. Knowing which of those a segment is
 * decides both how many illustrations it earns and what has to be inside them —
 * which no amount of scoring the components separately would tell you.
 */

import { callClaudeJSON } from '@/lib/services/ai-client';
import { parseProse, type ProseElement } from '@/lib/utils/prose-parser';

export type RelationshipType =
  | 'action_then_dialogue'
  | 'dialogue_then_action'
  | 'action_during_dialogue'
  | 'description_dominant'
  | 'dialogue_dominant'
  | 'action_dominant'
  | 'balanced';

export interface SegmentComponents {
  action: { score: number; summary: string; key_verbs: string[]; intensity: string };
  description: { score: number; summary: string; sensory: string[] };
  dialogue: { score: number; speaker: string; line: string; charge: string };
}

export interface SegmentWeight {
  id: string;
  /** The passage this was measured from, verbatim. */
  raw: string;
  components: SegmentComponents;
  relationship: {
    type: RelationshipType;
    balance: string;
    rhythm: string;
    /** 0-10. How much there is to SEE. Drives the illustration budget. */
    visual_potential: number;
    explanation: string;
  };
  /** How many illustrations this segment justifies. */
  recommended_frames: number;
}

/**
 * Frames a segment earns, from its visual potential and what kind of segment
 * it is.
 *
 * Simultaneity is deliberately worth LESS than sequence: action during dialogue
 * is one charged image, while action followed by dialogue is genuinely two
 * moments. Scoring them the same would inflate every busy paragraph.
 */
export function framesForSegment(w: {
  visual_potential: number;
  type: RelationshipType;
}): number {
  const vp = Math.max(0, Math.min(10, w.visual_potential));
  if (vp < 4) return 0;                       // nothing worth drawing
  const base = vp >= 9 ? 3 : vp >= 7 ? 2 : 1;

  switch (w.type) {
    case 'action_then_dialogue':
    case 'dialogue_then_action':
      return base + 1;                        // two distinct moments
    case 'action_during_dialogue':
      return base;                            // one image, densely loaded
    case 'description_dominant':
      return Math.max(1, base - 1);           // atmosphere, not event
    default:
      return base;
  }
}

/**
 * Group paragraphs into segments worth measuring.
 *
 * A single paragraph is usually too small to have a relationship at all, so
 * paragraphs are grouped until they carry enough words to contain one.
 */
export function segmentProse(elements: ProseElement[], targetWords = 120): string[] {
  const segments: string[] = [];
  let cur: string[] = [];
  let words = 0;

  for (const el of elements) {
    if (el.type === 'blank') continue;
    if (el.type === 'chapter_heading' || el.type === 'scene_break') {
      // A heading or a break ends the segment: a relationship never spans one.
      if (cur.length) { segments.push(cur.join('\n\n')); cur = []; words = 0; }
      continue;
    }
    cur.push(el.text);
    words += el.words;
    if (words >= targetWords) { segments.push(cur.join('\n\n')); cur = []; words = 0; }
  }
  if (cur.length) segments.push(cur.join('\n\n'));
  return segments;
}

type Raw = Omit<SegmentWeight, 'id' | 'raw' | 'recommended_frames'> & { recommended_frames?: number };

const num = (v: unknown, d: number) =>
  (typeof v === 'number' && isFinite(v) ? Math.max(0, Math.min(10, v)) : d);

/**
 * Measure one segment.
 *
 * The prompt insists the components are NOT to be separated — only scored where
 * they sit — because forcing a split is what produces the wooden "action:
 * running / description: corridor" breakdown that loses the fact they are the
 * same sentence.
 */
export async function weighSegment(
  segment: string,
  id: string,
  langName = 'the source language',
): Promise<SegmentWeight> {
  const res = await callClaudeJSON<Raw>({
    label: `segment-weights/${id}`,
    max_tokens: 1800,
    prompt: `You are an analyst of visual storytelling in prose.
Write every text value in ${langName}.

Measure how ACTION, DESCRIPTION and DIALOGUE relate in this passage.

RULES
- Do NOT force them apart. In prose they are interwoven inside the same
  sentence; score each where it sits and say how they interact.
- Score intensity, not presence. A passage can be all three at once.
- The relationship is the point. Action FOLLOWED BY dialogue is two moments;
  action DURING dialogue is one moment carrying both.
- visual_potential is how much there is to SEE, not how important the passage
  is to the plot. A quiet, gorgeous landscape can outscore a plot twist
  delivered over the phone.

PASSAGE:
"""
${segment.slice(0, 2400)}
"""

Return ONLY valid JSON:
{
  "components": {
    "action":      { "score": 0-10, "summary": "what physically happens", "key_verbs": ["the verbs carrying it"], "intensity": "low|medium|high" },
    "description": { "score": 0-10, "summary": "what is evoked", "sensory": ["visual","auditory","tactile","olfactory","kinaesthetic"] },
    "dialogue":    { "score": 0-10, "speaker": "who speaks, or empty", "line": "the key line, or empty", "charge": "the emotion it carries, or empty" }
  },
  "relationship": {
    "type": "action_then_dialogue|dialogue_then_action|action_during_dialogue|description_dominant|dialogue_dominant|action_dominant|balanced",
    "balance": "which components dominate, in words",
    "rhythm": "how it reads — fast and tense, slow and heavy…",
    "visual_potential": 0-10,
    "explanation": "why the interaction works the way it does"
  }
}`,
  });

  const c = res.components ?? ({} as SegmentComponents);
  const r = res.relationship ?? ({} as SegmentWeight['relationship']);
  const type = (r.type ?? 'balanced') as RelationshipType;
  const visual_potential = num(r.visual_potential, 5);

  return {
    id,
    raw: segment,
    components: {
      action: {
        score: num(c.action?.score, 5),
        summary: c.action?.summary ?? '',
        key_verbs: c.action?.key_verbs ?? [],
        intensity: c.action?.intensity ?? 'medium',
      },
      description: {
        score: num(c.description?.score, 5),
        summary: c.description?.summary ?? '',
        sensory: c.description?.sensory ?? [],
      },
      dialogue: {
        score: num(c.dialogue?.score, 0),
        speaker: c.dialogue?.speaker ?? '',
        line: c.dialogue?.line ?? '',
        charge: c.dialogue?.charge ?? '',
      },
    },
    relationship: {
      type,
      balance: r.balance ?? '',
      rhythm: r.rhythm ?? '',
      visual_potential,
      explanation: r.explanation ?? '',
    },
    recommended_frames: framesForSegment({ visual_potential, type }),
  };
}

/**
 * Weigh a set of ALREADY-SELECTED passages.
 *
 * Deliberately not "weigh the whole novel": a segment is ~120 words, so a
 * 90 000-word manuscript is some 750 of them, and one call each would cost more
 * than the illustrations themselves. The selector already narrows the book to
 * its strongest moments by tension and spacing; this measures those candidates
 * properly, which is where the extra precision actually changes a picture.
 *
 * A passage that fails to score is kept rather than dropped — losing an
 * illustration because its analysis timed out would be the worst possible
 * trade.
 */
export async function weighCandidates(
  passages: { id: string; text: string }[],
  langName?: string,
  concurrency = 3,
): Promise<Map<string, SegmentWeight>> {
  const out = new Map<string, SegmentWeight>();
  let next = 0;

  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= passages.length) return;
      const { id, text } = passages[i];
      try {
        out.set(id, await weighSegment(text, id, langName));
      } catch (e) {
        console.warn(`[segment-weights] ${id} could not be weighed:`, (e as Error).message);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, passages.length) }, worker));
  return out;
}
