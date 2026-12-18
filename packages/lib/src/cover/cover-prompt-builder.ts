/**
 * cover-prompt-builder.ts — Prompts para Portadas Diseñadas 100% por IA
 *
 * El diseño completo — título, autor, tipografía, composición —
 * se genera directamente por Seedream-4.5. Sin overlay de SVG.
 *
 * El título y el nombre del autor forman parte del prompt de imagen,
 * igual que en las portadas de libros reales generadas por modelos modernos.
 */

import type { NovelCoverAnalysis, BookDimensions } from './cover-types';

// ── Estilos tipográficos por género ──────────────────────────────────────────

const TITLE_STYLE: Record<string, string> = {
  fantasy:          'ornate fantasy lettering with gold metallic shimmer, medieval-inspired serifs, subtle magical glow around letters',
  dark_fantasy:     'gothic horror lettering, blood-red with dark dripping effect, carved stone texture',
  horror:           'distressed scratched lettering, uneven baseline, rust and decay texture, unsettling typography',
  horror_cosmic:    'eldritch alien lettering, non-euclidean curves, pulsing dark energy, cosmic void texture',
  thriller:         'bold stark sans-serif, high contrast white on dark, razor-sharp edges, cinematic title card',
  mystery:          'art deco geometric lettering, gold on deep navy, elegant and precise, Agatha Christie style',
  romance:          'flowing elegant script, soft gold or rose letterforms, brushstroke texture, heartfelt calligraphy',
  science_fiction:  'futuristic chrome lettering, clean geometric sans-serif, holographic edge highlight, tech feel',
  cyberpunk:        'neon-lit glitch typography, pink and cyan chromatic aberration, electric distortion effects',
  historical:       'classical serif letterforms, aged gold foil texture, period-appropriate engraved feel',
  literary:         'refined classic serif title, minimal and elegant, embossed on clean background',
  adventure:        'bold adventurous slab serif, weathered texture, expedition-map feel',
  post_apocalyptic: 'stencil military lettering, worn and damaged, rust and ash texture',
  comedy:           'playful rounded display font, bright cheerful colors, bouncy baseline',
  default:          'professional serif title lettering, clean and bold, publishing quality',
};

const AUTHOR_STYLE: Record<string, string> = {
  fantasy:          'small caps gold author name in classical serif',
  dark_fantasy:     'author name in muted silver serif lettering',
  horror:           'author name in faded red or grey serif',
  thriller:         'clean white author name, tracking-wide sans-serif',
  mystery:          'author name in art deco lettering, understated',
  romance:          'author name in elegant italic script below title',
  science_fiction:  'author name in thin modern sans-serif, luminous',
  literary:         'author name in tasteful small caps, classic serif',
  default:          'author name in clean serif lettering, professional',
};

// ── Estilos artísticos por género ────────────────────────────────────────────

const ART_STYLE: Record<string, string> = {
  fantasy:          'epic fantasy oil painting, John Howe / Alan Lee style, dramatic natural lighting, rich jewel tones, detailed environment',
  dark_fantasy:     'dark fantasy artwork, Frank Frazetta influence, dramatic low-key lighting, painterly texture',
  horror:           'horror illustration, Drew Struzan atmospheric style, muted palette with saturated accent, dread atmosphere',
  horror_cosmic:    'cosmic horror concept art, H.R. Giger influence, impossible scale, eldritch atmosphere',
  thriller:         'photorealistic thriller cover art, cinematic studio lighting, high contrast chiaroscuro, movie poster quality',
  mystery:          'noir mystery illustration, Edward Hopper atmosphere, long shadows, 1940s elegance',
  romance:          'romance novel cover painting, warm intimate lighting, painterly brushwork, emotionally charged composition',
  science_fiction:  'hard sci-fi concept art, Greg Rutkowski style, dramatic space lighting, immense scale, detailed technology',
  cyberpunk:        'cyberpunk digital painting, neon-drenched night scene, rain reflections, hyper-detailed dystopia',
  historical:       'historical fiction painting, period-accurate, classical academic painting style, warm candlelit atmosphere',
  literary:         'literary fiction cover, painterly and symbolic, thoughtful minimalism, metaphorical imagery',
  adventure:        'adventure novel painting, dynamic composition, N.C. Wyeth / Leyendecker influence, heroic scale',
  post_apocalyptic: 'post-apocalyptic illustration, desolate beauty, golden-hour light through ruins, survival atmosphere',
  comedy:           'whimsical editorial illustration, bright palette, expressive characters, playful composition',
  default:          'professional book cover illustration, dramatic lighting, painterly, publishing quality',
};

// ── Front cover prompt ────────────────────────────────────────────────────────

export function buildFrontCoverPrompt(
  analysis:   NovelCoverAnalysis,
  dims:       BookDimensions,
  includeRef: boolean,
): string {
  const { illustrationConcept: ic, colorPalette: cp, typography: ty } = analysis;
  const genre = analysis.genre;

  const titleStyle  = TITLE_STYLE[genre]  ?? TITLE_STYLE.default;
  const authorStyle = AUTHOR_STYLE[genre] ?? AUTHOR_STYLE.default;
  const artStyle    = ART_STYLE[genre]    ?? ART_STYLE.default;

  const hasTitle  = analysis.title  && analysis.title  !== 'Untitled';
  const hasAuthor = analysis.author && analysis.author !== 'Unknown Author';

  // ── Tipografía integrada en el diseño ────────────────────────────────────
  const typographyBlock = [
    hasTitle
      ? `BOOK TITLE at the top third of the cover: "${analysis.title}" — ${titleStyle}. The title is a core design element, not an afterthought. It integrates with the illustration.`
      : '',
    ty.tagline
      ? `TAGLINE below the title: "${ty.tagline}" — in smaller italic text, ${cp.text} color.`
      : '',
    hasAuthor
      ? `AUTHOR NAME at the bottom of the cover: "${analysis.author.toUpperCase()}" — ${authorStyle}.`
      : '',
  ].filter(Boolean).join(' ');

  // ── Escena y composición ─────────────────────────────────────────────────
  const sceneBlock = [
    analysis.protagonistDesc
      ? `Main subject: ${analysis.protagonistDesc}.`
      : '',
    analysis.keyVisualMoment
      ? `Scene: ${analysis.keyVisualMoment}.`
      : '',
    ic.composition
      ? `Composition: ${ic.composition}.`
      : '',
    analysis.thematicSymbols?.length
      ? `Symbolic elements: ${analysis.thematicSymbols.slice(0, 3).join(', ')}.`
      : '',
  ].filter(Boolean).join(' ');

  // ── Atmósfera ────────────────────────────────────────────────────────────
  const atmosphereBlock = [
    analysis.settingDesc ? `Setting: ${analysis.settingDesc}.` : '',
    `Mood: ${analysis.toneScore > 0.7 ? 'dark, heavy, intense, foreboding' : analysis.toneScore > 0.4 ? 'tense, mysterious, atmospheric' : 'hopeful, vibrant, alive'}.`,
    `Color palette: dominant ${cp.primary}, secondary ${cp.secondary}, accent ${cp.accent}.`,
  ].filter(Boolean).join(' ');

  // ── Calidad ──────────────────────────────────────────────────────────────
  const qualityBlock = [
    artStyle,
    'Professional published novel cover. Portrait ${dims.widthIn}"×${dims.heightIn}".',
    'Award-winning cover art quality. Commercially published. Full bleed. No borders. No watermarks.',
    'The typography is beautifully integrated into the illustration — the text feels like it belongs to the scene.',
  ].join(' ');

  return [typographyBlock, sceneBlock, atmosphereBlock, qualityBlock]
    .filter(Boolean)
    .join(' — ');
}

// ── Back cover prompt ─────────────────────────────────────────────────────────

export function buildBackCoverPrompt(
  analysis:  NovelCoverAnalysis,
  synopsis?: string,
): string {
  const genre    = analysis.genre;
  const artStyle = ART_STYLE[genre] ?? ART_STYLE.default;
  const cp       = analysis.colorPalette;
  const hasAuthor = analysis.author && analysis.author !== 'Unknown Author';

  // Synopsis truncado para el prompt (máximo 80 palabras para el badge visual)
  const teaserText = synopsis
    ? synopsis.split(' ').slice(0, 30).join(' ') + '...'
    : '';

  return [
    `Book back cover design. ${genre} novel.`,
    `GENRE BADGE top-left: "${analysis.genre.toUpperCase()}" label, small pill shape, ${cp.accent} color.`,
    hasAuthor ? `AUTHOR NAME bottom: "${analysis.author}" in clean serif lettering.` : '',
    teaserText ? `Text area in the center with muted semi-transparent background box for synopsis text.` : '',
    `Background: ${ic_backConcept(analysis)} — atmospheric, supports text readability.`,
    `${artStyle}, muted and quieter than front cover.`,
    `Color palette: ${cp.background} dominant, ${cp.secondary} secondary accents.`,
    `Professional published back cover. No prominent characters. No watermarks. Full bleed.`,
  ].filter(Boolean).join(' ');
}

function ic_backConcept(analysis: NovelCoverAnalysis): string {
  return analysis.illustrationConcept?.backConcept
    || `subtle continuation of the front cover atmosphere`;
}

// ── Negative prompt ───────────────────────────────────────────────────────────

export function buildCoverNegativePrompt(): string {
  return [
    'watermark', 'logo', 'signature', 'website url',
    'speech bubble', 'comic panel border', 'frame',
    'blurry', 'low quality', 'pixelated', 'amateur', 'ugly',
    'deformed anatomy', 'bad proportions', 'multiple heads',
    'crowd of people unless specified', 'overly cluttered composition',
    'stock photo look', 'generic clipart',
  ].join(', ');
}
