/**
 * lenses/narrative/index.ts — the NARRATIVE domain lens.
 *
 * Given a DocumentFacts (produced once by the extraction core), it synthesises
 * the full literary analysis report. This is where the narrative-quality prompts
 * live now — edit HERE to improve every narrative tool at once.
 *
 * Logic moved verbatim from services/novel-analysis.ts (synthesis Part 1/2/3),
 * now reading ChunkFacts instead of the old per-tool ChunkSummary.
 */

import { callClaude }      from '@/lib/services/ai-client';
import { buildElevationPlan } from '@/lib/lenses/elevation';
import { buildProfessionalAssessment } from '@/lib/lenses/professional-assessment';
import { buildCraftDiagnostic } from '@/lib/lenses/craft-diagnostic';
import type { ProseMetrics } from '@/lib/lenses/prose-metrics';
import { craftCanonBlock } from '@/lib/lenses/craft-canon';
import { parseJSON }       from '@/lib/utils/parse-json';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import { checkpoint }      from '@/lib/pipeline/checkpoint-store';
import type { DocumentFacts, ChunkFacts } from '@/lib/extraction/document-facts';
import type { AnalysisReport } from './types';
import { guidanceBlock, type AnalysisGuidance } from '@/lib/lenses/analysis-guidance';

export type * from './types';

/** Parse JSON from a synthesis response, unwrapping array-wrapped objects. */
function parseSynthesisJSON<T>(raw: string): T | null {
  const result = parseJSON<T>(raw);
  if (!result) return null;
  if (Array.isArray(result)) {
    for (let i = result.length - 1; i >= 0; i--) {
      const item = result[i];
      if (item && typeof item === 'object' && !Array.isArray(item)) return item as T;
    }
    return null;
  }
  return result;
}

/** Compress chunk facts into a compact section-summary string for synthesis. */
function compressChunks(chunks: ChunkFacts[]): string {
  return chunks.map((c, i) => {
    const chars  = (c.characters ?? []).map(ch => `${ch.name}(${(ch.role ?? '').slice(0, 60)})`).join(', ');
    const events = (c.events ?? []).slice(0, 4).map(e => `p${e.estimatedPage}[${e.tension}]:${(e.event ?? '').slice(0, 80)}`).join(' | ');
    const scenes = (c.pivotalScenes ?? []).slice(0, 2).map(s => `"${s.title}"[${s.tension}]`).join(', ');
    const settings = (c.settings ?? []).slice(0, 4).join(' | ');
    const subplots = (c.subplotHints ?? []).slice(0, 3).join(' | ');
    return `S${i + 1}(T:${c.avgTension}): chars=[${chars}] events=[${events}] str=[${(c.strengths??[]).slice(0,2).join('|')}] weak=[${(c.weaknesses??[]).slice(0,2).join('|')}] themes=[${(c.themeHints??[]).join(',')}] prose=[${(c.proseObservations??'').slice(0,80)}] scenes=[${scenes}] settings=[${settings}] subplots=[${subplots}]`;
  }).join('\n');
}

/** Run `fn` and log how long it took, so real jobs show where the minutes go. */
async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const t0 = Date.now();
  try { return await fn(); }
  finally { console.log(`[timing] ${label}: ${((Date.now() - t0) / 1000).toFixed(1)}s`); }
}

// ── Synthesis helpers ─────────────────────────────────────────────────────────

/** Part 1: Core structural analysis — dramatic arc, characters, tension, score */
async function synthesizePart1(
  compressedData: string, filename: string, pageCount: number, chunks: number, language: string,
  guidance?: AnalysisGuidance,
): Promise<Partial<AnalysisReport> | null> {
  const prompt = `${qualityPreamble(language)}${guidanceBlock(guidance)}
${craftCanonBlock()}
You are a senior literary analyst. Analyse the manuscript "${filename}" (${pageCount} pages) using the section summaries below.
Return ONLY valid JSON — no markdown, no text outside the JSON object.

SECTION SUMMARIES (${chunks} sections):
${compressedData}

JSON to return (fill every field with SPECIFIC manuscript details — character names, events, page references from the summaries above):
{
  "overall_score": number (0-100),
  "summary": "5-6 sentences: arc, voice, main strength, central challenge — all specific to this manuscript",
  "dramatic_arc": {
    "current_state": "3 sentences describing the actual three-act structure of this manuscript",
    "strengths": ["specific strength with evidence", "specific strength", "specific strength", "specific strength"],
    "weaknesses": ["specific weakness with page/scene ref", "specific weakness", "specific weakness", "specific weakness"],
    "recommended_improvements": ["concrete actionable fix for this manuscript", "fix", "fix", "fix"]
  },
  "character_balance": {
    "protagonists": [{"name": "exact name", "role": "specific role", "arc": "3 sentences: start→transformation→end"}],
    "antagonists": [{"name": "exact name", "motivation": "2 sentences: what they want and why"}],
    "supporting": [{"name": "exact name", "function": "2 sentences: narrative function"}],
    "balance_score": number,
    "recommendations": ["specific recommendation", "recommendation", "recommendation", "recommendation"]
  },
  "tension_map": {
    "tension_curve": [{"page": number, "tension": number}, ... one point per ~10 pages, min 8 points for ${pageCount} pages],
    "peaks": [page numbers of peak moments],
    "valleys": [page numbers of lowest tension],
    "pacing_issues": ["specific issue with page range", "issue", "issue"]
  },
  "key_improvement_opportunities": ["prioritized actionable improvement", "improvement", "improvement", "improvement", "improvement", "improvement"]
}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw    = await callClaude({ prompt, max_tokens: 9000 });
      const parsed = parseSynthesisJSON<Partial<AnalysisReport>>(raw);
      if (parsed) return parsed;
      console.error(`[narrative] Part1 attempt ${attempt}: JSON parse failed. Raw (first 1200):`, raw.slice(0, 1200));
    } catch (err) {
      console.error(`[narrative] Part1 attempt ${attempt} failed:`, (err as Error).message);
      if (attempt === 2) return null;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return null;
}

/** Part 2: Deep analysis — voice, themes, scenes, market, action plan */
async function synthesizePart2(
  compressedData: string, filename: string, pageCount: number, chunks: number, language: string,
  guidance?: AnalysisGuidance,
): Promise<Partial<AnalysisReport> | null> {
  const prompt = `${qualityPreamble(language)}${guidanceBlock(guidance)}
${craftCanonBlock()}
You are a senior developmental editor. Analyse the manuscript "${filename}" (${pageCount} pages) using the section summaries below.
Return ONLY valid JSON — no markdown, no text outside the JSON object.

SECTION SUMMARIES (${chunks} sections):
${compressedData}

JSON to return (fill every field with SPECIFIC manuscript details — character names, motifs, scenes from the summaries above):
{
  "voice_and_style": {
    "narrative_perspective": "2 sentences: POV and tense and how the author uses them",
    "prose_quality": "3 sentences: sentence rhythm, word choice, figurative language with specific examples",
    "dialogue_quality": "2 sentences: how dialogue works in this specific manuscript",
    "strengths": ["specific stylistic strength with example", "strength", "strength"],
    "weaknesses": ["specific stylistic weakness", "weakness", "weakness"],
    "recommended_improvements": ["concrete prose fix", "fix", "fix"]
  },
  "theme_analysis": {
    "central_theme": "2-3 sentences: the universal truth this manuscript explores",
    "secondary_themes": ["secondary theme with evidence from text", "theme", "theme"],
    "symbolic_elements": [
      {"symbol": "actual motif from manuscript", "meaning": "2 sentences: what it represents and how deployed"},
      {"symbol": "motif", "meaning": "meaning"},
      {"symbol": "motif", "meaning": "meaning"}
    ],
    "thematic_coherence": "2 sentences: how well the theme is sustained"
  },
  "scene_breakdown": {
    "pivotal_scenes": [
      {"act": "Act I", "page_range": "pp-pp", "title": "evocative title", "description": "3 sentences: what happens", "narrative_purpose": "2 sentences: why structurally essential", "tension": number},
      ... 9-12 scenes total, well distributed across Act I, Act II, Act III
    ]
  },
  "opening_assessment": {
    "hook_strength": number (0-100),
    "hook_verdict": "3 sentences: specific assessment of the opening",
    "first_chapter_pacing": "2 sentences: pacing observations",
    "reader_contract": "2 sentences: what promise is made and whether it is kept"
  },
  "comparative_analysis": {
    "comp_titles": [
      {"title": "real published book", "author": "author name", "similarity": "2 sentences: why this comp fits"},
      {"title": "real book", "author": "author", "similarity": "2 sentences"},
      {"title": "real book", "author": "author", "similarity": "2 sentences"}
    ],
    "market_positioning": "2 sentences: where this manuscript sits in the current market",
    "target_audience": "2 sentences: specific reader demographic",
    "genre_conventions_followed": ["convention", "convention", "convention"],
    "genre_conventions_subverted": ["subversion", "subversion"]
  },
  "rewrite_action_plan": {
    "immediate_priorities": [
      {"action": "specific action for this manuscript", "expected_impact": "what will improve"},
      {"action": "action", "expected_impact": "impact"},
      {"action": "action", "expected_impact": "impact"},
      {"action": "action", "expected_impact": "impact"}
    ],
    "structural_rewrites": ["specific structural change with rationale", "change", "change", "change"],
    "line_edit_focus_areas": ["specific prose issue to address", "issue", "issue", "issue"],
    "scenes_to_strengthen": ["specific scene with why it needs work", "scene", "scene"]
  }
}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw    = await callClaude({ prompt, max_tokens: 16000 });
      const parsed = parseSynthesisJSON<Partial<AnalysisReport>>(raw);
      if (parsed) return parsed;
      console.error(`[narrative] Part2 attempt ${attempt}: JSON parse failed. Raw (first 600):`, raw.slice(0, 600));
    } catch (err) {
      console.error(`[narrative] Part2 attempt ${attempt} failed:`, (err as Error).message);
      if (attempt === 2) return null;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return null;
}

/** Part 3: Deep dive — full character profiles, subplots, settings, rhythm */
async function synthesizePart3(
  compressedData: string, filename: string, pageCount: number, chunks: number, language: string,
  guidance?: AnalysisGuidance,
): Promise<Partial<AnalysisReport> | null> {
  const prompt = `${qualityPreamble(language)}${guidanceBlock(guidance)}

You are a senior developmental editor producing the IN-DEPTH section of a professional manuscript report. Analyse "${filename}" (${pageCount} pages) using the section summaries below. This is the part of the report the author values most — be thorough, specific and expert. Every profile must read like it was written by someone who has read the whole book.
Return ONLY valid JSON — no markdown, no text outside the JSON object.

SECTION SUMMARIES (${chunks} sections):
${compressedData}

JSON to return (use EXACT character names, place names and page references from the summaries; never write generic filler):
{
  "character_profiles": [
    {
      "name": "exact character name",
      "role": "Protagonista | Antagonista | Secundario",
      "description": "2-3 sentences: who they are, how they present on the page",
      "motivation": "2 sentences: what they want and the wound/need underneath it",
      "arc": "3-4 sentences: their trajectory start → turning point → end, with specifics",
      "relationships": "2 sentences: key relationships and how they shape the character",
      "assessment": "2-3 sentences: what works about this character and the single most valuable way to deepen them"
    }
    ... ALL significant characters (aim for 6-10; protagonists and antagonists first)
  ],
  "subplots": [
    {
      "name": "short label for the thread",
      "thread": "2-3 sentences: what this secondary storyline is",
      "characters": "who is involved",
      "integration": "2 sentences: how well it is woven into the main plot",
      "payoff": "2 sentences: whether it resolves and how satisfying that is",
      "recommendation": "1-2 sentences: concrete fix"
    }
    ... 3-5 genuine subplots (NOT the main plot)
  ],
  "settings": [
    {
      "name": "the place / location / world",
      "description": "2-3 sentences: what it is and its concrete sensory detail",
      "atmosphere": "2 sentences: the mood it evokes",
      "narrative_function": "2 sentences: what it does for the story and theme",
      "vividness": number (0-100: how vividly realised on the page)
    }
    ... every major setting (aim for 4-7)
  ],
  "rhythm_analysis": {
    "overall_assessment": "a full paragraph (5-6 sentences) on the manuscript's pacing and rhythm — where the prose accelerates, where it lingers, and the overall reading experience",
    "fast_sections": ["section/scene with page range that races, and why", "another", "another"],
    "slow_sections": ["section/scene with page range that drags, and why", "another", "another"],
    "chapter_flow": "2-3 sentences: how scenes and chapters transition and hand off momentum",
    "recommendations": ["concrete pacing fix with specifics", "fix", "fix", "fix"]
  }
}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw    = await callClaude({ prompt, max_tokens: 22000 });
      const parsed = parseSynthesisJSON<Partial<AnalysisReport>>(raw);
      if (parsed) return parsed;
      console.error(`[narrative] Part3 attempt ${attempt}: JSON parse failed. Raw (first 600):`, raw.slice(0, 600));
    } catch (err) {
      console.error(`[narrative] Part3 attempt ${attempt} failed:`, (err as Error).message);
      if (attempt === 2) return null;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return null;
}

/** Part 4: Per-chapter assessment — score + verdict + how to improve each chapter. */
async function synthesizeChapters(
  compressedData: string, filename: string, pageCount: number, language: string, chaptersHint: string,
  guidance?: AnalysisGuidance,
): Promise<Partial<AnalysisReport> | null> {
  const prompt = `${qualityPreamble(language)}${guidanceBlock(guidance)}

You are a senior editor doing a CHAPTER-BY-CHAPTER assessment of the manuscript "${filename}" (${pageCount} pages). For EVERY chapter, judge whether it works or not and how to improve it — concrete and specific, never generic.
Return ONLY valid JSON — no markdown, no text outside the JSON object.

SECTION SUMMARIES:
${compressedData}

${chaptersHint ? `DETECTED CHAPTERS (assess THESE exact chapters, in this order):\n${chaptersHint}\n` : 'No explicit chapter headings were detected — divide the manuscript into its natural chapters/sections and assess each.'}

JSON to return (one entry per chapter, in reading order):
{
  "chapter_scores": [
    {
      "chapter": "the chapter title or a short descriptive label",
      "score": number (0-100: how well this chapter works),
      "verdict": "2-3 sentences: what works AND what is weak in this chapter, with specifics from the text",
      "improvement_idea": "1-2 sentences: the single most valuable concrete fix for this chapter"
    }
    ... one per chapter (cap at the most important 25 if there are more)
  ]
}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw    = await callClaude({ prompt, max_tokens: 11000 });
      const parsed = parseSynthesisJSON<Partial<AnalysisReport>>(raw);
      if (parsed) return parsed;
      console.error(`[narrative] Part4(chapters) attempt ${attempt}: parse failed. Raw (first 600):`, raw.slice(0, 600));
    } catch (err) {
      console.error(`[narrative] Part4(chapters) attempt ${attempt} failed:`, (err as Error).message);
      if (attempt === 2) return null;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return null;
}

// ── Public: narrative report from DocumentFacts ───────────────────────────────

export async function analyzeNarrative(
  facts: DocumentFacts,
  filename: string,
  language: string,
  onProgress?: (msg: string, pct: number) => void,
  jobId?: string,
  guidance?: AnalysisGuidance,
  measured?: ProseMetrics,
): Promise<AnalysisReport | null> {
  const compressedData = compressChunks(facts.chunks);
  const pageCount = facts.pageCount;
  const n = facts.chunks.length;

  // Checkpoint each synthesis part so a re-driven job reuses finished parts.
  const memo = <T>(stage: string, fn: () => Promise<T>) =>
    jobId ? checkpoint(jobId, stage, fn) : fn();

  // Parts 1-4 each analyse the SAME compressed manuscript from a different angle
  // and never depend on each other, so they run in PARALLEL — four ~9-22k-token
  // syntheses in series used to blow past the time budget and truncate. Part 1 is
  // required; parts 2-4 are enrichments that may fail individually (kept optional
  // via .catch) without sinking the whole report. Each is still checkpointed.
  const chaptersHint = (facts.chapters ?? [])
    .slice(0, 40)
    .map((c, i) => `${i + 1}. ${c.title} (p.${c.startPage})`)
    .join('\n');

  onProgress?.('Sintetizando el análisis completo (4 partes en paralelo)…', 82);
  const tSynth = Date.now();
  const [part1, part2, part3, part4] = await Promise.all([
    memo('analysis-synth-1', () => synthesizePart1(compressedData, filename, pageCount, n, language, guidance)),
    memo('analysis-synth-2', () => synthesizePart2(compressedData, filename, pageCount, n, language, guidance)).catch(() => null),
    memo('analysis-synth-3', () => synthesizePart3(compressedData, filename, pageCount, n, language, guidance)).catch(() => null),
    memo('analysis-synth-4', () => synthesizeChapters(compressedData, filename, pageCount, language, chaptersHint, guidance)).catch(() => null),
  ]);
  console.log(`[timing] synthesis parts 1-4 (parallel): ${((Date.now() - tSynth) / 1000).toFixed(1)}s`);
  if (!part1) {
    console.error('[narrative] analyzeNarrative: Part 1 failed');
    return null;
  }
  if (!part2) console.error('[narrative] analyzeNarrative: Part 2 failed'); // optional
  if (!part3) console.error('[narrative] analyzeNarrative: Part 3 failed'); // optional
  if (!part4) console.error('[narrative] analyzeNarrative: Part 4 (chapters) failed'); // optional

  const p2 = part2 ?? {};
  const p3 = part3 ?? {};
  const p4 = part4 ?? {};
  const merged = {
    ...part1,
    ...(p2.voice_and_style      ? { voice_and_style:      p2.voice_and_style      } : {}),
    ...(p2.theme_analysis       ? { theme_analysis:       p2.theme_analysis       } : {}),
    ...(p2.scene_breakdown      ? { scene_breakdown:      p2.scene_breakdown      } : {}),
    ...(p2.opening_assessment   ? { opening_assessment:   p2.opening_assessment   } : {}),
    ...(p2.comparative_analysis ? { comparative_analysis: p2.comparative_analysis } : {}),
    ...(p2.rewrite_action_plan  ? { rewrite_action_plan:  p2.rewrite_action_plan  } : {}),
    ...(p3.character_profiles?.length ? { character_profiles: p3.character_profiles } : {}),
    ...(p3.subplots?.length           ? { subplots:           p3.subplots           } : {}),
    ...(p3.settings?.length           ? { settings:           p3.settings           } : {}),
    ...(p3.rhythm_analysis            ? { rhythm_analysis:    p3.rhythm_analysis    } : {}),
    ...(p4.chapter_scores?.length     ? { chapter_scores:     p4.chapter_scores     } : {}),
  } as AnalysisReport;

  if (!merged.dramatic_arc || !merged.character_balance || !merged.tension_map) {
    console.error('[narrative] analyzeNarrative: Missing required fields after merge. Part1 keys:', Object.keys(part1));
    return null;
  }

  merged.tension_map.tension_curve = merged.tension_map.tension_curve ?? [];
  merged.tension_map.peaks         = merged.tension_map.peaks         ?? [];
  merged.tension_map.valleys       = merged.tension_map.valleys       ?? [];
  merged.tension_map.pacing_issues = merged.tension_map.pacing_issues ?? [];

  merged.dramatic_arc.strengths                = merged.dramatic_arc.strengths                ?? [];
  merged.dramatic_arc.weaknesses               = merged.dramatic_arc.weaknesses               ?? [];
  merged.dramatic_arc.recommended_improvements = merged.dramatic_arc.recommended_improvements ?? [];

  merged.character_balance.protagonists    = merged.character_balance.protagonists    ?? [];
  merged.character_balance.antagonists     = merged.character_balance.antagonists     ?? [];
  merged.character_balance.supporting      = merged.character_balance.supporting      ?? [];
  merged.character_balance.recommendations = merged.character_balance.recommendations ?? [];

  merged.key_improvement_opportunities = merged.key_improvement_opportunities ?? [];

  // ── Parts 5–7 run IN PARALLEL ─────────────────────────────────────────────────
  // The elevation plan, the professional assessment and the craft audit each read
  // only the merged output of parts 1-4 and never each other's result, so waiting
  // for them one after another was pure dead time (three sequential model calls).
  onProgress?.('Plan de elevación, valoración profesional y auditoría de oficio — en paralelo…', 98);
  const weakCh = (merged.chapter_scores ?? []).slice().sort((a, b) => a.score - b.score).slice(0, 6);
  const weakSignals = [
    `TENSION VALLEYS (pages): ${(merged.tension_map.valleys ?? []).join(', ') || '—'}`,
    `PACING ISSUES: ${(merged.tension_map.pacing_issues ?? []).join('; ') || '—'}`,
    `WEAKEST CHAPTERS: ${weakCh.map(c => `${c.chapter} (${c.score}/100): ${c.verdict}`).join(' | ') || '—'}`,
    `DRAMATIC WEAKNESSES: ${(merged.dramatic_arc.weaknesses ?? []).join('; ') || '—'}`,
    `SUBPLOTS: ${(merged.subplots ?? []).map(s => `${s.name}: ${s.thread} (integración: ${s.integration})`).join(' | ') || '—'}`,
    `PROTAGONISTS: ${merged.character_balance.protagonists.map(p => `${p.name} (${p.arc})`).join(', ') || '—'}`,
    `SUPPORTING (often under-used): ${merged.character_balance.supporting.map(s => `${s.name} (${s.function})`).join(', ') || '—'}`,
    `KEY IMPROVEMENT OPPORTUNITIES: ${(merged.key_improvement_opportunities ?? []).join('; ') || '—'}`,
  ].join('\n');
  const digest = [
    `SUMMARY: ${merged.summary}`,
    `DRAMATIC ARC: ${merged.dramatic_arc.current_state}`,
    `THEMES: ${merged.theme_analysis?.central_theme ?? ''}; ${(merged.theme_analysis?.secondary_themes ?? []).join(', ')}`,
    `SYMBOLS: ${(merged.theme_analysis?.symbolic_elements ?? []).map(s => `${s.symbol}: ${s.meaning}`).join('; ')}`,
    `VOICE/STYLE: ${merged.voice_and_style?.narrative_perspective ?? ''} · ${merged.voice_and_style?.prose_quality ?? ''}`,
    `RHYTHM: ${merged.rhythm_analysis?.overall_assessment ?? ''}`,
    `SUBPLOTS: ${(merged.subplots ?? []).map(s => `${s.name}: ${s.thread}`).join(' | ')}`,
    `PEAK SCENES: ${(merged.scene_breakdown?.pivotal_scenes ?? []).slice(0, 5).map(s => `${s.act} ${s.title} (t${s.tension})`).join(' | ')}`,
    `STRENGTHS: ${(merged.dramatic_arc.strengths ?? []).join('; ')}`,
    `WEAKNESSES: ${(merged.dramatic_arc.weaknesses ?? []).join('; ')}`,
  ].join('\n');
  const craftDigest = [
    digest,
    `PROTAGONISTS: ${merged.character_balance.protagonists.map(p => `${p.name} — ${p.role}; arc: ${p.arc}`).join(' | ')}`,
    `ANTAGONISTS: ${merged.character_balance.antagonists.map(a => `${a.name}: ${a.motivation}`).join(' | ')}`,
    `OPENING: ${merged.opening_assessment?.hook_verdict ?? ''}`,
    `GENRE/MARKET: ${(merged.comparative_analysis?.genre_conventions_followed ?? []).join(', ')} · ${merged.comparative_analysis?.market_positioning ?? ''}`,
    `TENSION PEAKS (pages): ${(merged.tension_map.peaks ?? []).join(', ')} · VALLEYS: ${(merged.tension_map.valleys ?? []).join(', ')} · TOTAL PAGES: ${pageCount}`,
    `PIVOTAL SCENES: ${(merged.scene_breakdown?.pivotal_scenes ?? []).map(s => `${s.act} pp.${s.page_range} "${s.title}": ${s.description}`).join(' | ')}`,
    `FINAL CHAPTERS: ${(merged.chapter_scores ?? []).slice(-3).map(c => `${c.chapter}: ${c.verdict}`).join(' | ')}`,
    `SECTION SUMMARIES (first and last):\n${compressedData.split('\n').slice(0, 2).join('\n')}\n…\n${compressedData.split('\n').slice(-3).join('\n')}`,
  ].join('\n');
  const [elevation, assessment, craft] = await Promise.all([
    timed('part 5 elevation plan',        () => memo('analysis-elevation',  () => buildElevationPlan(weakSignals, language)).catch(() => null)),
    timed('part 6 professional assessment', () => memo('analysis-assessment', () => buildProfessionalAssessment(digest, language)).catch(() => null)),
    timed('part 7 craft audit',           () => memo('analysis-craft',      () => buildCraftDiagnostic(craftDigest, language, measured)).catch(() => null)),
  ]);
  if (elevation)  merged.elevation_plan = elevation;
  else console.error('[narrative] elevation plan failed (optional)');
  if (assessment) merged.professional_assessment = assessment;
  if (craft)      merged.craft_diagnostic = craft;
  else console.error('[narrative] craft diagnostic failed (optional)');

  return merged;
}
