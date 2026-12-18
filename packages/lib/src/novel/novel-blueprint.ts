/**
 * novel-blueprint.ts — the novel "blueprint" generator.
 *
 * The AI is an ASSISTANT, not the author: from a user's idea it returns all the
 * INGREDIENTS for the writer to mould — title, genre, synopses, chapter-by-chapter
 * plan, characters, locations, symbolism, plots/subplots, what the story
 * represents — plus a PLOT-WEIGHT MAP so the structure is sound. It does NOT write
 * the novel.
 */

import { callClaude }        from '@/lib/services/ai-client';
import { parseJSON }         from '@/lib/utils/parse-json';
import { richnessPreamble }  from '@/lib/services/prompt-quality';
import { detectLanguage }    from '@/lib/utils/detect-language';
import { buildProfessionalAssessment } from '@/lib/lenses/professional-assessment';
import type { ProfessionalAssessment } from '@/lib/lenses/professional-assessment';

export interface ChapterPlan {
  number: number;
  title: string;
  summary: string;        // 4-6 sentences: what actually happens
  purpose: string;        // its function in the arc
  beats: string[];        // 3-5 concrete beats inside the chapter
  turning_point: string;  // the moment that shifts the chapter
  hook: string;           // the cliffhanger / pull into the next chapter
}
export interface KeyMoment {
  title: string;          // a punchy name for the moment
  chapter: number;        // where it lands
  description: string;    // what happens and why it detonates
  impact: string;         // the emotional/structural payload it carries
}
export interface BlueprintCharacter { name: string; role: string; description: string; motivation: string; arc: string; symbolism: string }
export interface BlueprintLocation { name: string; description: string; atmosphere: string; symbolism: string }
export interface BlueprintSubplot { name: string; description: string; ties_to_main: string }
export interface PlotWeight { element: string; weight: number; note: string }

export interface NovelBlueprint {
  title: string;
  genre: string;
  logline: string;
  short_synopsis: string;
  long_synopsis: string;
  premise: string;
  what_it_represents: string;     // what the story is really about
  tone: string;
  comparable_titles: { title: string; author: string }[];

  chapter_count: number;
  chapters: ChapterPlan[];
  key_moments: KeyMoment[];       // the top most impactful/shocking moments
  main_plot: string;
  subplots: BlueprintSubplot[];

  characters: BlueprintCharacter[];
  locations: BlueprintLocation[];
  symbolism: { symbol: string; meaning: string }[];
  themes: string[];

  plot_weight_map: PlotWeight[];  // the structural weight of each element
  structure_notes: string;        // three-act / beat structure guidance
  escaleta: { n: number; beat: string }[];          // full sequential beat sheet
  professional_assessment?: ProfessionalAssessment; // climax, motifs, value…
  raw_ok: boolean;
  /** Language the blueprint is written in (es / en …) — drives the PDF's labels. */
  language?: string;
}

export interface BlueprintBrief {
  idea: string;
  genre?: string;
  chapters?: number;   // desired number of chapters (default 20)
  title?: string;
}

async function call<T>(prompt: string, maxTokens: number, label: string): Promise<Partial<T> | null> {
  for (let a = 1; a <= 2; a++) {
    try {
      const raw = await callClaude({ prompt, max_tokens: maxTokens });
      const p = parseJSON<Partial<T>>(raw);
      if (p) return p;
      console.error(`[blueprint] ${label} parse failed (attempt ${a}).`, raw.slice(0, 400));
    } catch (e) {
      console.error(`[blueprint] ${label} failed (attempt ${a}):`, (e as Error).message);
      if (a === 2) return null;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return null;
}

export async function generateNovelBlueprint(
  brief: BlueprintBrief,
  onProgress?: (msg: string, pct: number) => void,
): Promise<NovelBlueprint> {
  const language = detectLanguage(brief.idea);
  // A real novel is not 12 chapters. Default to a full-length structure.
  const chapters = Math.max(12, Math.min(brief.chapters ?? 28, 60));

  // ── Part 1: identity, synopses, characters, locations, symbolism ────────────
  onProgress?.('Diseñando la identidad de la novela…', 20);
  const P1 = await call<NovelBlueprint>(`${richnessPreamble(language)}

You are a developmental editor helping an author. From the IDEA below, design the foundational INGREDIENTS of a novel (do NOT write the novel). Be rich, specific and usable.
IDEA: """${brief.idea}"""
${brief.genre ? `Preferred genre: ${brief.genre}` : ''}

Return ONLY valid JSON:
{
  "title": "an evocative working title",
  "genre": "precise genre/subgenre",
  "logline": "one-sentence hook",
  "short_synopsis": "3-4 sentences",
  "long_synopsis": "a full paragraph (8-12 sentences) covering the whole arc",
  "premise": "the dramatic premise / central question",
  "what_it_represents": "what the story is REALLY about beneath the plot (its meaning)",
  "tone": "the tone/atmosphere",
  "comparable_titles": [ { "title": "real comparable book", "author": "author" } ... 3 ],
  "characters": [ { "name": "", "role": "protagonist/antagonist/...", "description": "2 sentences", "motivation": "want + need", "arc": "transformation", "symbolism": "what they embody" } ... 5-8 ],
  "locations": [ { "name": "", "description": "2 sentences", "atmosphere": "mood", "symbolism": "what it represents" } ... 4-6 ],
  "symbolism": [ { "symbol": "", "meaning": "" } ... 3-5 ],
  "themes": ["central theme", "..."]
}`, 9000, 'P1');

  const p1 = P1 ?? {};
  const charNames = (p1.characters ?? []).map(c => c.name).join(', ');

  // ── Part 2: spine, subplots, plot-weight map, KEY MOMENTS ───────────────────
  onProgress?.('Trazando la espina, los pesos y los momentos clave…', 45);
  const P2 = await call<NovelBlueprint>(`${richnessPreamble(language)}

You are structuring a novel for an author (assistant, not author). Using the idea and its building blocks, produce the dramatic SPINE, the plot-weight map and the TOP MOST IMPACTFUL MOMENTS of the novel.
IDEA: """${brief.idea}"""
TITLE: ${p1.title ?? brief.title ?? ''} | GENRE: ${p1.genre ?? brief.genre ?? ''}
SYNOPSIS: ${p1.long_synopsis ?? ''}
CHARACTERS: ${charNames}
The novel will have ${chapters} chapters.

Return ONLY valid JSON:
{
  "main_plot": "3-4 sentences: the spine of the story",
  "subplots": [ { "name": "", "description": "2 sentences", "ties_to_main": "how it feeds the main plot" } ... 3-5 ],
  "key_moments": [ { "title": "punchy name", "chapter": <chapter number 1-${chapters}>, "description": "2-3 sentences: what happens and why it detonates", "impact": "the emotional/structural payload — why the reader will never forget it" } ... the 8-12 MOST impactful, shocking or pivotal moments of the whole novel, ordered by chapter ],
  "plot_weight_map": [ { "element": "a plot thread / act / turning point", "weight": 0-100, "note": "why it carries this weight" } ... covering the structure so the weights form a balanced novel ],
  "structure_notes": "3-5 sentences on the three-act / beat structure and pacing"
}`, 14000, 'P2');

  const p2 = P2 ?? {};

  // ── Part 3: chapter-by-chapter plan (rich; split in halves to avoid truncation)
  onProgress?.('Desarrollando el plan de capítulos en profundidad…', 65);
  const chapterList = await generateChapters({
    language, idea: brief.idea,
    title: p1.title ?? brief.title ?? '', genre: p1.genre ?? brief.genre ?? '',
    synopsis: p1.long_synopsis ?? '', characters: charNames,
    keyMoments: (p2.key_moments ?? []),
    structureNotes: p2.structure_notes ?? '',
    total: chapters,
  });

  // Escaleta: a sequential beat sheet flattened from the chapter plan.
  const escaleta: NovelBlueprint['escaleta'] = [];
  let bn = 1;
  for (const ch of chapterList) {
    escaleta.push({ n: bn++, beat: `Cap. ${ch.number} — ${ch.title}: ${ch.turning_point || ch.summary}` });
    for (const b of (ch.beats ?? [])) escaleta.push({ n: bn++, beat: `   · ${b}` });
  }

  onProgress?.('Valoración profesional de la obra…', 92);
  const assessment = await buildProfessionalAssessment([
    `TITLE: ${p1.title ?? ''} · GENRE: ${p1.genre ?? ''}`,
    `LOGLINE: ${p1.logline ?? ''}`,
    `SYNOPSIS: ${p1.long_synopsis ?? ''}`,
    `WHAT IT REPRESENTS: ${p1.what_it_represents ?? ''}`,
    `THEMES: ${(p1.themes ?? []).join(', ')}`,
    `SYMBOLS: ${(p1.symbolism ?? []).map(s => `${s.symbol}: ${s.meaning}`).join('; ')}`,
    `KEY MOMENTS: ${(p2.key_moments ?? []).map(m => m.title).join(', ')}`,
    `STRUCTURE: ${p2.structure_notes ?? ''}`,
  ].join('\n'), language).catch(() => null);

  return {
    title: p1.title ?? brief.title ?? 'Sin título',
    genre: p1.genre ?? brief.genre ?? '',
    logline: p1.logline ?? '',
    short_synopsis: p1.short_synopsis ?? '',
    long_synopsis: p1.long_synopsis ?? '',
    premise: p1.premise ?? '',
    what_it_represents: p1.what_it_represents ?? '',
    tone: p1.tone ?? '',
    comparable_titles: p1.comparable_titles ?? [],
    chapter_count: chapterList.length,
    chapters: chapterList,
    key_moments: p2.key_moments ?? [],
    main_plot: p2.main_plot ?? '',
    subplots: p2.subplots ?? [],
    characters: p1.characters ?? [],
    locations: p1.locations ?? [],
    symbolism: p1.symbolism ?? [],
    themes: p1.themes ?? [],
    plot_weight_map: p2.plot_weight_map ?? [],
    structure_notes: p2.structure_notes ?? '',
    escaleta,
    ...(assessment ? { professional_assessment: assessment } : {}),
    raw_ok: !!(P1 && P2 && chapterList.length > 0),
    language,
  };
}

// ── Chapter generation (split into halves so each chapter stays rich) ──────────
async function generateChapters(args: {
  language: string; idea: string; title: string; genre: string;
  synopsis: string; characters: string; keyMoments: KeyMoment[];
  structureNotes: string; total: number;
}): Promise<ChapterPlan[]> {
  const { language, idea, title, genre, synopsis, characters, keyMoments, structureNotes, total } = args;

  // Small batches keep each JSON response small and reliable — the model never
  // truncates and always includes the nested fields (beats/turning_point/hook).
  const BATCH = 7;
  const batches: Array<[number, number]> = [];
  for (let start = 1; start <= total; start += BATCH) batches.push([start, Math.min(start + BATCH - 1, total)]);

  const momentsBlock = keyMoments.length
    ? keyMoments.map(m => `  - Cap. ${m.chapter}: ${m.title} — ${m.description}`).join('\n')
    : '  (none provided)';

  const all: ChapterPlan[] = [];
  for (const [from, to] of batches) {
    const act = (n: number) => n / total < 0.27 ? 'Acto I (planteamiento)' : n / total < 0.75 ? 'Acto II (confrontación)' : 'Acto III (resolución)';
    const P = await call<{ chapters: ChapterPlan[] }>(`${richnessPreamble(language)}

You are structuring a novel for an author (assistant, not author). Write the DETAILED chapter plan for chapters ${from} to ${to} of a ${total}-chapter novel. Make each chapter strong, specific and full — never thin or generic.
IDEA: """${idea}"""
TITLE: ${title} | GENRE: ${genre}
SYNOPSIS: ${synopsis}
CHARACTERS: ${characters}
STRUCTURE: ${structureNotes}
KEY MOMENTS that must be honoured in the right chapters:
${momentsBlock}

These chapters fall in: ${act(from)} → ${act(to)}. Honour the arc and land the key moments in their chapters.

Return ONLY valid JSON:
{
  "chapters": [
    {
      "number": ${from},
      "title": "an evocative chapter title",
      "summary": "4-6 sentences: the concrete events of the chapter, with cause and consequence",
      "purpose": "its precise function in the arc (what it sets up / pays off)",
      "beats": ["3-5 concrete beats inside the chapter, in order"],
      "turning_point": "the single moment that shifts the chapter",
      "hook": "the cliffhanger or pull that drives the reader into the next chapter"
    }
    ... EXACTLY chapters ${from} through ${to}, numbered consecutively. EVERY chapter MUST include all fields: title, summary, purpose, beats, turning_point, hook.
  ]
}`, 12000, `chapters ${from}-${to}`);
    const got = (P?.chapters ?? []).filter(c => c && (c.title || c.summary));
    all.push(...got);
  }
  // Renumber defensively in case the model drifted.
  return all.slice(0, total).map((c, i) => ({ ...c, number: i + 1, beats: c.beats ?? [] }));
}
