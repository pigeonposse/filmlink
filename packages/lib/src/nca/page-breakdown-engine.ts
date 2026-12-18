/**
 * page-breakdown-engine.ts — Deep Novel-to-Comic Page Breakdown Engine
 *
 * For each selected comic page this engine produces a PageCard:
 *
 *   PAGE X
 *   ├── PESOS        → dominantEmotion, narrativePurpose, NCA scores
 *   ├── LOCALIZACIÓN → exact visual location description
 *   ├── PERSONAJES   → who is present, what they do, their emotional state
 *   ├── DIÁLOGOS     → extracted dialogue lines with speaker attribution
 *   ├── SITUACIÓN    → 1-sentence narrative summary
 *   └── VIÑETAS      → per-panel specs:
 *        ├── tipo de viñeta (establishing / action / dialogue / emotional / reveal / transition / splash)
 *        ├── visual focus (what the eye lands on first)
 *        ├── perspectiva / ángulo de cámara
 *        ├── personajes presentes
 *        ├── línea de diálogo exacta (or "")
 *        ├── notas de composición
 *        └── descripción de acción
 *
 * Approach: one batch Claude call for all selected pages (batched ≤15 at a time).
 * Graceful fallback: if the call fails, builds minimal cards from NCA data — no crash.
 *
 * Integration:
 *   comic-generator.ts calls buildPageCards() after layout refinement, then passes
 *   the resulting PageCard map to buildMultiStagePrompt() for per-panel prompt building.
 */

import { callClaude }                from '@/lib/services/ai-client';
import { parseJSON }                 from '@/lib/utils/parse-json';
import type { ParsedSegment, SegmentScores } from './nca-types';
import { decidePanelBubbles, buildSafeZonePrompt } from '@/lib/comic/speech-bubble-engine';
import type { BubbleSpec }          from '@/lib/comic/speech-bubble-engine';
import { buildExpressionSuffix }    from '@/lib/comic/character-expression-engine';

// ── Panel types ───────────────────────────────────────────────────────────────

export type PanelType =
  | 'establishing'   // wide shot that sets the scene
  | 'action'         // dynamic movement, kinetic energy
  | 'dialogue'       // faces and speech, back-and-forth exchange
  | 'emotional'      // close-up on internal state, reaction, silence
  | 'reveal'         // something new or shocking enters the frame
  | 'transition'     // breathing room / beat between beats
  | 'splash';        // single full-page image (maximum impact)

// ── Per-panel specification ────────────────────────────────────────────────────

export interface PanelSpec {
  panelNumber:       number;
  panelType:         PanelType;
  /** What the eye lands on first — be specific: "Valentina's trembling hand on the door" */
  visualFocus:       string;
  /** wide shot | medium shot | close-up | extreme close-up | bird's eye | worm's eye */
  perspective:       string;
  /** frontal | 3/4 angle | side | low angle | high angle | dutch angle */
  cameraAngle:       string;
  characters:        string[];
  /** Exact dialogue line to render in speech bubble, or "" if none */
  dialogue:          string;
  /** Framing, lighting, foreground/background, depth of field */
  compositionNotes:  string;
  /** What is literally happening — active voice, present tense */
  actionDescription: string;

  // ── Added by SpeechBubbleEngine + CharacterExpressionEngine ──────────────
  /** Typed speech bubble specs for every dialogue line in this panel */
  bubbleSpecs:         BubbleSpec[];
  /** Expression prompt suffixes per character: "CharName expression: ..." */
  expressionSuffixes:  string[];
  /**
   * Safe-zone hint injected into the Flux prompt:
   * "Leave top-left area clear for dialogue overlay."
   */
  safeZoneHint:        string;
}

// ── Full page card ─────────────────────────────────────────────────────────────

export interface PageCard {
  segmentIndex:     number;
  /** Specific, visual location: "Rain-soaked rooftop, midnight, neon signs reflected below" */
  location:         string;
  /** 1-sentence narrative summary: what is happening in this segment */
  situation:        string;
  /** setup | rising | payoff | reveal | transition | climax | resolution */
  narrativePurpose: string;
  /** e.g. "cold terror", "desperate hope", "silent grief" */
  dominantEmotion:  string;
  characters: {
    name:    string;
    action:  string;   // what this character is doing in this segment
    emotion: string;   // their emotional state
  }[];
  dialogues: {
    speaker: string;
    line:    string;
  }[];
  /** 2-3 specific visual beats worth capturing as panels */
  keyVisualMoments: string[];
  /** Confirmed panel count — equals the refined NCA panel count */
  optimalPanelCount: number;
  panels:            PanelSpec[];
}

// ── Engine input ──────────────────────────────────────────────────────────────

export interface BreakdownInput {
  segment:    ParsedSegment;
  scores:     SegmentScores;
  panelCount: number;    // final panel count from NCA + layout refiner
  layoutName: string;    // chosen layout name (for context/guidance)
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Builds PageCards for all selected comic pages.
 * Batches ≤15 at a time to stay within Claude's output token budget.
 * Falls back to minimal NCA-derived cards if any batch fails.
 */
export async function buildPageCards(
  inputs: BreakdownInput[],
  genre:  string,
): Promise<PageCard[]> {
  if (inputs.length === 0) return [];

  // Keep batches small: each PageCard with ~3 panels ≈ 600 tokens output.
  // 6 cards × 600 ≈ 3 600 tokens — safely under the ~5 500 the provider ceiling.
  const BATCH_SIZE = 6;
  const batches: BreakdownInput[][] = [];
  for (let i = 0; i < inputs.length; i += BATCH_SIZE) {
    batches.push(inputs.slice(i, i + BATCH_SIZE));
  }

  const allCards: PageCard[] = [];
  for (const batch of batches) {
    try {
      const cards = await breakdownBatch(batch, genre);
      allCards.push(...cards);
    } catch (err) {
      console.warn('[page-breakdown] Batch Claude call failed — using fallbacks:', (err as Error).message);
      allCards.push(...batch.map(inp => buildFallbackCard(inp)));
    }
  }

  return allCards;
}

// ── Batch Claude call ─────────────────────────────────────────────────────────

async function breakdownBatch(inputs: BreakdownInput[], genre: string): Promise<PageCard[]> {
  // Compact segment data to keep the prompt lean
  const segmentData = inputs.map(inp => ({
    idx:       inp.segment.index,
    text:      inp.segment.rawText.slice(0, 500),   // first 500 chars is enough for panel planning
    chars:     inp.segment.characters,
    loc:       inp.segment.location || 'unknown',
    isDial:    inp.segment.isDialogue,
    hasAction: inp.segment.hasAction,
    emotions:  inp.segment.emotionalKeywords.slice(0, 4),
    phase:     inp.segment.estimatedPhase,
    panels:    inp.panelCount,                       // FIXED — Claude must match this
    layout:    inp.layoutName,
    t:         inp.scores.dramaticTension.toFixed(2),  // tension
    v:         inp.scores.narrativeVelocity.toFixed(2), // velocity / action
    d:         inp.scores.dialogueDensity.toFixed(2),  // dialogue density
    e:         inp.scores.sceneImpact.toFixed(2),      // emotional impact
  }));

  const systemPrompt =
    `You are a professional comic book artist and story analyst adapting a ${genre} novel page by page into comics. ` +
    `You understand panel composition, visual storytelling, camera angles, and how to translate prose into kinetic images. ` +
    `You write concisely and specifically — no generic descriptions. Every panel serves the story.`;

  const userPrompt =
    `Break down each of these ${inputs.length} novel segment(s) into detailed comic page cards.\n\n` +
    `SEGMENTS:\n${JSON.stringify(segmentData)}\n\n` +
    `INSTRUCTIONS:\n` +
    `- For each segment, create ONE PageCard.\n` +
    `- The "panels" array MUST have exactly "panels" entries (the number in the input — do NOT change it).\n` +
    `- Make every panel description specific to THIS story, this character, this moment.\n` +
    `- For dialogue panels: panel shows the SPEAKER's face; next panel shows the LISTENER's reaction.\n` +
    `- For action panels: use kinetic camera angles (dutch, worm's eye, bird's eye).\n` +
    `- For reveal panels: end-of-row placement, dutch angle or extreme close-up.\n` +
    `- Each panel must advance the beat — no two panels show the same moment.\n\n` +
    `Return ONLY a valid JSON array of ${inputs.length} PageCard objects (no markdown, no explanation):\n` +
    `[\n` +
    `  {\n` +
    `    "segmentIndex": number,\n` +
    `    "location": "specific visual description of the setting",\n` +
    `    "situation": "1-sentence narrative summary",\n` +
    `    "narrativePurpose": "setup|rising|payoff|reveal|transition|climax|resolution",\n` +
    `    "dominantEmotion": "e.g. cold terror / desperate hope / quiet grief",\n` +
    `    "characters": [{"name": "string", "action": "string", "emotion": "string"}],\n` +
    `    "dialogues": [{"speaker": "string", "line": "string"}],\n` +
    `    "keyVisualMoments": ["string", "string"],\n` +
    `    "optimalPanelCount": number,\n` +
    `    "panels": [\n` +
    `      {\n` +
    `        "panelNumber": number,\n` +
    `        "panelType": "establishing|action|dialogue|emotional|reveal|transition|splash",\n` +
    `        "visualFocus": "what the eye goes to first — specific",\n` +
    `        "perspective": "wide shot|medium shot|close-up|extreme close-up|bird's eye|worm's eye",\n` +
    `        "cameraAngle": "frontal|3/4 angle|side|low angle|high angle|dutch angle",\n` +
    `        "characters": ["name"],\n` +
    `        "dialogue": "exact line or empty string",\n` +
    `        "compositionNotes": "framing, lighting, depth",\n` +
    `        "actionDescription": "what is literally happening, active voice"\n` +
    `      }\n` +
    `    ]\n` +
    `  }\n` +
    `]`;

  const raw = await callClaude({ system: systemPrompt, prompt: userPrompt, max_tokens: 4000 });
  const parsed = parseJSON<Partial<PageCard>[]>(raw);
  if (!parsed || !Array.isArray(parsed)) {
    throw new Error(`Bad JSON from page breakdown. Preview: ${raw.slice(0, 300)}`);
  }

  return inputs.map(inp => {
    const found = parsed.find(c => c.segmentIndex === inp.segment.index);
    if (!found) return buildFallbackCard(inp);
    return mergeWithFallback(found, inp);
  });
}

// ── Fallback builder ──────────────────────────────────────────────────────────
// Used when Claude fails — produces a minimal but valid PageCard from NCA data.

/**
 * Applies SpeechBubbleEngine + CharacterExpressionEngine to a raw panel
 * (after Claude produces it or fallback creates it).
 * Fills bubbleSpecs, expressionSuffixes, safeZoneHint.
 */
function enrichPanel(
  panel:          Omit<PanelSpec, 'bubbleSpecs' | 'expressionSuffixes' | 'safeZoneHint'>,
  dominantEmotion: string,
  tension:         number,
  pageDialogues:   { speaker: string; line: string }[],
): PanelSpec {
  // Determine which dialogue lines belong to this panel
  // Strategy: divide page dialogues evenly across panels by panel number
  const dialogue = panel.dialogue;

  // Build bubble list from the panel's own dialogue field (if non-empty)
  // plus any from the page-level dialogues if the panel type is 'dialogue'
  const bubbleDialogues: { text: string; speaker: string }[] = [];

  if (dialogue && dialogue.trim()) {
    // Try to find the speaker from page dialogues
    const match = pageDialogues.find(d => d.line.trim() === dialogue.trim());
    bubbleDialogues.push({ text: dialogue, speaker: match?.speaker ?? 'Unknown' });
  }

  const bubbleSpecs = decidePanelBubbles(bubbleDialogues, dominantEmotion, tension);
  const safeZoneHint = buildSafeZonePrompt(bubbleSpecs);

  // Expression suffixes: one per character in the panel
  const expressionSuffixes = panel.characters.map(name =>
    buildExpressionSuffix(name, dominantEmotion, tension, panel.panelType)
  );

  return {
    ...panel,
    bubbleSpecs,
    expressionSuffixes,
    safeZoneHint,
    // Append safe zone hint to composition notes so Stage 1 of prompt engine uses it
    compositionNotes: safeZoneHint
      ? `${panel.compositionNotes}${panel.compositionNotes ? '. ' : ''}${safeZoneHint}`
      : panel.compositionNotes,
  };
}

function buildFallbackCard(inp: BreakdownInput): PageCard {
  const { segment, scores, panelCount } = inp;
  const dominantEmotion = segment.emotionalKeywords[0] ?? 'neutral';

  const panels: PanelSpec[] = Array.from({ length: panelCount }, (_, i) => {
    const isFirst = i === 0;
    const isLast  = i === panelCount - 1;
    const type: PanelType = isFirst
      ? 'establishing'
      : isLast && scores.dramaticTension > 0.7
        ? 'reveal'
        : segment.isDialogue ? 'dialogue' : segment.hasAction ? 'action' : 'emotional';

    const raw: Omit<PanelSpec, 'bubbleSpecs' | 'expressionSuffixes' | 'safeZoneHint'> = {
      panelNumber:       i + 1,
      panelType:         type,
      visualFocus:       isFirst
        ? `${segment.location || 'the scene'} — establishing view`
        : `characters in ${type}`,
      perspective:       isFirst ? 'wide shot' : type === 'emotional' ? 'close-up' : 'medium shot',
      cameraAngle:       scores.dramaticTension > 0.75 ? 'low angle' : 'frontal',
      characters:        segment.characters,
      dialogue:          '',
      compositionNotes:  isFirst ? 'wide establishing, environment prominent' : 'characters centered',
      actionDescription: segment.rawText.split(/[.!?]/)[i]?.trim() ?? segment.rawText.slice(0, 80),
    };

    return enrichPanel(raw, dominantEmotion, scores.dramaticTension, []);
  });

  return {
    segmentIndex:     segment.index,
    location:         segment.location || 'unspecified location',
    situation:        segment.rawText.slice(0, 100),
    narrativePurpose: ({ climax: 'climax', setup: 'setup', rising: 'rising', falling: 'transition', resolution: 'resolution' })[segment.estimatedPhase] ?? 'rising',
    dominantEmotion:  segment.emotionalKeywords[0] ?? 'neutral',
    characters:       segment.characters.map(n => ({
      name:    n,
      action:  'present in scene',
      emotion: segment.emotionalKeywords[0] ?? 'neutral',
    })),
    dialogues:        [],
    keyVisualMoments: [
      segment.location || 'main scene',
      ...segment.emotionalKeywords.slice(0, 2),
    ].filter(Boolean),
    optimalPanelCount: panelCount,
    panels,
  };
}

// ── Merge Claude output with fallback ─────────────────────────────────────────

function mergeWithFallback(partial: Partial<PageCard>, inp: BreakdownInput): PageCard {
  const fallback = buildFallbackCard(inp);
  const requiredPanelCount = inp.panelCount;

  const dominantEmotion = (partial.dominantEmotion ?? fallback.dominantEmotion) || 'neutral';
  const tension         = inp.scores.dramaticTension;
  const pageDialogues   = (partial.dialogues ?? fallback.dialogues) as { speaker: string; line: string }[];

  // Get panels — ensure exact count matches what NCA decided
  let panels = (partial.panels ?? fallback.panels).map((p, i) => {
    const raw: Omit<PanelSpec, 'bubbleSpecs' | 'expressionSuffixes' | 'safeZoneHint'> = {
      panelNumber:       p.panelNumber       ?? (i + 1),
      panelType:         (p.panelType        ?? 'establishing') as PanelType,
      visualFocus:       p.visualFocus       ?? fallback.panels[i]?.visualFocus       ?? '',
      perspective:       p.perspective       ?? fallback.panels[i]?.perspective       ?? 'medium shot',
      cameraAngle:       p.cameraAngle       ?? fallback.panels[i]?.cameraAngle       ?? 'frontal',
      characters:        p.characters        ?? fallback.panels[i]?.characters        ?? [],
      dialogue:          p.dialogue          ?? '',
      compositionNotes:  p.compositionNotes  ?? fallback.panels[i]?.compositionNotes  ?? '',
      actionDescription: p.actionDescription ?? fallback.panels[i]?.actionDescription ?? '',
    };
    return enrichPanel(raw, dominantEmotion, tension, pageDialogues);
  });

  // Trim or pad to exactly requiredPanelCount
  if (panels.length > requiredPanelCount) {
    panels = panels.slice(0, requiredPanelCount);
  } else {
    while (panels.length < requiredPanelCount) {
      const last = fallback.panels[panels.length] ?? fallback.panels[fallback.panels.length - 1];
      panels.push({ ...last, panelNumber: panels.length + 1 });
    }
  }

  return {
    segmentIndex:      partial.segmentIndex     ?? fallback.segmentIndex,
    location:          partial.location         ?? fallback.location,
    situation:         partial.situation        ?? fallback.situation,
    narrativePurpose:  partial.narrativePurpose ?? fallback.narrativePurpose,
    dominantEmotion:   partial.dominantEmotion  ?? fallback.dominantEmotion,
    characters:        (partial.characters      ?? fallback.characters).map(c => ({
      name:    c.name    ?? '',
      action:  c.action  ?? 'present',
      emotion: c.emotion ?? 'neutral',
    })),
    dialogues:         partial.dialogues         ?? fallback.dialogues,
    keyVisualMoments:  partial.keyVisualMoments  ?? fallback.keyVisualMoments,
    optimalPanelCount: requiredPanelCount,
    panels,
  };
}
