/**
 * screenplay-completion.ts
 * Analyses an incomplete screenplay and produces a professional completion guide:
 *  - Current act position + dramatic arc of what exists
 *  - What works / what needs work
 *  - Missing beats (Save the Cat 15 beats mapped to pages)
 *  - Tension map of existing pages
 *  - Thematic analysis
 *  - Opening assessment
 *  - Scene-by-scene plan for the missing portion
 *  - Improvement opportunities + completion priorities
 *  - Nomenclature consistency notes
 *  - Harmonious colour palettes per scene type
 */

import { callClaudeJSON }                from '@/lib/services/ai-client';
import { qualityPreamble, richnessPreamble } from '@/lib/services/prompt-quality';
import { craftCanonBlock } from '@/lib/lenses/craft-canon';
import { detectLanguage }                from '@/lib/utils/detect-language';
import { tagForPrompt }                  from '@/lib/utils/tagged-input';
import { updateJob }                     from '@/lib/pipeline/job-store';
import type { SceneColorPalette }        from './screenplay-analysis';
import { buildProfessionalAssessment }   from '@/lib/lenses/professional-assessment';
import type { ProfessionalAssessment }   from '@/lib/lenses/professional-assessment';

// ── Interfaces ────────────────────────────────────────────────────────────────

export interface ScriptScenePlan {
  number:        number;
  slugline:      string;
  development:   string;    // 3-4 sentences: how the scene unfolds in detail
  purpose:       string;
  key_action:    string;
  dialogue_note: string;
  page_estimate: number;
}

export interface CompletionDramaticArc {
  existing_arc:     string;    // narrative description of what's been written
  turning_points:   string[];  // turning points detected so far
  momentum_notes:   string;    // where momentum is strong / weak in existing pages
}

export interface CompletionTensionMap {
  curve_description: string;
  peak_moments:      string[];
  tension_valleys:   string[];
  pacing_issues:     string[];
}

export interface CompletionThematic {
  central_themes:      string[];
  theme_development:   string;
  suggested_themes:    string[];  // themes to develop in remaining pages
}

export interface CompletionOpening {
  hook_quality:   number;  // 1–10
  hook_analysis:  string;
  what_works:     string;
  what_to_fix:    string;
}

export interface CompletionPriority {
  section:   string;
  action:    string;
  priority:  'high' | 'medium' | 'low';
}

export interface ScreenplayCompletionGuide {
  title:             string;
  current_pages:     number;
  current_act:       string;
  current_position:  string;
  what_works:        string[];
  what_needs_work:   string[];
  missing_structure: {
    beats_missing: string[];
    summary:       string;
  };
  characters_to_develop: {
    name:              string;
    current_state:     string;
    suggested_dev:     string;
  }[];
  scene_plan:            ScriptScenePlan[];
  nomenclature_notes:    string[];
  color_palettes:        SceneColorPalette[];
  extra_ideas:           string[];
  // ── New deep-analysis fields ──────────────────────────────────────────────
  dramatic_arc:              CompletionDramaticArc;
  tension_map:               CompletionTensionMap;
  thematic_analysis:         CompletionThematic;
  opening_assessment:        CompletionOpening;
  improvement_opportunities: string[];
  completion_priorities:     CompletionPriority[];
  professional_assessment?:  ProfessionalAssessment;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function estimatePages(text: string): number {
  return Math.max(1, Math.round(text.trim().split(/\s+/).length / 55));
}

function countScenes(text: string): number {
  // Same comprehensive regex as screenplay-analysis.ts — handles numbered, derivative, no-period variants
  return (text.match(/^(\d+[A-Z]?\.?\s+)?(INT|EXT|INT\.?\/EXT|EXT\.?\/INT)[\./ ]/gim) ?? []).length;
}

// To CONTINUE an unfinished screenplay coherently, the model must read
// everything already written — otherwise it resumes from the wrong point. We
// read up to 15k words (covers virtually any partial screenplay) in the single
// call we already make. Input-only cost increase, no extra calls.
function truncate(text: string, maxWords = 15_000): string {
  const words = text.trim().split(/\s+/);
  return words.length > maxWords
    ? words.slice(0, maxWords).join(' ') + '\n\n[... truncated ...]'
    : text;
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function buildScreenplayCompletionGuide(
  jobId:       string,
  text:        string,
  targetPages: number,
  direction?:  string,
  lang = 'en',
): Promise<ScreenplayCompletionGuide> {

  const currentPages = estimatePages(text);
  const sceneCount   = countScenes(text);
  // Tagged and measured. Deciding what a half-finished script still needs
  // depends on knowing what it already HAS — how many scenes, how much
  // dialogue, who speaks and how often — and those are counted here rather
  // than inferred from a slice.
  const sample       = tagForPrompt(truncate(text), 40_000).block;
  const language     = detectLanguage(text);   // guide in the screenplay's language

  const directionNote = direction ? `\nAuthor's intended direction: "${direction}"` : '';

  // ── Part 1: Structure + character analysis ───────────────────────────────────
  updateJob(jobId, { statusMessage: 'Analysing current act position and characters…', progress: 15 });

  const p1Prompt = `${qualityPreamble(language)}
${craftCanonBlock()}

You are a professional screenplay development consultant. Analyse this incomplete screenplay.

SCREENPLAY (~${currentPages} pages, ~${sceneCount} scenes):
---
${sample}
---
${directionNote}
Target final length: ~${targetPages} pages.

Return ONLY valid JSON:
{
  "title": "...",
  "current_act": "e.g. Mid Act II",
  "current_position": "Brief description of where the story stands",
  "what_works": ["strength 1", "strength 2", "strength 3"],
  "what_needs_work": ["issue 1", "issue 2", "issue 3"],
  "missing_structure": {
    "beats_missing": ["Midpoint", "All Is Lost", "Dark Night of the Soul", "Break into Three", "Finale", "Final Image"],
    "summary": "Clear paragraph describing what remains to be written."
  },
  "characters_to_develop": [
    { "name": "...", "current_state": "...", "suggested_dev": "..." }
  ],
  "nomenclature_notes": [
    "Keep sluglines consistent: always INT./EXT. LOCATION - TIME",
    "Avoid overusing parentheticals — trust the dialogue"
  ],
  "extra_ideas": ["Creative suggestion 1", "Subplot idea", "Tonal suggestion"]
}`;

  const p1 = await callClaudeJSON<Partial<ScreenplayCompletionGuide>>({
    prompt: p1Prompt, max_tokens: 8000, label: 'screenplay completion — current position & direction',
  });

  // ── Part 2: Scene plan + colour palettes ─────────────────────────────────────
  updateJob(jobId, { statusMessage: 'Building scene plan and colour palettes…', progress: 40 });

  const currentPos = p1.current_position ?? 'mid-story';
  const p2Prompt = `${richnessPreamble(language)}

You are a screenplay breakdown specialist. Continue from where this screenplay left off.

Current position: ${currentPos}
Pages written: ~${currentPages} | Target: ~${targetPages} pages
Missing beats: ${(p1.missing_structure?.beats_missing ?? []).join(', ')}
${directionNote}

Return ONLY valid JSON:
{
  "scene_plan": [
    {
      "number": 1,
      "slugline": "INT. LOCATION - DAY",
      "development": "3-4 sentences developing the scene IN DETAIL: how it unfolds, the conflict, the power shift, the turn",
      "purpose": "Narrative purpose of this scene",
      "key_action": "What physically happens",
      "dialogue_note": "Key line or subtext to hit",
      "page_estimate": 2
    }
  ],
  "color_palettes": [
    {
      "scene_type": "...",
      "mood": "...",
      "colors": [
        { "name": "...", "hex": "#RRGGBB", "usage": "..." },
        { "name": "...", "hex": "#RRGGBB", "usage": "..." },
        { "name": "...", "hex": "#RRGGBB", "usage": "..." },
        { "name": "...", "hex": "#RRGGBB", "usage": "..." },
        { "name": "...", "hex": "#RRGGBB", "usage": "..." }
      ],
      "rationale": "..."
    }
  ]
}

Provide 12–20 scenes in scene_plan covering the WHOLE missing portion (~${targetPages - currentPages} pages), each fully developed.
Provide 3–5 colour palettes for the UPCOMING scenes. All colours in each palette must be harmonious.`;

  const p2 = await callClaudeJSON<Partial<ScreenplayCompletionGuide>>({
    prompt: p2Prompt, max_tokens: 8000, label: 'screenplay completion — scene plan & palettes',
  });

  // ── Part 3: Dramatic arc, tension, themes, opening, priorities ───────────────
  updateJob(jobId, { statusMessage: 'Mapping dramatic arc, tension and themes…', progress: 65 });

  const p3Prompt = `${qualityPreamble(language)}

You are a master screenplay dramaturg. Perform a deep narrative analysis of this INCOMPLETE screenplay, then provide a roadmap for completion.

SCREENPLAY (~${currentPages} pages written of a target ~${targetPages}):
---
${sample}
---
${directionNote}

Return ONLY valid JSON:
{
  "dramatic_arc": {
    "existing_arc": "Narrative description of what has been written so far — setup, inciting incident, where we are in Act II.",
    "turning_points": [
      "Inciting incident at page XX: ...",
      "First turning point at page XX: ..."
    ],
    "momentum_notes": "Where the script accelerates, stalls, or loses focus in the existing pages."
  },
  "tension_map": {
    "curve_description": "How tension builds across the existing pages — is it steady, irregular, front-loaded?",
    "peak_moments": ["Page XX: ...", "Page XX: ..."],
    "tension_valleys": ["Pages XX-XX: tension drops because ...", "..."],
    "pacing_issues": ["Specific pacing problem and where it occurs", "..."]
  },
  "thematic_analysis": {
    "central_themes": ["Theme 1", "Theme 2", "Theme 3"],
    "theme_development": "How the central theme(s) are being explored so far.",
    "suggested_themes": ["Theme or motif to develop in remaining pages", "..."]
  },
  "opening_assessment": {
    "hook_quality": 7,
    "hook_analysis": "Detailed analysis of the opening image / first scene.",
    "what_works": "Specific things the opening does well.",
    "what_to_fix": "Specific actionable suggestions to strengthen the opening."
  },
  "improvement_opportunities": [
    "Most impactful change to make NOW: ...",
    "Second priority: ...",
    "Third priority: ...",
    "Fourth priority: ...",
    "Fifth priority: ..."
  ],
  "completion_priorities": [
    { "section": "Next scene to write", "action": "Specific instruction for completion", "priority": "high" },
    { "section": "Act II climax area", "action": "What must happen here", "priority": "high" },
    { "section": "Character arc resolution", "action": "How to close the arc", "priority": "medium" },
    { "section": "Thematic landing", "action": "How to land the theme", "priority": "medium" },
    { "section": "Final image", "action": "What the final image should mirror", "priority": "low" }
  ]
}

Rules:
- Focus the dramatic arc on what ALREADY EXISTS, not what's missing.
- improvement_opportunities: 5–7 items ordered by impact.
- completion_priorities: 5–8 items with concrete, specific actions.
- priority must be exactly "high", "medium", or "low".`;

  const p3 = await callClaudeJSON<Partial<ScreenplayCompletionGuide>>({
    prompt: p3Prompt, max_tokens: 8000, label: 'screenplay completion — dramatic arc & priorities',
  });

  const defaultDramaticArc: CompletionDramaticArc = {
    existing_arc:   '–',
    turning_points: [],
    momentum_notes: '–',
  };
  const defaultTensionMap: CompletionTensionMap = {
    curve_description: '–',
    peak_moments:      [],
    tension_valleys:   [],
    pacing_issues:     [],
  };
  const defaultThematic: CompletionThematic = {
    central_themes:   [],
    theme_development:'–',
    suggested_themes: [],
  };
  const defaultOpening: CompletionOpening = {
    hook_quality:  5,
    hook_analysis: '–',
    what_works:    '–',
    what_to_fix:   '–',
  };

  // Normalise nested arrays (AI may return objects with missing sub-fields)
  const arc      = p3.dramatic_arc     ?? defaultDramaticArc;
  arc.turning_points = arc.turning_points ?? [];

  const tmap = p3.tension_map ?? defaultTensionMap;
  tmap.peak_moments    = tmap.peak_moments    ?? [];
  tmap.tension_valleys = tmap.tension_valleys ?? [];
  tmap.pacing_issues   = tmap.pacing_issues   ?? [];

  const thematic = p3.thematic_analysis ?? defaultThematic;

  const assessment = await buildProfessionalAssessment([
    `MISSING STRUCTURE: ${(p1.missing_structure?.summary ?? '')}`,
    `WHAT WORKS: ${(p1.what_works ?? []).join('; ')}`,
    `WHAT NEEDS WORK: ${(p1.what_needs_work ?? []).join('; ')}`,
    `THEMES: ${(p3.thematic_analysis?.central_themes ?? []).join(', ')}`,
    `IMPROVEMENTS: ${(p3.improvement_opportunities ?? []).join('; ')}`,
  ].join('\n'), language).catch(() => null);
  thematic.central_themes   = thematic.central_themes   ?? [];
  thematic.suggested_themes = thematic.suggested_themes ?? [];

  const missingStruct = p1.missing_structure ?? { beats_missing: [], summary: '–' };
  missingStruct.beats_missing = missingStruct.beats_missing ?? [];

  return {
    title:              p1.title ?? 'Untitled Screenplay',
    current_pages:      currentPages,
    current_act:        p1.current_act ?? '–',
    current_position:   p1.current_position ?? '–',
    what_works:         p1.what_works ?? [],
    what_needs_work:    p1.what_needs_work ?? [],
    missing_structure:  missingStruct,
    characters_to_develop: p1.characters_to_develop ?? [],
    scene_plan:         (p2.scene_plan ?? []).map(s => ({
      ...s,
      number:        s.number        ?? 0,
      slugline:      s.slugline      ?? '',
      development:   s.development    ?? '',
      purpose:       s.purpose       ?? '',
      key_action:    s.key_action    ?? '',
      dialogue_note: s.dialogue_note ?? '',
      page_estimate: s.page_estimate ?? 1,
    })),
    nomenclature_notes: p1.nomenclature_notes ?? [],
    color_palettes:     (p2.color_palettes ?? []).map(p => ({ ...p, colors: p.colors ?? [] })),
    extra_ideas:        p1.extra_ideas ?? [],
    // Deep analysis — all sub-arrays normalised above
    dramatic_arc:              arc,
    tension_map:               tmap,
    thematic_analysis:         thematic,
    opening_assessment:        p3.opening_assessment        ?? defaultOpening,
    improvement_opportunities: p3.improvement_opportunities ?? [],
    completion_priorities:     (p3.completion_priorities ?? []).map(cp => ({
      ...cp,
      priority: (['high','medium','low'].includes(cp.priority as string) ? cp.priority : 'medium') as 'high' | 'medium' | 'low',
    })),
    ...(assessment ? { professional_assessment: assessment } : {}),
  };
}
