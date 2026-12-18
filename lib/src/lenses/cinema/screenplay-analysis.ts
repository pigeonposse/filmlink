/**
 * screenplay-analysis.ts
 * Deep analysis of a screenplay file:
 *  - Nomenclature quality (sluglines, parentheticals, V.O./O.S., transitions, camera)
 *  - Character weight & dialogue counts
 *  - 3-act structure detection + dramatic arc
 *  - Tension map (curve, peaks, valleys, pacing issues)
 *  - Thematic analysis
 *  - Opening assessment (hook quality)
 *  - Improvement opportunities + rewrite action plan
 *  - Scene distribution (INT/EXT, DAY/NIGHT)
 *  - Colour-palette recommendations per scene type/mood
 */

import { tagForPrompt } from '@/lib/utils/tagged-input';
import { callClaudeJSON }                from '@/lib/services/ai-client';
import { buildElevationPlan }            from '@/lib/lenses/elevation';
import type { ElevationPlan }            from '@/lib/lenses/elevation';
import { qualityPreamble }               from '@/lib/services/prompt-quality';
import { craftCanonBlock } from '@/lib/lenses/craft-canon';
import { detectLanguage }                from '@/lib/utils/detect-language';
import { updateJob }                     from '@/lib/pipeline/job-store';

// ── Interfaces ────────────────────────────────────────────────────────────────

export interface ScriptCharacter {
  name: string;
  dialogue_count: number;
  screen_time: string;     // e.g. "Heavy / Medium / Light"
  role: string;            // Protagonist / Antagonist / Supporting / Minor
  arc: string;
}

export interface ColorSwatch {
  name:  string;
  hex:   string;
  usage: string;
}

export interface SceneColorPalette {
  scene_type:  string;
  mood:        string;
  colors:      ColorSwatch[];
  rationale:   string;
}

export interface NomenclatureReport {
  sluglines_quality:           string;
  parentheticals_quality:      string;
  transitions_used:            string[];
  camera_directions_noted:     string;
  dialogue_extensions_found:   string[];
  format_score:                number;
  issues:                      string[];
  recommendations:             string[];
}

export interface DramaticArc {
  act_breakdown:    string;    // narrative description of each act
  turning_points:   string[];  // key turning points (4–6)
  momentum_notes:   string;    // pacing / narrative momentum analysis
}

export interface TensionMap {
  curve_description: string;
  peak_moments:      string[];
  tension_valleys:   string[];
  pacing_issues:     string[];
}

export interface ThematicAnalysis {
  central_themes:      string[];  // 3–5 themes
  theme_development:   string;    // how themes evolve through the screenplay
  symbolic_elements:   string[];  // recurring motifs / symbols
}

export interface OpeningAssessment {
  hook_quality:   number;   // 1–10
  hook_analysis:  string;
  what_works:     string;
  what_to_fix:    string;
}

export interface RewritePriority {
  section:   string;
  action:    string;
  priority:  'high' | 'medium' | 'low';
}

export interface ScreenplayAnalysis {
  title:                 string;
  estimated_pages:       number;
  scene_count:           number;
  format_type:           string;
  unheadered_content:    boolean;   // true → more pages than scene count explains
  unheadered_note:       string;    // human-readable explanation
  act_structure: {
    act1_pages: string;
    midpoint:   string;
    act2_pages: string;
    act3_pages: string;
    notes:      string;
  };
  characters:        ScriptCharacter[];
  nomenclature:      NomenclatureReport;
  strengths:         string[];
  weaknesses:        string[];
  pacing_notes:      string;
  color_palettes:    SceneColorPalette[];
  overall_score:     number;
  summary:           string;
  // ── New deep-analysis fields ──────────────────────────────────────────────
  dramatic_arc:              DramaticArc;
  tension_map:               TensionMap;
  thematic_analysis:         ThematicAnalysis;
  opening_assessment:        OpeningAssessment;
  improvement_opportunities: string[];
  rewrite_action_plan:       RewritePriority[];
  elevation_plan?:           ElevationPlan;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function estimatePages(text: string): number {
  return Math.max(1, Math.round(text.trim().split(/\s+/).length / 55));
}

interface ScreenplayStructureStats {
  sceneCount:          number;
  estimatedPages:      number;
  unheaderedContent:   boolean;   // true when page count suggests more content than scenes alone explain
  unheaderedNote:      string;    // human-readable note for the AI prompt
}

function analyzeScreenplayStructure(text: string): ScreenplayStructureStats {
  const estPages = estimatePages(text);

  /**
   * Comprehensive slugline regex — matches ALL of:
   *   Standard:    INT. LUGAR. DÍA   /   EXT. LUGAR. NOCHE   /   INT./EXT. ...
   *   Numbered:    42. INT. ...       /   001. EXT. ...
   *   Derivative:  42A. INT. ...      /   001B. EXT. ...     /   12C. INT./EXT. ...
   *   No-period:   INT LUGAR DÍA      (some writers omit the period)
   *
   * Pattern breakdown:
   *   ^               — start of line
   *   (\d+[A-Z]?\.?\s+)?  — optional scene number (42, 001, 42A, 12B) followed by optional dot+space
   *   (INT|EXT|INT\.?\/EXT|EXT\.?\/INT)  — INT / EXT / INT/EXT / EXT/INT
   *   [\./ ]          — separator after the keyword (dot, slash, or space)
   */
  const SLUGLINE_RE = /^(\d+[A-Z]?\.?\s+)?(INT|EXT|INT\.?\/EXT|EXT\.?\/INT)[\./ ]/gim;
  const sceneMatches = text.match(SLUGLINE_RE) ?? [];
  const sceneCount = sceneMatches.length;

  /**
   * Heuristic: a scene averages ~1–2 pages (55–110 words in screenplay format).
   * If detected pages are significantly more than scenes × 1.5 we flag unheadered content.
   * e.g.  29 scenes → expect up to ~44 pages; if we have 80 pages → flag it.
   */
  const expectedMaxPages = Math.max(sceneCount * 1.5, 5);
  const unheaderedContent = estPages > expectedMaxPages;
  const unheaderedNote = unheaderedContent
    ? `NOTE: The document appears to have ~${estPages} pages but only ${sceneCount} scene headings were detected. There is likely additional unheadered content (draft scenes, prose notes, or incomplete sections without sluglines) that should be reviewed.`
    : `Document has ~${estPages} pages and ${sceneCount} scene headings — ratio looks normal.`;

  return { sceneCount, estimatedPages: estPages, unheaderedContent, unheaderedNote };
}

// Coverage: a typical feature screenplay is ~20-25k words and fits comfortably
// in a single Opus call (200k context). We read up to 15k words so the analysis
// sees the climax and third act, not just the first 40%. This raises only INPUT
// tokens of calls we already make — no extra calls, no extra output cost.
function truncateForAnalysis(text: string, maxWords = 15_000): string {
  const words = text.trim().split(/\s+/);
  const capped = words.length > maxWords
    ? words.slice(0, maxWords).join(' ') + '\n\n[... screenplay truncated for analysis ...]'
    : text;

  // Hand the model a script whose structure is already resolved — sluglines,
  // action, cues, dialogue — plus counted facts about its shape. Both are
  // deterministic, so the model stops re-deriving what the format encoded and
  // stops estimating figures we can simply count.
  const tagged = tagForPrompt(capped, capped.length * 2);
  return `${tagged.measured}\n\n${tagged.text}`;
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function analyzeScreenplay(
  jobId:      string,
  text:       string,
  filename:   string,
  onProgress: (msg: string, pct: number) => void,
): Promise<ScreenplayAnalysis> {

  const stats      = analyzeScreenplayStructure(text);
  const estPages   = stats.estimatedPages;
  const sceneCount = stats.sceneCount;
  const sample     = truncateForAnalysis(text);
  const language   = detectLanguage(text);   // analyse in the screenplay's language

  // ── Part 1: Structure + characters ──────────────────────────────────────────
  onProgress('Detecting act structure and character weights…', 15);
  updateJob(jobId, { statusMessage: 'Detecting act structure and character weights…', progress: 15 });

  const p1Prompt = `${qualityPreamble(language)}
${craftCanonBlock()}

You are a Hollywood screenplay analyst. Analyse the following screenplay excerpt.

SCREENPLAY (~${estPages} pages, ~${sceneCount} scenes detected):
${stats.unheaderedNote}
---
${sample}
---

Return ONLY valid JSON with this exact shape:
{
  "title": "...",
  "format_type": "spec|shooting|unknown",
  "act_structure": {
    "act1_pages": "pages 1-XX",
    "midpoint":   "page ~XX",
    "act2_pages": "pages XX-XX",
    "act3_pages": "pages XX-end",
    "notes": "..."
  },
  "characters": [
    { "name": "...", "dialogue_count": 0, "screen_time": "Heavy|Medium|Light", "role": "Protagonist|Antagonist|Supporting|Minor", "arc": "..." }
  ],
  "strengths":  ["...", "..."],
  "weaknesses": ["...", "..."],
  "pacing_notes": "...",
  "overall_score": 7,
  "summary": "Two-sentence executive summary."
}

Rules:
- List ALL named characters who have dialogue, sorted by dialogue_count descending.
- overall_score: 1 (unusable) to 10 (professional-ready).
- Be specific and constructive.`;

  // Parts 1 and 2 analyse the same excerpt independently (structure/characters
  // vs nomenclature/palettes); only part 3 needs both. Run 1 and 2 in PARALLEL.
  const p1P = callClaudeJSON<Partial<ScreenplayAnalysis>>({
    prompt: p1Prompt, max_tokens: 8000, label: 'screenplay structure & characters',
  });

  // ── Part 2: Nomenclature + colour palettes ───────────────────────────────────
  onProgress('Analysing nomenclature and building colour palettes…', 40);
  updateJob(jobId, { statusMessage: 'Analysing nomenclature and building colour palettes…', progress: 40 });

  const p2Prompt = `${qualityPreamble(language)}
${craftCanonBlock()}

You are a screenplay format specialist. Analyse the nomenclature and visual mood of this script excerpt.

SCREENPLAY (~${estPages} pages):
---
${sample}
---

Return ONLY valid JSON with this exact shape:
{
  "nomenclature": {
    "sluglines_quality": "Description of slugline usage, consistency, INT./EXT./location/time format.",
    "parentheticals_quality": "Are parentheticals (wrylies) used correctly and sparingly?",
    "transitions_used": ["CUT TO:", "FADE OUT."],
    "camera_directions_noted": "Description of any camera directions found and whether spec-script-friendly.",
    "dialogue_extensions_found": ["V.O.", "O.S."],
    "format_score": 8,
    "issues": ["List of specific formatting problems"],
    "recommendations": ["Concrete improvement suggestions"]
  },
  "color_palettes": [
    {
      "scene_type": "Scene type or location (e.g. Interrogation room, Chase through market)",
      "mood": "Dominant emotional tone",
      "colors": [
        { "name": "Slate Black",  "hex": "#1A1A2E", "usage": "Walls, shadows" },
        { "name": "Cold Blue",    "hex": "#16213E", "usage": "Background fill" },
        { "name": "Steel Grey",   "hex": "#8B9BB4", "usage": "Mid-tones, props" },
        { "name": "Pale Amber",   "hex": "#E8B86D", "usage": "Practical lights" },
        { "name": "Off-White",    "hex": "#F0EDE4", "usage": "Skin tones, highlights" }
      ],
      "rationale": "Why these colours work for this scene type."
    }
  ]
}

Provide 4 to 6 distinct scene-type colour palettes derived from the actual locations and moods in this screenplay.
All 5 colours in each palette must be visually harmonious.`;

  const p2P = callClaudeJSON<Partial<ScreenplayAnalysis>>({
    prompt: p2Prompt, max_tokens: 8000, label: 'screenplay dialogue & scene palettes',
  });

  // ── Part 3: Dramatic arc, tension map, themes, opening, improvement plan ─────
  const [p1, p2] = await Promise.all([p1P, p2P]);

  onProgress('Mapping dramatic arc, tension and themes…', 65);
  updateJob(jobId, { statusMessage: 'Mapping dramatic arc, tension and themes…', progress: 65 });

  // Dramatic-arc analysis must see the whole story (climax + resolution live in
  // the final pages), so it reads the same wide sample as Part 1.
  const p3Sample = truncateForAnalysis(text, 15_000);
  const p3Prompt = `${qualityPreamble(language)}

You are a master screenplay dramaturg. Perform a deep narrative analysis of this screenplay.

SCREENPLAY (~${estPages} pages, ~${sceneCount} scenes):
${stats.unheaderedNote}
---
${p3Sample}
---

Return ONLY valid JSON with this exact shape:
{
  "dramatic_arc": {
    "act_breakdown": "Paragraph describing what narratively happens in each act — setup, confrontation, resolution — with page references.",
    "turning_points": [
      "Inciting incident at page XX: ...",
      "First turning point at page XX: ...",
      "Midpoint at page XX: ...",
      "Dark moment at page XX: ...",
      "Climax at page XX: ..."
    ],
    "momentum_notes": "Analysis of narrative momentum: where the script accelerates, stalls, or loses focus."
  },
  "tension_map": {
    "curve_description": "How tension builds across the three acts — is it steady, irregular, front-loaded?",
    "peak_moments": [
      "Page XX: ...",
      "Page XX: ..."
    ],
    "tension_valleys": [
      "Pages XX-XX: tension drops because ...",
      "Pages XX-XX: ..."
    ],
    "pacing_issues": [
      "Specific pacing problem and where it occurs",
      "..."
    ]
  },
  "thematic_analysis": {
    "central_themes": ["Theme 1", "Theme 2", "Theme 3"],
    "theme_development": "How the central theme(s) evolve or are tested through the narrative.",
    "symbolic_elements": ["Symbol or motif 1 and its meaning", "Symbol 2", "Symbol 3"]
  },
  "opening_assessment": {
    "hook_quality": 7,
    "hook_analysis": "Detailed analysis of the opening image / first scene and how effectively it hooks the reader.",
    "what_works": "Specific things the opening does well.",
    "what_to_fix": "Specific actionable suggestions to strengthen the opening."
  },
  "improvement_opportunities": [
    "Most impactful change: ...",
    "Second priority: ...",
    "Third priority: ...",
    "Fourth priority: ...",
    "Fifth priority: ..."
  ],
  "rewrite_action_plan": [
    { "section": "Act I, pages 1-10", "action": "Specific rewrite instruction", "priority": "high" },
    { "section": "Midpoint, page ~55", "action": "Specific rewrite instruction", "priority": "high" },
    { "section": "Act II, pages 60-75", "action": "Specific rewrite instruction", "priority": "medium" },
    { "section": "Act III", "action": "Specific rewrite instruction", "priority": "medium" },
    { "section": "Throughout", "action": "Recurring issue to fix", "priority": "low" }
  ]
}

Rules:
- Be specific — always reference page numbers or scene locations.
- improvement_opportunities: list 5–7 items ordered by impact.
- rewrite_action_plan: 5–8 items with realistic section labels and concrete actions.
- priority must be exactly "high", "medium", or "low".`;

  const p3 = await callClaudeJSON<Partial<ScreenplayAnalysis>>({
    prompt: p3Prompt, max_tokens: 8000, label: 'screenplay dramatic arc & themes',
  });

  // ── Merge ────────────────────────────────────────────────────────────────────
  const defaultDramaticArc: DramaticArc = {
    act_breakdown:  '–',
    turning_points: [],
    momentum_notes: '–',
  };
  const defaultTensionMap: TensionMap = {
    curve_description: '–',
    peak_moments:      [],
    tension_valleys:   [],
    pacing_issues:     [],
  };
  const defaultThematic: ThematicAnalysis = {
    central_themes:    [],
    theme_development: '–',
    symbolic_elements: [],
  };
  const defaultOpening: OpeningAssessment = {
    hook_quality:  5,
    hook_analysis: '–',
    what_works:    '–',
    what_to_fix:   '–',
  };

  // Normalise nested arrays so PDF generators never receive undefined sub-arrays
  const arc      = p3.dramatic_arc     ?? defaultDramaticArc;
  arc.turning_points = arc.turning_points ?? [];

  const tmap = p3.tension_map ?? defaultTensionMap;
  tmap.peak_moments    = tmap.peak_moments    ?? [];
  tmap.tension_valleys = tmap.tension_valleys ?? [];
  tmap.pacing_issues   = tmap.pacing_issues   ?? [];

  const thematic = p3.thematic_analysis ?? defaultThematic;
  thematic.central_themes   = thematic.central_themes   ?? [];
  thematic.symbolic_elements = thematic.symbolic_elements ?? [];

  const nomenclature = p2.nomenclature ?? {
    sluglines_quality: '–', parentheticals_quality: '–',
    transitions_used: [], camera_directions_noted: '–',
    dialogue_extensions_found: [], format_score: 5, issues: [], recommendations: [],
  };
  nomenclature.transitions_used          = nomenclature.transitions_used          ?? [];
  nomenclature.dialogue_extensions_found = nomenclature.dialogue_extensions_found ?? [];
  nomenclature.issues                    = nomenclature.issues                    ?? [];
  nomenclature.recommendations           = nomenclature.recommendations           ?? [];

  const result: ScreenplayAnalysis = {
    title:               (p1.title ?? filename.replace(/\.[^.]+$/, '')) || 'Untitled Screenplay',
    estimated_pages:     estPages,
    scene_count:         sceneCount,
    format_type:         p1.format_type ?? 'unknown',
    unheadered_content:  stats.unheaderedContent,
    unheadered_note:     stats.unheaderedNote,
    act_structure:   p1.act_structure ?? { act1_pages: '–', midpoint: '–', act2_pages: '–', act3_pages: '–', notes: '–' },
    characters:      (p1.characters ?? []).map(c => ({
      name:           c.name           ?? '–',
      dialogue_count: c.dialogue_count ?? 0,
      screen_time:    c.screen_time    ?? 'Medium',
      role:           c.role           ?? 'Supporting',
      arc:            c.arc            ?? '–',
    })),
    nomenclature,
    strengths:       p1.strengths ?? [],
    weaknesses:      p1.weaknesses ?? [],
    pacing_notes:    p1.pacing_notes ?? '–',
    color_palettes:  (p2.color_palettes ?? []).map(p => ({ ...p, colors: p.colors ?? [] })),
    overall_score:   p1.overall_score ?? 5,
    summary:         p1.summary ?? '–',
    // Deep analysis — all sub-arrays normalised above
    dramatic_arc:              arc,
    tension_map:               tmap,
    thematic_analysis:         thematic,
    opening_assessment:        p3.opening_assessment        ?? defaultOpening,
    improvement_opportunities: p3.improvement_opportunities ?? [],
    rewrite_action_plan:       (p3.rewrite_action_plan ?? []).map(r => ({
      ...r,
      priority: (['high','medium','low'].includes(r.priority as string) ? r.priority : 'medium') as 'high' | 'medium' | 'low',
    })),
  };

  // Targeted elevation plan — how to strengthen the weak points of the script.
  const weakChars = (result.characters ?? []).filter(c => c.dialogue_count > 0).sort((a, b) => a.dialogue_count - b.dialogue_count).slice(0, 4);
  const weakSignals = [
    `ACT STRUCTURE: I=${result.act_structure.act1_pages}, II=${result.act_structure.act2_pages}, III=${result.act_structure.act3_pages} (${result.act_structure.notes})`,
    `TENSION VALLEYS: ${(result.tension_map.tension_valleys ?? []).join('; ') || '—'}`,
    `PACING ISSUES: ${(result.tension_map.pacing_issues ?? []).join('; ') || '—'}`,
    `WEAKNESSES: ${(result.weaknesses ?? []).join('; ') || '—'}`,
    `UNDER-USED CHARACTERS (fewest lines): ${weakChars.map(c => `${c.name} (${c.dialogue_count} lines, ${c.role})`).join(', ') || '—'}`,
    `IMPROVEMENT OPPORTUNITIES: ${(result.improvement_opportunities ?? []).join('; ') || '—'}`,
  ].join('\n');
  const elevation = await buildElevationPlan(weakSignals, language);
  if (elevation) result.elevation_plan = elevation;

  return result;
}
