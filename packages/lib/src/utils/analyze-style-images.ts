/**
 * analyze-style-images.ts — Deep Literary Visual Engine
 *
 * TypeScript implementation of the Python DeepLiteraryVisualEngine.
 * Uses Claude vision instead of PyTorch/WikiArt/OpenCV.
 *
 * Flow:
 *   1. analyzeOneImageDeep()   → per-image: qualitative + numeric dimensions
 *   2. matchScore()            → weights literary metrics against visual dimensions
 *   3. synthesizeDeep()        → optimal prompt from top-N matched images
 *
 * Python → TypeScript mappings:
 *   np.mean(gray)                → brightness (0-255, Claude estimates)
 *   np.std(gray)                 → contrast_level (0-100, Claude estimates)
 *   KMeans(n=9) darkness %       → darkness_percent (0-100)
 *   KMeans warmth %              → warmth_percent (0-100)
 *   cv2.Canny edge density       → edge_density (0-100)
 *   cv2.Laplacian variance       → texture_intensity (0-100)
 *   atmosphere mood              → mood_intensity (0.0-1.0)
 *   WikiArt top-5 styles         → art_styles_ranked [{style, score}]
 *   haarcascade faces            → faces_count
 */

import { callClaude }      from '@/lib/services/ai-client';
import { parseJSON }       from '@/lib/utils/parse-json';
import { selectBestModel } from '@/lib/pipeline/model-router';
import type { ModelRecommendation } from '@/lib/pipeline/model-router';

// ── Types ─────────────────────────────────────────────────────────────────────

/** Structured per-image analysis with both qualitative and numeric dimensions */
export interface DeepImageAnalysis {
  // ── Numeric dimensions (mirrors Python cv2 + KMeans output) ──────────────
  /** Mean luminosity of the image, 0–255 (Python: np.mean(gray)) */
  brightness:         number;
  /** Std-dev proxy for tonal contrast, 0–100 (Python: np.std(gray) / 0.8) */
  contrast_level:     number;
  /** Fraction of palette that is dark (< 100 luminance), 0–100 (Python KMeans) */
  darkness_percent:   number;
  /** Fraction of palette that has warm dominant hue, 0–100 (Python KMeans) */
  warmth_percent:     number;
  /** Compositional complexity / edge density, 0–100 (Python: cv2.Canny density) */
  edge_density:       number;
  /** Painterly vs smooth detail level, 0–100 (Python: Laplacian variance / 8) */
  texture_intensity:  number;
  /** Emotional/atmospheric weight, 0.0–1.0 (Python: atmosphere.mood_intensity) */
  mood_intensity:     number;
  /** Number of faces detected (Python: haarcascade) */
  faces_count:        number;

  // ── Qualitative dimensions ────────────────────────────────────────────────
  /** Up to 5 WikiArt-style labels with confidence, 0–100 each */
  art_styles_ranked:   { style: string; score: number }[];
  /** Up to 7 dominant hex colors */
  dominant_colors:     string[];
  /** Color temperature */
  temperature:         'warm' | 'cool' | 'balanced';
  /** Lighting description */
  lighting:            string;
  /** 'high' | 'medium' | 'low' — mirrors Python composition.density */
  composition_density: 'high' | 'medium' | 'low';
  /** Painterly / detailed / smooth / graphic */
  texture_type:        string;
  /** 2-4 mood keywords (Python: atmosphere.keywords) */
  atmosphere_keywords: string[];
  /** One-sentence caption */
  caption:             string;
}

// ── Literary data interface (supplied by each pipeline) ──────────────────────

/**
 * Metrics extracted from the literary work.
 * Novel pipelines pass NCA scores; poem pipelines pass poem-axis scores.
 * All numeric values are 0–1.
 */
export interface LiteraryMatchData {
  genre?:            string;
  /** NCA sceneImpact OR poem lyrical_emotion axis */
  emotionalImpact?:  number;
  /** NCA dramaticTension OR poem structure axis */
  dramaticTension?:  number;
  /** NCA visualPotential OR poem sensory_imagery axis */
  visualPotential?:  number;
  /** Poem-specific: lyrical_emotion axis (0–1) */
  lyrical_emotion?:  number;
  /** Poem-specific: sensory_imagery axis (0–1) */
  sensory_imagery?:  number;
  /** Free-text mood for prompt injection */
  mood?:             string;
  /** Style keywords used for art-style matching */
  style_keywords?:   string[];
}

// ── Scored result ─────────────────────────────────────────────────────────────

export interface ScoredImageAnalysis {
  index:            number;
  analysis:         DeepImageAnalysis;
  /** Total match score, 0–1 (Python: scored.total_score) */
  match_score:      number;
  /** Breakdown mirrors Python _get_breakdown() */
  score_breakdown: {
    emotion_match:      number;
    style_match:        number;
    color_match:        number;
    composition_match:  number;
    texture_match:      number;
  };
  /** Best visual elements, mirrors Python _extract_best_elements() */
  best_elements: {
    style:       string;
    palette:     string[];
    lighting:    string;
    texture:     string;
    atmosphere:  string;
    composition: string;
  };
}

// ── Output ────────────────────────────────────────────────────────────────────

export interface StyleSynthesis {
  /** Ready-to-inject prompt fragment for image models / SDXL */
  unified_style_prompt: string;
  /** Dominant HEX colors from top-scored images */
  color_palette:        string[];
  primary_style:        string;
  technique:            string;
  lighting:             string;
  atmosphere:           string;
  negative_elements:    string;
  images_analyzed:      number;
}

export interface DeepStyleSynthesis extends StyleSynthesis {
  /** Average match score of top-N images */
  match_confidence:   number;
  /** Scored + ranked per-image results */
  scored_images:      ScoredImageAnalysis[];
  /** Best image model for this literary + visual context */
  recommended_model:  ModelRecommendation | null;
}

// ── Step 1: Deep per-image analysis ──────────────────────────────────────────

async function analyzeOneImageDeep(
  base64DataUri: string,
  index:         number,
): Promise<DeepImageAnalysis | null> {
  const prompt = `You are an expert art director AND a visual data analyst.
Analyze this image as if you were running computer vision algorithms on it.
Return ONLY valid JSON — no prose, no markdown fences.

{
  "brightness": <number 0-255 — estimated mean luminosity>,
  "contrast_level": <number 0-100 — tonal contrast strength>,
  "darkness_percent": <number 0-100 — % of image that is truly dark>,
  "warmth_percent": <number 0-100 — % of palette with warm dominant hue>,
  "edge_density": <number 0-100 — compositional complexity / detail density>,
  "texture_intensity": <number 0-100 — painterly texture vs flat smoothness>,
  "mood_intensity": <number 0.0-1.0 — emotional/atmospheric weight>,
  "faces_count": <integer 0-5>,
  "art_styles_ranked": [
    { "style": "<WikiArt-like label e.g. Impressionism, Concept Art, Watercolor, Baroque, Anime, Photorealism, Gothic, Noir, Folk Art>", "score": <0-100> },
    { "style": "...", "score": <0-100> },
    { "style": "...", "score": <0-100> }
  ],
  "dominant_colors": ["#1a2b3c", "#f5e6d0", "#8b4513", "#2d2d2d", "#c9a87c"],
  "temperature": "warm|cool|balanced",
  "lighting": "<e.g. dramatic chiaroscuro, soft diffused, golden hour, cold moonlight, flat even>",
  "composition_density": "high|medium|low",
  "texture_type": "<painterly|detailed|smooth|graphic>",
  "atmosphere_keywords": ["<word1>", "<word2>", "<word3>"],
  "caption": "<one sentence describing the image>"
}

Guidelines:
- brightness: 0=pure black, 255=pure white; typical images 80-200
- contrast_level: 0=flat, 100=pure black+white; typical 30-75
- edge_density: 0=minimal detail, 100=very complex (like a city skyline)
- texture_intensity: 0=digital flat, 100=heavy impasto or engraving
- mood_intensity: 0=neutral/cheerful, 1.0=extremely intense/dark/dramatic`;

  try {
    const raw = await callClaude({
      system:      'You are a visual analysis expert. Respond with ONLY valid JSON.',
      prompt,
      imageBase64: base64DataUri,
      max_tokens:  1800,
    });
    const parsed = parseJSON<DeepImageAnalysis>(raw);
    if (parsed == null || typeof parsed.brightness !== 'number') return null;
    return parsed;
  } catch (err) {
    console.warn(`[analyze-style-images] Deep analysis failed for image ${index}:`, (err as Error).message);
    return null;
  }
}

// ── Step 2: Literary matching — mirrors Python _deep_match_score() ────────────

/**
 * Scores a single analyzed image against the literary metrics.
 * Weights are identical to the Python implementation:
 *   emotion/atmosphere  0.32
 *   art style           0.22
 *   color/palette       0.18
 *   composition         0.15
 *   texture             0.13
 */
function matchScore(
  lit: LiteraryMatchData,
  img: DeepImageAnalysis,
): { total: number; breakdown: ScoredImageAnalysis['score_breakdown'] } {

  // ── Emotion / Atmosphere (0.32) ────────────────────────────────────────────
  const emotionalImpact = lit.emotionalImpact ?? lit.lyrical_emotion ?? 0.75;
  const emotionMatch    = emotionalImpact * img.mood_intensity;
  const emotionScore    = emotionMatch * 0.32;

  // ── Art style (0.22) ──────────────────────────────────────────────────────
  const styleKeywords = lit.style_keywords ?? [];
  let styleScore = 0.45; // default when no keywords provided
  if (styleKeywords.length > 0) {
    const bestMatch = img.art_styles_ranked.reduce((best, s) => {
      const matched = styleKeywords.some(k =>
        s.style.toLowerCase().includes(k.toLowerCase())
      );
      return matched ? Math.max(best, s.score / 100) : best;
    }, 0);
    styleScore = bestMatch > 0 ? bestMatch : 0.35;
  }
  const styleContrib = styleScore * 0.22;

  // ── Color / Palette (0.18) ────────────────────────────────────────────────
  const darkGenres = ['horror', 'gothic', 'terror', 'noir', 'dark fantasy', 'thriller'];
  const isDarkGenre = darkGenres.some(g => (lit.genre ?? '').toLowerCase().includes(g));
  const colorScore  = isDarkGenre && img.darkness_percent > 55 ? 1.0 : 0.70;
  const colorContrib = colorScore * 0.18;

  // ── Composition × visual potential (0.15) ────────────────────────────────
  const visualPotential  = lit.visualPotential ?? lit.sensory_imagery ?? 0.80;
  const compContrib = (img.edge_density / 100) * visualPotential * 0.15;

  // ── Texture (0.13) ────────────────────────────────────────────────────────
  const texContrib = (img.texture_intensity / 100) * 0.13;

  const total = Math.min(emotionScore + styleContrib + colorContrib + compContrib + texContrib, 1.0);

  return {
    total,
    breakdown: {
      emotion_match:     Math.round(emotionMatch * 1000) / 1000,
      style_match:       Math.round(styleScore * 1000) / 1000,
      color_match:       Math.round(colorScore * 1000) / 1000,
      composition_match: Math.round((img.edge_density / 100) * visualPotential * 1000) / 1000,
      texture_match:     Math.round((img.texture_intensity / 100) * 1000) / 1000,
    },
  };
}

// ── Step 3: Extract best elements — mirrors Python _extract_best_elements() ───

function extractBestElements(img: DeepImageAnalysis): ScoredImageAnalysis['best_elements'] {
  return {
    style:       img.art_styles_ranked[0]?.style ?? 'illustration',
    palette:     img.dominant_colors.slice(0, 5),
    lighting:    img.lighting,
    texture:     img.texture_type,
    atmosphere:  img.atmosphere_keywords[0] ?? 'atmospheric',
    composition: img.composition_density,
  };
}

// ── Step 4: Optimal prompt — mirrors Python generate_optimal_prompt() ─────────

async function synthesizeDeep(
  scored:  ScoredImageAnalysis[],
  lit:     LiteraryMatchData,
  topN     = 4,
): Promise<DeepStyleSynthesis> {
  const top = scored.slice(0, topN);

  // Aggregate best elements from top images
  const styles    = top.map(r => r.best_elements.style);
  const palettes  = top.flatMap(r => r.best_elements.palette.slice(0, 3));
  const lightings = top.map(r => r.best_elements.lighting);
  const textures  = top.map(r => r.best_elements.texture);
  const atmos     = top.map(r => r.best_elements.atmosphere);

  const uniqueStyles   = [...new Set(styles)].slice(0, 3);
  const uniquePalettes = [...new Set(palettes)].slice(0, 6);
  const primaryLight   = top[0]?.best_elements.lighting ?? 'natural lighting';
  const primaryTexture = top[0]?.best_elements.texture ?? 'detailed';
  const moodWords      = lit.mood ? lit.mood : [...new Set(atmos)].join(', ');

  const analysisText = top
    .map((r, i) => `Image ${i + 1} (score ${r.match_score.toFixed(3)}):\n${JSON.stringify({
      styles:      r.analysis.art_styles_ranked.slice(0, 2),
      colors:      r.analysis.dominant_colors.slice(0, 4),
      lighting:    r.analysis.lighting,
      texture:     r.analysis.texture_type,
      atmosphere:  r.analysis.atmosphere_keywords,
      mood:        r.analysis.mood_intensity,
    }, null, 2)}`)
    .join('\n\n');

  const synthPrompt = `You are an expert art director building an optimal illustration prompt.
You have ${top.length} reference images ranked by compatibility with this literary work:

LITERARY CONTEXT:
- Genre: ${lit.genre ?? 'literary fiction'}
- Emotional impact: ${((lit.emotionalImpact ?? lit.lyrical_emotion ?? 0.75) * 100).toFixed(0)}%
- Visual potential: ${((lit.visualPotential ?? lit.sensory_imagery ?? 0.8) * 100).toFixed(0)}%
- Dramatic tension: ${((lit.dramaticTension ?? 0.7) * 100).toFixed(0)}%
- Mood: ${moodWords}
${lit.style_keywords?.length ? `- Style keywords: ${lit.style_keywords.join(', ')}` : ''}

TOP REFERENCE ANALYSES:
${analysisText}

Build the optimal illustration style by combining the best elements across these references.
Weight elements by: (1) how well they match the literary mood, (2) how consistently they appear.

Return ONLY valid JSON — no prose, no markdown:
{
  "unified_style_prompt": "<120 words max. Comma-separated descriptors optimized for Stable Diffusion / Flux. Start with style, then technique, lighting, color palette hints, atmosphere. This will be prepended to every illustration prompt.>",
  "color_palette": ["#hex1", "#hex2", "#hex3", "#hex4", "#hex5"],
  "primary_style": "<dominant artistic style>",
  "technique": "<primary technique/medium>",
  "lighting": "<lighting approach>",
  "atmosphere": "<dominant atmosphere>",
  "negative_elements": "<comma-separated things to avoid>",
  "literary_alignment": "<1 sentence explaining why these visual choices suit the literary work>"
}`;

  try {
    const raw    = await callClaude({ prompt: synthPrompt, max_tokens: 2000 });
    const parsed = parseJSON<DeepStyleSynthesis & { literary_alignment?: string }>(raw);
    if (parsed?.unified_style_prompt) {
      const confidence      = top.reduce((s, r) => s + r.match_score, 0) / Math.max(top.length, 1);
      const partialSynthesis: DeepStyleSynthesis = {
        ...parsed,
        images_analyzed:   scored.length,
        match_confidence:  Math.round(confidence * 1000) / 1000,
        scored_images:     scored,
        recommended_model: null,
      };
      // Model routing uses the full synthesis (including scored_images) as context
      partialSynthesis.recommended_model = selectBestModel(lit, partialSynthesis);
      console.log(
        `[analyze-style-images] Recommended model: ${partialSynthesis.recommended_model.model.name} ` +
        `(score ${partialSynthesis.recommended_model.score.toFixed(3)})`
      );
      return partialSynthesis;
    }
  } catch (err) {
    console.warn('[analyze-style-images] Deep synthesis failed:', (err as Error).message);
  }

  // Fallback: assemble without Claude
  const confidence = top.reduce((s, r) => s + r.match_score, 0) / Math.max(top.length, 1);
  const fallbackPrompt = [
    uniqueStyles.join(', '),
    primaryTexture,
    primaryLight,
    moodWords,
    uniquePalettes.length ? `color palette: ${uniquePalettes.slice(0, 4).join(', ')}` : '',
    'masterpiece, best quality, highly detailed, cinematic composition',
  ].filter(Boolean).join(', ');

  const fallbackSynthesis: DeepStyleSynthesis = {
    unified_style_prompt: fallbackPrompt,
    color_palette:        uniquePalettes,
    primary_style:        uniqueStyles[0] ?? 'illustration',
    technique:            primaryTexture,
    lighting:             primaryLight,
    atmosphere:           moodWords,
    negative_elements:    'blurry, low quality, watermark, text overlay, deformed',
    images_analyzed:      scored.length,
    match_confidence:     Math.round(confidence * 1000) / 1000,
    scored_images:        scored,
    recommended_model:    null,
  };
  fallbackSynthesis.recommended_model = selectBestModel(lit, fallbackSynthesis);
  return fallbackSynthesis;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Full pipeline: analyze images, score against literary metrics, synthesize.
 *
 * @param imageBuffers  Raw image buffers (JPEG / PNG / WebP), max 6
 * @param literaryData  Metrics from the literary work (NCA scores / poem axes)
 * @returns DeepStyleSynthesis with scored_images[] and optimal unified_style_prompt
 */
export async function analyzeAndMatchStyleImages(
  imageBuffers: Buffer[],
  literaryData: LiteraryMatchData = {},
): Promise<DeepStyleSynthesis | null> {
  if (!imageBuffers?.length) return null;
  const capped = imageBuffers.slice(0, 6);

  console.log(`[analyze-style-images] Deep analysis of ${capped.length} image(s)…`);

  // Step 1: Analyze all images in parallel
  const analysisResults = await Promise.all(
    capped.map(async (buf, i) => {
      const base64  = buf.toString('base64');
      const magic   = buf[0];
      const mime    = magic === 0x89 ? 'image/png' : magic === 0xff ? 'image/jpeg' : 'image/webp';
      const dataUri = `data:${mime};base64,${base64}`;
      return analyzeOneImageDeep(dataUri, i);
    }),
  );

  const valid = analysisResults
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => a !== null) as { a: DeepImageAnalysis; i: number }[];

  if (valid.length === 0) {
    console.warn('[analyze-style-images] All deep analyses failed.');
    return null;
  }

  // Step 2: Score each image against literary data
  const scored: ScoredImageAnalysis[] = valid.map(({ a, i }) => {
    const { total, breakdown } = matchScore(literaryData, a);
    return {
      index:         i,
      analysis:      a,
      match_score:   Math.round(total * 10000) / 10000,
      score_breakdown: breakdown,
      best_elements: extractBestElements(a),
    };
  });

  // Sort by match score descending (mirrors Python scored.sort)
  scored.sort((a, b) => b.match_score - a.match_score);

  console.log(
    `[analyze-style-images] Scores: ${scored.map(s => `img${s.index}=${s.match_score.toFixed(3)}`).join(', ')}`,
  );

  // Step 3: Synthesize with literary context
  return synthesizeDeep(scored, literaryData, Math.min(4, scored.length));
}

/**
 * Backwards-compatible wrapper — analyzes images without literary context.
 * Kept so existing callers (illustrate-article, generate/illustrated) don't break.
 */
export async function analyzeStyleImages(
  imageBuffers: Buffer[],
): Promise<StyleSynthesis | null> {
  return analyzeAndMatchStyleImages(imageBuffers, {});
}
