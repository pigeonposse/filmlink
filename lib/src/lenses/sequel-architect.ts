/**
 * sequel-architect.ts — "Sequel Creator" (Creador de continuaciones).
 *
 * Takes a finished work (novel or screenplay) and architects its continuation
 * WITHOUT the artificial escalation of commercial blockbusters. The goal is not
 * "bigger", it is "deeper". The report develops three perspectives:
 *
 *   MODULE 1 — Direct continuation (same protagonists, same essence): the story
 *   starts because the previous victory had a price; virtues become flaws; the
 *   antagonist is morally right. Destroyed cliché: threat escalation.
 *
 *   MODULE 2 — Universe expansion / spin-off (new characters, same world rules):
 *   collateral damage and blind spots of the original, antithesis protagonists,
 *   a deliberate genre shift. Destroyed cliché: the white-label hero group.
 *
 *   MODULE 3 — Spiritual successor (new characters, new context, same soul):
 *   deconstructs the original's thesis while keeping its stylistic DNA intact.
 *   Destroyed cliché: the shallow multiverse / fan-service.
 *
 * Every proposal must pass a MANDATORY QUALITY FILTER (3 tests): irreversibility,
 * strict causality ("therefore", never "coincidentally"), and the villain's
 * reason (the antagonist must read as a misunderstood tragic hero).
 *
 * Trilogy mode additionally produces THREE alternative projections, each a
 * coherent Part 2 → Part 3 route.
 *
 * Multi-pass to keep each JSON response inside the token budget:
 *   0. Story core (distills the original: ending, thesis, debts, style DNA).
 *   1-3. One pass per module.
 *   4. Quality filter over the three proposals.
 *   5-7. (trilogy only) One pass per projection.
 */

import { callClaudeJSON }  from '@/lib/services/ai-client';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import { detectLanguage }  from '@/lib/utils/detect-language';
import { readFully } from '@/lib/extraction/deep-digest';

export type SequelMode = 'sequel' | 'trilogy';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface StoryCore {
  title: string;
  format: string;                        // novela | guion
  one_line: string;
  synopsis_with_ending: string;          // full arc INCLUDING the ending
  protagonist_name: string;
  protagonist_arc: string;              // what they learned / became
  learned_skill: string;                // the tool they mastered in Part 1
  victory_and_price: string;            // what winning cost / broke / left open
  moral_debts: string[];                // consequences the ending leaves unpaid
  thesis: string;                       // the philosophical claim the work defends
  stylistic_signature: string;          // tone, dialogue, pacing — the invisible DNA
  world_rules: string;                  // mechanics of the world (magic/tech/society)
  blind_spots: string[];                // collateral zones & minor lives worth a lens
}

export interface KeyBeat { beat: string; therefore: string }   // strict causality: each beat FORCES the next

export interface ModuleDirect {
  premise: string;                      // why the story restarts (the victory's price)
  trigger: string;                      // Part 1's solution as the direct cause of Part 2's disaster
  protagonist_evolution: string;        // no reset: the learned skill now fails / destroys
  virtues_become_flaws: string;         // which specific virtue turns toxic and how
  antagonist: { name: string; represents: string; why_morally_right: string };
  emotional_escalation: string;         // the escalation is emotional & intellectual, never scale
  key_beats: KeyBeat[];
  cliche_destroyed: string;             // how this proposal kills threat-escalation
}

export interface ModuleSpinoff {
  premise: string;                      // the lens change: same rules, different class & eyes
  trigger: string;                      // collateral damage / blind spot explored
  new_protagonists: { name: string; description: string; antithesis_of: string }[];
  genre_shift: { from: string; to: string; why: string };
  connection_to_original: string;       // how the epic events ripple into small lives
  key_beats: KeyBeat[];
  cliche_destroyed: string;             // how this avoids the white-label hero group
}

export interface ModuleSpiritual {
  premise: string;                      // the dissection of the original's soul
  thesis_attacked: string;              // the deconstruction question ("what if love blinds?")
  new_context: string;                  // the completely different laboratory
  stylistic_dna: string;                // the signature kept intact across the genre jump
  dark_mirror_characters: { name: string; description: string; parallel_dilemma: string }[];
  key_beats: KeyBeat[];
  cliche_destroyed: string;             // how this avoids the shallow multiverse / fan-service
}

export interface QualityTest { passes: boolean; analysis: string }
export interface QualityCheck {
  module: string;                       // which proposal is being tested
  irreversibility: QualityTest;         // can the status quo return? YES → rejected (filler)
  causality: QualityTest;               // "therefore", never "coincidentally"
  villain_reason: QualityTest;          // told from the antagonist's POV, a tragic hero?
  verdict: 'aprobado' | 'rechazado';
  fixes: string[];                      // what to repair if any test fails
}

export interface TrilogyPart {
  title: string;
  premise: string;
  protagonist_journey: string;
  key_beats: KeyBeat[];
  ending: string;                       // irreversible: something is lost for good
}
export interface TrilogyProjection {
  route_name: string;                   // the identity of this alternative route
  logline: string;
  based_on_module: string;              // which of the 3 modules drives this route
  part_two: TrilogyPart;
  part_three: TrilogyPart;
  why_this_route: string;               // what this route wins that the others don't
  risks: string;                        // honest: where this route can fail
}

export interface SequelReport {
  mode: SequelMode;
  source_title: string;
  one_line: string;
  author_focus: string;                 // the user's own steering note (may be empty)
  core: StoryCore;
  module_direct: ModuleDirect;
  module_spinoff: ModuleSpinoff;
  module_spiritual: ModuleSpiritual;
  quality: QualityCheck[];
  projections: TrilogyProjection[];     // empty in sequel mode
  closing_note: string;
}

// ── helpers ───────────────────────────────────────────────────────────────────

const CLOSING_NOTE =
  'Este informe es arquitectura narrativa, no un manuscrito: propone motores de ' +
  'conflicto, arcos y escaletas causales que el autor debe ejecutar con su propia ' +
  'voz. El filtro de calidad se aplicó a las propuestas de este documento; la ' +
  'versión final que escribas debe volver a aprobar las tres pruebas ' +
  '(irreversibilidad, causalidad estricta y la razón del villano).';

function focusBlock(focus: string): string {
  return focus.trim()
    ? `\nAUTHOR'S STEERING NOTE (what they want the continuation to explore — honor it wherever it does not break the anti-cliché rules):\n"""\n${focus.trim().slice(0, 2000)}\n"""\n`
    : '';
}

const ANTI_CLICHE_LAW = `
NON-NEGOTIABLE DESIGN LAWS (violating any of these makes the output worthless):
- NEVER escalate the threat ("save the neighborhood → save the city → save the universe"). Escalation is EMOTIONAL and INTELLECTUAL.
- NEVER reset character development. What was learned in Part 1 stays learned — and now it must FAIL or CORRODE.
- NEVER a villain who is evil "just because". The antagonist, told from their POV, must sound like a misunderstood tragic hero who exposes the protagonist's hypocrisy.
- NEVER "coincidentally". Every event exists because a character DECIDED something in a previous scene ("therefore", not "and then").
- NEVER filler: by the end, the status quo CANNOT return. Permanent losses, sacrifices or changes are mandatory.
- NEVER fan-service or cheap winks. New casts must not copy the original group's archetypes (the leader, the funny one, the strong one).`;

// ── Public API ───────────────────────────────────────────────────────────────

export async function buildSequelReport(
  manuscriptText: string,
  mode: SequelMode,
  focus: string,
  onProgress?: (msg: string, pct: number) => void,
  langHint?: string,
): Promise<SequelReport> {
  const lang     = langHint || detectLanguage(manuscriptText);
  const preamble = qualityPreamble(lang);
  // Read the ENTIRE work (map/reduce over every section) instead of an excerpt:
  // a sequel is built on the real ending, which a 5% slice never contained.
  onProgress?.('Reading the complete work…', 6);
  const work = await readFully(manuscriptText, 24000, { onProgress });
  const steering = focusBlock(focus);
  const isTrilogy = mode === 'trilogy';

  // ── Pass 0: story core — distill the original ───────────────────────────────
  onProgress?.('Destilando la obra original…', 12);
  const core = await callClaudeJSON<StoryCore>({
    label: 'sequel-architect/core',
    max_tokens: 6000,
    prompt: `${preamble}

You are a story architect preparing to design a continuation of the work below.
First, distill its CORE. Pay special attention to the ENDING: the price of the
victory, the debts it leaves unpaid, and the thesis the work defends — those are
the raw material of any intelligent sequel. Use ONLY what the text supports.
${steering}
THE WORK (a full-coverage digest — every section was read, plus verbatim anchors):
"""
${work}
"""

Return ONLY valid JSON with this exact shape:
{
  "title": "the work's title (infer one if absent)",
  "format": "novela | guion",
  "one_line": "the essence of the work in one line",
  "synopsis_with_ending": "2-3 paragraphs covering the full arc INCLUDING the ending",
  "protagonist_name": "the protagonist",
  "protagonist_arc": "who they were → who they became",
  "learned_skill": "the concrete skill/trait the protagonist mastered to win (e.g. 'ruthless leadership to survive')",
  "victory_and_price": "what the ending's victory (or defeat) COST — the wound, vacuum or debt it created",
  "moral_debts": ["consequences the ending leaves open or unpaid — each a sequel engine"],
  "thesis": "the philosophical claim the work defends (its 'message'), stated sharply",
  "stylistic_signature": "the invisible DNA: tone, dialogue style, pacing, kind of violence/humor — what makes it FEEL like this work",
  "world_rules": "the mechanics of the world: magic/technology/society rules that stay fixed",
  "blind_spots": ["collateral zones the original never looks at: the common people, the low criminals, the bureaucrats touched by the epic events"]
}`,
  });

  const coreBlock = JSON.stringify(core).slice(0, 12000);
  const beats = isTrilogy ? '5-7' : '7-10';
  const depth = isTrilogy
    ? 'Be substantial but tight: this module is one of three plus trilogy projections.'
    : 'Be THOROUGH and expansive: every prose field 120-250 words, rich and specific — this module carries a third of a 40-page report.';

  // ── Pass 1: Module 1 — direct continuation ──────────────────────────────────
  onProgress?.('Módulo 1 — Continuación directa…', 28);
  const moduleDirectP = callClaudeJSON<ModuleDirect>({
    label: 'sequel-architect/module-direct',
    max_tokens: isTrilogy ? 6000 : 9000,
    prompt: `${preamble}
${ANTI_CLICHE_LAW}

You are designing MODULE 1: THE DIRECT CONTINUATION (same protagonists, same essence).
DESIGN PREMISE: the story does not start because a new danger appears out of
nowhere — it starts because the PREVIOUS VICTORY HAD A PRICE. The solution the
protagonists applied in Part 1 is the DIRECT CAUSE of the disaster in Part 2.
The protagonist faces a problem that CANNOT be solved with the skill they
learned in Part 1 — that very skill now destroys their relationships. The
antagonist is a person who embodies the consequences of the protagonist's acts,
and who is morally RIGHT, forcing the hero to doubt their own heroism.
${depth}${steering}
STORY CORE OF THE ORIGINAL:
"""
${coreBlock}
"""

Return ONLY valid JSON:
{
  "premise": "why this story must exist — the victory's price as narrative engine",
  "trigger": "the concrete mechanism: how Part 1's solution directly causes Part 2's disaster",
  "protagonist_evolution": "the arc WITHOUT reset: what they carry from Part 1 and the new problem their old tools cannot solve",
  "virtues_become_flaws": "which specific learned virtue turns toxic, and the relationships it corrodes",
  "antagonist": { "name": "name or figure", "represents": "which consequence of the protagonist's acts they embody", "why_morally_right": "their case, stated so well the reader hesitates" },
  "emotional_escalation": "how the stakes grow in depth (emotional, intellectual, moral) while the physical scale stays HUMAN",
  "key_beats": [ { "beat": "what happens", "therefore": "the decision/consequence that FORCES the next beat" } ],   // ${beats} beats, strict cause-and-effect
  "cliche_destroyed": "explicitly: how this design kills the threat-escalation cliché for THIS story"
}`,
  });

  // ── Pass 2: Module 2 — universe expansion / spin-off ────────────────────────
  onProgress?.('Módulo 2 — Expansión de universo…', 44);
  const moduleSpinoffP = callClaudeJSON<ModuleSpinoff>({
    label: 'sequel-architect/module-spinoff',
    max_tokens: isTrilogy ? 6000 : 9000,
    prompt: `${preamble}
${ANTI_CLICHE_LAW}

You are designing MODULE 2: UNIVERSE EXPANSION / SPIN-OFF (new characters, same
world rules). DESIGN PREMISE: change the LENS. Keep the universe's rules (magic,
technology, society) EXACTLY the same, but drastically change the social class,
the perspective and the narrative genre. Explore the COLLATERAL DAMAGE and blind
spots of the original: how do the epic events of Part 1 hit the common people,
the petty criminals, the bureaucrats? The new protagonists are the ANTITHESIS of
the original hero: flawed, selfish or marginalized people just trying to survive
in the world the heroes turned upside down. Change the narrative genre to avoid
feeling like a copy (epic fantasy → heist thriller, closed-door political drama,
or survival horror — choose what THIS story's blind spots demand).
${depth}${steering}
STORY CORE OF THE ORIGINAL:
"""
${coreBlock}
"""

Return ONLY valid JSON:
{
  "premise": "the lens change: whose eyes, which social stratum, and why it reveals what the original could not",
  "trigger": "the specific collateral damage / blind spot of Part 1 this story explores",
  "new_protagonists": [ { "name": "name", "description": "who they are, their flaw, their small goal", "antithesis_of": "which original archetype they refuse to copy and how" } ],   // 2-4 characters
  "genre_shift": { "from": "the original's genre", "to": "the new genre", "why": "why THIS genre exposes this corner of the world best" },
  "connection_to_original": "how the epic events ripple into these small lives without any hero cameo",
  "key_beats": [ { "beat": "what happens", "therefore": "the decision/consequence that FORCES the next beat" } ],   // ${beats} beats
  "cliche_destroyed": "explicitly: how this cast avoids being a white-label copy of the original group"
}`,
  });

  // ── Pass 3: Module 3 — spiritual successor ──────────────────────────────────
  onProgress?.('Módulo 3 — Sucesora espiritual…', 60);
  const moduleSpiritualP = callClaudeJSON<ModuleSpiritual>({
    label: 'sequel-architect/module-spiritual',
    max_tokens: isTrilogy ? 6000 : 9000,
    prompt: `${preamble}
${ANTI_CLICHE_LAW}

You are designing MODULE 3: THE SPIRITUAL SUCCESSOR (new characters, new
context, same soul). DESIGN PREMISE: dissect the SOUL of the original — its
philosophical thesis, its pacing mechanics, its tone — and test them in a
completely different laboratory. The engine is DECONSTRUCTION: take the
original's message and ATTACK it (if the original proved "love conquers all",
this work asks "what if love is exactly what turns you into a blind fanatic?").
Even across a radical context jump (sci-fi → western, noir → space horror), the
STYLISTIC SIGNATURE must stay intact — the dialogue, the rhythm, the texture.
The new characters do not know they mirror the originals, but they face parallel
moral dilemmas with OPPOSITE tools. No portals, no cameos, no fan-service: an
independent work that dialogues intellectually with the first.
${depth}${steering}
STORY CORE OF THE ORIGINAL:
"""
${coreBlock}
"""

Return ONLY valid JSON:
{
  "premise": "the dissection: which soul is being transplanted and into what body",
  "thesis_attacked": "the original's thesis and the exact question this work uses to attack it",
  "new_context": "the completely different laboratory (genre, world, era) and why it stresses the thesis hardest",
  "stylistic_dna": "the signature kept intact: concrete traits of tone, dialogue, pacing carried across the jump",
  "dark_mirror_characters": [ { "name": "name", "description": "who they are in the new context", "parallel_dilemma": "the original dilemma they re-face with opposite tools" } ],   // 2-4 characters
  "key_beats": [ { "beat": "what happens", "therefore": "the decision/consequence that FORCES the next beat" } ],   // ${beats} beats
  "cliche_destroyed": "explicitly: how this stays an independent work — no shallow multiverse, no winks"
}`,
  });

  // ── Pass 4: mandatory quality filter over the three proposals ───────────────
  onProgress?.('Aplicando el filtro de calidad obligatorio…', isTrilogy ? 68 : 80);
  // The three modules each build only on the original's core, never on each
  // other, so they run in PARALLEL — three serial round-trips become one.
  const [moduleDirect, moduleSpinoff, moduleSpiritual] = await Promise.all([moduleDirectP, moduleSpinoffP, moduleSpiritualP]);

  const proposals = JSON.stringify({
    module_1_direct:    { premise: moduleDirect.premise, trigger: moduleDirect.trigger, antagonist: moduleDirect.antagonist, beats: moduleDirect.key_beats },
    module_2_spinoff:   { premise: moduleSpinoff.premise, trigger: moduleSpinoff.trigger, protagonists: moduleSpinoff.new_protagonists, beats: moduleSpinoff.key_beats },
    module_3_spiritual: { premise: moduleSpiritual.premise, thesis_attacked: moduleSpiritual.thesis_attacked, characters: moduleSpiritual.dark_mirror_characters, beats: moduleSpiritual.key_beats },
  }).slice(0, 16000);

  const qualityRes = await callClaudeJSON<{ checks: QualityCheck[] }>({
    label: 'sequel-architect/quality-filter',
    max_tokens: 6000,
    prompt: `${preamble}

You are the MANDATORY QUALITY FILTER. Audit each of the three continuation
proposals below with brutal honesty — you are the last gate before a writer
invests a year of their life. Apply the three tests:

1. IRREVERSIBILITY TEST: at the end of this new story, can the status quo return
   to how it began? If YES → REJECTED (it is filler). There must be permanent
   losses, sacrifices or changes.
2. CAUSALITY TEST ("therefore…"): do events happen because "the script needs it"
   or because a character made a decision in the previous scene? If the chain
   needs the word "coincidentally" → REJECTED. Strict cause-and-effect only.
3. VILLAIN'S REASON TEST: told from the antagonist's point of view, does it sound
   like a misunderstood tragic hero? If NO (evil just because) → REJECTED. The
   antagonist must expose the hypocrisy or flaws of the protagonist's system.

A proposal is "aprobado" only if it passes ALL THREE. Where a test fails, the
"fixes" must be concrete, actionable repairs — not vague advice.

THE THREE PROPOSALS:
"""
${proposals}
"""

Return ONLY valid JSON:
{
  "checks": [
    {
      "module": "Módulo 1 — Continuación directa (then 2, then 3)",
      "irreversibility": { "passes": true, "analysis": "evidence-based verdict" },
      "causality":       { "passes": true, "analysis": "audit of the beat chain — flag any 'coincidentally'" },
      "villain_reason":  { "passes": true, "analysis": "the antagonist's case retold from their POV" },
      "verdict": "aprobado | rechazado",
      "fixes": ["concrete repair if any test fails; empty array if all pass"]
    }
  ]
}`,
  });

  // ── Passes 5-7 (trilogy only): three alternative Part 2 → Part 3 routes ─────
  const projections: TrilogyProjection[] = [];
  if (isTrilogy) {
    const routes = [
      { n: 1, seed: 'Anchor this route on MODULE 1 (direct continuation): the trilogy closes the moral debt the protagonist opened.', pct: 76 },
      { n: 2, seed: 'Anchor this route on MODULE 2 (universe expansion): the trilogy widens the lens — Part 3 may reunite strata WITHOUT hero worship.', pct: 84 },
      { n: 3, seed: 'Anchor this route on MODULE 3 (spiritual deconstruction): the trilogy tests the thesis to destruction and rebuilds a truer one.', pct: 92 },
    ];
    // The three routes are deliberately different forks of the SAME core and
    // proposals — none reads another's output — so they project in PARALLEL.
    onProgress?.('Proyectando las tres rutas de la trilogía en paralelo…', 80);
    const projResults = await Promise.all(routes.map(r => callClaudeJSON<TrilogyProjection>({
        label: `sequel-architect/projection-${r.n}`,
        max_tokens: 8000,
        prompt: `${preamble}
${ANTI_CLICHE_LAW}

You are projecting ROUTE ${r.n} of 3 for a TRILOGY: a coherent Part 2 → Part 3
arc. ${r.seed} Each of the three routes must be genuinely DIFFERENT — a real
fork, not a variation. Part 3 must be the consequence of Part 2's decisions
(never a reset), and the trilogy's ending must be irreversible. The middle part
must not be a bridge: it needs its own complete arc AND must leave the world
worse or more complex than it found it.
${steering}
STORY CORE OF THE ORIGINAL:
"""
${coreBlock}
"""

THE THREE MODULE PROPOSALS (for anchoring):
"""
${proposals.slice(0, 8000)}
"""

Return ONLY valid JSON:
{
  "route_name": "a sharp name for this route",
  "logline": "the whole trilogy arc in one line",
  "based_on_module": "which module drives it and why",
  "part_two": {
    "title": "working title",
    "premise": "the engine of Part 2 (born from Part 1's price, never from a new random threat)",
    "protagonist_journey": "the arc: which virtue corrodes, which relationship breaks",
    "key_beats": [ { "beat": "what happens", "therefore": "what it forces next" } ],   // 5-7 beats
    "ending": "an irreversible ending that CREATES Part 3's problem"
  },
  "part_three": {
    "title": "working title",
    "premise": "the engine of Part 3 — the direct consequence of Part 2's ending",
    "protagonist_journey": "the final arc: what must be sacrificed for the true resolution",
    "key_beats": [ { "beat": "what happens", "therefore": "what it forces next" } ],   // 5-7 beats
    "ending": "the trilogy's close: permanent change, debts paid at a price"
  },
  "why_this_route": "what this route wins that the other two cannot",
  "risks": "honest: where this route can fail and how to guard against it"
}`,
    })));
    projections.push(...projResults);
  }

  onProgress?.('Ensamblando el informe…', 95);

  return {
    mode,
    source_title: core.title,
    one_line: core.one_line,
    author_focus: focus.trim(),
    core,
    module_direct:    moduleDirect,
    module_spinoff:   moduleSpinoff,
    module_spiritual: moduleSpiritual,
    quality: qualityRes.checks ?? [],
    projections,
    closing_note: CLOSING_NOTE,
  };
}
