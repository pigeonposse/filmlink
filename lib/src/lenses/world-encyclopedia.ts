/**
 * world-encyclopedia.ts — "Encyclopedia of Worlds" (Worldbuilding bible).
 *
 * Takes an author's raw worldbuilding notes and structures them into a complete
 * 25-30 page world bible: magic/technology, politics, geography, culture and
 * history — plus a COHERENCE REPORT that flags contradictions and logically
 * necessary gaps.
 *
 * Honest contract (surfaced in the PDF): the coherence pass DETECTS
 * inconsistencies and identifiable gaps; it does NOT guarantee the absence of
 * every logical hole. Final coherence is the author's responsibility.
 *
 * Two passes keep each JSON response within the token budget:
 *   A. Structure the world bible (the five domains).
 *   B. Coherence report (contradictions + necessary gaps + transparency note).
 */

import { callClaudeJSON }  from '@/lib/services/ai-client';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import { detectLanguage }  from '@/lib/utils/detect-language';
import { readFully }       from '@/lib/extraction/deep-digest';

export type WorldMode = 'summary' | 'extended';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface NamedItem { name: string; description: string }
export interface TimelineEra { era: string; events: string }

export interface Contradiction {
  area: string;                                  // magic | politics | geography | culture | history
  description: string;
  sources: string;                               // which notes/facts clash
  severity: 'critical' | 'moderate' | 'minor';
  suggestion: string;
}
export interface WorldGap {
  area: string;
  question: string;                              // "If X exists, what about Y?"
  why_matters: string;
}

export interface WorldEncyclopedia {
  world_name: string;
  one_line: string;
  overview: string;

  magic_tech: { summary: string; rules: string[]; limits: string[]; costs: string };
  politics:   { summary: string; powers: NamedItem[]; conflicts: string };
  geography:  { summary: string; regions: NamedItem[]; climate: string };
  culture:    { summary: string; peoples: NamedItem[]; customs: string; religion: string; language_notes: string };
  history:    { summary: string; timeline: TimelineEra[] };

  coherence: {
    contradictions: Contradiction[];
    gaps: WorldGap[];
    note: string;                                // transparency disclaimer (filled if the model omits it)
  };
}

// ── helpers ───────────────────────────────────────────────────────────────────

type PassA = Omit<WorldEncyclopedia, 'coherence'>;
type PassB = WorldEncyclopedia['coherence'];

const TRANSPARENCY_NOTE =
  'Este reporte DETECTA inconsistencias y huecos lógicamente identificables a ' +
  'partir de tus notas; no garantiza la ausencia total de agujeros. Hay gaps ' +
  'identificables (los de abajo) y gaps no identificables sin más contexto: la ' +
  'coherencia narrativa final es responsabilidad del autor.';

// ── Public API ───────────────────────────────────────────────────────────────

export async function buildWorldEncyclopedia(
  notesText: string,
  mode: WorldMode = 'extended',
  onProgress?: (msg: string, pct: number) => void,
  langHint?: string,
): Promise<WorldEncyclopedia> {
  const lang = langHint || detectLanguage(notesText);
  const preamble = qualityPreamble(lang);
  // Short worldbuilding notes pass through verbatim; a full manuscript is
  // digested end-to-end instead of being cut at 26k chars.
  const notes = await readFully(notesText, 26000, { onProgress });
  const depth = mode === 'summary'
    ? 'Keep it a tight SUMMARY: 2-3 items per list, concise sections.'
    : 'Make it EXTENDED and thorough: 4-7 items per list, rich, detailed sections.';

  // ── Pass A: structured world bible ──────────────────────────────────────────
  onProgress?.('Estructurando el mundo…', 30);
  const a = await callClaudeJSON<PassA>({
    label: 'world-encyclopedia/structure',
    max_tokens: mode === 'summary' ? 7000 : 10000,
    prompt: `${preamble}

You are a worldbuilding editor. Turn the author's raw notes below into a
structured world bible. Use ONLY what the notes support (you may infer obvious
implications, but do not invent a different world). ${depth}
Write every value in the notes' own language.

AUTHOR'S WORLDBUILDING NOTES:
"""
${notes}
"""

Return ONLY valid JSON with this exact shape:
{
  "world_name": "the world's name (infer a fitting one if unnamed)",
  "one_line": "the essence of this world in one line",
  "overview": "1-2 paragraph overview of the world",
  "magic_tech": { "summary": "the system of magic and/or technology", "rules": ["how it works"], "limits": ["what it cannot do"], "costs": "what using it costs (price, risk, taboo)" },
  "politics": { "summary": "how power is organised", "powers": [ { "name": "faction/nation/institution", "description": "its role and goals" } ], "conflicts": "the central political tensions" },
  "geography": { "summary": "the shape of the world", "regions": [ { "name": "region/place", "description": "what defines it" } ], "climate": "climate and environment notes" },
  "culture": { "summary": "the peoples and how they live", "peoples": [ { "name": "people/culture", "description": "identity, values" } ], "customs": "key customs and daily life", "religion": "beliefs, myths, deities", "language_notes": "languages, naming, key terms" },
  "history": { "summary": "the arc of this world's history", "timeline": [ { "era": "era/period name", "events": "what happened and why it matters" } ] }
}`,
  });

  // ── Pass B: coherence report (contradictions + gaps) ────────────────────────
  onProgress?.('Analizando la coherencia del mundo…', 68);
  const b = await callClaudeJSON<PassB>({
    label: 'world-encyclopedia/coherence',
    max_tokens: 6000,
    prompt: `${preamble}

You are a continuity editor auditing this world bible for LOGICAL COHERENCE.
Report ONLY real problems. Write in the notes' language.

RULES:
- "contradictions": only where two stated facts genuinely CLASH.
- "gaps": only questions that are LOGICALLY NECESSARY given what IS stated
  ("if X exists, what about Y?"). Do NOT list "doesn't mention Z" unless Z is
  logically forced by something already established.
- Never invent lore. If the world is consistent, return empty arrays.

WORLD BIBLE:
"""
${JSON.stringify({ magic_tech: a.magic_tech, politics: a.politics, geography: a.geography, culture: a.culture, history: a.history }).slice(0, 16000)}
"""

Return ONLY valid JSON:
{
  "contradictions": [ { "area": "magic|politics|geography|culture|history", "description": "the clash", "sources": "which facts clash", "severity": "critical|moderate|minor", "suggestion": "how to resolve it" } ],
  "gaps": [ { "area": "...", "question": "If X..., what about Y?", "why_matters": "why this matters for coherence" } ],
  "note": ""
}`,
  });

  onProgress?.('Ensamblando la enciclopedia…', 88);

  return {
    ...a,
    coherence: {
      contradictions: b.contradictions ?? [],
      gaps:           b.gaps ?? [],
      note:           TRANSPARENCY_NOTE,   // always our honest, fixed disclaimer
    },
  };
}
