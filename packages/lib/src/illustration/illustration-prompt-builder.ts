/**
 * illustration-prompt-builder.ts — Full-Page Book Illustration Prompt Builder
 *
 * Builds cinematic, gallery-quality illustration prompts for book interiors.
 *
 *  ✗ No panel layout, gutters, speech bubbles, or page-structure language.
 *  ✓ Full-page fine-art composition with specific artist references.
 *  ✓ Phase-matched lighting recipes (setup → golden hour, climax → chiaroscuro).
 *  ✓ Depth layering: foreground / midground / background environmental storytelling.
 *  ✓ Character descriptions from the registry.
 *  ✓ Style bible prefix + phase mood.
 *  ✓ Genre-tuned artistic tradition references.
 *
 * Prompt structure (7 parts, concatenated with ' — '):
 *   [1] Art direction   — style tradition, artist references, medium
 *   [2] Scene context   — what's happening, where, who
 *   [3] Characters      — visual cards from registry
 *   [4] Composition     — depth layers, framing, camera angle
 *   [5] Lighting        — phase-matched lighting recipe
 *   [6] Atmosphere      — mood, color temperature, environmental emotion
 *   [7] Technical       — quality tags, genre extras
 */

import type { ParsedSegment, SegmentScores }  from '@/lib/nca/nca-types';
import type { StyleBible }                     from '@/lib/nca/style-bible';
import type { StoryMemory }                    from '@/lib/nca/memory/story-memory';
import type { CharacterRegistry }              from '@/lib/consistency/character-registry';
import type { NarrativePhaseLabel }            from '@/lib/nca/page-decision-engine';
import type { IllustrationPoint }              from './illustration-types';
import { getPhaseModifier }                    from '@/lib/nca/style-bible';

// ── Art style → fine-art language + medium description ───────────────────────

const ILLUSTRATION_STYLE_MAP: Record<string, string> = {
  watercolor:   'watercolor book illustration, luminous wet-on-wet washes, visible paper texture, granulation and blooms, soft edges, translucent layered color, artist-quality pigments',
  ink_line:     'detailed ink illustration, masterful cross-hatching and stippling, bold linework with expressive weight variation, editorial pen-and-ink tradition, strong tonal range',
  pop_art:      'bold graphic illustration, clean flat color fields, confident outlines, graphic novel aesthetic, high-contrast poster composition, screen-print quality',
  manga:        'premium manga illustration, clean precise linework, dynamic panel energy in a single image, expressive faces, tonal cel-shading, artbook page quality',
  cyberpunk:    'cinematic digital painting, atmospheric neon glow, rain-reflective surfaces, volumetric light shafts, chromatic aberration, depth haze, photobashed-quality realism',
  realism:      'oil painting illustration, rich naturalistic color, classical academic tradition, Flemish-quality detail, chiaroscuro mastery, museum-gallery rendering, painted light',
  noir:         'monochromatic ink wash illustration, extreme high-contrast pools of shadow, film noir cinematics, expressionist distortion, silver-gelatin print aesthetic',
  retro_comic:  'golden age paperback illustration, warm aged palette, scratched texture, pulp fiction romance, nostalgic editorial illustration, N.C. Wyeth tradition',
};

// ── Artist references by genre (real painters and illustrators) ───────────────

const ARTIST_REFS_BY_GENRE: Record<string, string> = {
  fantasy:           'painted in the tradition of John Howe and Alan Lee, epic fantasy oil painting, Tolkien-era illustration mastery, cinematic grandeur of a Peter Jackson concept art board',
  dark_fantasy:      'painted in the style of Michael Whelan and Frank Frazetta, dark heroic fantasy, dramatic muscular compositions, primal power and shadow',
  horror:            'atmospheric horror illustration painted like Zdzisław Beksiński meets Drew Struzan, nightmare surrealism with painterly photorealism, deep dread through color and form',
  horror_cosmic:     'cosmic horror art in the tradition of H.R. Giger and Zdzisław Beksiński, impossible alien architecture, biological horror at impossible scale, existential dread',
  thriller:          'cinematic movie-poster realism, painted like Robert McGinnis and James Bama, cold precise light, tension through staging and shadow',
  mystery:           'noir atmosphere painted like Edward Hopper, American realism, long shadows at golden hour, isolation and dread woven into ordinary scenes',
  romance:           'painterly intimacy like Norman Rockwell warmth merged with Pre-Raphaelite emotional depth, warm glowing light, two figures in charged space',
  science_fiction:   'hard sci-fi concept art tradition of Chris Foss and John Berkey, cosmic scale and industrial precision, painted with the grandeur of a space opera',
  cyberpunk:         'neon-soaked digital painting tradition of Syd Mead and Simon Stålenhag, industrial futurism, human figure dwarfed by machine civilization',
  historical:        'academic painting tradition of Lawrence Alma-Tadema and Lawrence Langer, period-accurate detail, warm candlelit rooms, texture of fabric and stone',
  literary:          'symbolic painterly tradition of Odd Nerdrum and Andrew Wyeth, contemplative realism, loneliness and beauty in quiet scenes, metaphor made visible',
  adventure:         'N.C. Wyeth and J.C. Leyendecker heroic adventure illustration tradition, bold dynamic compositions, saturated heroic color, larger-than-life storytelling',
  post_apocalyptic:  'desolate beauty of Simon Stålenhag digital painting, ruins bathed in amber sunset, tiny human figures in vast broken landscapes, hopeful melancholy',
  noir:              'Bill Sienkiewicz and Frank Miller expressionist comics, high contrast monochrome, paint-and-ink mixed media, theatrical shadow',
  comedy:            'warm editorial illustration tradition of Quentin Blake and Tomi Ungerer, expressive loose lines, joyful energy, character-driven visual comedy',
};

// ── Lighting recipes by narrative phase ──────────────────────────────────────

const LIGHTING_BY_PHASE: Record<string, string> = {
  setup:       'soft golden-hour sunlight filtering through atmosphere, warm and inviting, gentle side-lighting, long romantic shadows, sense of possibility and beginning',
  rising:      'dramatic three-quarter directional lighting, deepening contrast as stakes build, strong key light with visible shadow edges, tension entering the light quality',
  climax:      'extreme chiaroscuro, single intense source — fire, lightning, or spotlight — carving the subject from darkness, deep dramatic shadows, urgent violent contrast, Caravaggio-level drama',
  falling:     'cold desaturated blue-grey light, post-crisis exhaustion, flat diffuse overcast, long shadows that feel like aftermath, cool and drained palette',
  resolution:  'warm ambient light returning, soft diffused illumination, gentle glow suggesting hope or peace, emotionally warm light — golden, safe, earned',
};

// ── Genre composition hints for full-page art ─────────────────────────────────

const GENRE_COMPOSITION: Record<string, string> = {
  dark_fantasy:      'wide atmospheric establishing shot, ancient and foreboding world, enormous scale dwarfing the subject',
  horror:            'claustrophobic framing pressing in from edges, shadow-dominant composition, dread in empty space and wrong angles',
  horror_cosmic:     'impossibly vast scale juxtaposition, non-euclidean spatial relationships, the subject rendered insignificant by the surrounding horror',
  thriller:          'tension-charged asymmetric composition, environmental danger framing, psychological unease through negative space and dark corners',
  mystery:           'low-angle dramatic framing, urban shadows on wet streets, solitary figure caught in a slash of light',
  cyberpunk:         'vertical city composition towering above the figure, human vs mega-structure scale, neon depth layers dissolving into haze',
  post_apocalyptic:  'desolate wide landscape, civilization fragments as far-ground elements, lone survivor as tiny scale figure',
  fantasy:           'epic world-reveal composition, camera pulls back to show the full wonder of the setting, hero placed against extraordinary landscape',
  romance:           'emotionally charged two-person composition, warm intimate ambient light, depth of feeling expressed through proximity and body language',
  historical:        'period-accurate architectural framing, warm interior light from windows or candles, figures in authentic costume interacting with environment',
  adventure:         'dynamic diagonal composition suggesting motion and urgency, heroic scale, multiple depth layers giving world a sense of breadth',
  literary:          'quiet contemplative framing, single figure in meaningful relationship to space, symbolic objects in foreground, introspective atmosphere',
  science_fiction:   'vast cosmic scale establishing shot, the subject tiny against the grandeur of space or alien architecture, awe-inspiring proportions',
};

// ── Depth layer composition language ─────────────────────────────────────────

const DEPTH_LAYERS: Record<string, string> = {
  high:   'rich three-plane depth: foreground story props sharp and textured, midground subject lit and in focus, background atmospheric haze fading to suggestion',
  medium: 'two-plane depth: subject in sharp focus midground, environmental context receding behind with atmospheric perspective',
  low:    'single-plane intimate: subject fills the frame, shallow depth of field, background dissolved to color and tone',
};

// ── Technical quality tags by art style ──────────────────────────────────────

const QUALITY_BY_STYLE: Record<string, string[]> = {
  watercolor:   ['award-winning watercolor illustration', 'published book illustration quality', 'professional editorial art, National Book Award cover level'],
  ink_line:     ['masterful book illustration', 'publisher-quality line art', 'museum-collection illustration quality'],
  realism:      ['gallery-quality oil painting', 'master painter level rendering', 'museum-standard fine art'],
  manga:        ['premium manga artbook illustration', 'anime key visual quality', 'studio Ghibli concept art level'],
  cyberpunk:    ['AAA game concept art quality', 'cinematic concept art masterwork', 'professional digital painting, Gnomon Workshop level'],
  noir:         ['graphic novel masterwork', 'cinema-quality composition', 'Eisner Award illustration level'],
  default:      ['professional published book illustration', 'award-winning editorial art', 'published artbook level, masterful composition'],
};

// ── Negative prompt for illustrations ─────────────────────────────────────────

const BASE_ILLUSTRATION_NEGATIVE = [
  // Layout artifacts
  'comic panels', 'panel borders', 'gutters', 'speech bubbles', 'word balloons',
  'caption boxes', 'panel grid', 'manga panels', 'page layout', 'sequential art panels',
  // Text
  'text', 'watermark', 'signature', 'logo', 'title text', 'captions', 'labels', 'words',
  // Quality issues
  'blurry', 'low quality', 'pixelated', 'jpeg artifacts', 'noise', 'grain',
  'overexposed', 'washed out', 'flat lighting', 'muddy colors', 'dull palette',
  'amateur illustration', 'clip art', 'stock photo look', 'AI artifact',
  // Anatomy
  'bad anatomy', 'extra limbs', 'deformed hands', 'disfigured face',
  'floating limbs', 'bad proportions', 'warped perspective', 'wonky eyes',
  // Composition
  'busy cluttered composition', 'tangential edge crop', 'awkward framing',
  'boring centered composition', 'flat depth', 'no atmosphere',
].join(', ');

const GENRE_ILLUSTRATION_NEGATIVES: Record<string, string> = {
  romance:       'violence, gore, dark tones, horror elements, cold lighting',
  horror:        'bright cheerful colors, comedic elements, cute style, safety and warmth',
  horror_cosmic: 'human-scale perspective, cozy comfortable atmosphere, warm color palette, cute elements',
  manga:         'western comic style, realistic anatomy proportions, muted desaturated colors',
  noir:          'colorful palette, cheerful sunny scenes, daylight warmth, saturated hues',
  literary:      'action excess, cluttered composition, melodrama, commercial illustration style',
};

export function buildIllustrationNegativePrompt(genre: string, artStyle: string): string {
  const extras: string[] = [];
  const genreKey = genre.toLowerCase();
  if (GENRE_ILLUSTRATION_NEGATIVES[genreKey]) {
    extras.push(GENRE_ILLUSTRATION_NEGATIVES[genreKey]);
  }
  // Style-specific negatives
  if (artStyle === 'realism')    extras.push('cartoon style, anime style, manga style, heavily stylized, flat color');
  if (artStyle === 'manga')      extras.push('realistic photographic proportions, oil painting style, western realism');
  if (artStyle === 'watercolor') extras.push('harsh black outlines, heavy inking, digital plastic look, crisp hard edges');
  if (artStyle === 'noir')       extras.push('color photography, cheerful scene, warm tones, soft lighting');

  return [BASE_ILLUSTRATION_NEGATIVE, ...extras].filter(Boolean).join(', ');
}

// ── Main prompt builder ───────────────────────────────────────────────────────

export interface IllustrationPromptConfig {
  moment:            IllustrationPoint;
  segment:           ParsedSegment;
  scores:            SegmentScores;
  styleBible:        StyleBible;
  characterRegistry: CharacterRegistry;
  storyMemory:       StoryMemory;
  genre:             string;
  artStyle:          string;
  colorPalette:      string[];
  phase:             NarrativePhaseLabel;
}

export function buildIllustrationPrompt(cfg: IllustrationPromptConfig): string {
  const {
    moment, segment, scores, styleBible, characterRegistry,
    storyMemory, genre, artStyle, colorPalette, phase,
  } = cfg;

  const genreKey   = genre.toLowerCase();
  const parts: string[] = [];

  // ── Part 1: Art direction (medium + artist tradition) ────────────────────
  const artStyleLabel = ILLUSTRATION_STYLE_MAP[artStyle] ?? artStyle;
  const artistRef     = ARTIST_REFS_BY_GENRE[genreKey] ?? 'painted in the tradition of great editorial book illustrators, gallery-quality fine art';

  parts.push(`Full-page book illustration. ${artStyleLabel}. ${artistRef}.`);
  parts.push(styleBible.masterPrefix);

  // ── Part 2: Scene context ─────────────────────────────────────────────────
  const compositionHint = GENRE_COMPOSITION[genreKey] ?? 'cinematic scene composition, dramatic framing, environmental storytelling';
  const location        = segment.location || 'atmospheric setting charged with narrative tension';

  parts.push(`Scene takes place: ${location}.`);

  if (segment.emotionalKeywords.length > 0) {
    parts.push(`Emotional core: ${segment.emotionalKeywords.slice(0, 5).join(', ')}.`);
  }

  if (segment.hasAction) {
    parts.push('Moment of action: kinetic energy frozen at peak drama, motion implied through composition and gesture, the split-second before everything changes.');
  }

  if (segment.isDialogue) {
    parts.push('Intimate confrontation: expressive faces in charged medium shot, body language communicates the weight of the exchange, psychological tension between figures.');
  }

  // Story memory continuity context
  const continuity = storyMemory.getContinuityContext(segment.index);
  if (continuity) parts.push(continuity);

  // ── Part 3: Characters ────────────────────────────────────────────────────
  const characterBlock = characterRegistry.buildCharacterBlock(
    segment,
    segment.characters.filter(n => storyMemory.isCharacterDead(n)),
  );
  if (characterBlock) {
    parts.push(`Characters in scene: ${characterBlock}.`);
  }

  // ── Part 4: Composition and depth ────────────────────────────────────────
  const tensionTier = scores.sceneImpact >= 0.75 ? 'high' : scores.sceneImpact >= 0.45 ? 'medium' : 'low';
  const depthLayer  = DEPTH_LAYERS[tensionTier];

  parts.push(`Composition: ${compositionHint}. ${depthLayer}.`);

  // High-impact moments get additional compositional intensity
  if (scores.sceneImpact >= 0.85) {
    parts.push('This is the defining visual moment of the narrative. The composition must be unforgettable — a single image that encapsulates everything the story has been building toward. Rule of thirds mastery, diagonal energy lines, the subject placed where the eye naturally falls.');
  } else if (scores.sceneImpact >= 0.70) {
    parts.push('Strong compositional anchor: dominant subject clearly established, supporting environmental elements reinforce theme, depth and scale feel cinematic.');
  }

  // ── Part 5: Lighting ─────────────────────────────────────────────────────
  const lightingRecipe = LIGHTING_BY_PHASE[phase] ?? styleBible.lightingDirection;
  parts.push(`Lighting: ${lightingRecipe}. Shadow style: ${styleBible.shadowStyle}.`);

  // ── Part 6: Atmosphere, color, phase mood ────────────────────────────────
  const phaseModifier = getPhaseModifier(styleBible, phase);
  if (phaseModifier) {
    parts.push(`Atmospheric mood: ${phaseModifier}.`);
  }

  parts.push(`Color temperature: ${styleBible.colorTemperature}.`);

  if (colorPalette.length > 0) {
    parts.push(`Dominant palette: ${colorPalette.join(', ')}.`);
  }

  // ── Part 7: Technical quality ─────────────────────────────────────────────
  const qualityTags = QUALITY_BY_STYLE[artStyle] ?? QUALITY_BY_STYLE.default;

  const technicalTags = [
    ...qualityTags,
    'masterful draftsmanship', 'perfect human anatomy and proportions',
    'rich environmental detail', 'expressive painterly texture',
    'cinematic depth of field', 'no text', 'no watermarks',
    'no panel borders', 'no speech bubbles', 'full bleed illustration',
  ];

  parts.push(technicalTags.join(', ') + '.');

  return parts.filter(Boolean).join(' — ');
}
