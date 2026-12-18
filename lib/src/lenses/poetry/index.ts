/**
 * lenses/poetry/index.ts — the POETRY domain lens.
 *
 * Comprehensive 13-section analysis of a poem collection (per-poem close
 * reading + collection synthesis). Poetry-domain logic lives HERE now — edit
 * here to improve every poetry-related tool at once.
 *
 * Relocated from services/poem-analysis.ts; that service is now a thin re-export.
 */

import { callClaude }     from '@/lib/services/ai-client';
import { analyzePoems }   from '@/lib/nodes/poetry';
import { parseJSON }      from '@/lib/utils/parse-json';
import { detectLanguage } from '@/lib/utils/detect-language';
import { tagForPrompt }   from '@/lib/utils/tagged-input';

// ── Language ──────────────────────────────────────────────────────────────────

const LANG_NAMES: Record<string, string> = {
  es: 'Spanish', en: 'English', fr: 'French', de: 'German', pt: 'Portuguese', it: 'Italian',
};

/** Instruction prepended to every prompt so the report matches the poems' language. */
function langInstruction(lang: string): string {
  const name = LANG_NAMES[lang] ?? 'the same language as the source poems';
  return `CRITICAL LANGUAGE RULE: Write EVERY text value in your JSON response in ${name}. ` +
         `The whole report must read natively in ${name} (it is the language of the poems). ` +
         `Keep ONLY the JSON keys in English; all human-readable values must be in ${name}.`;
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PoemAxis {
  score: number;       // 0-100
  label: string;
  explanation: string;
}

export interface EmotionPoint {
  poem_title: string;
  emotions: Record<string, number>;
}

export interface StylePoint {
  poem_title: string;
  axes: Record<string, number>;
}

/** Per-poem deep analysis — one PDF page each. */
export interface PoemDetail {
  title: string;
  score: number;            // 0-100
  one_line: string;         // the poem's essence in a single line
  reading: string;          // deep close reading (6-9 sentences)
  symbolism: string;        // symbolic / mythic reading — what the images MEAN
  references: string[];     // intertextual / cultural / literary references
  evokes: string;           // what it transmits, recalls, the felt experience
  form_note: string;        // form / meter / rhythm specific to this poem
  key_images: string[];     // 3-5 key images or metaphors
  themes: string[];         // 2-4 themes
  standout_lines: string[]; // 2-3 quoted lines from the poem
  strength: string;         // its single greatest strength
  improvement: string;      // one concrete, specific improvement
}

export interface PoemCollectionAnalysis {
  collection_title: string;
  poet_name: string;       // extracted from doc or "Unknown"
  poem_count: number;
  analysis_date: string;
  language: string;        // detected language code (es/en/…) — drives PDF labels

  // Per-poem deep analysis (one page each in the PDF)
  per_poem: PoemDetail[];

  // Section 2 - Executive Summary
  executive_summary: string;
  main_strengths: string[];
  global_score: number; // 0-100

  // Section 3 - General Profile
  poetry_type: string;        // lyric, reflective, experimental, etc.
  dominant_tone: string;
  central_themes: string[];

  // Section 4 - Quantitative axes (7 axes, average across all poems)
  axes: {
    linguistic_density: PoemAxis;
    musicality: PoemAxis;
    sensory_imagery: PoemAxis;
    lyrical_emotion: PoemAxis;
    narrative: PoemAxis;
    characters: PoemAxis;
    structure: PoemAxis;
  };

  // Section 5 - Formal/Technical
  meter_analysis: string;
  rhythm_patterns: string;
  rhyme_scheme: string;
  sound_resources: string[];  // alliteration, assonance, etc.

  // Section 6 - Image & Linguistic Density
  metaphor_quality: string;
  symbolic_elements: { symbol: string; meaning: string }[];
  synesthesia_examples: string[];
  originality_of_images: string;

  // Section 7 - Emotional & Thematic
  dominant_emotions: { emotion: string; percentage: number }[];
  meaning_layers: string[];
  reader_effect: string;

  // Section 8 - Poetic Voice & Originality
  authenticity_score: number; // 1-10
  risk_taking: string;
  voice_singularity: string;

  // Section 9 - Strengths & Weaknesses
  strengths: { point: string; example: string }[];
  weaknesses: { point: string; example: string }[];

  // Section 10 - Improvement Suggestions
  suggestions: { title: string; description: string; example?: string }[];

  // Section 11 - Comparative
  similar_poets: { name: string; similarity: string; movement: string }[];
  literary_movement: string;

  // Section 12 - Conclusion & Potential
  artistic_value: string;
  recommendation: 'publish' | 'polish' | 'experiment' | 'develop';
  recommendation_justification: string;

  // Section 13 - Appendix
  poems_full_text: { title: string; body: string }[];
  glossary: { term: string; definition: string }[];

  // Additional charts
  emotion_map: EmotionPoint[];     // per-poem emotion percentages for chart
  style_evolution: StylePoint[];   // per-poem axis scores for evolution chart
  reading_order_rationale: string; // why this sequence (the arc it builds)
  recommended_order: { title: string; reason: string }[]; // ordered poems + why each sits there

  innovation_level: number; // 1-10
  publication_potential: string;
  publication_justification: string;
}

// ── Poem detection ────────────────────────────────────────────────────────────

interface RawPoem {
  title: string;
  text: string;
}

export function detectPoems(fullText: string): RawPoem[] {
  const poems: RawPoem[] = [];
  const lines = fullText.split('\n');

  let currentTitle = '';
  let currentLines: string[] = [];
  let inPoem = false;

  const isTitleLine = (line: string): boolean => {
    const trimmed = line.trim();
    if (!trimmed) return false;

    // ALL CAPS pattern (2–8 words)
    if (trimmed === trimmed.toUpperCase() && trimmed.replace(/[\s\-'',.:!?]/g, '').length >= 3) {
      const words = trimmed.trim().split(/\s+/);
      if (words.length >= 2 && words.length <= 8) {
        if (!/^\d+\.?\s*$/.test(trimmed)) return true;
      }
    }

    // "Title: / Poem: / POEMA:" prefix
    if (/^(Title|TITLE|Título|POEMA|Poem|POEM)\s*[:—]\s*.+/i.test(trimmed)) return true;

    // Numbered: "Poem 1", "Poema 1", "I. Title"
    if (/^(Poem|Poema|#)\s*\d+\.?\s*[-—:]?\s*/i.test(trimmed)) return true;
    if (/^[IVX]+\.\s+[A-Z].+$/.test(trimmed)) return true;

    return false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (isTitleLine(line)) {
      // Save previous poem
      if (inPoem && currentTitle && currentLines.length >= 2) {
        poems.push({ title: currentTitle, text: currentLines.join('\n').trim() });
      }
      // Extract title (strip prefix if present)
      currentTitle = line.trim().replace(/^(Title|TITLE|Título|POEMA|Poem|POEM)\s*[:—]\s*/i, '').trim();
      currentLines = [];
      inPoem = true;
    } else if (inPoem) {
      currentLines.push(line);
    }
  }

  // Don't forget the last poem
  if (inPoem && currentTitle && currentLines.length >= 2) {
    poems.push({ title: currentTitle, text: currentLines.join('\n').trim() });
  }

  // Fallback: treat whole text as one poem
  if (poems.length === 0) {
    const trimmed = fullText.trim();
    if (trimmed.length > 10) {
      const firstLine = trimmed.split('\n')[0].trim() || 'Untitled Poem';
      poems.push({ title: firstLine, text: trimmed });
    }
  }

  // Cap at 30 poems
  return poems.slice(0, 30);
}

// ── JSON parse helper ─────────────────────────────────────────────────────────

function parseJson<T>(raw: string): T | null {
  return parseJSON<T>(raw);
}

// ── AI poem segmentation (reliable titles, unlike the regex fallback) ──────────

/**
 * Splits the document into individual poems using the model — robust to any
 * title style (Title Case, lower case, numbered…), which the regex detector is
 * not. Falls back to the regex detector if the model response is unusable.
 */
async function segmentPoems(text: string, language: string): Promise<RawPoem[]> {
  const prompt = `${langInstruction(language)}

Split the following poetry document into its individual poems, in order.

DOCUMENT:
"""
${text.slice(0, 18000)}
"""

Return ONLY a valid JSON array, one entry per poem, in order. No markdown, no prose outside it:
[
  { "title": "the poem's exact title as it appears (or a short descriptive title if it has none)", "text": "the full verse text of the poem" }
]
Rules: use the EXACT title text as printed. Do NOT invent poems or merge two poems into one.
Include EVERY distinct poem. If the document has a collection title or author line at the top,
do NOT treat it as a poem.`;

  try {
    const raw = await callClaude({ prompt, max_tokens: 8000 });
    const arr = parseJson<{ title?: string; text?: string }[]>(raw);
    if (Array.isArray(arr) && arr.length > 0) {
      const poems = arr
        .map(p => ({ title: (p.title ?? '').trim() || 'Sin título', text: (p.text ?? '').trim() }))
        .filter(p => p.text.length > 0);
      if (poems.length > 0) return poems.slice(0, 30);
    }
  } catch (err) {
    console.error('[poem-analysis] AI segmentation failed, falling back to regex:', (err as Error).message);
  }
  // Fallback: regex detector.
  return detectPoems(text);
}

// ── Call 1: Sections 2–4 ─────────────────────────────────────────────────────

interface Call1Result {
  executive_summary: string;
  main_strengths: string[];
  global_score: number;
  poetry_type: string;
  dominant_tone: string;
  central_themes: string[];
  axes: {
    linguistic_density: PoemAxis;
    musicality: PoemAxis;
    sensory_imagery: PoemAxis;
    lyrical_emotion: PoemAxis;
    narrative: PoemAxis;
    characters: PoemAxis;
    structure: PoemAxis;
  };
}

async function callSection24(
  text: string,
  poems: RawPoem[],
  collectionTitle: string,
  poetName: string,
  language: string,
): Promise<Call1Result> {
  // Tagged and measured rather than sliced flat. A critic reading a collection
  // needs to know its proportions — how much is verse, where the epigraphs sit,
  // the readability of the diction — and those are counted here rather than
  // sensed from an excerpt.
  //
  // Note this is NOT applied to poem SEGMENTATION, which must return the verse
  // verbatim: there the tags would end up inside the extracted text.
  const excerpt = tagForPrompt(text, 12000).block;
  const poemList = poems.map(p => `"${p.title}"`).join(', ');

  const prompt = `${langInstruction(language)}

You are an expert poetry critic. Analyze this poetry collection.

COLLECTION TITLE: "${collectionTitle}"
POET: "${poetName}"
POEMS (${poems.length} total): ${poemList}

TEXT EXCERPT (first 3000 chars):
${excerpt}

Produce sections 2-4 of a comprehensive poetry analysis. Return ONLY a valid JSON object (no markdown):
{
  "executive_summary": "3-4 sentence critical overview of the collection's voice, themes, and literary merit",
  "main_strengths": ["strength1", "strength2", "strength3"],
  "global_score": 0-100,
  "poetry_type": "e.g. Lyric, Confessional, Imagist, Surrealist, Narrative, Experimental",
  "dominant_tone": "e.g. Melancholic, Celebratory, Ironic, Meditative",
  "central_themes": ["theme1", "theme2", "theme3"],
  "axes": {
    "linguistic_density": { "score": 0-100, "label": "e.g. High Compression", "explanation": "2-3 sentences for the collection as a whole" },
    "musicality": { "score": 0-100, "label": "e.g. Free Verse with Assonance", "explanation": "2-3 sentences" },
    "sensory_imagery": { "score": 0-100, "label": "e.g. Vivid Visual Imagery", "explanation": "2-3 sentences" },
    "lyrical_emotion": { "score": 0-100, "label": "e.g. Controlled Grief", "explanation": "2-3 sentences" },
    "narrative": { "score": 0-100, "label": "e.g. Minimal Narrative", "explanation": "2-3 sentences" },
    "characters": { "score": 0-100, "label": "e.g. Strong Lyric I", "explanation": "2-3 sentences" },
    "structure": { "score": 0-100, "label": "e.g. Tercets with Irregular Meter", "explanation": "2-3 sentences" }
  }
}`;

  let raw: string;
  try {
    raw = await callClaude({ prompt, max_tokens: 6000 });
  } catch (err) {
    throw new Error(`Section 2-4 analysis failed: ${(err as Error).message}`);
  }

  const parsed = parseJson<Call1Result>(raw);
  if (!parsed) throw new Error('Failed to parse Section 2-4 response');
  return parsed;
}

// ── Call 2: Sections 5–8 ─────────────────────────────────────────────────────

interface Call2Result {
  meter_analysis: string;
  rhythm_patterns: string;
  rhyme_scheme: string;
  sound_resources: string[];
  metaphor_quality: string;
  symbolic_elements: { symbol: string; meaning: string }[];
  synesthesia_examples: string[];
  originality_of_images: string;
  dominant_emotions: { emotion: string; percentage: number }[];
  meaning_layers: string[];
  reader_effect: string;
  authenticity_score: number;
  risk_taking: string;
  voice_singularity: string;
}

async function callSection58(
  text: string,
  poems: RawPoem[],
  collectionTitle: string,
  language: string,
): Promise<Call2Result> {
  // Tagged and measured rather than sliced flat. A critic reading a collection
  // needs to know its proportions — how much is verse, where the epigraphs sit,
  // the readability of the diction — and those are counted here rather than
  // sensed from an excerpt.
  //
  // Note this is NOT applied to poem SEGMENTATION, which must return the verse
  // verbatim: there the tags would end up inside the extracted text.
  const excerpt = tagForPrompt(text, 12000).block;
  const poemList = poems.map(p => `"${p.title}"`).join(', ');

  const prompt = `${langInstruction(language)}

You are an expert poetry critic analyzing a collection titled "${collectionTitle}".
Poems: ${poemList}

TEXT EXCERPT (first 4000 chars):
${excerpt}

Produce sections 5-8. Return ONLY valid JSON (no markdown):
{
  "meter_analysis": "2-3 sentences on meter patterns found across the collection",
  "rhythm_patterns": "2-3 sentences on rhythmic devices and patterns",
  "rhyme_scheme": "description of rhyme schemes used (or absence)",
  "sound_resources": ["alliteration examples/notes", "assonance examples/notes", "other sonic devices"],
  "metaphor_quality": "2-3 sentences evaluating the quality and originality of metaphors",
  "symbolic_elements": [
    { "symbol": "symbol name", "meaning": "its function/meaning in the collection" }
  ],
  "synesthesia_examples": ["example1 with quote or paraphrase", "example2"],
  "originality_of_images": "2-3 sentences assessing image originality vs. cliché",
  "dominant_emotions": [
    { "emotion": "emotion name", "percentage": 0-100 }
  ],
  "meaning_layers": ["surface layer description", "deeper layer", "universal/archetypal layer"],
  "reader_effect": "2-3 sentences on the emotional/intellectual effect on the reader",
  "authenticity_score": 1-10,
  "risk_taking": "2-3 sentences on how much the poet takes formal or thematic risks",
  "voice_singularity": "2-3 sentences on what makes this poetic voice unique or recognizable"
}

Note: dominant_emotions percentages should sum to approximately 100.`;

  let raw: string;
  try {
    raw = await callClaude({ prompt, max_tokens: 6000 });
  } catch (err) {
    throw new Error(`Section 5-8 analysis failed: ${(err as Error).message}`);
  }

  const parsed = parseJson<Call2Result>(raw);
  if (!parsed) throw new Error('Failed to parse Section 5-8 response');
  return parsed;
}

// ── Call 3: Sections 9–13 + extras ───────────────────────────────────────────

interface Call3Result {
  strengths: { point: string; example: string }[];
  weaknesses: { point: string; example: string }[];
  suggestions: { title: string; description: string; example?: string }[];
  similar_poets: { name: string; similarity: string; movement: string }[];
  literary_movement: string;
  artistic_value: string;
  recommendation: 'publish' | 'polish' | 'experiment' | 'develop';
  recommendation_justification: string;
  reading_order_rationale: string;
  recommended_order: { title: string; reason: string }[];
  innovation_level: number;
  publication_potential: string;
  publication_justification: string;
}

async function callSection913(
  text: string,
  poems: RawPoem[],
  collectionTitle: string,
  poetName: string,
  language: string,
): Promise<Call3Result> {
  // Tagged and measured rather than sliced flat. A critic reading a collection
  // needs to know its proportions — how much is verse, where the epigraphs sit,
  // the readability of the diction — and those are counted here rather than
  // sensed from an excerpt.
  //
  // Note this is NOT applied to poem SEGMENTATION, which must return the verse
  // verbatim: there the tags would end up inside the extracted text.
  const excerpt = tagForPrompt(text, 12000).block;
  const poemTitles = poems.map(p => p.title);
  const poemList = poemTitles.map(t => `"${t}"`).join(', ');

  const prompt = `${langInstruction(language)}

You are an expert poetry critic analyzing a collection titled "${collectionTitle}" by "${poetName}".
Poem titles in order: ${poemList}

TEXT EXCERPT (first 4000 chars):
${excerpt}

Write substantive, specific critique — every field FILLED with real content (never empty),
grounded in the actual poems with quoted evidence. Return ONLY valid JSON (no markdown):
{
  "strengths": [
    { "point": "a real strength of the collection", "example": "specific evidence / quoted phrase from the poems" }
  ],
  "weaknesses": [
    { "point": "an honest weakness", "example": "specific evidence from the poems" }
  ],
  "suggestions": [
    { "title": "concrete suggestion", "description": "2-3 sentences of detailed, actionable advice", "example": "optional concrete example" }
  ],
  "similar_poets": [
    { "name": "real poet", "similarity": "2 sentences: what specifically connects them", "movement": "literary movement" }
  ],
  "literary_movement": "the most fitting movement/tradition, with 1 sentence of justification",
  "artistic_value": "4-6 sentences on the collection's artistic contribution and what makes it matter",
  "recommendation": "publish|polish|experiment|develop",
  "recommendation_justification": "3-4 sentences justifying the recommendation",
  "reading_order_rationale": "4-6 sentences explaining the LOGIC of this sequence — the emotional, thematic and symbolic arc it builds, and why this ordering serves the reader better than the original",
  "recommended_order": [
    { "title": "exact poem title", "reason": "2 sentences: why this poem sits in this position (what it sets up, deepens or resolves)" }
  ],
  "innovation_level": 1-10,
  "publication_potential": "brief label e.g. Ready for Submission, Needs Revision, Chapbook Material",
  "publication_justification": "3-4 sentences"
}

Provide AT LEAST 4 strengths, 3 weaknesses, 4 suggestions, 3 similar_poets, and a
recommended_order entry for ALL ${poems.length} poems. Never return an empty array or empty string.`;

  let raw: string;
  try {
    raw = await callClaude({ prompt, max_tokens: 8000 });
  } catch (err) {
    throw new Error(`Section 9-13 analysis failed: ${(err as Error).message}`);
  }

  const parsed = parseJson<Call3Result>(raw);
  if (!parsed) throw new Error('Failed to parse Section 9-13 response');
  return parsed;
}

// ── Call 4: Per-poem deep analysis (one page each) ───────────────────────────

// Pull an array of objects out of a model response, whatever wrapper it used.
function extractArray(raw: string): Record<string, unknown>[] | null {
  const parsed = parseJSON<unknown>(raw);
  if (!parsed) return null;
  if (Array.isArray(parsed)) return parsed as Record<string, unknown>[];
  if (typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.poems)) return obj.poems as Record<string, unknown>[];
    for (const v of Object.values(obj)) if (Array.isArray(v)) return v as Record<string, unknown>[];
  }
  return null;
}

function asStr(v: unknown): string { return typeof v === 'string' ? v : (v == null ? '' : String(v)); }
function asArr(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(asStr).filter(Boolean);
  if (typeof v === 'string' && v.trim()) return [v];
  return [];
}

/** Normalise a raw model entry into a guaranteed-shaped PoemDetail. */
function normalizePoem(raw: Record<string, unknown> | undefined, fallbackTitle: string): PoemDetail {
  const r = raw ?? {};
  const scoreNum = Number(r.score);
  return {
    title:          asStr(r.title) || fallbackTitle,
    score:          Number.isFinite(scoreNum) ? Math.max(0, Math.min(100, Math.round(scoreNum))) : 0,
    one_line:       asStr(r.one_line),
    reading:        asStr(r.reading),
    symbolism:      asStr(r.symbolism),
    references:     asArr(r.references),
    evokes:         asStr(r.evokes),
    form_note:      asStr(r.form_note),
    key_images:     asArr(r.key_images),
    themes:         asArr(r.themes),
    standout_lines: asArr(r.standout_lines),
    strength:       asStr(r.strength),
    improvement:    asStr(r.improvement),
  };
}

/** Analyse ONE small batch of poems. Returns exactly batch.length entries (index-aligned). */
async function analyzePoemBatch(
  batch: RawPoem[],
  startIndex: number,
  collectionTitle: string,
  language: string,
  measures: string[] = [],
): Promise<PoemDetail[]> {
  const block = batch
    .map((p, i) => `### POEM ${startIndex + i + 1} — "${p.title}"\n${measures[startIndex + i] ? `MEASURED BY CODE (facts about this poem; do not contradict them, build on them): ${measures[startIndex + i]}\n` : ''}${p.text.slice(0, 2400)}`)
    .join('\n\n');

  const prompt = `${langInstruction(language)}

You are a distinguished poetry critic and scholar writing for a PAID, professional analysis that
a serious poet will read to understand their own work more deeply. For EACH of the ${batch.length}
poems below from the collection "${collectionTitle}", write a rich, specific, erudite close reading.

DEMANDS (non-negotiable — a shallow or generic analysis is a failure):
- Read each poem on its own terms. Quote ACTUAL words/lines from the poem as evidence.
- Go beneath the surface: interpret what the images MEAN, the symbolism, the myth or archetype.
- Name concrete intertextual / cultural / literary references the poem evokes (poets, works,
  traditions, motifs) — be specific (e.g. a named poet, a myth, a movement), not vague.
- Describe what the poem TRANSMITS to the reader: the felt experience, what it recalls or stirs.
- Be precise about form (meter, line, stanza, rhythm, devices) with reference to the actual text.
- Never state the obvious or merely paraphrase the surface; give insight a careful reader would NOT
  reach at first glance.

${block}

Return ONLY a valid JSON array with EXACTLY ${batch.length} entries, in the SAME ORDER as above,
one per poem. No markdown, no prose outside the array. Ensure valid JSON; do NOT put raw
double-quote characters inside any string (write quoted lines as plain text without quote marks).

[
  {
    "title": "exact poem title",
    "score": 0-100,
    "one_line": "the poem's essence in one vivid, non-obvious sentence",
    "reading": "6-9 sentences of deep close reading with quoted evidence",
    "symbolism": "3-5 sentences: what the central images/symbols MEAN (mythic/archetypal/cultural)",
    "references": ["a specific intertextual or cultural reference the poem evokes", "another", "another"],
    "evokes": "2-4 sentences: what the poem transmits to the reader — the felt experience, what it recalls",
    "form_note": "3-4 sentences on form/meter/stanza/rhythm/devices, tied to the actual text",
    "key_images": ["concrete image from the poem", "another", "another", "another"],
    "themes": ["theme", "theme", "theme"],
    "standout_lines": ["an actual line from the poem in plain text", "another line", "another line"],
    "strength": "1-2 sentences: this poem's single greatest strength",
    "improvement": "1-2 sentences: one concrete, specific way to make it stronger"
  }
]`;

  let arr: Record<string, unknown>[] | null = null;
  for (let attempt = 1; attempt <= 2 && !arr; attempt++) {
    let raw: string;
    try {
      // Quality tier (Opus/Sonnet) — depth matters here. Small batch keeps each response parseable.
      raw = await callClaude({ prompt, max_tokens: 8000 });
    } catch (err) {
      throw new Error(`Per-poem batch failed: ${(err as Error).message}`);
    }
    arr = extractArray(raw);
    if (!arr) {
      console.error(`[poem-analysis] Batch ${startIndex}-${startIndex + batch.length} parse failed (attempt ${attempt}/2). First 600:\n${raw.slice(0, 600)}`);
    }
  }

  // Align to the input batch by index — guarantees one entry per poem with the right title.
  return batch.map((p, i) => normalizePoem(arr?.[i], p.title));
}

async function callPerPoem(
  poems: RawPoem[],
  collectionTitle: string,
  language: string,
  onProgress?: (msg: string, pct: number) => void,
  measures: string[] = [],
): Promise<PoemDetail[]> {
  const BATCH = 3;
  const out: PoemDetail[] = [];
  for (let i = 0; i < poems.length; i += BATCH) {
    const batch = poems.slice(i, i + BATCH);
    const pct = 78 + Math.round((i / poems.length) * 12); // 78% → ~90%
    onProgress?.(`Close reading of poems ${i + 1}–${Math.min(i + BATCH, poems.length)} of ${poems.length}…`, pct);
    out.push(...await analyzePoemBatch(batch, i, collectionTitle, language, measures));
  }
  return out;
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function analyzePoemCollection(
  jobId:       string,
  text:        string,
  onProgress?: (msg: string, pct: number) => void,
): Promise<PoemCollectionAnalysis> {

  onProgress?.('Detecting poems...', 10);

  const language = detectLanguage(text);

  // AI segmentation (reliable titles), with regex fallback inside.
  // The node engine splits the collection into poems and measures each one (form, rhyme, meter, enjambment, anaphora, tone) with no model;
  // the AI segmentation stays only as a fallback for a text the engine cannot split into at least two poems.
  const engine = analyzePoems(text, {});
  const fromEngine: RawPoem[] = engine.poems.length >= 2 ? engine.poems.slice(0, 30).map(q => ({ title: q.title || 'Sin título', text: q.lines.map((l, i) => (i && l.stanza !== q.lines[i - 1].stanza ? '\n' : '') + l.text).join('\n') })) : [];
  const rawPoems = fromEngine.length ? fromEngine : await segmentPoems(text, language);
  const measures = fromEngine.length ? engine.poems.slice(0, 30).map(q => `form ${q.form}${q.scheme ? `; rhyme scheme ${q.scheme}` : ''}; rhyme density ${Math.round(q.rhymeDensity * 100)}%; meter ${q.meter.mean} syllables on average, regularity ${Math.round(q.meter.regularity * 100)}%; enjambment ${Math.round(q.enjambment * 100)}%; ${q.anaphora.length} anaphora${q.anaphora.length === 1 ? '' : 's'}; tone ${q.tone.direction}${q.tone.turn != null ? `, turning at line ${q.tone.turn}` : ''}; ${q.lines.length} lines`) : [];

  if (rawPoems.length === 0) {
    throw new Error('No poems detected in the document. Make sure poem titles are in ALL CAPS (2–8 words) or prefixed with "Poem:" / "Title:".');
  }

  // Detect collection title from document start
  const firstLines = text.slice(0, 300).trim().split('\n').filter(l => l.trim());
  const collectionTitle = firstLines[0]?.trim() || 'Poem Collection';

  // Try to find poet name: look for "by [Name]" or "— Name" patterns near the top
  let poetName = 'Unknown';
  const poetMatch = text.slice(0, 400).match(/(?:by|By|BY|—|–)\s+([A-Z][a-zA-Z\s.'-]{2,40})/);
  if (poetMatch) {
    poetName = poetMatch[1].trim();
  }

  const analysisDate = new Date().toISOString().split('T')[0];

  onProgress?.(`Found ${rawPoems.length} poem(s). Running the full analysis in parallel…`, 20);

  // The four analyses read the SAME poems from different angles (sections 2–4,
  // 5–8, 9–13, and the per-poem close reading) and never depend on each other,
  // so they run in PARALLEL instead of four serial calls — the difference
  // between a collection that finishes comfortably and one that times out.
  const [result1, result2, result3, perPoem] = await Promise.all([
    callSection24(text, rawPoems, collectionTitle, poetName, language),
    callSection58(text, rawPoems, collectionTitle, language),
    callSection913(text, rawPoems, collectionTitle, poetName, language),
    callPerPoem(rawPoems, collectionTitle, language, onProgress, measures),
  ]);

  onProgress?.('Building report...', 92);

  // Build poems_full_text
  const poems_full_text = rawPoems.map(p => ({
    title: p.title,
    body: p.text,
  }));

  onProgress?.('Done!', 97);

  return {
    collection_title: collectionTitle,
    poet_name: poetName,
    poem_count: rawPoems.length,
    analysis_date: analysisDate,
    language,

    per_poem: perPoem ?? [],

    executive_summary: result1.executive_summary ?? '',
    main_strengths: result1.main_strengths ?? [],
    global_score: result1.global_score ?? 70,

    poetry_type: result1.poetry_type ?? 'Lyric',
    dominant_tone: result1.dominant_tone ?? 'Meditative',
    central_themes: result1.central_themes ?? [],

    axes: result1.axes ?? {
      linguistic_density: { score: 70, label: 'Moderate', explanation: '' },
      musicality:         { score: 70, label: 'Moderate', explanation: '' },
      sensory_imagery:    { score: 70, label: 'Moderate', explanation: '' },
      lyrical_emotion:    { score: 70, label: 'Moderate', explanation: '' },
      narrative:          { score: 50, label: 'Low', explanation: '' },
      characters:         { score: 50, label: 'Low', explanation: '' },
      structure:          { score: 70, label: 'Moderate', explanation: '' },
    },

    meter_analysis: result2.meter_analysis ?? '',
    rhythm_patterns: result2.rhythm_patterns ?? '',
    rhyme_scheme: result2.rhyme_scheme ?? '',
    sound_resources: result2.sound_resources ?? [],

    metaphor_quality: result2.metaphor_quality ?? '',
    symbolic_elements: result2.symbolic_elements ?? [],
    synesthesia_examples: result2.synesthesia_examples ?? [],
    originality_of_images: result2.originality_of_images ?? '',

    dominant_emotions: result2.dominant_emotions ?? [],
    meaning_layers: result2.meaning_layers ?? [],
    reader_effect: result2.reader_effect ?? '',

    authenticity_score: result2.authenticity_score ?? 7,
    risk_taking: result2.risk_taking ?? '',
    voice_singularity: result2.voice_singularity ?? '',

    strengths: result3.strengths ?? [],
    weaknesses: result3.weaknesses ?? [],
    suggestions: result3.suggestions ?? [],

    similar_poets: result3.similar_poets ?? [],
    literary_movement: result3.literary_movement ?? '',

    artistic_value: result3.artistic_value ?? '',
    recommendation: result3.recommendation ?? 'polish',
    recommendation_justification: result3.recommendation_justification ?? '',

    poems_full_text,
    glossary: [],

    emotion_map: [],
    style_evolution: [],
    reading_order_rationale: result3.reading_order_rationale ?? '',
    recommended_order: (Array.isArray(result3.recommended_order) && result3.recommended_order.length
      ? result3.recommended_order
      : rawPoems.map(p => ({ title: p.title, reason: '' }))),

    innovation_level: result3.innovation_level ?? 6,
    publication_potential: result3.publication_potential ?? '',
    publication_justification: result3.publication_justification ?? '',
  };
}
