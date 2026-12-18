/**
 * negative-prompts.ts — Dynamic Negative Prompt Engine (#9)
 *
 * Builds context-aware negative prompts based on:
 *   - Genre (horror → no cute/cartoon; romance → no gore)
 *   - Layout category (splash → no grid; grid → no full-page)
 *   - Narrative phase (climax → no static/boring)
 *   - Scene type (dialogue → no empty space; action → no static poses)
 */

import type { NarrativePhaseLabel } from './page-decision-engine';

// ── Base negative (always included) ──────────────────────────────────────────

const BASE_NEGATIVE = [
  'blurry', 'low quality', 'low resolution', 'pixelated', 'jpeg artifacts',
  'text', 'watermark', 'signature', 'username', 'letters', 'words', 'numbers',
  'speech bubbles', 'thought bubbles', 'captions', 'titles',
  'photo', 'photorealistic', 'photograph', 'real person',
  'amateur', 'sketch', 'rough draft', 'unfinished', 'work in progress',
  'extra limbs', 'deformed', 'malformed', 'bad anatomy', 'bad proportions',
  'duplicate', 'clone', 'copy',
];

// ── Genre-specific negatives ──────────────────────────────────────────────────

const GENRE_NEGATIVES: Record<string, string[]> = {
  horror: [
    'cute', 'kawaii', 'cartoon', 'happy', 'cheerful', 'bright colors',
    'sunshine', 'smiling', 'comedy', 'funny',
  ],
  horror_cosmic: [
    'cute', 'kawaii', 'mundane', 'normal geometry', 'happy', 'cheerful',
    'bright safe colors', 'comprehensible', 'natural',
  ],
  thriller: [
    'bright colors', 'cartoon', 'fantasy elements', 'magic', 'creatures',
    'cheerful', 'whimsical',
  ],
  romance: [
    'violence', 'gore', 'blood', 'fighting', 'weapons', 'monsters',
    'horror elements', 'dark oppressive lighting',
  ],
  romantasy: [
    'gritty', 'gore', 'ultra realistic', 'grimdark', 'depressing', 'bleak',
  ],
  cyberpunk: [
    'nature', 'trees', 'green grass', 'sunny day', 'countryside', 'fantasy magic',
    'medieval', 'historical', 'warm colors',
  ],
  post_apocalyptic: [
    'lush green nature', 'clean modern city', 'cheerful', 'colorful', 'cute',
    'fantasy magic', 'bright saturated colors',
  ],
  fantasy: [
    'modern technology', 'cars', 'phones', 'urban setting', 'mundane objects',
    'photo realistic', 'gritty ultra realism',
  ],
  manga: [
    'western comic style', 'photo realistic', 'painted', 'oil painting',
    'watercolor', 'low detail', 'simple',
  ],
  historical_fiction: [
    'modern technology', 'phones', 'cars', 'electricity', 'neon',
    'sci-fi elements', 'fantasy magic',
  ],
  noir: [
    'bright colors', 'color saturation', 'cheerful', 'cartoon', 'fantasy',
    'sci-fi', 'bright lighting',
  ],
  dark_fantasy: [
    'bright cheerful colors', 'cute', 'kawaii', 'cartoon', 'whimsical',
    'clean and safe', 'pastel colors',
  ],
  scifi: [
    'medieval', 'historical', 'fantasy magic', 'nature-only scenes',
    'no technology',
  ],
};

// ── Layout category negatives ─────────────────────────────────────────────────

const LAYOUT_NEGATIVES: Record<string, string[]> = {
  // Splash/Jaw Drop pages — no panel divisions
  'Jaw Drop':   ['multiple panels', 'grid layout', 'panel borders', 'split composition', 'divided page'],
  'splash':     ['multiple panels', 'grid', 'divided composition'],
  // Grid/dialogue — no wasted space
  'dialogue':   ['empty space', 'large empty backgrounds', 'no characters', 'landscape only'],
  'action':     ['static poses', 'standing still', 'no movement', 'rigid postures'],
  // Landscape — no crowded figures
  'Paisaje':    ['crowded figures', 'faces close-up', 'interior scene', 'claustrophobic'],
  // Fight — no static standing
  'Lucha':      ['static', 'standing still', 'no action', 'relaxed poses', 'no movement'],
  // Mystery — no bright happy
  'Misterio':   ['bright cheerful lighting', 'overexposed', 'clearly lit', 'no shadows'],
  // Travel — no claustrophobia
  'Viaje':      ['claustrophobic', 'enclosed space', 'interior only', 'no horizon'],
  // Horror body
  'Crepitud':   ['clean', 'pristine', 'healthy', 'perfect skin', 'cheerful'],
  'Crudeza':    ['clean', 'sanitized', 'soft', 'gentle', 'delicate'],
};

// ── Phase negatives ───────────────────────────────────────────────────────────

const PHASE_NEGATIVES: Record<NarrativePhaseLabel, string[]> = {
  Act1:        ['action-packed', 'explosions', 'extreme violence', 'climactic'],
  Act2_Rising: ['completely static', 'zero tension', 'boring', 'no energy'],
  Act2_Mid:    ['boring', 'static', 'no tension', 'happy resolution'],
  Climax:      ['boring', 'static', 'peaceful', 'resolved', 'calm', 'quiet', 'empty page'],
  Resolution:  ['intense action', 'explosions', 'extreme violence', 'chaos'],
};

// ── Scene-type negatives ──────────────────────────────────────────────────────

const DIALOGUE_SCENE_NEGATIVES = [
  'back turned to camera', 'no faces visible', 'all characters looking away',
];

const ACTION_SCENE_NEGATIVES = [
  'posed', 'standing still', 'static composition', 'no sense of movement',
];

// ── Tonal purity ──────────────────────────────────────────────────────────────
// When the work's dominant tone is serious/dark, humour must never contaminate a
// panel (no comic relief in a grotesque or grave moment).
const HUMOUR_NEGATIVES = [
  'comedic', 'comic relief', 'slapstick', 'goofy', 'whimsical', 'cartoonish humour',
  'cute', 'lighthearted', 'jolly', 'silly faces', 'playful gag', 'meme',
];

/** Detect a serious/dark dominant tone (→ exclude all humour). */
export function isSeriousComicTone(tone: string, genre: string): boolean {
  const t = `${tone} ${genre}`.toLowerCase();
  return /serio|sombr|oscur|tr[aá]gic|grave|dram|tens|terror|horror|triste|melanc|grotesc|violent|b[eé]lic|noir|opres|claustro|angust|f[uú]nebr|thriller|dark|grim|bleak|tragic|somber|war/.test(t);
}

/** Trim a descriptive location to a short setting phrase usable as a negative. */
function shortSetting(loc: string): string {
  return (loc.split(/[,.;:]/)[0] || loc).trim().toLowerCase().slice(0, 40);
}

// ── Builder ───────────────────────────────────────────────────────────────────

export function buildDynamicNegativePrompt(options: {
  genre: string;
  layoutCategory: string;
  phase: NarrativePhaseLabel;
  isDialogue: boolean;
  hasAction: boolean;
  /** Tonal purity: if true, all humour is excluded (serious/dark work). */
  serious?: boolean;
  /** Cross-page scenario criba: other pages' settings that must NOT leak here. */
  excludeSettings?: string[];
}): string {
  const { genre, layoutCategory, phase, isDialogue, hasAction, serious, excludeSettings } = options;

  const parts: string[] = [...BASE_NEGATIVE];

  // Genre additions
  const genreNegs = GENRE_NEGATIVES[genre.toLowerCase()] ?? [];
  parts.push(...genreNegs);

  // Layout category additions
  const layoutNegs = LAYOUT_NEGATIVES[layoutCategory] ?? [];
  parts.push(...layoutNegs);

  // Phase additions
  const phaseNegs = PHASE_NEGATIVES[phase] ?? [];
  parts.push(...phaseNegs);

  // Scene type
  if (isDialogue) parts.push(...DIALOGUE_SCENE_NEGATIVES);
  if (hasAction)  parts.push(...ACTION_SCENE_NEGATIVES);

  // Tonal purity — no humour in a serious work.
  if (serious) parts.push(...HUMOUR_NEGATIVES);

  // Scenario criba — keep OTHER pages' settings out of this panel (a desert page
  // must not leak a jungle/spaceship from a different page). Capped to stay clean.
  if (excludeSettings?.length) {
    parts.push(...[...new Set(excludeSettings.map(shortSetting).filter(Boolean))].slice(0, 4));
  }

  // Deduplicate
  const unique = [...new Set(parts)];
  return unique.join(', ');
}
