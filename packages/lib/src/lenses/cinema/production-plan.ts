/**
 * production-plan.ts — "Production Budget & Full Production Planner".
 *
 * From a treatment or screenplay + the user's production inputs (country,
 * known locations, available budget, desired dates, format/duration, level),
 * builds a ~30-32 page "Production Bible — Budget & Schedule":
 *
 *   executive summary · assumptions & inputs · detailed budget in THREE
 *   comparative scenarios (Low / Realistic / Premium) across full industry
 *   categories with notes and savings · financial analysis (gap, funding
 *   sources ICAA/Eurimages/TV/streaming, ROI comps) · full production
 *   timeline (phases + weekly tables for pre-pro, shoot, post, festivals) ·
 *   detailed shooting plan (blocks + 3 sample call sheets + daily crew) ·
 *   team recommendations + risk matrix · annexes (next-steps checklist,
 *   glossary, methodology).
 *
 * Europe/Spain-aware (ICAA, tax incentives, collective agreements) but the
 * user's country drives the assumptions. Budgets are RANGES with reasoning —
 * realistic and presentable, never fake precision.
 */

import { tagForPrompt } from '@/lib/utils/tagged-input';
import { callClaudeJSON }  from '@/lib/services/ai-client';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import { detectLanguage }  from '@/lib/utils/detect-language';
import { shootEstimate }   from '@/lib/nodes/tool-data';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ProdPlanInputs {
  country: string;          // main country/region
  locations: string;        // known locations (free text)
  budgetAvailable: string;  // e.g. "150.000 €" (free text, may be empty)
  dates: string;            // desired dates (optional, free text)
  format: string;           // largometraje / corto / serie / documental + target duration
  level: 'low' | 'realistic' | 'premium';
}

export interface BudgetCategory {
  category: string;
  low: string;              // range, e.g. "8.000-12.000 €"
  realistic: string;
  premium: string;
  note: string;             // AI justification
  savings: string;          // concrete saving recommendations
}

export interface TimelineRow { period: string; task: string; detail: string }
export interface ShootDay   { day: string; location: string; scenes: string; crew: string; notes: string }
export interface CallSheet  { day: string; location: string; call_time: string; scenes: string; cast_crew: string; logistics: string }
export interface RiskItem   { risk: string; probability: string; impact: string; mitigation: string }

export interface ProductionPlan {
  title: string;
  format: string;
  executive_summary: {
    total_budget_realistic: string;
    shoot_duration: string;
    key_locations: string[];
    viability: string;               // honest viability verdict
    highlights: string[];
  };
  assumptions: { input: string; value: string; implication: string }[];

  budget: {
    scenarios_note: string;          // how Low/Realistic/Premium differ
    categories: BudgetCategory[];    // the full industry list
    totals: { low: string; realistic: string; premium: string; vat_note: string };
  };

  financial: {
    available_vs_estimated: string;
    funding_gap: string;
    funding_sources: { source: string; fit: string }[];   // ICAA, Eurimages, TV…
    roi_projection: string;                                // comps-based, honest
  };

  timeline: {
    overview: { phase: string; months: string; summary: string }[];  // the Gantt in words
    preproduction: TimelineRow[];     // week by week
    shoot: ShootDay[];                // day/week by week
    postproduction: TimelineRow[];
    festivals_distribution: TimelineRow[];
  };

  shooting_plan: {
    blocks: { block: string; locations: string; days: string; rationale: string }[];
    call_sheets: CallSheet[];         // sample for first 3 days
    locations_plan: { primary: string; alternative: string; note: string }[];
  };

  team_risks: {
    team: { role: string; profile: string; when: string }[];
    risk_matrix: RiskItem[];
  };

  annexes: {
    next_steps: string[];
    glossary: { term: string; meaning: string }[];
    methodology: string;
  };
}

export const LEVEL_LABEL: Record<ProdPlanInputs['level'], string> = {
  low: 'Low (guerrilla/indie)', realistic: 'Realistic (industry standard)', premium: 'Premium (high-end)',
};

// ── Public API ────────────────────────────────────────────────────────────────

type PA = Pick<ProductionPlan, 'title' | 'format' | 'assumptions' | 'budget'>;
type PB = Pick<ProductionPlan, 'financial' | 'executive_summary'>;
type PC = Pick<ProductionPlan, 'timeline'>;
type PD = Pick<ProductionPlan, 'shooting_plan' | 'team_risks' | 'annexes'>;

export async function buildProductionPlan(
  projectText: string,
  inputs: ProdPlanInputs,
  onProgress?: (msg: string, pct: number) => void,
  langHint?: string,
): Promise<ProductionPlan> {
  const lang     = langHint || detectLanguage(projectText);
  const preamble = qualityPreamble(lang);
  // Tagged rather than sliced raw: a production plan is costed from action
  // blocks, locations and speaking parts, which are exactly what the tagging
  // makes countable instead of guessable.
  const tagged  = tagForPrompt(projectText, 9000);
  // Pages, scenes, locations, company moves, night work and the shooting days are COUNTED by code (the node engine); the model decides budgets and schedules from those numbers.
  const estimate = shootEstimate(projectText, lang);
  const project = `${estimate ? estimate + '\n\n' : ''}${tagged.measured}\n\n${tagged.text}`;
  const inputsBlock = `USER'S PRODUCTION INPUTS:
- Main country/region: ${inputs.country || 'not specified — infer from the project; use internationally standard assumptions'}
- Known locations: ${inputs.locations || 'none given'}
- Available budget: ${inputs.budgetAvailable || 'not given'}
- Desired dates: ${inputs.dates || 'no dates — use a flexible relative plan ("Week 1-3")'}
- Format & target duration: ${inputs.format || 'infer from the text'}
- Desired production level: ${LEVEL_LABEL[inputs.level]}`;

  // ── Pass A: assumptions + full 3-scenario budget ─────────────────────────────
  onProgress?.('Analyzing the project and breaking down the budget…', 12);
  const a = await callClaudeJSON<PA>({
    label: 'production-plan/budget',
    max_tokens: 10000,
    prompt: `${preamble}

You are a seasoned line producer budgeting the project below. The main
country's film-industry rules drive the numbers (public funds, tax incentives,
union/collective agreements — e.g. state incentives in the US, BFI in the UK,
ICAA in Spain, whatever applies to the user's region). Build the budget in
THREE comparative scenarios
(Low / Realistic / Premium) as RANGES — realistic and presentable, never fake
precision. Every category needs a justification note and concrete savings.

${inputsBlock}

THE PROJECT (treatment/script):
"""
${project}
"""

Return ONLY valid JSON:
{
  "title": "project title",
  "format": "format + target duration",
  "assumptions": [ { "input": "country|locations|budget|dates|format|level", "value": "what was given/assumed", "implication": "how it shapes the plan" } ],
  "budget": {
    "scenarios_note": "how Low / Realistic / Premium differ in this project",
    "categories": [ { "category": "one of: Development & rights; Pre-production; Creative & technical crew; Casting & talent; Locations, permits & logistics; Production/shoot (equipment, transport, catering); Art, sets, wardrobe & makeup; Post-production; Music & rights; Marketing, festivals & distribution; Legal & insurance; Contingency (12-15%)", "low": "range in the country's currency", "realistic": "range", "premium": "range", "note": "justification with realistic day rates where relevant", "savings": "concrete saving recommendations" } ],   // ALL 12 categories
    "totals": { "low": "range", "realistic": "range", "premium": "range", "vat_note": "VAT/sales-tax treatment note for the country" }
  }
}`,
  });

  const budgetBrief = JSON.stringify({ title: a.title, format: a.format, totals: a.budget.totals }).slice(0, 2000);

  // Passes B, C and D each depend only on A (or on the raw project), never on
  // each other — so they run in PARALLEL instead of three serial round-trips.
  onProgress?.('Financing, timeline and shooting plan…', 40);

  // ── Pass B: financial analysis + executive summary ───────────────────────────
  const bP = callClaudeJSON<PB>({
    label: 'production-plan/financial',
    max_tokens: 6000,
    prompt: `${preamble}

You are the executive producer. Given the budget totals and the user's
available money, produce the financial analysis and the executive summary.
Be HONEST about viability — a sugar-coated verdict helps no one.

${inputsBlock}
BUDGET: """${budgetBrief}"""

Return ONLY valid JSON:
{
  "financial": {
    "available_vs_estimated": "the comparison, in plain terms",
    "funding_gap": "the gap and what it means",
    "funding_sources": [ { "source": "national/regional film funds|tax incentives|broadcasters|co-production|streamers|pre-sales|crowdfunding…", "fit": "why it fits THIS project + typical amounts" } ],
    "roi_projection": "approximate ROI reasoning based on comparable titles — honest ranges"
  },
  "executive_summary": {
    "total_budget_realistic": "the realistic total range",
    "shoot_duration": "estimated shoot length",
    "key_locations": ["3-5"],
    "viability": "honest verdict: viable as-is / viable with adjustments / needs rethink — and why",
    "highlights": ["4-6 bullet takeaways an investor reads first"]
  }
}`,
  });

  // ── Pass C: full production timeline ─────────────────────────────────────────
  const cP = callClaudeJSON<PC>({
    label: 'production-plan/timeline',
    max_tokens: 9000,
    prompt: `${preamble}

You are the production manager. Build the COMPLETE production timeline for
this project${inputs.dates ? ` anchored to the desired dates (${inputs.dates}) — use real calendar periods and mind public holidays` : ' as a flexible relative plan ("Week 1-3")'}:
phase overview (development → premiere, in months) + weekly tables for
pre-production, shoot, post-production and festivals/distribution.

${inputsBlock}
BUDGET: """${budgetBrief}"""

Return ONLY valid JSON:
{ "timeline": {
  "overview": [ { "phase": "Development & financing|Pre-production|Shoot|Post-production|Marketing & distribution", "months": "e.g. months 1-4", "summary": "" } ],
  "preproduction": [ { "period": "Week 1|date", "task": "", "detail": "" } ],   // week by week
  "shoot": [ { "day": "Day 1-3|Week 1|date", "location": "", "scenes": "", "crew": "crew needed", "notes": "" } ],
  "postproduction": [ { "period": "", "task": "editing|sound|color|VFX|mastering", "detail": "" } ],
  "festivals_distribution": [ { "period": "", "task": "", "detail": "" } ]
} }`,
  });

  // ── Pass D: shooting plan + team/risks + annexes ─────────────────────────────
  const dP = callClaudeJSON<PD>({
    label: 'production-plan/shoot-team',
    max_tokens: 9000,
    prompt: `${preamble}

You are the first AD + line producer. Produce (a) the detailed shooting plan
(blocks with rationale, sample call sheets for the FIRST 3 DAYS, locations
plan with alternatives), (b) recommended key crew profiles and a risk matrix
(probability × impact with mitigations), and (c) the annexes.

${inputsBlock}
PROJECT: """${project.slice(0, 6000)}"""

Return ONLY valid JSON:
{
  "shooting_plan": {
    "blocks": [ { "block": "Block 1", "locations": "", "days": "", "rationale": "why grouped this way" } ],
    "call_sheets": [ { "day": "Day 1", "location": "", "call_time": "", "scenes": "", "cast_crew": "", "logistics": "transport, meals, weather plan" } ],   // exactly 3
    "locations_plan": [ { "primary": "", "alternative": "", "note": "" } ]
  },
  "team_risks": {
    "team": [ { "role": "director|DP|editor|producer|line producer|production sound…", "profile": "what to look for", "when": "phase they join" } ],
    "risk_matrix": [ { "risk": "", "probability": "low|medium|high", "impact": "low|medium|high", "mitigation": "" } ]   // 6-10
  },
  "annexes": {
    "next_steps": ["actionable checklist, in order"],
    "glossary": [ { "term": "", "meaning": "" } ],   // 8-12 production terms
    "methodology": "how these estimates were built (rates sources, norms considered) — honest about being AI estimates to validate"
  }
}`,
  });

  const [b, c, d] = await Promise.all([bP, cP, dP]);

  onProgress?.('Assembling the production plan…', 94);
  return { ...a, ...b, ...c, ...d };
}
