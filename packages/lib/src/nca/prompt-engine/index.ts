/**
 * prompt-engine/index.ts — Multi-Stage Prompt Engine (#5)
 *
 * Builds image prompts in 5 discrete stages, each adding a different
 * layer of information.  Replaces the single-pass buildScenePrompt().
 *
 * Stage 1 — Structure    : layout composition instructions
 * Stage 2 — Character    : who is present and what they look like (registry)
 * Stage 3 — Scene        : location, lighting, atmosphere (story memory)
 * Stage 4 — Style        : art style, color palette (style bible)
 * Stage 5 — Technical    : quality tags, genre-specific extras
 *
 * The stages are concatenated in order.  Each stage is independently
 * replaceable without touching the others.
 */

import type { ParsedSegment, SegmentScores } from '@/lib/nca/nca-types';
import type { ComicPageLayout }              from '@/lib/nca/comic-layouts';
import type { StyleBible }                   from '@/lib/nca/style-bible';
import type { StoryMemory }                  from '@/lib/nca/memory/story-memory';
import type { CharacterRegistry }            from '@/lib/consistency/character-registry';
import type { NarrativePhaseLabel }          from '@/lib/nca/page-decision-engine';
import type { PageCard }                     from '@/lib/nca/page-breakdown-engine';
import { getPhaseModifier }                  from '@/lib/nca/style-bible';
import { getTemplate }                       from './templates';

// ── Config ────────────────────────────────────────────────────────────────────

export interface MultiStagePromptConfig {
  segment:           ParsedSegment;
  scores:            SegmentScores;
  pageLayout:        ComicPageLayout;
  styleBible:        StyleBible;
  characterRegistry: CharacterRegistry;
  storyMemory:       StoryMemory;
  genre:             string;
  artStyle:          string;
  colorPalette:      string[];
  phase:             NarrativePhaseLabel;
  panelCount:        number;
  /** Optional deep page breakdown — when present, drives per-panel layout instructions */
  pageCard?:         PageCard;
  /** Author's creative direction — injected into every panel prompt as a Stage 6 directive */
  guidance?:         string;
  /** Detected language of the manuscript — used in speech bubble and caption context */
  language?:         string;
}

// ── Stage builders ────────────────────────────────────────────────────────────

/** Stage 1: Structural / layout composition + dialogue zone constraints. */
function buildStage1_Structure(cfg: MultiStagePromptConfig): string {
  const { pageLayout, panelCount, pageCard } = cfg;
  const template = getTemplate(cfg.genre, cfg.phase);

  // ── Rich per-panel breakdown (when PageCard is available) ──────────────────
  if (pageCard && pageCard.panels.length > 0) {
    const panelLines = pageCard.panels.map(p => {
      // ── Dialogue zone constraint: text content must be placed in clear zones ──
      // This tells Flux to leave space for speech bubbles BEFORE rendering.
      const dialogueZoneConstraint = buildDialogueZoneConstraint(p);

      const parts = [
        `PANEL ${p.panelNumber}`,
        `[${p.panelType}`,
        `${p.perspective}`,
        `${p.cameraAngle}]`,
        p.visualFocus ? `: ${p.visualFocus}.` : '.',
        p.actionDescription ? ` ${p.actionDescription}.` : '',
        p.compositionNotes  ? ` Composition: ${p.compositionNotes}.` : '',
        dialogueZoneConstraint ? ` ${dialogueZoneConstraint}` : '',
      ];
      return parts.join(' ').replace(/\s+/g, ' ').trim();
    });

    const header = [
      `Layout: "${pageLayout.name}" — ${pageLayout.description}.`,
      `Panel structure: ${pageLayout.structure}.`,
      `Visual flow: ${pageLayout.eyeFlow}.`,
      `${panelCount}-panel page breakdown:`,
    ].join(' ');

    return `${header} ${panelLines.join(' | ')}`;
  }

  // ── Fallback: generic layout description ───────────────────────────────────
  const layoutParts = [
    `Layout: "${pageLayout.name}" — ${pageLayout.description}.`,
    `Panel structure: ${pageLayout.structure}.`,
    panelCount === 1
      ? 'Single full-page illustration, maximum visual impact.'
      : `${panelCount}-panel composition.`,
    `Visual flow: ${pageLayout.eyeFlow}.`,
    `Composition: ${template.compositionHint}.`,
    `Camera: ${template.cameraAngle}.`,
  ];

  return layoutParts.join(' ');
}

/**
 * Builds a hard composition directive for Flux based on the panel's bubble specs.
 * Tells the model exactly which zones must be left empty and what text will
 * appear there — so the rendered image leaves compositional space for the overlay.
 *
 * This is injected into Stage 1 (structure), BEFORE the image is generated.
 */
function buildDialogueZoneConstraint(panel: import('@/lib/nca/page-breakdown-engine').PanelSpec): string {
  const bubbles = panel.bubbleSpecs;
  if (!bubbles || bubbles.length === 0) return '';

  // Map positions to readable zone descriptions
  const ZONE_LABELS: Record<string, string> = {
    'top-left':      'top-left corner',
    'top-center':    'top center',
    'top-right':     'top-right corner',
    'bottom-left':   'bottom-left corner',
    'bottom-center': 'bottom center',
    'bottom-right':  'bottom-right corner',
  };

  // Collect unique zones where bubbles will appear
  const zones = [...new Set(bubbles.map(b => ZONE_LABELS[b.position] ?? b.position))];

  // Build dialogue text snippets (truncated for prompt length)
  const snippets = bubbles
    .filter(b => b.text.trim().length > 0)
    .slice(0, 3)
    .map(b => {
      const truncated = b.text.length > 40 ? b.text.slice(0, 37) + '...' : b.text;
      const speaker   = b.speaker ? `${b.speaker}: ` : '';
      return `"${speaker}${truncated}"`;
    });

  const zoneList   = zones.length > 0 ? `MUST keep ${zones.join(' and ')} completely clear — no faces, no limbs, no important details there` : '';
  const textList   = snippets.length > 0 ? `dialogue text will be overlaid: ${snippets.join('; ')}` : '';
  const constraint = [zoneList, textList].filter(Boolean).join('. ');

  return constraint ? `[DIALOGUE ZONES: ${constraint}.]` : '';
}

/** Stage 2: Character descriptions + expression suffixes (from registry + ExpressionEngine). */
function buildStage2_Characters(cfg: MultiStagePromptConfig): string {
  const { segment, characterRegistry, storyMemory, pageCard } = cfg;

  // Get characters that are dead from memory
  const deadFromMemory = segment.characters.filter(
    name => storyMemory.isCharacterDead(name)
  );

  const characterBlock = characterRegistry.buildCharacterBlock(segment, deadFromMemory);
  if (!characterBlock) return '';

  let result = `Characters: ${characterBlock}.`;

  // Inject per-panel expression suffixes from PageCard (most expressive panel in this page)
  // Use the first panel's expression suffixes as the dominant expression for the overall image
  if (pageCard && pageCard.panels.length > 0) {
    const relevantPanel = pageCard.panels.find(p =>
      p.panelType === 'emotional' || p.panelType === 'dialogue'
    ) ?? pageCard.panels[0];

    if (relevantPanel.expressionSuffixes.length > 0) {
      result += ` ${relevantPanel.expressionSuffixes.join('. ')}.`;
    }
  }

  return result;
}

/** Stage 3: Scene — location, atmosphere, lighting, story context. */
function buildStage3_Scene(cfg: MultiStagePromptConfig): string {
  const { segment, storyMemory, phase, pageCard } = cfg;
  const template = getTemplate(cfg.genre, phase);

  const parts: string[] = [];

  // Use PageCard's richer location/situation/emotion when available
  if (pageCard) {
    parts.push(`Scene: ${pageCard.location}.`);
    parts.push(`Narrative: ${pageCard.situation}.`);
    parts.push(`Dominant emotion: ${pageCard.dominantEmotion}.`);

    // Dialogues from page card (speaker attribution)
    if (pageCard.dialogues.length > 0) {
      const dlLines = pageCard.dialogues
        .slice(0, 3)
        .map(d => `"${d.line}" (${d.speaker})`)
        .join('; ');
      parts.push(`Dialogue in scene: ${dlLines}.`);
    }

    // Key visual moments
    if (pageCard.keyVisualMoments.length > 0) {
      parts.push(`Key visuals: ${pageCard.keyVisualMoments.join(', ')}.`);
    }
  } else {
    parts.push(`Scene: ${segment.location || 'unspecified location'}.`);

    if (segment.emotionalKeywords.length > 0) {
      parts.push(`Mood: ${segment.emotionalKeywords.slice(0, 3).join(', ')}.`);
    }

    if (segment.hasAction) parts.push('Dynamic action — motion lines, kinetic energy.');
    if (segment.isDialogue) parts.push('Characters engaged in dialogue — expressive faces visible.');
  }

  parts.push(`Lighting: ${template.lightingHint}.`);
  parts.push(`Emotional beat: ${template.emotionalBeat}.`);

  // Story memory continuity context (short)
  const continuity = storyMemory.getContinuityContext(segment.index);
  if (continuity) parts.push(continuity);

  // Author's creative direction — injected per-panel so it flavours every scene
  if (cfg.guidance?.trim()) {
    parts.push(`AUTHOR DIRECTION: ${cfg.guidance.trim()}.`);
  }

  return parts.join(' ');
}

/** Stage 4: Style — style bible + phase modifier + palette. */
function buildStage4_Style(cfg: MultiStagePromptConfig): string {
  const { styleBible, phase, colorPalette } = cfg;

  const phaseModifier = getPhaseModifier(styleBible, phase);

  const parts: string[] = [
    styleBible.masterPrefix,
    phaseModifier ? `Phase mood: ${phaseModifier}.` : '',
    colorPalette.length > 0 ? `Color palette: ${colorPalette.join(', ')}.` : '',
  ].filter(Boolean);

  return parts.join(' ');
}

/** Stage 5: Technical quality and genre extras. */
function buildStage5_Technical(cfg: MultiStagePromptConfig): string {
  const { genre, scores } = cfg;

  const qualityTags = [
    'masterwork comic book illustration',
    'professional comic art',
    'sharp crisp lines',
    'high detail',
    'perfect anatomy',
    'no text',
    'no speech bubbles',
    'no watermarks',
  ];

  // Genre-specific quality extras
  const genreExtras: Record<string, string> = {
    manga:          'manga quality, clean inking, screen tones',
    horror:         'disturbing atmosphere, unsettling details',
    horror_cosmic:  'non-euclidean elements, impossible geometry',
    cyberpunk:      'ultra detailed technology, neon reflections on every surface',
    post_apocalyptic: 'weathered textures, decay and survival details',
    dark_fantasy:   'intricate world-building details, ancient and dangerous',
  };

  const extra = genreExtras[genre.toLowerCase()] ?? '';

  // High-impact pages get extra quality push
  const impactBoost = scores.sceneImpact >= 0.85
    ? 'award-winning illustration, visually breathtaking'
    : '';

  return [...qualityTags, extra, impactBoost].filter(Boolean).join(', ');
}

// ── Master builder ────────────────────────────────────────────────────────────

/**
 * Builds a complete multi-stage image prompt from all available context.
 * Returns the full prompt string ready for the image model.
 */
export function buildMultiStagePrompt(cfg: MultiStagePromptConfig): string {
  const stage1 = buildStage1_Structure(cfg);
  const stage2 = buildStage2_Characters(cfg);
  const stage3 = buildStage3_Scene(cfg);
  const stage4 = buildStage4_Style(cfg);
  const stage5 = buildStage5_Technical(cfg);

  return [stage1, stage2, stage3, stage4, stage5]
    .filter(Boolean)
    .join(' ');
}

/** Returns each stage separately for debugging / inspection. */
export function buildMultiStagePromptDebug(cfg: MultiStagePromptConfig): {
  stage1: string;
  stage2: string;
  stage3: string;
  stage4: string;
  stage5: string;
  full:   string;
} {
  const stage1 = buildStage1_Structure(cfg);
  const stage2 = buildStage2_Characters(cfg);
  const stage3 = buildStage3_Scene(cfg);
  const stage4 = buildStage4_Style(cfg);
  const stage5 = buildStage5_Technical(cfg);
  const full   = [stage1, stage2, stage3, stage4, stage5].filter(Boolean).join(' ');

  return { stage1, stage2, stage3, stage4, stage5, full };
}
