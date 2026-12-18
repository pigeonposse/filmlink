/**
 * tts-client.ts — text-to-speech via ElevenLabs v3 on the provider.
 *
 * ElevenLabs is a COMMERCIALLY-licensed provider (unlike Coqui XTTS, whose model
 * licence forbids commercial use) — safe to sell audio generated with it.
 *
 * The model takes `previous_text` / `next_text` so consecutive chunks keep one
 * continuous intonation — the key to stitching a whole novel without seams.
 * Output is one audio clip per call; the audiobook pipeline concatenates them.
 */

import { createRuntime, isRuntimeConfigured } from '@/lib/providers/runtime';

const runtime = createRuntime();

const TTS_MODEL = (process.env.FILMLINK_TTS_MODEL ?? 'elevenlabs/v3') as `${string}/${string}`;

/** Map our short language hint to ElevenLabs' language_code. */
export function ttsLanguageCode(lang: string): string {
  const l = (lang || 'en').slice(0, 2).toLowerCase();
  return l;
}

async function outputToBuffer(output: unknown): Promise<Buffer> {
  // The provider returns a FileOutput (has .url()/.blob()) or a URL string.
  const o = output as { url?: () => string | URL; blob?: () => Promise<Blob> } | string | string[];
  if (Array.isArray(o)) return outputToBuffer(o[0]);
  if (typeof o === 'string') {
    const res = await fetch(o);
    return Buffer.from(await res.arrayBuffer());
  }
  if (o && typeof o.blob === 'function') {
    const b = await o.blob();
    return Buffer.from(await b.arrayBuffer());
  }
  if (o && typeof o.url === 'function') {
    const res = await fetch(String(o.url()));
    return Buffer.from(await res.arrayBuffer());
  }
  throw new Error('Unexpected TTS output shape from the model runtime.');
}

export interface TtsChunkOptions {
  text: string;
  voice?: string;
  languageCode: string;
  previousText?: string;   // tail of the previous chunk (intonation continuity)
  nextText?: string;       // head of the next chunk
  stability?: number;      // 0-1, default 0.5
  speed?: number;          // default 1
}

const MAX_RETRIES = 2;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Synthesize ONE chunk of narration → audio buffer (mp3). */
export async function synthesizeChunk(opts: TtsChunkOptions): Promise<Buffer> {
  if (!isRuntimeConfigured()) {
    throw new Error('Missing model runner — cannot generate audio.');
  }
  const input: Record<string, unknown> = {
    prompt:        opts.text,
    language_code: opts.languageCode,
    stability:     opts.stability ?? 0.5,
    speed:         opts.speed ?? 1,
  };
  if (opts.voice)        input.voice        = opts.voice;
  if (opts.previousText) input.previous_text = opts.previousText.slice(-500);
  if (opts.nextText)     input.next_text     = opts.nextText.slice(0, 500);

  let lastErr = '';
  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    try {
      const output = await runtime.run(TTS_MODEL, { input });
      return await outputToBuffer(output);
    } catch (err) {
      lastErr = (err as Error).message ?? String(err);
      if (/402|insufficient credit|401|unauthorized|invalid/i.test(lastErr) || attempt > MAX_RETRIES) break;
      await sleep(1500 * attempt);
    }
  }
  throw new Error(`TTS failed (${TTS_MODEL}): ${lastErr}`);
}

/**
 * Split a long text into TTS-sized chunks at sentence boundaries so no single
 * request is too large and prosody stays natural.
 */
export function chunkForTts(text: string, maxChars = 2400): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];
  // Word-by-word packing: never drops content (a previous sentence-regex
  // version silently lost text with no terminal punctuation), and prefers to
  // break right after sentence-ending punctuation once the chunk is fairly full.
  const words = clean.split(' ');
  const chunks: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && cur.length + 1 + w.length > maxChars) { chunks.push(cur); cur = ''; }
    cur += (cur ? ' ' : '') + w;
    if (cur.length >= maxChars * 0.8 && /[.!?…]["”)]?$/.test(w)) { chunks.push(cur); cur = ''; }
  }
  if (cur) chunks.push(cur);
  return chunks;
}
