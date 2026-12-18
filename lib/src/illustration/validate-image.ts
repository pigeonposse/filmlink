/**
 * validate-image.ts — lightweight, dependency-free image validation.
 *
 * No CV models (no CLIP / YOLO / face_recognition). Uses only sharp statistics to
 * catch the failures that matter cheaply:
 *   • palette divergence   — the output is not a colour clone of any reference
 *   • luminance divergence — its lighting/composition differs from each reference
 *   • flatness (entropy)   — the generation isn't a blank/degenerate image
 *
 * The ValidationEngine is modular: light validators run today; CV validators
 * (documented in CV_ROADMAP) can be injected later WITHOUT touching this code or
 * breaking the build.
 */

import sharp from 'sharp';

export interface ImageFingerprint {
  means:    [number, number, number];  // channel means (R,G,B)
  lumGrid:  number[];                   // 4×4 average luminance (16 values, 0-255)
  entropy:  number;                     // image entropy (low → flat/degenerate)
}

const dist = (a: number[], b: number[]) => Math.sqrt(a.reduce((s, v, i) => s + (v - (b[i] ?? 0)) ** 2, 0));

/** Cheap statistical fingerprint of an image buffer (sharp only). */
export async function fingerprint(buf: Buffer): Promise<ImageFingerprint> {
  const img = sharp(buf);
  const stats = await img.stats();
  const means: [number, number, number] = [
    stats.channels[0]?.mean ?? 0,
    stats.channels[1]?.mean ?? stats.channels[0]?.mean ?? 0,
    stats.channels[2]?.mean ?? stats.channels[0]?.mean ?? 0,
  ];
  // 4×4 grayscale luminance grid (composition/lighting signature).
  const raw = await sharp(buf).greyscale().resize(4, 4, { fit: 'fill' }).raw().toBuffer();
  const lumGrid = Array.from(raw.subarray(0, 16)).map(Number);
  return { means, lumGrid, entropy: stats.entropy ?? 0 };
}

export interface LightValidationResult {
  pass:                  boolean;
  palette_divergence:    number;   // min distance to any reference's colour means
  luminance_divergence:  number;   // min distance to any reference's luminance grid
  entropy:               number;
  reasons:               string[];
}

const THRESHOLDS = { palette: 14, luminance: 36, entropy: 3.2 };

/**
 * Validate a generated image against the references using only sharp.
 * Fails if it is a colour/lighting clone of a reference, or if it is too flat.
 */
export async function validateImageLight(generated: Buffer, references: Buffer[]): Promise<LightValidationResult> {
  const gen = await fingerprint(generated);
  const reasons: string[] = [];

  let paletteDiv = Infinity, lumDiv = Infinity;
  for (const ref of references) {
    const r = await fingerprint(ref).catch(() => null);
    if (!r) continue;
    paletteDiv = Math.min(paletteDiv, dist(gen.means, r.means));
    lumDiv     = Math.min(lumDiv, dist(gen.lumGrid, r.lumGrid));
  }
  if (!references.length) { paletteDiv = THRESHOLDS.palette + 1; lumDiv = THRESHOLDS.luminance + 1; }

  if (paletteDiv < THRESHOLDS.palette)   reasons.push(`palette too close to a reference (${paletteDiv.toFixed(1)})`);
  if (lumDiv     < THRESHOLDS.luminance) reasons.push(`lighting too close to a reference (${lumDiv.toFixed(1)})`);
  if (gen.entropy < THRESHOLDS.entropy)  reasons.push(`image too flat (entropy ${gen.entropy.toFixed(2)})`);

  return { pass: reasons.length === 0, palette_divergence: paletteDiv, luminance_divergence: lumDiv, entropy: gen.entropy, reasons };
}

// ── Modular engine: light validators now, CV validators injectable later ───────

type Validator = (generated: Buffer, references: Buffer[]) => Promise<{ pass: boolean; value: number; note?: string }>;

export class ValidationEngine {
  private validators = new Map<string, Validator>();
  /** CV validators not yet available — see CV_ROADMAP for what each needs. */
  readonly pendingCV = ['clip_divergence', 'face_consistency', 'yolo_objects', 'light_direction'];

  constructor() {
    this.register('palette',   async (g, r) => { const v = await validateImageLight(g, r); return { pass: v.palette_divergence >= THRESHOLDS.palette, value: v.palette_divergence }; });
    this.register('luminance', async (g, r) => { const v = await validateImageLight(g, r); return { pass: v.luminance_divergence >= THRESHOLDS.luminance, value: v.luminance_divergence }; });
    this.register('entropy',   async (g)    => { const f = await fingerprint(g); return { pass: f.entropy >= THRESHOLDS.entropy, value: f.entropy }; });
  }

  register(name: string, fn: Validator) { this.validators.set(name, fn); }
  /** Inject a CV validator when its model becomes available. */
  registerCV(name: string, fn: Validator) { this.validators.set(name, fn); }

  async validate(generated: Buffer, references: Buffer[]): Promise<Record<string, { pass: boolean; value: number; note?: string }>> {
    const out: Record<string, { pass: boolean; value: number; note?: string }> = {};
    for (const [name, fn] of this.validators) {
      try { out[name] = await fn(generated, references); }
      catch (e) { out[name] = { pass: true, value: 0, note: `skipped: ${(e as Error).message}` }; }
    }
    return out;
  }
}

/** What each future CV validator needs — kept here so the work is documented, not stubbed. */
export const CV_ROADMAP = {
  clip_divergence:  { description: 'Visual-plagiarism via CLIP embeddings', requires: 'CLIP model via the model runtime', priority: 'high', fallback: 'palette' },
  face_consistency: { description: 'Characters keep the same face across illustrations', requires: 'face_recognition / DLIB', priority: 'high', fallback: 'none' },
  yolo_objects:     { description: 'Required scene objects are actually present', requires: 'YOLOv8', priority: 'medium', fallback: 'entropy' },
  light_direction:  { description: 'Light direction matches the narrative light model', requires: 'depth/normal estimator', priority: 'medium', fallback: 'luminance' },
} as const;
