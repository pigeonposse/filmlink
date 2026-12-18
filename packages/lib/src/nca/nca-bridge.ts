/**
 * NCA-BRIDGE.TS — Novel Comic Analyzer Bridge
 * Adapted from CTH Bridge architecture by Alejo Malia
 *
 * Connects the LLM parsing layer to the NCA core engine.
 * Implements the IDataAdapter pattern: any LLM output adapter
 * can feed into the engine without modifying the kernel.
 *
 * CHUNKED PROCESSING:
 *   The full manuscript is split into overlapping chunks of ~28k chars.
 *   Each chunk is parsed independently with its global narrative position
 *   (so Claude knows whether it's reading the setup, climax, etc.).
 *   All segments are merged and assigned global indices.
 *   This allows analysing novels of any length — the NCA then selects
 *   the best 30 pages from the full segment pool.
 */

import { callClaude }                 from '@/lib/services/ai-client';
import { parseJSON }                  from '@/lib/utils/parse-json';
import type { ParsedSegment, NarrativePhase } from './nca-types';
import { NCA_PHASES } from './nca-types';

// ── IDataAdapter ──────────────────────────────────────────────────────────────

export interface INovelAdapter {
  adapt(rawInput: string): Promise<ParsedSegment[]>;
}

// ── Chunking helpers ──────────────────────────────────────────────────────────

/**
 * Splits text into overlapping chunks.
 * Overlap ensures context continuity across chunk boundaries.
 */
function chunkText(text: string, chunkSize = 28000, overlap = 4000): string[] {
  if (text.length <= chunkSize) return [text];

  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end));
    if (end >= text.length) break;
    start = end - overlap;
  }

  return chunks;
}

/**
 * Maps a chunk's global position (0–1) to its narrative phase.
 * This overrides Claude's local phase guess with the correct global position.
 */
function globalPhaseFromPosition(position: number): NarrativePhase {
  if (position < 0.15) return 'setup';
  if (position < 0.45) return 'rising';
  if (position < 0.65) return 'climax';
  if (position < 0.85) return 'falling';
  return 'resolution';
}

// ── Per-chunk parser ──────────────────────────────────────────────────────────

async function parseChunk(
  chunkText: string,
  chunkIndex:  number,
  totalChunks: number,
  maxSegments: number,
): Promise<Omit<ParsedSegment, 'index'>[]> {
  // Global position tells Claude where in the story arc this chunk sits
  const globalPos   = totalChunks === 1 ? 0.5 : chunkIndex / (totalChunks - 1);
  const phaseHint   = globalPhaseFromPosition(globalPos);
  const chunkLabel  = `${chunkIndex + 1}/${totalChunks}`;

  const systemPrompt =
    `You are a literary analyst and comic book story architect.\n` +
    `You are processing chunk ${chunkLabel} of a novel.\n` +
    `This chunk represents the "${phaseHint}" phase of the overall story arc.\n\n` +
    `Parse the text into discrete narrative segments suitable for comic panel layout.\n\n` +
    `For each segment, extract:\n` +
    `- rawText: the exact excerpt (2–5 sentences)\n` +
    `- characters: array of named characters present\n` +
    `- location: the scene setting\n` +
    `- isDialogue: true if the segment is primarily dialogue\n` +
    `- hasAction: true if there is physical action, movement, or confrontation\n` +
    `- emotionalKeywords: up to 8 keywords for emotional tone\n` +
    `- estimatedPhase: use "${phaseHint}" (this chunk's global phase) — only deviate for a clearly distinct local beat\n\n` +
    `Constraints:\n` +
    `- Maximum ${maxSegments} segments for this chunk\n` +
    `- Do NOT invent events or characters not in the text\n` +
    `- Respond ONLY with valid JSON array, no markdown, no explanation\n\n` +
    `[{"rawText":"...","characters":[],"location":"...","isDialogue":false,"hasAction":false,"emotionalKeywords":[],"estimatedPhase":"${phaseHint}"}]`;

  // Retry once on a failed/unparseable chunk — a dropped chunk removes a whole
  // section of the novel from the illustration candidate pool, thinning the book.
  let parsed: Partial<ParsedSegment>[] | null = null;
  for (let attempt = 1; attempt <= 2 && !parsed; attempt++) {
    try {
      const raw = await callClaude({
        system:     systemPrompt,
        prompt:     chunkText,
        max_tokens: 4500,
      });
      const candidate = parseJSON<Partial<ParsedSegment>[]>(raw);
      if (Array.isArray(candidate)) {
        parsed = candidate;
      } else {
        console.warn(`[nca-bridge] Chunk ${chunkLabel} parse failed (attempt ${attempt}/2). Raw length: ${raw.length}`);
      }
    } catch (err) {
      console.warn(`[nca-bridge] Chunk ${chunkLabel} API call failed (attempt ${attempt}/2):`, (err as Error).message);
    }
    if (!parsed && attempt < 2) await new Promise(r => setTimeout(r, 1500));
  }

  if (!parsed) {
    console.warn(`[nca-bridge] Chunk ${chunkLabel} gave up after 2 attempts — skipping.`);
    return [];
  }

  return parsed.map(s => ({
    rawText:           s.rawText           ?? '',
    characters:        s.characters        ?? [],
    location:          s.location          ?? '',
    isDialogue:        s.isDialogue        ?? false,
    hasAction:         s.hasAction         ?? false,
    emotionalKeywords: s.emotionalKeywords ?? [],
    estimatedPhase:    NCA_PHASES.includes(s.estimatedPhase as NarrativePhase)
      ? (s.estimatedPhase as NarrativePhase)
      : phaseHint,
  }));
}

// ── ClaudeNovelAdapter ────────────────────────────────────────────────────────

export class ClaudeNovelAdapter implements INovelAdapter {
  /**
   * Parses the full manuscript into segments regardless of length.
   * Splits into 28k-char chunks with 4k overlap, parses each chunk,
   * then merges and assigns global indices.
   *
   * Segments per chunk: 10 (soft cap).
   * A 100-page novel (~250k chars) → ~9 chunks → ~90 segments → NCA picks top 30.
   * A 400-page novel (~1M chars)  → ~35 chunks → ~350 segments → NCA picks top 30.
   */
  async adapt(rawText: string): Promise<ParsedSegment[]> {
    const CHUNK_SIZE       = 28000;
    const OVERLAP          = 4000;
    const MAX_SEGS_PER_CHUNK = 10;

    const chunks      = chunkText(rawText, CHUNK_SIZE, OVERLAP);
    const totalChunks = chunks.length;

    console.log(
      `[nca-bridge] Novel: ${rawText.length.toLocaleString()} chars → ` +
      `${totalChunks} chunk(s) × ~${MAX_SEGS_PER_CHUNK} segments`
    );

    const allRaw: Omit<ParsedSegment, 'index'>[] = [];

    for (let i = 0; i < totalChunks; i++) {
      const segs = await parseChunk(chunks[i], i, totalChunks, MAX_SEGS_PER_CHUNK);
      allRaw.push(...segs);
      console.log(`[nca-bridge] Chunk ${i + 1}/${totalChunks}: ${segs.length} segments extracted`);
    }

    // Assign stable global indices
    return allRaw.map((seg, idx) => ({ ...seg, index: idx }));
  }
}
