/**
 * screenplay-deep.ts — professional in-depth screenplay analysis (25-30 pages),
 * at the level of the novel/poetry reports.
 *
 * Built on the shared extraction core (format = 'script'). Three synthesis passes:
 *   A. Diagnosis + theme/tone/symbology + dialogue + plot/attention weights
 *   B. Scene-by-scene / sequence analysis (the bulk of the report)
 *   C. Character sheets + relationship map + concrete rewrite proposals
 */

import { callClaude }      from '@/lib/services/ai-client';
import { parseJSON }       from '@/lib/utils/parse-json';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import { craftCanonBlock } from '@/lib/lenses/craft-canon';
import { detectLanguage }  from '@/lib/utils/detect-language';
import { buildElevationPlan } from '@/lib/lenses/elevation';
import type { ElevationPlan } from '@/lib/lenses/elevation';
import { buildProfessionalAssessment } from '@/lib/lenses/professional-assessment';
import type { ProfessionalAssessment } from '@/lib/lenses/professional-assessment';
import { extractFacts }    from '@/lib/extraction/extract';
import type { DocumentFacts, ChunkFacts } from '@/lib/extraction/document-facts';
import { guidanceBlock, type AnalysisGuidance } from '@/lib/lenses/analysis-guidance';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SceneBeat {
  act: string;
  pages: string;
  title: string;
  summary: string;
  dramatic_function: string;   // what it does for the story
  new_information: string;     // what new info it adds
  power_shift: string;         // who has the power at start → at end
  pacing: string;              // is the rhythm right?
  verdict: 'works' | 'tighten' | 'cut';
  weight: number;              // 0-100 dramatic importance
}

export interface CharacterSheet {
  name: string;
  role: string;
  psychology: string;
  contradiction: string;       // internal contradiction
  coherence: string;           // are actions consistent with personality?
  arc: string;                 // transformation arc
  relationships: string;       // key relationships
}

export interface RelationshipEdge { from: string; to: string; dynamic: string }
export interface DialogueNote { excerpt: string; issue: string; fix: string }
export interface RewriteProposal { problem: string; proposal: string }
export interface WeightedItem { label: string; weight: number; note: string }

export interface ScreenplayDeepReport {
  title: string;
  logline: string;
  overall_score: number;

  diagnosis: { what_works: string; core_problem: string; rewrite_direction: string };

  sequences: SceneBeat[];                 // scene-by-scene (the bulk)
  characters: CharacterSheet[];
  relationship_map: RelationshipEdge[];
  dialogue: { assessment: string; notes: DialogueNote[] };
  theme: { thesis: string; tone: string; symbology: string; coherence: string };
  rewrite_proposals: RewriteProposal[];

  plot_weights: WeightedItem[];           // % de cada trama
  attention_map: WeightedItem[];          // pesos de atención por tramo
  standout_elements: string[];
  improvements: string[];
  elevation_plan?: ElevationPlan;         // targeted "how to strengthen" recommendations
  professional_assessment?: ProfessionalAssessment;  // climax, motifs, time, devices, value…
}

// ── helpers ───────────────────────────────────────────────────────────────────

function compress(facts: DocumentFacts): string {
  return facts.chunks.map((c: ChunkFacts, i) => {
    const chars  = (c.characters ?? []).map(ch => ch.name).join(', ');
    const events = (c.events ?? []).slice(0, 5).map(e => `p${e.estimatedPage}[${e.tension}]:${(e.event ?? '').slice(0, 90)}`).join(' | ');
    const scenes = (c.pivotalScenes ?? []).map(s => `"${s.title}"[${s.tension}]:${(s.description ?? '').slice(0, 80)}`).join(' | ');
    return `S${i + 1}(p${c.startPage}-${c.endPage}): chars=[${chars}] dialogue=[${(c.dialogueNotes ?? '').slice(0, 80)}] events=[${events}] scenes=[${scenes}] settings=[${(c.settings ?? []).slice(0, 3).join(', ')}]`;
  }).join('\n');
}

async function call<T>(prompt: string, maxTokens: number, label: string): Promise<Partial<T> | null> {
  for (let a = 1; a <= 2; a++) {
    try {
      const raw = await callClaude({ prompt, max_tokens: maxTokens });
      const p = parseJSON<Partial<T>>(raw);
      if (p) return p;
      console.error(`[screenplay-deep] ${label} parse failed (attempt ${a}).`, raw.slice(0, 400));
    } catch (e) {
      console.error(`[screenplay-deep] ${label} failed (attempt ${a}):`, (e as Error).message);
      if (a === 2) return null;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return null;
}

// ── Public API ─────────────────────────────────────────────────────────────────

export async function analyzeScreenplayDeep(
  text: string,
  filename: string,
  onProgress?: (msg: string, pct: number) => void,
  jobId?: string,
  guidance?: AnalysisGuidance,
): Promise<ScreenplayDeepReport> {
  const language = detectLanguage(text);
  const pageCount = Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 190)); // ~190 wpm screenplay page
  onProgress?.('Extrayendo el guion…', 8);
  const facts = await extractFacts(text, { format: 'script', pageCount, filename, onProgress });
  const data = compress(facts);
  const n = facts.chunks.length;
  void jobId;

  // ── Pass A: diagnosis + theme + dialogue + weights ──────────────────────────
  onProgress?.('Diagnóstico, tema y diálogo…', 78);
  const A = await call<ScreenplayDeepReport>(`${qualityPreamble(language)}${guidanceBlock(guidance)}
${craftCanonBlock()}

You are a senior script analyst (script doctor). Diagnose the screenplay "${filename}" (~${pageCount} pages) from the section summaries.
Return ONLY valid JSON:
{
  "logline": "one-sentence logline of the actual screenplay",
  "overall_score": 0-100,
  "diagnosis": { "what_works": "3-4 sentences on what works globally", "core_problem": "the single main problem the script drags (the medical diagnosis)", "rewrite_direction": "the direction the rewrite should take" },
  "dialogue": { "assessment": "3 sentences on dialogue: on-the-nose? distinct voices or 'writer's voice'? subtext?", "notes": [ { "excerpt": "a representative line/exchange (paraphrase if needed)", "issue": "what's wrong", "fix": "how to fix it" } ... 3-5 ] },
  "theme": { "thesis": "the film's thesis/central idea", "tone": "tonal read", "symbology": "visual symbols/motifs and what they reinforce", "coherence": "do subplots & conflicts reinforce the thesis or scatter?" },
  "plot_weights": [ { "label": "a plot/subplot", "weight": 0-100, "note": "how much screen-weight it carries" } ... ],
  "attention_map": [ { "label": "a section/act (page range)", "weight": 0-100, "note": "audience engagement here and why" } ... 4-6 ],
  "standout_elements": ["strong elements worth protecting", "..."],
  "improvements": ["prioritised concrete improvement", "..."]
}

SECTION SUMMARIES (${n}):
${data}`, 12000, 'A');

  // ── Pass B: scene-by-scene (the bulk) ───────────────────────────────────────
  onProgress?.('Análisis escena por escena…', 86);
  const B = await call<{ sequences: SceneBeat[] }>(`${qualityPreamble(language)}${guidanceBlock(guidance)}

You are a script analyst doing a SCENE-BY-SCENE / sequence breakdown of "${filename}". For each sequence ask and answer: does it advance the plot or can it be cut? what new info does it add? who holds the power at the start vs the end? is the pacing right?
Return ONLY valid JSON:
{
  "sequences": [
    { "act": "Act I/II/III", "pages": "pp-pp", "title": "short title", "summary": "2 sentences", "dramatic_function": "1-2 sentences", "new_information": "what new info it adds", "power_shift": "who has power start → end", "pacing": "rhythm verdict", "verdict": "works|tighten|cut", "weight": 0-100 }
    ... cover the whole script as 14-22 sequences in order
  ]
}

SECTION SUMMARIES (${n}):
${data}`, 18000, 'B');

  // ── Pass C: characters + relationships + rewrite proposals ──────────────────
  onProgress?.('Fichas de personaje y propuestas…', 93);
  const C = await call<{ characters: CharacterSheet[]; relationship_map: RelationshipEdge[]; rewrite_proposals: RewriteProposal[] }>(`${qualityPreamble(language)}${guidanceBlock(guidance)}

You are a script analyst writing CHARACTER SHEETS + a relationship map + concrete rewrite proposals for "${filename}".
Return ONLY valid JSON:
{
  "characters": [ { "name": "exact", "role": "protagonist/antagonist/...", "psychology": "2-3 sentences", "contradiction": "internal contradiction", "coherence": "are actions consistent with personality?", "arc": "transformation arc start→end", "relationships": "key relationships" } ... main cast, 4-8 ],
  "relationship_map": [ { "from": "char", "to": "char", "dynamic": "the dynamic/conflict between them" } ... key edges ],
  "rewrite_proposals": [ { "problem": "a concrete problem", "proposal": "the concrete fix (e.g. cut character X and merge into Y; move the inciting incident to p.10; change the ending because the theme demands it)" } ... 5-8 ]
}

SECTION SUMMARIES (${n}):
${data}`, 14000, 'C');

  const a = A ?? {};
  // Targeted elevation plan — how to strengthen the weakest sequences/threads.
  onProgress?.('Recomendaciones para potenciar el guion…', 97);
  const weakSeq = (B?.sequences ?? []).slice().sort((x, y) => (x.weight ?? 0) - (y.weight ?? 0)).slice(0, 5);
  const weakSignals = [
    `LOW-POWER SEQUENCES: ${weakSeq.map(s => `${s.title} (${s.act}, peso ${s.weight}/100, ${s.verdict}): ${s.dramatic_function}`).join(' | ') || '—'}`,
    `PLOT WEIGHTS: ${(a.plot_weights ?? []).map(p => `${p.label} ${p.weight}%`).join(', ') || '—'}`,
    `ATTENTION DIPS: ${(a.attention_map ?? []).filter(p => p.weight < 50).map(p => `${p.label} (${p.weight}/100)`).join(', ') || '—'}`,
    `CORE PROBLEM: ${a.diagnosis?.core_problem ?? '—'}`,
    `IMPROVEMENTS: ${(a.improvements ?? []).join('; ') || '—'}`,
  ].join('\n');
  const elevation = await buildElevationPlan(weakSignals, language);

  onProgress?.('Valoración profesional del guion…', 98);
  const paDigest = [
    `LOGLINE: ${a.logline ?? ''}`,
    `DIAGNOSIS: ${a.diagnosis?.what_works ?? ''} · ${a.diagnosis?.core_problem ?? ''}`,
    `THEME: ${a.theme?.thesis ?? ''} · tone ${a.theme?.tone ?? ''} · symbology ${a.theme?.symbology ?? ''}`,
    `PLOT WEIGHTS: ${(a.plot_weights ?? []).map(p => `${p.label} ${p.weight}%`).join(', ')}`,
    `KEY SEQUENCES: ${(B?.sequences ?? []).slice(0, 6).map(s => `${s.act} ${s.title} (${s.weight}/100)`).join(' | ')}`,
    `STANDOUTS: ${(a.standout_elements ?? []).join('; ')}`,
    `IMPROVEMENTS: ${(a.improvements ?? []).join('; ')}`,
  ].join('\n');
  const assessment = await buildProfessionalAssessment(paDigest, language);

  return {
    title: filename,
    logline: a.logline ?? '',
    overall_score: typeof a.overall_score === 'number' ? a.overall_score : 0,
    diagnosis: a.diagnosis ?? { what_works: '', core_problem: '', rewrite_direction: '' },
    sequences: B?.sequences ?? [],
    characters: C?.characters ?? [],
    relationship_map: C?.relationship_map ?? [],
    dialogue: a.dialogue ?? { assessment: '', notes: [] },
    theme: a.theme ?? { thesis: '', tone: '', symbology: '', coherence: '' },
    rewrite_proposals: C?.rewrite_proposals ?? [],
    plot_weights: a.plot_weights ?? [],
    attention_map: a.attention_map ?? [],
    standout_elements: a.standout_elements ?? [],
    improvements: a.improvements ?? [],
    ...(elevation ? { elevation_plan: elevation } : {}),
    ...(assessment ? { professional_assessment: assessment } : {}),
  };
}
