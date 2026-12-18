/**
 * novel-completion-guide.ts — Novel Completion Guide Generator
 *
 * Instead of generating the continuation as prose, this analyses the
 * existing manuscript and produces a professional completion guide:
 *
 *   • Chapter count analysis (detected or estimated)
 *   • Story position on the Save the Cat arc
 *   • What works vs. what needs work
 *   • Voice / style preservation notes
 *   • Plot structure for the MISSING parts only (Intro/Nudo/Desenlace)
 *   • Characters to develop further
 *   • Suggested chapter-by-chapter plan for the remaining story
 *   • Mechanics to preserve
 *   • Extra creative ideas
 */

import { callClaudeJSON } from '@/lib/services/ai-client';
import { richnessDirective } from '@/lib/services/prompt-quality';
import { updateJob }     from '@/lib/pipeline/job-store';
import { detectNovelStyle } from './style-detector';
import { buildProfessionalAssessment } from '@/lib/lenses/professional-assessment';
import type { ProfessionalAssessment } from '@/lib/lenses/professional-assessment';
import { BEATS }         from './beat-structure';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ChapterPlan {
  number:        number;
  title:         string;
  summary:       string;    // 4-6 sentences: how this chapter develops, in detail
  purpose:       string;    // narrative function (introduces X, escalates Y, resolves Z)
  key_events:    string[];
  scenes:        string[];  // concrete scenes that should make up this chapter
  turning_point: string;    // the value-shifting moment of the chapter
  emotional_arc: string;    // where the protagonist starts → ends emotionally
  word_target:   number;
}

/** Regla de tres per story block: its weight, how much is done, how much is missing. */
export interface CompletionBlock {
  block:         string;    // "Introducción (Acto I)" / "Nudo (Acto II)" / "Desenlace (Acto III)"
  weight:        number;    // 0-100 — how much of the whole novel this block should occupy
  done:          number;    // 0-100 — how much of this block is already written
  missing:       number;    // 0-100 — how much remains
  what_to_write: string;    // what must be written to complete this block
}

export interface NovelCompletionGuide {
  title:                      string;
  detected_chapters:          number;   // chapters found in text
  estimated_missing_chapters: number;
  current_position:           string;   // "Final del Acto I", "Punto Medio", etc.

  what_works:             string[];
  what_needs_work:        string[];
  voice_notes:            string;

  /** Only the MISSING plot sections are populated */
  missing_plot: {
    introduccion?: { summary: string; beats: string[]; emotional_arc: string };
    nudo?:         { summary: string; beats: string[]; midpoint: string; emotional_arc: string };
    desenlace?:    { summary: string; beats: string[]; emotional_arc: string };
  };

  characters_to_develop: {
    name:                  string;
    current_state:         string;
    suggested_development: string;
  }[];

  /** Regla de tres: weight / done / missing per story block. */
  completion_map:         CompletionBlock[];
  /** Concrete suggestions to elevate the whole novel to its strongest version. */
  elevation_suggestions:  string[];

  chapter_plan:           ChapterPlan[];
  mechanics_to_preserve:  string[];
  extra_ideas:            string[];

  mckee_analysis: {
    controlling_idea_suggested:  string;        // proposed moral premise for the full story
    commandments_present:        string[];       // which of the 5 Commandments exist in the manuscript
    commandments_missing:        string[];       // which must still be written
    turning_points_written:      string[];       // value-shifting moments already present
    turning_points_needed:       string[];       // value-shifting moments still to write
    story_gap_diagnosis:         string;         // gap between protagonist's desire and need
  };

  /** Full beat sheet: the existing work + the parts the tool adds, in order. */
  escaleta: { n: number; origin: 'existente' | 'a completar'; beat: string }[];
  /** Professional assessment axes (climax, motifs, value…). */
  professional_assessment?: ProfessionalAssessment;
}

// ── Detailed chapter-by-chapter development of the missing part ────────────────
/**
 * Generates the FULL development of the missing chapters in small batches so each
 * chapter is rich (long summary + events + scenes + turning point + emotional arc)
 * and never truncated. This is the heart of the "deep development" guide.
 */
async function generateMissingChapters(
  ctxBlock: string, missing: number, wordsPerChapter: number, lang: string,
): Promise<ChapterPlan[]> {
  const total = Math.max(1, Math.min(missing, 40));
  const BATCH = 6;
  const out: ChapterPlan[] = [];
  for (let from = 1; from <= total; from += BATCH) {
    const to = Math.min(from + BATCH - 1, total);
    let res: { chapters?: ChapterPlan[] } | null = null;
    try {
      res = await callClaudeJSON<{ chapters: ChapterPlan[] }>({
        prompt: `${richnessDirective()}

You are a developmental editor. Develop, IN DEPTH, chapters ${from}–${to} of the MISSING part of this manuscript (${total} chapters remain to be written, ~${wordsPerChapter} words each). Make each chapter strong, specific and fully developed — this is a professional development document, never thin or generic. Write in ${lang}.

${ctxBlock}

Return ONLY valid JSON (no fences):
{
  "chapters": [
    {
      "number": ${from},
      "title": "evocative chapter title",
      "summary": "4-6 sentences: exactly how this chapter develops — cause and consequence, what changes",
      "purpose": "its precise narrative function (sets up / pays off / escalates)",
      "key_events": ["3-5 concrete events, in order"],
      "scenes": ["2-4 scenes — what happens, where, who is present"],
      "turning_point": "the single value-shifting moment of the chapter",
      "emotional_arc": "where the protagonist starts → ends emotionally in this chapter",
      "word_target": ${wordsPerChapter}
    }
    ... EXACTLY chapters ${from} through ${to}, numbered consecutively
  ]
}`,
        max_tokens: 12000,
        label: `desarrollo de capítulos ${from}-${to}`,
      });
    } catch (err) {
      console.error(`[completion-guide] chapters ${from}-${to} failed:`, (err as Error).message);
    }
    const got = (res?.chapters ?? []).filter(c => c && (c.title || c.summary));
    out.push(...got);
  }
  return out.slice(0, total).map((c, i) => ({
    ...c, number: i + 1,
    key_events: c.key_events ?? [], scenes: c.scenes ?? [],
    word_target: c.word_target || wordsPerChapter,
  }));
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function countChapters(text: string): number {
  // Try to detect chapter headings (Capítulo N, Chapter N, CHAPTER N, Cap. N, etc.)
  const patterns = [
    /^(capítulo|capitulo|chapter|cap\.?)\s+[\dIVXivx]+/gim,
    /^#{1,3}\s+.{3,}/gm,  // markdown headings
    /^\*\*\s*cap/gim,
  ];
  for (const pat of patterns) {
    const matches = text.match(pat);
    if (matches && matches.length >= 2) return matches.length;
  }
  // Estimate from word count: average chapter = 2500 words
  const wordCount = text.trim().split(/\s+/).length;
  return Math.max(1, Math.round(wordCount / 2500));
}

function progressToLabel(progress: number, lang: string): string {
  const es: Record<string, string> = {
    '0':   'Inicio de la historia',
    '25':  'Final del Acto I',
    '50':  'Punto Medio (Act II)',
    '75':  'Final del Acto II',
    '90':  'Inicio del Acto III',
    '95':  'Casi concluida',
    '100': 'Historia completa',
  };
  const en: Record<string, string> = {
    '0':   'Story opening',
    '25':  'End of Act I',
    '50':  'Midpoint (Act II)',
    '75':  'End of Act II',
    '90':  'Beginning of Act III',
    '95':  'Nearly complete',
    '100': 'Complete',
  };
  const labels = lang === 'en' ? en : es;
  const pct    = Math.round(progress * 100);
  const key    = Object.keys(labels).reverse().find(k => pct >= Number(k)) ?? '0';
  return labels[key];
}

function missingSections(
  progress: number,
): { needsIntro: boolean; needsNudo: boolean; needsDesenlace: boolean } {
  return {
    needsIntro:     progress < 0.25,
    needsNudo:      progress < 0.75,
    needsDesenlace: progress < 0.98,
  };
}

function remainingBeatNames(progress: number): string[] {
  const totalBeats = BEATS.length;
  const fromIdx    = Math.floor(progress * totalBeats);
  return BEATS.slice(fromIdx).map(b => `${b.nameEs} (${b.name})`);
}

function wordsToChapters(addedPages: number): number {
  // ~250 words/page, ~2500 words/chapter = 10 pages per chapter
  return Math.max(1, Math.round(addedPages / 10));
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function buildCompletionGuide(
  jobId:        string,
  existingText: string,
  targetPages:  number,
  direction?:   string,
  langOverride?: string,
): Promise<NovelCompletionGuide> {

  // ── Step 1: Detect style + story position ──────────────────────────────────
  updateJob(jobId, {
    statusMessage: 'Analizando tu manuscrito — detectando estilo, capítulos y posición narrativa…',
    progress: 8,
  });

  const detected = await detectNovelStyle(existingText);
  const language = langOverride ?? detected.language ?? 'es';
  const lang     = language === 'en' ? 'English' : language === 'fr' ? 'French' : 'Spanish';

  const detectedChapters  = countChapters(existingText);
  const progress          = detected.storyProgress;
  const currentPosition   = progressToLabel(progress, language);
  const missing           = missingSections(progress);
  const remainingBeats    = remainingBeatNames(progress);
  const missingChapters   = wordsToChapters(targetPages);

  updateJob(jobId, {
    statusMessage: `Posición detectada: ${currentPosition} · ${detectedChapters} capítulo(s) existentes`,
    progress: 16,
  });

  // ── Context block for AI ───────────────────────────────────────────────────
  const words = existingText.trim().split(/\s+/);
  const headTail = words.length <= 5000
    ? existingText
    : words.slice(0, 4000).join(' ') + '\n\n[…]\n\n' + words.slice(-1000).join(' ');

  const ctxBlock = `
MANUSCRIPT EXCERPT:
"""
${headTail}
"""
DETECTED STYLE: ${detected.closestAuthor} / Genre: ${detected.genre}
DETECTED LANGUAGE: ${language}
STORY PROGRESS: ${Math.round(progress * 100)}% — ${currentPosition}
EXISTING CHAPTERS: ${detectedChapters}
ESTIMATED MISSING CHAPTERS: ~${missingChapters}
TARGET ADDITIONAL PAGES: ${targetPages}
${direction ? `AUTHOR'S DIRECTION:\n${direction}` : ''}
REMAINING SAVE THE CAT BEATS: ${remainingBeats.join(', ')}
`;

  // ── Part 1: position + what works/needs work + missing plot ────────────────
  updateJob(jobId, {
    statusMessage: 'Analizando fortalezas, estructura faltante y voice…',
    progress: 28,
  });

  const prompt1 = `${richnessDirective()}

You are a professional story editor and literary consultant working with a ${lang}-language manuscript.
The author wants a COMPLETION GUIDE — not a continuation written for them. Help them understand what to write next.

${ctxBlock}

Return ONLY a valid JSON object (no markdown fences):
{
  "title": "detected or inferred title — improve if obvious, otherwise empty string",
  "voice_notes": "3-5 sentences describing the author's prose style AS INSTRUCTIONS they must follow to stay consistent. E.g. 'Use close third-person. Short declarative sentences. The narrator is detached but observant...'",
  "what_works": [
    "Specific strength 1 — what is working well and should be preserved",
    "Specific strength 2",
    "Specific strength 3"
  ],
  "what_needs_work": [
    "Specific area to improve 1",
    "Specific area to improve 2",
    "Specific area to improve 3"
  ],
  "missing_plot": {
    ${missing.needsIntro ? `"introduccion": {
      "summary": "2-paragraph summary of what Act I should contain based on the story so far",
      "beats": ["Beat 1 specific to THIS story", "Beat 2", "Beat 3", "Beat 4 — break into two"],
      "emotional_arc": "How the protagonist feels at the start vs. end of Act I"
    },` : ''}
    ${missing.needsNudo ? `"nudo": {
      "summary": "2-paragraph summary of Act II — what must happen before the midpoint and after",
      "beats": ["Beat 1", "Beat 2", "Midpoint beat", "Beat 4 — escalation", "Beat 5 — all is lost", "Beat 6 — dark night"],
      "midpoint": "The exact pivot moment that must occur at the center of the story",
      "emotional_arc": "The emotional journey through Act II"
    },` : ''}
    ${missing.needsDesenlace ? `"desenlace": {
      "summary": "2-paragraph summary of Act III — the sprint to the end",
      "beats": ["Beat 1 — break into three", "Beat 2 — gathering team/plan", "Beat 3 — high tower surprise", "Beat 4 — climax", "Beat 5 — final image"],
      "emotional_arc": "How the protagonist is transformed by the very end"
    }` : '"placeholder": "story is already at the climax or beyond"'}
  },
  "mckee_analysis": {
    "controlling_idea_suggested": "Proposed McKee controlling idea for the COMPLETE story (value + cause). E.g. 'Freedom is won because the protagonist chooses truth over safety.'",
    "commandments_present": [
      "Which of the 5 Commandments are ALREADY present in the manuscript: Inciting Incident / Progressive Complications / Crisis / Climax / Resolution — list only the ones that exist"
    ],
    "commandments_missing": [
      "Which of the 5 Commandments are MISSING and still need to be written — list only the absent ones"
    ],
    "turning_points_written": [
      "A value-shifting moment already present in the manuscript (describe it briefly and the value shift it creates)"
    ],
    "turning_points_needed": [
      "A value-shifting moment that still needs to be written to complete the story — describe what should happen and why"
    ],
    "story_gap_diagnosis": "Describe the gap between what the protagonist DESIRES (conscious want) and what they NEED (unconscious truth). How should the remaining story force this gap to close — or resist closing it tragically?"
  },
  "completion_map": [
    { "block": "Introducción (Acto I)", "weight": 25, "done": 0-100, "missing": 0-100, "what_to_write": "what is still needed to complete this block — be specific to THIS story" },
    { "block": "Nudo (Acto II)", "weight": 50, "done": 0-100, "missing": 0-100, "what_to_write": "..." },
    { "block": "Desenlace (Acto III)", "weight": 25, "done": 0-100, "missing": 0-100, "what_to_write": "..." }
  ],
  "elevation_suggestions": [
    "A concrete suggestion to raise the whole novel to its most powerful version (theme, structure, character, prose)",
    "another", "another"
  ]
}`;

  type Part1 = Pick<NovelCompletionGuide, 'title' | 'voice_notes' | 'what_works' | 'what_needs_work' | 'missing_plot' | 'mckee_analysis' | 'completion_map' | 'elevation_suggestions'>;
  type Part2 = Pick<NovelCompletionGuide, 'characters_to_develop' | 'mechanics_to_preserve' | 'extra_ideas'>;

  // callClaudeJSON retries internally and THROWS on persistent failure — it never
  // returns a silent `{}`, so the guide can no longer come out near-empty.
  let p1: Partial<Part1>;
  try {
    p1 = await callClaudeJSON<Part1>({
      prompt:     prompt1,
      max_tokens: 9000,
      label:      'guía de finalización (parte 1)',
    });
  } catch (err) {
    console.error('[completion-guide] Part 1 failed:', (err as Error).message);
    throw new Error(`Error analizando el manuscrito: ${(err as Error).message}`);
  }

  // ── Part 2: characters + chapter plan + mechanics + ideas ─────────────────
  updateJob(jobId, {
    statusMessage: 'Construyendo plan de capítulos y personajes a desarrollar…',
    progress: 56,
  });

  const wordsPerChapter = Math.round((targetPages * 250) / Math.max(1, missingChapters));

  const prompt2 = `${richnessDirective()}

You are a professional story editor continuing your analysis of this ${lang}-language manuscript.

${ctxBlock}

Generate the SECOND part of the completion guide.
The author needs to write ~${missingChapters} more chapters (~${wordsPerChapter} words each).

Return ONLY a valid JSON object (no markdown fences):
{
  "characters_to_develop": [
    {
      "name": "Character name from the manuscript",
      "current_state": "Where this character is emotionally/physically at the end of what is written",
      "suggested_development": "2-3 sentences on what should happen to them in the remaining story"
    }
  ],
  "mechanics_to_preserve": [
    "Style/mechanics rule 1 — specific to THIS manuscript",
    "Style/mechanics rule 2",
    "Style/mechanics rule 3",
    "Style/mechanics rule 4"
  ],
  "extra_ideas": [
    "Creative suggestion 1 — a subplot, motif, or scene to consider",
    "Creative suggestion 2",
    "Creative suggestion 3",
    "Creative suggestion 4"
  ]
}`;

  let p2: Partial<Part2>;
  try {
    p2 = await callClaudeJSON<Part2>({
      prompt:     prompt2,
      max_tokens: 4000,
      label:      'guía de finalización (parte 2)',
    });
  } catch (err) {
    console.error('[completion-guide] Part 2 failed:', (err as Error).message);
    throw new Error(`Error construyendo el desarrollo: ${(err as Error).message}`);
  }

  // ── Part 3: the DETAILED chapter-by-chapter development of the MISSING part ──
  updateJob(jobId, { statusMessage: 'Desarrollando capítulo a capítulo el tramo que falta…', progress: 70 });
  const chapterPlan = await generateMissingChapters(ctxBlock, missingChapters, wordsPerChapter, lang);

  updateJob(jobId, { statusMessage: 'Ensamblando guía de finalización…', progress: 84 });

  // ── Escaleta: existing beats + the parts the tool adds, in order ────────────
  const existingBeats = ([] as string[])
    .concat((p1.what_works ?? []).map(w => `Lo escrito: ${w}`))
    .slice(0, 0);
  const escaleta: NovelCompletionGuide['escaleta'] = [];
  let bn = 1;
  // What the user already has (from missing_plot context + position).
  escaleta.push({ n: bn++, origin: 'existente', beat: `Manuscrito actual hasta ${currentPosition} (${detectedChapters} capítulos escritos).` });
  void existingBeats;
  // What the tool adds, chapter by chapter.
  for (const ch of chapterPlan) {
    escaleta.push({ n: bn++, origin: 'a completar', beat: `Cap. ${ch.number} — ${ch.title}: ${ch.turning_point || ch.summary || ch.purpose}` });
  }

  // ── Professional assessment of the work-in-progress ─────────────────────────
  updateJob(jobId, { statusMessage: 'Valoración profesional de la obra…', progress: 90 });
  const paDigest = [
    `TITLE: ${p1.title ?? ''}`,
    `POSITION: ${currentPosition} · ${detectedChapters} written, ~${missingChapters} to go`,
    `WHAT WORKS: ${(p1.what_works ?? []).join('; ')}`,
    `WHAT NEEDS WORK: ${(p1.what_needs_work ?? []).join('; ')}`,
    `VOICE: ${p1.voice_notes ?? detected.voiceNotes}`,
    `MISSING PLOT: ${JSON.stringify(p1.missing_plot ?? {}).slice(0, 600)}`,
    `MCKEE: ${p1.mckee_analysis?.story_gap_diagnosis ?? ''}`,
  ].join('\n');
  const assessment = await buildProfessionalAssessment(paDigest, lang).catch(() => null);

  return {
    title:                      p1.title ?? detected.detectedTitle ?? 'Sin título',
    detected_chapters:          detectedChapters,
    estimated_missing_chapters: missingChapters,
    current_position:           currentPosition,
    what_works:                 p1.what_works             ?? [],
    what_needs_work:            p1.what_needs_work        ?? [],
    voice_notes:                p1.voice_notes            ?? detected.voiceNotes,
    missing_plot:               (p1.missing_plot as NovelCompletionGuide['missing_plot']) ?? {},
    completion_map:             p1.completion_map         ?? [],
    elevation_suggestions:      p1.elevation_suggestions  ?? [],
    characters_to_develop:      p2.characters_to_develop  ?? [],
    chapter_plan:               chapterPlan,
    mechanics_to_preserve:      p2.mechanics_to_preserve  ?? [],
    extra_ideas:                p2.extra_ideas            ?? [],
    mckee_analysis:             p1.mckee_analysis ?? {
      controlling_idea_suggested: '',
      commandments_present:       [],
      commandments_missing:       [],
      turning_points_written:     [],
      turning_points_needed:      [],
      story_gap_diagnosis:        '',
    },
    escaleta,
    ...(assessment ? { professional_assessment: assessment } : {}),
  };
}
