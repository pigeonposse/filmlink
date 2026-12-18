/**
 * article-illustration-analyzer.ts — Article Illustration Analyzer
 *
 * Analyzes press/magazine articles across 8 axes and generates
 * illustration recommendations + concrete image prompts.
 *
 * Uses 2 Claude calls to stay within token limits.
 */

import { callClaude } from '@/lib/services/ai-client';
import { qualityPreamble } from '@/lib/services/prompt-quality';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ArticleAxis {
  score: number;
  weight: number; // percentage of total score
  explanation: string;
}

export interface IllustrationRec {
  type: string;
  style: string;
  count: number;
  description: string;
  prompt_hint: string;
  image_prompt?: string; // filled in second call
}

export interface ArticleAnalysis {
  title: string;
  author: string;
  article_type: string;
  dominant_tone: string;
  central_subject: string;
  axes: {
    emotional_load: ArticleAxis;
    narrative_load: ArticleAxis;
    conceptual_load: ArticleAxis;
    visual_load: ArticleAxis;
    informative_load: ArticleAxis;
    angle_originality: ArticleAxis;
    symbolic_potential: ArticleAxis;
    rhythm_structure: ArticleAxis;
  };
  illustration_recommendations: IllustrationRec[];
  color_palette: string[];
  mood_keywords: string[];
  key_visual_moments: string[];
  image_prompts: string[]; // final prompts ready for image generation
}

// ── JSON parse helper ─────────────────────────────────────────────────────────

function parseJson<T>(raw: string): T | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try { return JSON.parse(objMatch[0]) as T; } catch { /* fall through */ }
    }
    const arrMatch = cleaned.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try { return JSON.parse(arrMatch[0]) as T; } catch { /* fall through */ }
    }
    return null;
  }
}

// ── Raw axis shape returned by Claude (no weight yet) ─────────────────────────

interface RawAxis {
  score: number;
  explanation: string;
}

interface Call1Result {
  title: string;
  author: string;
  article_type: string;
  dominant_tone: string;
  central_subject: string;
  axes: {
    emotional_load: RawAxis;
    narrative_load: RawAxis;
    conceptual_load: RawAxis;
    visual_load: RawAxis;
    informative_load: RawAxis;
    angle_originality: RawAxis;
    symbolic_potential: RawAxis;
    rhythm_structure: RawAxis;
  };
  illustration_recommendations: IllustrationRec[];
  color_palette: string[];
  mood_keywords: string[];
  key_visual_moments: string[];
}

// ── Call 1: Article analysis + illustration recommendations ───────────────────

async function callAnalysis(text: string, illustrationCount: number): Promise<Call1Result> {
  // Read up to ~8k chars so medium/long articles aren't analysed from just the
  // intro. Input-only cost; the call count is unchanged.
  const excerpt = text.slice(0, 8000);

  const prompt = `${qualityPreamble(text)}

Analyze this press/magazine article across 8 illustration axes. You must generate exactly ${illustrationCount} illustration recommendation(s) (set the "count" field in each recommendation so the total sums to ${illustrationCount}). Return JSON only — no markdown, no explanation:
{
  "title": "extracted title or 'Untitled'",
  "author": "extracted author or 'Unknown'",
  "article_type": "investigative|opinion|narrative|profile|data-driven|cultural|political",
  "dominant_tone": "string",
  "central_subject": "string",
  "axes": {
    "emotional_load": { "score": 0-100, "explanation": "2 sentences on emotional weight" },
    "narrative_load": { "score": 0-100, "explanation": "2 sentences on scenes/storytelling" },
    "conceptual_load": { "score": 0-100, "explanation": "2 sentences on ideas/metaphors" },
    "visual_load": { "score": 0-100, "explanation": "2 sentences on visual descriptions" },
    "informative_load": { "score": 0-100, "explanation": "2 sentences on data/statistics" },
    "angle_originality": { "score": 0-100, "explanation": "2 sentences on unique perspective" },
    "symbolic_potential": { "score": 0-100, "explanation": "2 sentences on symbols/metaphors" },
    "rhythm_structure": { "score": 0-100, "explanation": "2 sentences on text rhythm/structure" }
  },
  "illustration_recommendations": [
    {
      "type": "e.g. 'Emotional Main Illustration'",
      "style": "e.g. 'Expressionist / High contrast'",
      "count": 1,
      "description": "what the illustration should convey",
      "prompt_hint": "visual description for image generation"
    }
  ],
  "color_palette": ["#hex1", "#hex2", "#hex3"],
  "mood_keywords": ["word1", "word2", "word3"],
  "key_visual_moments": ["moment1", "moment2", "moment3"]
}

ARTICLE TEXT:
${excerpt}`;

  let raw: string;
  try {
    raw = await callClaude({ prompt, max_tokens: 7000 });
  } catch (err) {
    throw new Error(`Article analysis failed: ${(err as Error).message}`);
  }

  const parsed = parseJson<Call1Result>(raw);
  if (!parsed) throw new Error('Failed to parse article analysis response');
  return parsed;
}

// ── Compute weights from raw axis scores ──────────────────────────────────────

function computeWeights(rawAxes: Call1Result['axes']): ArticleAnalysis['axes'] {
  const keys = [
    'emotional_load', 'narrative_load', 'conceptual_load', 'visual_load',
    'informative_load', 'angle_originality', 'symbolic_potential', 'rhythm_structure',
  ] as const;

  const totalScore = keys.reduce((sum, k) => sum + (rawAxes[k]?.score ?? 0), 0) || 1;

  const result = {} as ArticleAnalysis['axes'];
  for (const k of keys) {
    const raw = rawAxes[k] ?? { score: 0, explanation: '' };
    result[k] = {
      score: raw.score,
      weight: Math.round((raw.score / totalScore) * 100 * 10) / 10,
      explanation: raw.explanation,
    };
  }
  return result;
}

// ── Call 2: Generate concrete image prompts ───────────────────────────────────

async function callImagePrompts(
  analysis: Omit<ArticleAnalysis, 'image_prompts'>,
  illustrationCount: number,
): Promise<string[]> {
  const recsSummary = analysis.illustration_recommendations
    .map((r, i) => `${i + 1}. Type: "${r.type}" | Style: "${r.style}" | Hint: "${r.prompt_hint}"`)
    .join('\n');

  const prompt = `You are an editorial art director. Generate exactly ${illustrationCount} ready-to-use image generation prompts for an article.

ARTICLE INFO:
Title: "${analysis.title}"
Type: ${analysis.article_type}
Tone: ${analysis.dominant_tone}
Subject: ${analysis.central_subject}
Key visual moments: ${analysis.key_visual_moments.join('; ')}
Color palette: ${analysis.color_palette.join(', ')}
Mood keywords: ${analysis.mood_keywords.join(', ')}

ILLUSTRATION RECOMMENDATIONS:
${recsSummary}

Return ONLY a JSON array of exactly ${illustrationCount} strings — one image prompt per illustration. Each prompt must be self-contained, vivid, and suitable for AI image generation. No markdown, no explanation:
["prompt 1", "prompt 2", ...]`;

  let raw: string;
  try {
    raw = await callClaude({ prompt, max_tokens: 5000 });
  } catch (err) {
    throw new Error(`Image prompt generation failed: ${(err as Error).message}`);
  }

  const parsed = parseJson<string[]>(raw);
  if (!parsed || !Array.isArray(parsed)) {
    throw new Error('Failed to parse image prompts response');
  }
  return parsed;
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function analyzeArticleForIllustration(
  jobId: string,
  text: string,
  illustrationCount: number,
  onProgress: (msg: string, pct: number) => void,
): Promise<ArticleAnalysis> {
  void jobId; // used for logging/tracing in future

  onProgress('Analyzing 8 illustration axes...', 15);

  const raw = await callAnalysis(text, illustrationCount);
  const axes = computeWeights(raw.axes);

  onProgress('Generating image prompts...', 45);

  const partial: Omit<ArticleAnalysis, 'image_prompts'> = {
    title:                     raw.title   ?? 'Untitled',
    author:                    raw.author  ?? 'Unknown',
    article_type:              raw.article_type ?? 'general',
    dominant_tone:             raw.dominant_tone ?? '',
    central_subject:           raw.central_subject ?? '',
    axes,
    illustration_recommendations: raw.illustration_recommendations ?? [],
    color_palette:             raw.color_palette ?? [],
    mood_keywords:             raw.mood_keywords ?? [],
    key_visual_moments:        raw.key_visual_moments ?? [],
  };

  let imagePrompts = await callImagePrompts(partial, illustrationCount);

  // Pad or trim to exactly illustrationCount
  if (imagePrompts.length < illustrationCount) {
    const fallback = `editorial illustration, magazine art, ${partial.dominant_tone}, professional, high quality`;
    while (imagePrompts.length < illustrationCount) {
      imagePrompts.push(fallback);
    }
  } else {
    imagePrompts = imagePrompts.slice(0, illustrationCount);
  }

  onProgress('Prompts ready. Starting illustrations...', 55);

  return {
    ...partial,
    image_prompts: imagePrompts,
  };
}
