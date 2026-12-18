/**
 * visual-feature-sheet.ts — the CONNECTOR that turns a reference image into a
 * structured "feature sheet" and, from it, a conditioning block that tells the
 * generator to be INSPIRED BY the image's qualities — never to copy or trace it.
 *
 * It fuses every tier:
 *   • image-features.ts  (native: palette, luminance, edges, composition, tech)
 *   • image-understanding.ts (hosted: BLIP-2 caption, GroundingDINO objects,
 *                             CLIP-interrogator style terms, CLIP style vector)
 *
 * The sheet is DATA ABOUT the image. The conditioning built from it is an
 * instruction to create a NEW, original image that shares the extracted
 * qualities (light, palette, mood, medium, material vocabulary) while
 * deliberately changing subject, framing and identity so nothing is cloned.
 */

import { extractImageFeatures, type ImageFeatures } from './image-features';
import { blip2Caption, detectObjects, interrogateStyle, clipEmbedding, type DetectedObject } from './image-understanding';

/** Concepts GroundingDINO is asked to look for — a material/element vocabulary,
 *  NOT the specific subject (we want the *kind* of things present, to inspire). */
const CONCEPT_QUERY = [
  'person', 'face', 'animal', 'building', 'landscape', 'tree', 'water', 'sky',
  'weapon', 'vehicle', 'furniture', 'fabric', 'metal', 'stone', 'fire', 'light source',
].join(', ');

export interface VisualFeatureSheet {
  filename?: string;
  features: ImageFeatures;              // always present (native, free)
  caption?: string;                     // BLIP-2
  objects?: DetectedObject[];           // GroundingDINO
  styleTerms?: string;                  // CLIP-interrogator
  styleVector?: number[];               // CLIP embedding
  degraded: string[];                   // which hosted signals failed
}

export interface FeatureSheetOptions {
  /** Run the paid hosted models (BLIP-2/GDINO/CLIP). Default true. When false,
   *  only the free native features are computed. */
  useHostedModels?: boolean;
  filename?: string;
}

async function soft<T>(label: string, p: Promise<T>, degraded: string[]): Promise<T | undefined> {
  try { return await p; }
  catch (e) { console.error(`[feature-sheet] ${label} failed:`, (e as Error).message); degraded.push(label); return undefined; }
}

export async function buildVisualFeatureSheet(
  buffer: Buffer,
  dataUri: string,
  opts: FeatureSheetOptions = {},
): Promise<VisualFeatureSheet> {
  const useHosted = opts.useHostedModels !== false && process.env.MOCK_AI !== 'true';
  const degraded: string[] = [];

  const features = await extractImageFeatures(buffer);   // native, never fails the job

  if (!useHosted) return { filename: opts.filename, features, degraded: ['hosted-models-skipped'] };

  const [caption, objects, styleTerms, styleVector] = await Promise.all([
    soft('blip2-caption',   blip2Caption(dataUri),                    degraded),
    soft('grounding-dino',  detectObjects(dataUri, CONCEPT_QUERY),    degraded),
    soft('clip-interrogator', interrogateStyle(dataUri, 'fast'),      degraded),
    soft('clip-embedding',  clipEmbedding(dataUri),                   degraded),
  ]);

  return {
    filename: opts.filename,
    features,
    caption,
    objects,
    styleTerms,
    styleVector: styleVector ?? undefined,
    degraded,
  };
}

const warmthWord = (t: number) => t < 35 ? 'cool' : t > 65 ? 'warm' : 'neutral';
const satWord    = (s: number) => s < 30 ? 'muted/desaturated' : s > 65 ? 'vivid/saturated' : 'moderately saturated';

/**
 * Turn a feature sheet into a generation-conditioning block. This is the
 * anti-copy core: it hands the model the image's QUALITIES and explicitly forbids
 * reproducing its subject, identity or framing.
 */
export function featureSheetToConditioning(sheet: VisualFeatureSheet): string {
  const f = sheet.features;
  const palette = f.palette.slice(0, 5).map(s => `${s.hex} (${s.weight}%)`).join(', ');
  const objectWords = (sheet.objects ?? []).slice(0, 8).map(o => o.label).join(', ');

  const lines = [
    'VISUAL INSPIRATION — REFERENCE QUALITIES (create anew, never copy):',
    `• Palette: ${palette || 'n/a'} — overall ${warmthWord(f.temperature)}, ${satWord(f.saturation)}.`,
    `• Light & tone: ${f.luminance.key} key, contrast ${f.luminance.std > 60 ? 'high' : f.luminance.std > 35 ? 'medium' : 'low'} (shadows ${Math.round(f.luminance.low * 100)}%, highlights ${Math.round(f.luminance.high * 100)}%).`,
    `• Detail/texture level: ${f.edgeDensity >= 60 ? 'high, intricate' : f.edgeDensity >= 30 ? 'moderate' : 'clean, minimal'}.`,
    `• Compositional weight: ${f.composition.focus}; orientation ${f.orientation}.`,
    sheet.styleTerms ? `• Medium & style cues: ${sheet.styleTerms.slice(0, 400)}` : '',
    objectWords ? `• Element vocabulary present (for atmosphere, NOT to copy): ${objectWords}` : '',
    sheet.caption ? `• The reference reads as: "${sheet.caption.slice(0, 220)}" — echo its MOOD, not its content.` : '',
    '',
    'HARD RULE: Produce an ORIGINAL image for THIS book\'s scene. Match the palette,',
    'light, mood, medium and level of finish above. Do NOT reproduce the reference\'s',
    'subject, characters, faces, poses or framing. Inspiration, never a copy or trace.',
  ];
  return lines.filter(Boolean).join('\n');
}

/** Merge several references\' conditioning into one canon inspiration brief. */
export function combineConditioning(sheets: VisualFeatureSheet[]): string {
  if (sheets.length === 0) return '';
  return sheets
    .map((s, i) => `── Reference ${i + 1}${i === 0 ? ' (CANON — leads the style)' : ''} ──\n${featureSheetToConditioning(s)}`)
    .join('\n\n');
}
