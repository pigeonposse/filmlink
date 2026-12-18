/**
 * beat-structure.ts — Blake Snyder's "Save the Cat" 15-Beat Structure
 *
 * Each beat defines:
 *   • Page proportions on a 110-page baseline screenplay
 *   • NCA weight profile (intensity, character, emotional, thematic, action)
 *   • Writing directive and expected reader effect
 *
 * Total baseline pages: 110 (screenplay standard)
 * Beat page spans sum to exactly 110.
 */

import type { NarrativePhaseLabel } from '@/lib/nca/page-decision-engine';

// ── Beat definition ────────────────────────────────────────────────────────────

export interface BeatDefinition {
  /** 1–15 */
  id:              number;
  /** English canonical name */
  name:            string;
  /** Spanish label for PDF display */
  nameEs:          string;
  act:             1 | 2 | 3;
  /** Start page on 110-page screenplay baseline (0-indexed) */
  pageStart:       number;
  /** End page on 110-page screenplay baseline (exclusive) */
  pageEnd:         number;
  /** NCA composite intensity 0–1 */
  ncaIntensity:    number;
  /** Character-focus weight 0–1 */
  characterWeight: number;
  /** Emotional-depth weight 0–1 */
  emotionalWeight: number;
  /** Thematic-resonance weight 0–1 */
  thematicWeight:  number;
  /** Plot/action momentum weight 0–1 */
  actionWeight:    number;
  /** What MUST happen in this beat */
  directive:       string;
  /** What the reader should feel after finishing this beat */
  readerEffect:    string;
  /** Corresponding NCA narrative phase */
  phase:           NarrativePhaseLabel;
}

// ── The 15 beats ──────────────────────────────────────────────────────────────
// Pages: 2+3+7+2+11+2+5+23+2+18+2+8+2+21+2 = 110 ✓

export const BEATS: BeatDefinition[] = [
  {
    id: 1, name: 'Opening Image', nameEs: 'Imagen de Apertura',
    act: 1, pageStart: 0, pageEnd: 2,
    ncaIntensity: 0.20, characterWeight: 0.30, emotionalWeight: 0.25,
    thematicWeight: 0.20, actionWeight: 0.15,
    phase: 'Act1',
    directive:
      'A single vivid scene that captures the protagonist\'s world BEFORE any change. ' +
      'Tone, mood, and stasis — the "before" snapshot. Visual, sensory, specific. ' +
      'Show the hero\'s flaw or misbelief in action.',
    readerEffect: 'Orienting curiosity — the reader wants to understand this world.',
  },
  {
    id: 2, name: 'Theme Stated', nameEs: 'Tema Enunciado',
    act: 1, pageStart: 2, pageEnd: 5,
    ncaIntensity: 0.18, characterWeight: 0.35, emotionalWeight: 0.20,
    thematicWeight: 0.80, actionWeight: 0.10,
    phase: 'Act1',
    directive:
      'Someone (usually NOT the hero) states or implies the central truth of the story — ' +
      'often obliquely, in dialogue or observed action. ' +
      'The hero doesn\'t understand it yet. This is the story\'s thesis, planted early.',
    readerEffect: 'Intellectual hook — the reader senses a deeper question beneath the surface.',
  },
  {
    id: 3, name: 'Set-Up', nameEs: 'Presentación del Mundo',
    act: 1, pageStart: 5, pageEnd: 12,
    ncaIntensity: 0.25, characterWeight: 0.75, emotionalWeight: 0.30,
    thematicWeight: 0.40, actionWeight: 0.20,
    phase: 'Act1',
    directive:
      'Introduce all key characters, the protagonist\'s world, their flaw, their want vs. their need. ' +
      'Plant EVERY element (Chekhov\'s guns) that will pay off later. ' +
      'The hero is in stasis — comfortable but incomplete. Establish what is at stake.',
    readerEffect: 'Attachment — the reader is genuinely invested in the protagonist\'s life.',
  },
  {
    id: 4, name: 'Catalyst', nameEs: 'Catalizador',
    act: 1, pageStart: 12, pageEnd: 14,
    ncaIntensity: 0.45, characterWeight: 0.50, emotionalWeight: 0.50,
    thematicWeight: 0.30, actionWeight: 0.60,
    phase: 'Act2_Rising',
    directive:
      'The inciting incident — a life-changing event that shatters the status quo. ' +
      'It can be: death of a mentor, arrival of urgent news, discovery of a secret, sudden loss. ' +
      'The hero cannot ignore or undo it. It creates the central story question.',
    readerEffect: 'Jolt of energy — the story has officially started; there is no going back.',
  },
  {
    id: 5, name: 'Debate', nameEs: 'Dilema',
    act: 1, pageStart: 14, pageEnd: 25,
    ncaIntensity: 0.38, characterWeight: 0.70, emotionalWeight: 0.65,
    thematicWeight: 0.45, actionWeight: 0.30,
    phase: 'Act2_Rising',
    directive:
      'The hero hesitates, resists, debates the cost of crossing into the new world. ' +
      'Show internal and external conflict. Mentors appear. Stakes are clarified. ' +
      'The hero ALMOST decides not to go — this reveals their flaw vividly. ' +
      'The debate question is usually: "Should I do this?"',
    readerEffect: 'Tension through identification — the reader understands why the hero is afraid.',
  },
  {
    id: 6, name: 'Break into Two', nameEs: 'Cruce al Acto II',
    act: 2, pageStart: 25, pageEnd: 27,
    ncaIntensity: 0.55, characterWeight: 0.60, emotionalWeight: 0.55,
    thematicWeight: 0.35, actionWeight: 0.65,
    phase: 'Act2_Rising',
    directive:
      'The hero makes an ACTIVE, deliberate choice that launches them into Act 2\'s upside-down world. ' +
      'NOT something done TO them — something they DO. ' +
      'The world changes; the old rules no longer apply. Everything is different now.',
    readerEffect: 'Forward propulsion — the reader is fully locked in for the journey.',
  },
  {
    id: 7, name: 'B Story', nameEs: 'Historia B',
    act: 2, pageStart: 27, pageEnd: 32,
    ncaIntensity: 0.40, characterWeight: 0.80, emotionalWeight: 0.50,
    thematicWeight: 0.60, actionWeight: 0.25,
    phase: 'Act2_Rising',
    directive:
      'A new character, relationship, or subplot enters — typically the love interest, the mentor, ' +
      'or an unexpected ally. This B Story carries the THEME. ' +
      'It offers what the hero truly needs (not just what they want). ' +
      'It will interweave with and enrich the A Story.',
    readerEffect: 'Warmth and depth — a second emotional thread that gives the story heart.',
  },
  {
    id: 8, name: 'Fun and Games', nameEs: 'La Promesa de la Premisa',
    act: 2, pageStart: 32, pageEnd: 55,
    ncaIntensity: 0.60, characterWeight: 0.55, emotionalWeight: 0.55,
    thematicWeight: 0.40, actionWeight: 0.70,
    phase: 'Act2_Mid',
    directive:
      'The "promise of the premise" — the heart of why the reader chose this story. ' +
      'The hero explores the new world: set-pieces, adventures, tests, discoveries, ' +
      'small victories and small failures. The genre DELIVERS here. ' +
      'No real solutions yet — escalating engagement and stakes. This is the longest beat.',
    readerEffect: 'Entertainment and rising tension — the genre fully delivers on its promise.',
  },
  {
    id: 9, name: 'Midpoint', nameEs: 'Punto Medio',
    act: 2, pageStart: 55, pageEnd: 57,
    ncaIntensity: 0.80, characterWeight: 0.60, emotionalWeight: 0.75,
    thematicWeight: 0.50, actionWeight: 0.80,
    phase: 'Climax',
    directive:
      'Either a false victory (hero seems to win, world celebrates) ' +
      'OR a false defeat (hero seems to lose, everything crumbles). ' +
      'Stakes are raised publicly. The hero\'s need surfaces for the first time. ' +
      'The A Story and B Story cross here. The clock starts ticking.',
    readerEffect: 'Shift — the reader knows the game has fundamentally changed.',
  },
  {
    id: 10, name: 'Bad Guys Close In', nameEs: 'El Enemigo se Acerca',
    act: 2, pageStart: 57, pageEnd: 75,
    ncaIntensity: 0.75, characterWeight: 0.55, emotionalWeight: 0.65,
    thematicWeight: 0.45, actionWeight: 0.80,
    phase: 'Act2_Mid',
    directive:
      'EXTERNAL: antagonistic forces regroup, evolve, and close in relentlessly. ' +
      'INTERNAL: the team fractures, doubts multiply, personal flaws resurface and poison everything. ' +
      'Both pressures must be present — external siege AND internal decay. ' +
      'The hero\'s flaw is actively destroying their chances.',
    readerEffect: 'Dread — the reader can see the disaster coming and feels powerless to stop it.',
  },
  {
    id: 11, name: 'All Is Lost', nameEs: 'Todo Se Pierde',
    act: 2, pageStart: 75, pageEnd: 77,
    ncaIntensity: 0.95, characterWeight: 0.50, emotionalWeight: 0.95,
    thematicWeight: 0.60, actionWeight: 0.85,
    phase: 'Climax',
    directive:
      'The single worst moment. The false defeat that appears totally unrecoverable. ' +
      'A "whiff of death" is mandatory — something or someone important dies (literally or metaphorically). ' +
      'The mentor dies, the relationship ends, the plan collapses, the hero loses everything. ' +
      'This must feel permanent and irreversible.',
    readerEffect: 'Gut-punch devastation — the reader feels the protagonist\'s total ruin.',
  },
  {
    id: 12, name: 'Dark Night of the Soul', nameEs: 'Noche Oscura del Alma',
    act: 2, pageStart: 77, pageEnd: 85,
    ncaIntensity: 0.55, characterWeight: 0.85, emotionalWeight: 0.95,
    thematicWeight: 0.90, actionWeight: 0.20,
    phase: 'Act2_Mid',
    directive:
      'The hero wallows in grief, despair, and reflection. Total stillness and introspection. ' +
      'The theme (from Beat 2) is revisited and now FINALLY understood — ' +
      'the hero has been wrong all along and now sees the truth. ' +
      'The answer to the story\'s central question emerges from within, not from outside.',
    readerEffect: 'Cathartic grief followed by the first, fragile spark of hope.',
  },
  {
    id: 13, name: 'Break into Three', nameEs: 'Cruce al Acto III',
    act: 3, pageStart: 85, pageEnd: 87,
    ncaIntensity: 0.65, characterWeight: 0.65, emotionalWeight: 0.70,
    thematicWeight: 0.75, actionWeight: 0.60,
    phase: 'Act2_Mid',
    directive:
      'The hero discovers the solution — a new idea, an insight born from their dark night, ' +
      'an unexpected ally, or a combination of A and B story elements. ' +
      'The hero is NOW changed: they act from growth and courage, not fear and flaw. ' +
      'They make a final, committed choice to face the antagonist.',
    readerEffect: 'Electrifying hope — the reader believes for the first time that the hero can actually win.',
  },
  {
    id: 14, name: 'Finale', nameEs: 'Desenlace Final',
    act: 3, pageStart: 87, pageEnd: 108,
    ncaIntensity: 0.92, characterWeight: 0.65, emotionalWeight: 0.85,
    thematicWeight: 0.80, actionWeight: 0.95,
    phase: 'Climax',
    directive:
      'The hero executes the plan in five escalating stages: ' +
      '(1) Gathering the team/resources; ' +
      '(2) Executing the plan — initial success; ' +
      '(3) High Tower Surprise — an unexpected obstacle shatters the plan; ' +
      '(4) Dig Deep Down — the hero must access their true change to survive; ' +
      '(5) The execution of the NEW plan — the antagonist is defeated, the theme is proved. ' +
      'ALL planted elements pay off here.',
    readerEffect: 'Catharsis and triumph — every promise kept, every planted seed harvested.',
  },
  {
    id: 15, name: 'Final Image', nameEs: 'Imagen Final',
    act: 3, pageStart: 108, pageEnd: 110,
    ncaIntensity: 0.20, characterWeight: 0.45, emotionalWeight: 0.60,
    thematicWeight: 0.90, actionWeight: 0.10,
    phase: 'Resolution',
    directive:
      'The deliberate mirror of Beat 1 — the same type of scene, same setting or situation, ' +
      'but showing how completely the world and the hero have transformed. ' +
      'The "after" snapshot. Poetic, visual, resonant. ' +
      'Prove the change. Let the theme land silently.',
    readerEffect: 'Resonant satisfaction — the reader sees the full arc completed and the theme embodied.',
  },
];

// ── Helpers ────────────────────────────────────────────────────────────────────

/**
 * Compute word budget for a beat given the novel's total target word count.
 * Total target words ≈ targetPages × 250.
 */
export function beatWordBudget(beat: BeatDefinition, totalWords: number): number {
  const span = beat.pageEnd - beat.pageStart;
  return Math.max(200, Math.round((span / 110) * totalWords));
}

/**
 * Return the user-supplied act idea that applies to this beat.
 * Falls back to `idea` if individual acts were not provided.
 */
export function actIdeaForBeat(
  beat: BeatDefinition,
  idea:  string,
  act1?: string,
  act2?: string,
  act3?: string,
): string {
  if (beat.act === 1 && act1) return act1;
  if (beat.act === 2 && act2) return act2;
  if (beat.act === 3 && act3) return act3;
  return idea;
}

/**
 * Blend beat NCA intensity with author pacing and genre pacing.
 * beatBlend: 0 = pure beat weights, 1 = pure author/genre blend.
 */
export function blendBeatIntensity(
  beat:       BeatDefinition,
  genreScore: number,
  authorScore: number,
  blend:       number,
): number {
  const external = genreScore * (1 - blend) + authorScore * blend;
  // 60% beat structure, 40% genre/author blend
  return beat.ncaIntensity * 0.60 + external * 0.40;
}

/** Lookup a beat by id (1-indexed). */
export function getBeat(id: number): BeatDefinition {
  const b = BEATS.find(b => b.id === id);
  if (!b) throw new Error(`Beat ${id} not found`);
  return b;
}

/** Beats grouped by act for display / PDF rendering. */
export function beatsByAct(): { act: 1|2|3; beats: BeatDefinition[] }[] {
  return [1, 2, 3].map(act => ({
    act: act as 1|2|3,
    beats: BEATS.filter(b => b.act === act),
  }));
}
