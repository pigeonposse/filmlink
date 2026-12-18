/**
 * image-understanding.ts — the model-driven tier of visual extraction.
 *
 * The heavy CV/VLM stacks the brief lists (BLIP-2, GroundingDINO, SAM, CLIP) are
 * Python/GPU projects; in this Node/serverless app they run through their
 * PROVIDER-HOSTED versions (pinned). Each returns MEASUREMENTS or TEXT about the
 * image — a caption, object list, style terms, a style embedding — never the
 * image itself. This is the "read the picture, don't clone it" data layer.
 *
 * All calls fail soft: a missing signal degrades the feature sheet, it never
 * aborts the illustration job.
 */

import { createRuntime, isRuntimeConfigured } from '@/lib/providers/runtime';

const runtime = createRuntime();

// Pinned versions (resolved live from the provider API).
const M_BLIP2   = 'andreasjansson/blip-2:f677695e5e89f8b236e52ecd1d3f01beb44c34606419bcc19345e046d8f786f9';
const M_GDINO   = 'adirik/grounding-dino:efd10a8ddc57ea28773327e881ce95e20cc1d734c589f7dd01d2036921ed78aa';
const M_CLIPINT = 'pharmapsychotic/clip-interrogator:8151e1c9f47e696fa316146a2e35812ccf79cfc9eba05b11c7f450155102af70';
const M_CLIPFTS = 'andreasjansson/clip-features:75b33f253f7714a281ad3e9b28f63e3232d583716ef6718f2e46641077ea040a';

type Model = `${string}/${string}:${string}`;

function asText(o: unknown): string {
  if (o == null) return '';
  if (Array.isArray(o)) return o.map(asText).join('');
  if (typeof o === 'string') return o;
  if (typeof o === 'object') return JSON.stringify(o);
  return String(o);
}

/** BLIP-2 — a rich natural-language caption of the whole image. */
export async function blip2Caption(imageUri: string): Promise<string> {
  const out = await runtime.run(M_BLIP2 as Model, { input: { image: imageUri, caption: true } });
  return asText(out).trim();
}

/** BLIP-2 VQA — ask a specific question about the image (materials, mood, era…). */
export async function blip2Ask(imageUri: string, question: string): Promise<string> {
  const out = await runtime.run(M_BLIP2 as Model, { input: { image: imageUri, question, caption: false } });
  return asText(out).trim();
}

export interface DetectedObject { label: string; confidence: number; box?: [number, number, number, number] }

/**
 * GroundingDINO — text-grounded object detection. `query` is a comma-separated
 * list of concepts to look for; returns the ones actually present, with boxes.
 */
export async function detectObjects(imageUri: string, query: string): Promise<DetectedObject[]> {
  const out = await runtime.run(M_GDINO as Model, {
    input: { image: imageUri, query, box_threshold: 0.25, text_threshold: 0.25, show_visualisation: false },
  }) as unknown;

  // Output shape varies by version; normalise defensively.
  const raw = out as { detections?: unknown[] } | unknown[] | null;
  const list = Array.isArray(raw) ? raw : (raw?.detections ?? []);
  const objs: DetectedObject[] = [];
  for (const d of list as Record<string, unknown>[]) {
    if (!d || typeof d !== 'object') continue;
    const label = String(d.label ?? d.class ?? d.name ?? '').trim();
    if (!label) continue;
    const confidence = Number(d.confidence ?? d.score ?? 0);
    const bb = (d.bbox ?? d.box ?? d.boundingBox) as number[] | undefined;
    objs.push({ label, confidence, box: Array.isArray(bb) && bb.length === 4 ? bb as [number, number, number, number] : undefined });
  }
  return objs.sort((a, b) => b.confidence - a.confidence);
}

/**
 * CLIP-Interrogator — the style/medium/artist descriptors CLIP associates with
 * the image. Pure style signal (medium, technique, mood terms), no subject copy.
 */
export async function interrogateStyle(imageUri: string, mode: 'fast' | 'best' = 'fast'): Promise<string> {
  const out = await runtime.run(M_CLIPINT as Model, {
    input: { image: imageUri, mode, clip_model_name: 'ViT-L-14/openai' },
  });
  return asText(out).trim();
}

/**
 * CLIP image embedding — a numeric STYLE VECTOR for measuring similarity without
 * reproducing anything. Used to compare references and audit that a generated
 * image shares the reference's feel (not its pixels).
 */
export async function clipEmbedding(imageUri: string): Promise<number[] | null> {
  const out = await runtime.run(M_CLIPFTS as Model, { input: { inputs: imageUri } }) as unknown;
  const arr = out as Array<{ embedding?: number[] }> | { embedding?: number[] } | null;
  if (Array.isArray(arr)) return arr[0]?.embedding ?? null;
  return arr?.embedding ?? null;
}

/** Cosine similarity between two CLIP vectors (−1…1). For inspire-not-copy audits. */
export function cosineSimilarity(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}
