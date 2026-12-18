/**
 * cover-analyzer.ts — Analizador de Novela para Portadas
 *
 * Extrae todos los datos necesarios para diseñar una portada profesional:
 *  - Momento visual más potente (sin revelar el final)
 *  - Descripción del protagonista para la ilustración
 *  - Escenario / ambiente para el fondo
 *  - Paleta de color según género + tono
 *  - Tipografía recomendada
 *  - Sinopsis automática (150-200 palabras)
 *
 * Usa Claude para el análisis semántico profundo.
 * Una sola llamada produce el objeto NovelCoverAnalysis completo.
 */

import { callClaude }            from '@/lib/services/ai-client';
import { parseJSON }             from '@/lib/utils/parse-json';

import type {
  NovelCoverAnalysis,
  CoverTypography,
  CoverColorPalette,
  CoverIllustrationConcept,
  TypographyPersonality,
  BookFormat,
}                                 from './cover-types';
import { BOOK_FORMAT_DIMS }       from './cover-types';

// ── Helpers ───────────────────────────────────────────────────────────────────

function estimatePagesFromText(text: string): number {
  const words = text.trim().split(/\s+/).length;
  return Math.max(100, Math.round(words / 275));  // ~275 words per page
}

function detectLanguage(text: string): string {
  const sample = text.slice(0, 500).toLowerCase();
  const esWords = /\b(el|la|los|las|un|una|que|de|en|y|con|por|para|como|pero|más|este|esta)\b/g;
  const enWords = /\b(the|a|an|of|in|and|to|was|with|for|that|this|it|he|she)\b/g;
  const esCount = (sample.match(esWords) ?? []).length;
  const enCount = (sample.match(enWords) ?? []).length;
  return esCount > enCount ? 'es' : 'en';
}

// ── Genre → typography personality mapping ────────────────────────────────────

const GENRE_TYPOGRAPHY: Record<string, TypographyPersonality> = {
  fantasy:          'fantasy_ornate',
  dark_fantasy:     'fantasy_ornate',
  horror:           'distressed',
  horror_cosmic:    'distressed',
  thriller:         'bold_display',
  mystery:          'art_deco',
  romance:          'elegant_script',
  science_fiction:  'modern_sans',
  cyberpunk:        'modern_sans',
  historical:       'classic_serif',
  literary:         'classic_serif',
  adventure:        'bold_display',
  post_apocalyptic: 'distressed',
  comedy:           'handwritten',
  default:          'classic_serif',
};

// ── Genre → color palette ─────────────────────────────────────────────────────

const GENRE_PALETTES: Record<string, CoverColorPalette> = {
  fantasy:          { primary: '#1a0a2e', secondary: '#7b2d8b', accent: '#f0c040', background: '#120720', text: '#f5f0e8' },
  dark_fantasy:     { primary: '#0d0d0d', secondary: '#4a0000', accent: '#8b0000', background: '#080808', text: '#c8b89a' },
  horror:           { primary: '#0a0a0a', secondary: '#1a0000', accent: '#cc0000', background: '#050505', text: '#c0a090' },
  horror_cosmic:    { primary: '#030318', secondary: '#110030', accent: '#5000aa', background: '#010110', text: '#8888cc' },
  thriller:         { primary: '#111111', secondary: '#222222', accent: '#ffffff', background: '#0a0a0a', text: '#dddddd' },
  mystery:          { primary: '#1c1c2e', secondary: '#2e2e4a', accent: '#c8a96e', background: '#141420', text: '#e8dcc8' },
  romance:          { primary: '#2d0018', secondary: '#8b1a4a', accent: '#f7a8c0', background: '#1a000e', text: '#ffe8f0' },
  science_fiction:  { primary: '#001020', secondary: '#003050', accent: '#00aaff', background: '#000810', text: '#a0e0ff' },
  cyberpunk:        { primary: '#0a0015', secondary: '#150030', accent: '#ff00cc', background: '#050010', text: '#00ffcc' },
  historical:       { primary: '#1a1408', secondary: '#3a2a10', accent: '#c8a040', background: '#120e05', text: '#e8d8b0' },
  adventure:        { primary: '#0a2010', secondary: '#1a4020', accent: '#ff8800', background: '#051008', text: '#e8f0d8' },
  post_apocalyptic: { primary: '#1a1008', secondary: '#2a1800', accent: '#cc6600', background: '#0d0804', text: '#c8b090' },
  comedy:           { primary: '#fff7e0', secondary: '#ffd040', accent: '#ff6020', background: '#fff0c0', text: '#202020' },
  literary:         { primary: '#f5f0e8', secondary: '#e0d5c0', accent: '#4a3520', background: '#ece5d5', text: '#2a1a0a' },
};

// ── System prompt ─────────────────────────────────────────────────────────────

const ANALYSIS_SYSTEM =
  `You are a professional book cover designer and literary analyst with 20 years of experience.
You analyze novels to extract everything needed to design a compelling, commercially successful cover.
Your covers are visually stunning, genre-appropriate, and capture the essence of the story.
You understand composition, typography, color theory, and publishing conventions.
Always respond with valid JSON only — no explanation, no markdown.`;

function buildAnalysisPrompt(
  textSample: string,
  genre:      string,
  language:   string,
  authorName: string,
): string {
  return `Analyze this novel excerpt and design a complete cover specification.

Novel excerpt (first 2000 chars):
"""
${textSample}
"""

Genre: ${genre}
Language: ${language}
Author: ${authorName || 'Unknown — extract from text if possible'}

Return ONLY valid JSON matching this exact structure:
{
  "title": "extracted or inferred title",
  "author": "extracted or confirmed author name",
  "keyVisualMoment": "ONE specific, visual, cover-worthy scene — something that represents the story without spoiling the ending. Be specific: character names, setting, emotional state, objects. Max 80 words.",
  "protagonistDesc": "physical description of the protagonist for cover illustration. Age, gender, appearance, clothing, distinctive features. Max 50 words.",
  "settingDesc": "visual description of the main setting/world for the background. Architecture, atmosphere, time period, weather. Max 50 words.",
  "toneScore": 0.0,
  "intensityScore": 0.0,
  "thematicSymbols": ["symbol1", "symbol2", "symbol3"],
  "autoSynopsis": "150-word synopsis in the language of the novel. Engaging, commercial, hooks the reader. Present tense, third person. Do NOT reveal the ending.",
  "tagline": "punchy 10-word tagline for the front cover. Dramatic and genre-appropriate.",
  "frontComposition": "specific composition directive for the cover illustration. Where is the protagonist, what are they doing, where does the eye go, what mood. Rule of thirds guidance. Max 80 words.",
  "clearZonesDirective": "which zones of the cover to leave clear for title text. E.g. 'leave top 30% clear for title, bottom 15% for author name'",
  "backConceptDesc": "description of the back cover background — subtle, less dominant than front. Texture, color, muted scene. Max 40 words."
}`;
}

// ── Typography builder ────────────────────────────────────────────────────────

function buildTypography(
  genre:      string,
  toneScore:  number,
  tagline:    string,
  language:   string,
): CoverTypography {
  const titlePersonality = GENRE_TYPOGRAPHY[genre] ?? GENRE_TYPOGRAPHY.default;
  const palette          = GENRE_PALETTES[genre] ?? GENRE_PALETTES.literary;
  const isDark           = toneScore > 0.5;

  // Author placement: established authors → above title; debut → below
  // We default to below for safety
  return {
    titlePersonality,
    titleSizePt:      72,
    titleColor:       palette.accent,
    titleOutlineColor: isDark ? palette.primary : 'none',
    titlePlacement:   'top',
    titleAlignment:   'center',

    authorPersonality: 'classic_serif',
    authorSizePt:      32,
    authorColor:       palette.text,
    authorPlacement:   'bottom',

    tagline:           tagline || '',
    taglinePersonality: titlePersonality,
    taglineSizePt:     18,

    synopsisPersonality: 'classic_serif',
    synopsisSizePt:    10,
    synopsisColor:     palette.text,

    spineLayout:       'vertical_title_author',
  };
}

// ── Illustration concept builder ──────────────────────────────────────────────

function buildIllustrationConcept(
  parsed:          Record<string, unknown>,
  genre:           string,
  referenceImages: string[],
): CoverIllustrationConcept {
  const styleMap: Record<string, string> = {
    fantasy:          'epic fantasy digital painting, dramatic lighting, detailed environment, John Howe style',
    dark_fantasy:     'dark fantasy oil painting, moody shadows, intricate detail, Frank Frazetta style',
    horror:           'horror illustration, dark atmospheric, unsettling, Drew Struzan horror poster style',
    horror_cosmic:    'cosmic horror illustration, non-euclidean, terrifying scale, Lovecraftian atmosphere',
    thriller:         'photorealistic thriller book cover, cinematic, dramatic shadows, high contrast',
    mystery:          'noir mystery illustration, atmospheric, art deco elegance, moody lighting',
    romance:          'romance novel cover illustration, painterly, warm colors, emotionally intimate',
    science_fiction:  'science fiction concept art, futuristic, detailed world-building, Greg Rutkowski style',
    cyberpunk:        'cyberpunk digital art, neon-lit, rain-soaked dystopia, hyper-detailed',
    historical:       'historical fiction illustration, period-accurate, painterly, classical composition',
    adventure:        'adventure novel cover, dynamic composition, cinematic, Leyendecker style',
    post_apocalyptic: 'post-apocalyptic illustration, desolate beauty, survival atmosphere',
    literary:         'literary fiction cover, minimalist elegant illustration, abstract symbolism',
    comedy:           'comedic illustration, bright colors, exaggerated expressions, playful',
  };

  return {
    frontConcept:    String(parsed.keyVisualMoment ?? ''),
    composition:     String(parsed.frontComposition ?? 'centered subject, rule of thirds, dramatic angle'),
    clearZones:      String(parsed.clearZonesDirective ?? 'leave top 30% clear for title overlay'),
    backConcept:     String(parsed.backConceptDesc ?? 'subtle texture, muted background, continuation of front palette'),
    styleDirective:  styleMap[genre] ?? styleMap.literary,
    referenceImages,
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Analyzes a novel and produces a complete cover design specification.
 *
 * @param manuscriptText   Full novel text (or significant excerpt)
 * @param confirmedGenre   Genre confirmed by user
 * @param bookFormat       Target book format
 * @param referenceImages  Optional user-supplied reference images
 * @param authorName       Optional author name override
 * @param languageOverride Optional language override
 */
export async function analyzeNovelForCover(
  manuscriptText:   string,
  confirmedGenre:   string,
  bookFormat:       BookFormat,
  referenceImages:  string[] = [],
  authorName?:      string,
  languageOverride?: string,
): Promise<NovelCoverAnalysis> {
  const language       = languageOverride ?? detectLanguage(manuscriptText);
  const estimatedPages = estimatePagesFromText(manuscriptText);
  const textSample     = manuscriptText.slice(0, 2000);

  // Claude analysis
  const raw = await callClaude({
    system:     ANALYSIS_SYSTEM,
    prompt:     buildAnalysisPrompt(textSample, confirmedGenre, language, authorName ?? ''),
    max_tokens: 2000,
  });

  const parsed: Record<string, unknown> = parseJSON<Record<string, unknown>>(raw) ?? {};
  if (Object.keys(parsed).length === 0) {
    console.warn('[cover-analyzer] JSON parse failed — using fallbacks');
  }

  // Resolve final values with fallbacks
  const title     = String(parsed.title   ?? 'Untitled');
  const author    = String(parsed.author  ?? authorName ?? 'Unknown Author');
  const tone      = Number(parsed.toneScore      ?? 0.5);
  const intensity = Number(parsed.intensityScore ?? 0.5);
  const tagline   = String(parsed.tagline ?? '');

  const palette     = GENRE_PALETTES[confirmedGenre] ?? GENRE_PALETTES.literary;
  const typography  = buildTypography(confirmedGenre, tone, tagline, language);
  const illustration = buildIllustrationConcept(parsed, confirmedGenre, referenceImages);

  return {
    title,
    author,
    genre:               confirmedGenre,
    language,
    estimatedPages,
    keyVisualMoment:     String(parsed.keyVisualMoment    ?? ''),
    protagonistDesc:     String(parsed.protagonistDesc    ?? ''),
    settingDesc:         String(parsed.settingDesc        ?? ''),
    toneScore:           tone,
    intensityScore:      intensity,
    thematicSymbols:     (parsed.thematicSymbols as string[] | undefined) ?? [],
    autoSynopsis:        String(parsed.autoSynopsis       ?? ''),
    typography,
    colorPalette:        palette,
    illustrationConcept: illustration,
  };
}
