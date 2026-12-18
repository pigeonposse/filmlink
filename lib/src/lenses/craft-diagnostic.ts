/**
 * craft-diagnostic.ts — the craft audit of a work against the writer's-guide canon.
 *
 * Premise/theme/logline test, genre identification with its three required
 * ingredients, the Snyder beat map (expected vs. found position), act
 * proportions, the ending diagnosis, protagonist depth, and a prose-discipline
 * check. One focused call over the digest of the already-synthesised report.
 */

import { callClaude } from '@/lib/services/ai-client';
import { parseJSON }  from '@/lib/utils/parse-json';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import { craftCanonBlock, SNYDER_BEATS, SNYDER_GENRES } from '@/lib/lenses/craft-canon';
import { proseMetricsBlock, type ProseMetrics } from '@/lib/lenses/prose-metrics';

export interface CraftBeat {
  id:        string;   // one of SNYDER_BEATS ids
  found:     boolean;  // is the beat present in the work?
  at_pct:    number;   // where it actually lands (0–100, % of the work); -1 if absent
  evidence:  string;   // the concrete scene/event that serves as the beat
  verdict:   string;   // strong / weak / misplaced + why (1–2 sentences)
}

export interface CraftDiagnostic {
  premise_test: {
    theme:            string;   // the universal concept
    premise:          string;   // the one-sentence stance the work takes
    logline:          string;   // one-line "what is it about?"
    verdict:          string;   // is the premise defined, sustained and honoured by the ending?
    rewritten_logline: string;  // a stronger logline the author can use
  };
  genre: {
    primary:          string;   // primary genre / subgenre (McKee-style)
    snyder_genre:     string;   // one of the ten Snyder genres (id) or "none"
    ingredients:      { name: string; present: boolean; note: string }[]; // the three required ingredients
    conventions:      string;   // obligatory conventions delivered or subverted
  };
  act_proportions: {
    act1_pct: number; act2_pct: number; act3_pct: number;   // actual shares (sum ≈ 100)
    verdict:  string;
  };
  beats:   CraftBeat[];          // the 15 Snyder beats
  protagonist: {
    wants:        string;
    needs:        string;
    stakes:       string;
    flaw:         string;       // the flaw that makes them blunder
    self_sabotage: string;
    moral_conflict: string;
    agency:       string;       // does the protagonist decide, or get pushed along?
    verdict:      string;
  };
  ending: {
    failure_modes: { mode: 'rushed' | 'disconnected' | 'abrupt' | 'deus_ex_machina'; present: boolean; note: string }[];
    verdict:       string;
    alternatives:  string[];    // 3 genuinely different endings the author could test
  };
  prose_discipline: {
    passive_voice: string;
    adverbs:       string;
    clichés:       string;
    first_paragraph: string;
    verdict:       string;
  };
  scores: { premise: number; structure: number; character: number; ending: number; prose: number };
  top_actions: { action: string; why: string }[];   // the 5 highest-leverage craft fixes
  /** Exact figures measured by code (never by the model); attached after parsing. */
  measured_prose?: ProseMetrics;
}

// ── Invariants (TRIADA-style T3 check) ─────────────────────────────────────────
// A model answer must obey rules that are true by construction. Anything that
// breaks one is repaired or dropped here, so a bad answer cannot reach the PDF —
// and a structurally broken one is retried once instead of shipped.

const clamp = (n: unknown, lo: number, hi: number, fallback = lo): number => {
  const x = Number(n);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : fallback;
};
const FAILURE_MODES = ['rushed', 'disconnected', 'abrupt', 'deus_ex_machina'] as const;

/** Repair what can be repaired; returns the cleaned diagnostic. */
export function normalizeCraftDiagnostic(d: CraftDiagnostic): CraftDiagnostic {
  const order = SNYDER_BEATS.map(b => b.id);

  // Beats: known ids only, one per id, canonical order; absent ⇒ no position.
  const seen = new Set<string>();
  const beats = (d.beats ?? [])
    .filter(b => b && order.includes(b.id) && !seen.has(b.id) && (seen.add(b.id), true))
    .map(b => ({
      ...b,
      found:  !!b.found,
      at_pct: b.found && Number(b.at_pct) >= 0 ? clamp(b.at_pct, 0, 100) : -1,
    }))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

  // Acts: three shares of one whole.
  let ap = d.act_proportions;
  if (ap) {
    const a1 = clamp(ap.act1_pct, 0, 100), a2 = clamp(ap.act2_pct, 0, 100), a3 = clamp(ap.act3_pct, 0, 100);
    const sum = a1 + a2 + a3;
    ap = sum > 0
      ? { ...ap, act1_pct: Math.round((a1 / sum) * 100), act2_pct: Math.round((a2 / sum) * 100), act3_pct: 100 - Math.round((a1 / sum) * 100) - Math.round((a2 / sum) * 100) }
      : undefined as unknown as CraftDiagnostic['act_proportions'];
  }

  const sc = d.scores ?? ({} as CraftDiagnostic['scores']);
  return {
    ...d,
    beats,
    act_proportions: ap,
    scores: {
      premise: clamp(sc.premise, 0, 100), structure: clamp(sc.structure, 0, 100),
      character: clamp(sc.character, 0, 100), ending: clamp(sc.ending, 0, 100), prose: clamp(sc.prose, 0, 100),
    },
    ending: d.ending ? {
      ...d.ending,
      failure_modes: (d.ending.failure_modes ?? []).filter(m => (FAILURE_MODES as readonly string[]).includes(m.mode)),
      alternatives:  (d.ending.alternatives ?? []).slice(0, 3),
    } : d.ending,
    top_actions: (d.top_actions ?? []).slice(0, 5),
  };
}

/** A diagnostic is structurally usable when the beat map is mostly there. */
function isUsable(d: CraftDiagnostic): boolean {
  return !!d.premise_test && !!d.scores && (d.beats?.length ?? 0) >= 8;
}

export async function buildCraftDiagnostic(digest: string, lang = 'es', measured?: ProseMetrics): Promise<CraftDiagnostic | null> {
  const beatIds   = SNYDER_BEATS.map(b => b.id).join(', ');
  const genreIds  = SNYDER_GENRES.map(g => g.id).join(', ');
  const prompt = `${qualityPreamble(lang)}
${craftCanonBlock()}
You are a senior story editor producing the CRAFT AUDIT of a paid professional report. Using the digest below, audit the work against the craft reference. Be specific and honest: cite concrete scenes, names and pages; when a beat or ingredient is missing, say so plainly. Never invent events that the digest does not support — if the digest cannot confirm something, mark it found:false / present:false.

WORK DIGEST:
"""
${digest}
"""
${proseMetricsBlock(measured) ? `\n${proseMetricsBlock(measured)}\n` : ''}

Return ONLY a valid JSON object (no markdown fences):
{
  "premise_test": {
    "theme": "the universal concept in a few words",
    "premise": "the one-sentence stance the work takes on that theme",
    "logline": "one line: protagonist + conflict + stakes",
    "verdict": "2-3 sentences: is the premise defined, sustained across the work and honoured by the ending?",
    "rewritten_logline": "a sharper, market-ready logline"
  },
  "genre": {
    "primary": "primary genre and subgenre",
    "snyder_genre": "one id of: ${genreIds} — or none",
    "ingredients": [{"name":"ingredient 1","present":true,"note":"evidence"},{"name":"ingredient 2","present":true,"note":"evidence"},{"name":"ingredient 3","present":false,"note":"what is missing"}],
    "conventions": "2 sentences: obligatory conventions delivered or knowingly subverted"
  },
  "act_proportions": { "act1_pct": number, "act2_pct": number, "act3_pct": number, "verdict": "2 sentences vs the 25/50/25 yardstick" },
  "beats": [ one object per beat id, in this order: ${beatIds}
    {"id":"beat id","found":true,"at_pct":0-100 or -1,"evidence":"the concrete scene that serves as this beat","verdict":"1-2 sentences: strong / weak / misplaced and why"} ],
  "protagonist": {
    "wants":"external goal","needs":"internal need","stakes":"what is lost if they fail","flaw":"the flaw that makes them blunder",
    "self_sabotage":"how they get in their own way (or: absent)","moral_conflict":"the morally dubious act or choice (or: absent)",
    "agency":"do they drive the plot or get pushed along?","verdict":"2-3 sentences"
  },
  "ending": {
    "failure_modes": [
      {"mode":"rushed","present":false,"note":"evidence or why not"},
      {"mode":"disconnected","present":false,"note":"..."},
      {"mode":"abrupt","present":false,"note":"..."},
      {"mode":"deus_ex_machina","present":false,"note":"..."}
    ],
    "verdict": "2-3 sentences: is the ending prepared, tied to the main conflict and the culmination of the theme?",
    "alternatives": ["a genuinely different ending", "another", "another"]
  },
  "prose_discipline": {
    "passive_voice":"1 sentence with examples","adverbs":"1 sentence with examples","clichés":"1 sentence with examples",
    "first_paragraph":"1-2 sentences: does the opening paragraph carry the essence of the work?","verdict":"2 sentences"
  },
  "scores": { "premise": 0-100, "structure": 0-100, "character": 0-100, "ending": 0-100, "prose": 0-100 },
  "top_actions": [ {"action":"highest-leverage fix","why":"what it unlocks"}, ... exactly 5 ]
}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw = await callClaude({ prompt, max_tokens: 9000 });
      const parsed = parseJSON<CraftDiagnostic>(raw);
      if (parsed && parsed.premise_test && parsed.scores) {
        const clean = normalizeCraftDiagnostic(parsed);
        if (isUsable(clean)) return measured ? { ...clean, measured_prose: measured } : clean;
        console.error(`[craft-diagnostic] attempt ${attempt}: answer broke the invariants (${clean.beats?.length ?? 0} usable beats)`);
      } else {
        console.error(`[craft-diagnostic] attempt ${attempt}: parse failed. Preview:`, raw.slice(0, 300));
      }
    } catch (err) {
      console.error(`[craft-diagnostic] attempt ${attempt} failed:`, (err as Error).message);
    }
  }
  return null;
}
