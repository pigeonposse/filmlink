/**
 * collage.ts — "Creative Collage": build one original story out of the works
 * the author already loves.
 *
 * The author names a reference per story element ("I want the protagonist to
 * work like the one in that novel; the antagonist like the one in that film")
 * and the tool fuses them.
 *
 * THE FAILURE MODE THIS IS DESIGNED AGAINST
 * The naive version of this tool produces a Frankenstein: recognisable parts of
 * other people's work stitched together, which is both artistically dead and
 * legally reckless. So the pipeline never copies a reference. It:
 *
 *   1. DISTILS each reference to its underlying MECHANISM — the structural
 *      reason it works — and explicitly discards the surface (names, setting,
 *      plot specifics, distinctive traits). "A mentor who lies by omission to
 *      protect the hero" is a mechanism; a particular wizard is not.
 *   2. Finds the FRICTIONS between those mechanisms. Two references chosen for
 *      different elements usually assume incompatible worlds, tones or moral
 *      universes, and the naive fusion just ignores that. Naming the collisions
 *      is what turns a mash-up into a design problem.
 *   3. RESOLVES each friction into a decision, so the result is coherent rather
 *      than merely combined.
 *   4. Builds an ORIGINAL story on those resolved mechanisms, then audits it:
 *      anything still traceable to a single source is flagged and replaced.
 *
 * The output is a story bible the author writes from — not a remix.
 */

import { callClaudeJSON }  from '@/lib/services/ai-client';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import { detectLanguage }  from '@/lib/utils/detect-language';

export type SourceKind = 'movie' | 'series' | 'book' | 'comic' | 'game';

export type SlotId =
  | 'protagonist' | 'world' | 'antagonist'
  | 'act_one' | 'act_two' | 'act_three'
  | 'tone' | 'ending' | 'symbolism' | 'opening' | 'the_end';

export interface CollageSlot {
  slot: SlotId;
  kind: SourceKind;
  /** The referenced work, named by the author (may be empty). */
  title: string;
  /** What the author wants taken from it, in their own words. */
  note: string;
}

// ── Output shape ──────────────────────────────────────────────────────────────

export interface DistilledSlot {
  slot: SlotId;
  label: string;              // "Protagonist", "Second act"…
  source_kind: SourceKind;
  source_title: string;       // the work the author named
  mechanism: string;          // the structural engine, stripped of surface
  why_it_works: string;       // the reason that mechanism grips an audience
  discarded: string[];        // surface elements deliberately NOT carried over
}

export interface Friction {
  between: string[];          // which slots collide
  collision: string;          // what is actually incompatible
  resolution: string;         // the decision that makes them coexist
  cost: string;               // what the resolution gives up — honestly stated
}

export interface CollageCharacter {
  name: string;
  role: string;
  /** True when the author named a reference for this character; false when the
   *  tool invented them to complete the cast. */
  from_reference: boolean;
  want: string;
  need: string;
  contradiction: string;      // the internal tension that makes them live
  arc: string;
}

export interface CollageBeat {
  beat: string;
  therefore: string;          // strict causality: why this forces the next
  from_mechanism: string;     // which distilled mechanism drives it
}

export interface OriginalityCheck {
  element: string;
  risk: 'clear' | 'watch' | 'too_close';
  reasoning: string;
  fix: string;                // what to change if it is too close
}

export interface PlotThread {
  name: string;
  kind: string;              // main | subplot | romantic | thematic…
  carried_by: string;        // which character(s) carry it
  starts: string;
  turns: string;
  resolves: string;
  feeds_theme: string;       // how it serves the thesis
}

export interface OutlineStep {
  step: string;              // "Opening image", "Point of no return"…
  what_happens: string;
  purpose: string;           // what it does for the story
}

export interface SymbolEntry {
  symbol: string;
  meaning: string;
  appears: string;           // where it recurs
  evolution: string;         // how its meaning shifts across the story
}

export interface StoryElement {
  name: string;
  kind: string;              // object | place | institution | rule | motif
  description: string;
  role: string;              // what it does in the plot
}

export interface Comparable {
  title: string;
  author_or_director: string;
  year: string;
  why_similar: string;
  how_this_differs: string;  // the honest differentiator
}

export interface CollageReport {
  title: string;
  tagline: string;           // the slogan
  logline: string;
  genre: string;
  premise: string;
  synopsis_short: string;    // one paragraph
  synopsis_long: string;     // the full arc, ending included

  distilled: DistilledSlot[];
  frictions: Friction[];

  /** The synthesis: what this story is that none of its references are. */
  synthesis: {
    the_new_thing: string;    // the combination nobody has actually written
    thesis: string;
    tone: string;
    world_rules: string;
  };

  characters: CollageCharacter[];
  outline: OutlineStep[];        // escaleta
  threads: PlotThread[];         // mapa de tramas
  symbolism: SymbolEntry[];
  elements: StoryElement[];
  comparables: Comparable[];
  structure: {
    act_one: CollageBeat[];
    act_two: CollageBeat[];
    act_three: CollageBeat[];
    ending: string;
  };

  originality: OriginalityCheck[];
  note: string;
}

// ── Prompt scaffolding ────────────────────────────────────────────────────────

const SLOT_LABELS: Record<SlotId, string> = {
  protagonist: 'Protagonist',
  world:       'World / story',
  antagonist:  'Antagonist',
  act_one:     'First act',
  act_two:     'Second act',
  act_three:   'Third act',
  tone:        'Tone & voice',
  ending:      'Ending',
  symbolism:   'Symbolism',
  opening:     'Opening',
  the_end:     'The end',
};

const ORIGINALITY_LAW = `
NON-NEGOTIABLE LAWS (breaking any of these makes the output worthless and unusable):

1. NEVER reproduce a reference. You extract the MECHANISM — the structural
   reason something works — and discard every surface element: names, places,
   distinctive powers, signature objects, specific plot events, catchphrases,
   character designs. If a reader of the finished story could name the source,
   you have failed.
2. A mechanism is a sentence about CAUSE, not about content. "The mentor
   withholds a truth that would have saved the hero, out of love" is a
   mechanism. "An old wizard with a long beard" is surface. Write mechanisms.
3. The references WILL contradict each other — different tones, incompatible
   worlds, opposed moral universes. Do not paper over it. Name each collision
   and make a real decision, stating what the decision costs.
4. Strict causality. Every beat happens THEREFORE, never "and then" or
   "coincidentally".
5. The result must be a story none of the references is. If it reads as
   "X meets Y", it is a pitch, not a work. Find what the combination makes
   possible that neither source could reach alone.`;

function slotBlock(slots: CollageSlot[]): string {
  return slots.map(s => {
    const named = s.title.trim() ? `"${s.title.trim().slice(0, 160)}"` : '(work not named)';
    return `• ${SLOT_LABELS[s.slot]} — ${s.kind}: ${named}\n  AUTHOR'S NOTE: "${s.note.trim().slice(0, 900)}"`;
  }).join('\n\n');
}

/**
 * The author's own idea outranks the references. Without this the tool drifts
 * into being about the works they cited rather than the story they are making.
 */
function briefBlock(brief: string): string {
  const b = brief.trim();
  if (!b) return '';
  return `
THE AUTHOR'S OWN PROJECT — this is the story being made. The references below
exist to sharpen THIS idea, never to replace or redirect it. Wherever a
reference pulls away from this brief, the brief wins:
"""
${b.slice(0, 2500)}
"""
`;
}

// ── Pipeline ──────────────────────────────────────────────────────────────────

type P1 = Pick<CollageReport, 'distilled' | 'frictions'>;
type P2 = Pick<CollageReport, 'title' | 'tagline' | 'logline' | 'genre' | 'premise' | 'synopsis_short' | 'synopsis_long' | 'synthesis' | 'characters'>;
type P3 = Pick<CollageReport, 'structure'>;
type P4 = Pick<CollageReport, 'originality'>;
type P5 = Pick<CollageReport, 'outline' | 'threads'>;
type P6 = Pick<CollageReport, 'symbolism' | 'elements' | 'comparables'>;

const NOTE =
  'This bible is built from the MECHANISMS behind the works you named, never ' +
  'from their content. The originality audit flags anything still traceable to ' +
  'a single source so you can push it further before you write.';

export async function buildCollage(
  slots: CollageSlot[],
  brief: string,
  onProgress?: (msg: string, pct: number) => void,
  langHint?: string,
): Promise<CollageReport> {
  const filled = slots.filter(s => s.note.trim().length > 0);
  if (filled.length < 2) {
    throw new Error('Fill in at least two elements so there is something to combine.');
  }

  const lang     = langHint || detectLanguage([brief, ...filled.map(s => s.note)].join(' '));
  const preamble = qualityPreamble(lang);
  const block    = slotBlock(filled);
  const project  = briefBlock(brief);

  // ── Pass 1: distil each reference, then find where they collide ────────────
  onProgress?.('Distilling each reference to its mechanism…', 14);
  const p1 = await callClaudeJSON<P1>({
    label: 'collage/distil',
    max_tokens: 6000,
    prompt: `${preamble}
${ORIGINALITY_LAW}

You are a story architect. The author has named a reference work for each story
element below and said what they want from it. For EACH one, identify the
underlying mechanism and strip the surface. Then find where these mechanisms
CONTRADICT each other and resolve each collision with a real decision.

${project}
THE AUTHOR'S REFERENCES:
${block}

Return ONLY valid JSON:
{
  "distilled": [
    {
      "slot": "the slot id exactly as given (protagonist, world, antagonist, act_one, act_two, act_three, tone, ending, symbolism, opening, the_end)",
      "label": "human label",
      "source_kind": "movie|series|book|comic|game",
      "source_title": "the work the author named, echoed back verbatim (empty string if unnamed)",
      "mechanism": "the structural engine in one or two sentences, about cause, free of surface",
      "why_it_works": "why that mechanism grips an audience",
      "discarded": ["surface elements deliberately NOT carried over"]
    }
  ],
  "frictions": [
    {
      "between": ["slot ids that collide"],
      "collision": "what is genuinely incompatible between them",
      "resolution": "the decision that makes them coexist as one work",
      "cost": "what this resolution gives up — be honest, every choice costs something"
    }
  ]
}`,
  });

  const distilledBrief = JSON.stringify(p1).slice(0, 7000);

  // ── Pass 2: the synthesis and its people ──────────────────────────────────
  onProgress?.('Fusing them into one original story…', 40);
  const p2 = await callClaudeJSON<P2>({
    label: 'collage/synthesis',
    max_tokens: 10000,
    prompt: `${preamble}
${ORIGINALITY_LAW}

You are a story architect. Using ONLY the resolved mechanisms below, design an
ORIGINAL story. It must be something none of the source works is: find what this
particular combination makes possible that no single source could reach.

BUILD THE WHOLE CAST, not only the roles the author gave a reference for. A story
needs the people who make the protagonist's life difficult in ordinary ways, the
ones who carry the subplots, and the ones who exist to be lost. Aim for 6-9
characters. Mark from_reference true only for those the author actually sourced,
false for the ones you are adding to complete the story.

${project}
RESOLVED MECHANISMS AND DECISIONS:
"""${distilledBrief}"""

Return ONLY valid JSON:
{
  "title": "an evocative, specific title — not a description",
  "tagline": "the slogan — one short line that would sit on the poster or the cover",
  "logline": "one sentence: protagonist, want, obstacle, stakes",
  "genre": "precise sub-genre",
  "premise": "a full paragraph",
  "synopsis_short": "one tight paragraph — the pitch someone reads on the back cover, no ending given away",
  "synopsis_long": "the complete arc in several paragraphs, ending included — this is the internal document, so spoil everything",
  "synthesis": {
    "the_new_thing": "what this story is that none of its references are — the combination nobody has actually written",
    "thesis": "the claim the work argues",
    "tone": "how it feels to read, in concrete terms",
    "world_rules": "the mechanics and limits of this world"
  },
  "characters": [
    {
      "name": "", "role": "", "from_reference": true,
      "want": "what they pursue", "need": "what they actually lack",
      "contradiction": "the internal tension that makes them feel alive",
      "arc": "how they change, and what it costs, in a full paragraph"
    }
  ]   // 7-10 characters: the full cast
}`,
  });

  const storyBrief = JSON.stringify({ title: p2.title, logline: p2.logline, synthesis: p2.synthesis, characters: p2.characters.map(c => ({ name: c.name, role: c.role, want: c.want })) }).slice(0, 5000);

  // ── Pass 3: the causal spine ──────────────────────────────────────────────
  onProgress?.('Building the three-act structure…', 66);
  const p3 = await callClaudeJSON<P3>({
    label: 'collage/structure',
    max_tokens: 12000,
    prompt: `${preamble}
${ORIGINALITY_LAW}

Build the three-act structure for this story. Every beat must be forced by the
one before it — write the "therefore" explicitly. Each beat must trace back to
one of the distilled mechanisms, so the structure earns the author's references
instead of decorating them.

STORY: """${storyBrief}"""
MECHANISMS: """${distilledBrief.slice(0, 4000)}"""

Return ONLY valid JSON:
{
  "structure": {
    "act_one":   [ { "beat": "a full paragraph", "therefore": "why this forces the next beat", "from_mechanism": "which mechanism drives it" } ],   // 6-8 beats
    "act_two":   [ { "beat": "a full paragraph", "therefore": "", "from_mechanism": "" } ],   // 10-14 beats
    "act_three": [ { "beat": "a full paragraph", "therefore": "", "from_mechanism": "" } ],   // 6-8 beats
    "ending": "the ending in full, including what is irreversibly lost"
  }
}`,
  });

  // ── Pass 4: the audit that keeps the author out of trouble ────────────────
  // p4, p5 and p6 each depend only on earlier passes (p3 / p2), never on each
  // other — so they run in PARALLEL instead of three serial round-trips.
  onProgress?.('Auditing originality, outline and symbolism…', 70);
  const p4P = callClaudeJSON<P4>({
    label: 'collage/originality',
    max_tokens: 4000,
    prompt: `${preamble}

You are a ruthless originality auditor. Below is a story built from mechanisms
extracted from existing works. Your job is to catch anything that stayed too
close to a single source — a character who is recognisably one specific
character, a plot turn lifted rather than derived, a world that is one source
with the names changed.

Be genuinely critical: passing everything is a failure of the audit. Where the
risk is real, say exactly what to change.

STORY: """${storyBrief}"""
STRUCTURE: """${JSON.stringify(p3.structure).slice(0, 4000)}"""
SOURCES THE AUTHOR NAMED: """${block.slice(0, 2500)}"""

Return ONLY valid JSON:
{
  "originality": [
    {
      "element": "the character, beat, world feature or tone being judged",
      "risk": "clear|watch|too_close",
      "reasoning": "why it sits at that level",
      "fix": "the concrete change that pushes it further from the source (empty if clear)"
    }
  ]
}`,
  });


  // ── Pass 5: the escaleta and the map of threads ───────────────────────────
  const p5P = callClaudeJSON<P5>({
    label: 'collage/outline',
    max_tokens: 12000,
    prompt: `${preamble}

Lay out this story as a working document for the writer: a step outline of the
whole story, and a map of every thread running through it.

The outline is not the three-act beat sheet again — it is the sequence a writer
works from, step by step, each step naming what it DOES for the story. The
thread map tracks each storyline separately: who carries it, where it starts,
where it turns, where it lands, and how it serves the thesis. A subplot that
does not feed the theme is decoration; say so by giving every thread a real
"feeds_theme".

STORY: """${storyBrief}"""
STRUCTURE: """${JSON.stringify(p3.structure).slice(0, 3500)}"""

Return ONLY valid JSON:
{
  "outline": [ { "step": "short name for this step", "what_happens": "a full paragraph - a working document, not a label", "purpose": "what it does for the story" } ],   // 24-30 steps covering the whole story
  "threads": [ { "name": "", "kind": "main|subplot|romantic|thematic|antagonist", "carried_by": "which character(s)", "starts": "", "turns": "", "resolves": "", "feeds_theme": "how it serves the thesis" } ]   // 6-9 threads
}`,
  });

  // ── Pass 6: symbolism, the story's objects, and honest comparables ────────
  const p6P = callClaudeJSON<P6>({
    label: 'collage/symbolism',
    max_tokens: 10000,
    prompt: `${preamble}

Three things for the writer's bible.

SYMBOLISM: the images and motifs this story runs on, what each MEANS, where it
recurs, and — the part most bibles skip — how its meaning SHIFTS between the
first appearance and the last. A symbol that means the same thing throughout is
a decoration, not a symbol.

ELEMENTS: the concrete furniture of the story — objects, places, institutions,
rules — and what each DOES in the plot. Not scenery: things that carry weight.

COMPARABLES: real works this resembles. Be honest and be specific: name real
titles you know, say why a reader would put them side by side, and then say
plainly how THIS story differs. A comparable with no differentiator is a warning
sign, not a selling point.

STORY: """${storyBrief}"""
THEMES AND WORLD: """${JSON.stringify(p2.synthesis).slice(0, 2500)}"""

Return ONLY valid JSON:
{
  "symbolism": [ { "symbol": "", "meaning": "a full paragraph", "appears": "where it recurs", "evolution": "how its meaning shifts across the story" } ],   // 7-9 symbols
  "elements": [ { "name": "", "kind": "object|place|institution|rule|motif", "description": "a full paragraph", "role": "what it does in the plot" } ],   // 12-16 elements
  "comparables": [ { "title": "", "author_or_director": "", "year": "", "why_similar": "a full paragraph", "how_this_differs": "the honest differentiator" } ]   // 6-8 real works
}`,
  });

  const [p4, p5, p6] = await Promise.all([p4P, p5P, p6P]);

  onProgress?.('Assembling your collage bible…', 96);
  return { ...p2, ...p1, ...p3, ...p4, ...p5, ...p6, note: NOTE };
}
