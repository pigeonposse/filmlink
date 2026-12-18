/**
 * audiobook-direction.ts — narration direction from genre + tension peaks.
 *
 * A great audiobook is not read flat: tense scenes are voiced differently from
 * calm ones. One AI pass reads the book's genre and rates each chapter's
 * dramatic tension; those ratings map to ElevenLabs voice settings so the
 * narration carries the essence of the work — steadier and warmer in calm
 * passages, more charged and variable at the peaks.
 *
 * ElevenLabs mapping:
 *   • stability — LOWER = more expressive/variable (peaks), HIGHER = steadier.
 *   • speed     — a touch quicker at action peaks, a touch slower in solemn lows.
 */

import { callClaudeJSON } from '@/lib/services/ai-client';
import { emotionArc } from '@/lib/utils/emotion-arc';
import type { StructuredBook } from '@/lib/utils/book-structure';

export interface ChapterDirection {
  index: number;
  tension: number;    // 0-100
  mood: string;
  stability: number;  // ElevenLabs stability for this chapter
  speed: number;      // ElevenLabs speed for this chapter
}

export interface AudiobookDirection {
  genre: string;
  overall_tone: string;
  chapters: ChapterDirection[];
}

/** Map a 0-100 tension to expressive voice settings. */
function settingsFor(tension: number): { stability: number; speed: number } {
  const t = Math.max(0, Math.min(100, tension)) / 100;
  // Peaks → lower stability (0.30) for drama; calm → higher (0.62) for steadiness.
  const stability = Number((0.62 - t * 0.32).toFixed(2));
  // Subtle pace lift at peaks (0.98 → 1.06); nothing jarring.
  const speed = Number((0.98 + t * 0.08).toFixed(2));
  return { stability, speed };
}

const DEFAULT_STABILITY = 0.5;
const DEFAULT_SPEED = 1;

export async function buildDirection(book: StructuredBook): Promise<AudiobookDirection> {
  const chapterBriefs = book.chapters.map((c, i) =>
    `#${i} "${c.title}": ${c.body.slice(0, 200).replace(/\s+/g, ' ')}`,
  ).join('\n').slice(0, 12000);

  try {
    const res = await callClaudeJSON<{ genre: string; overall_tone: string; chapters: { index: number; tension: number; mood: string }[] }>({
      label: 'audiobook/direction',
      max_tokens: 3000,
      prompt: `You are an audiobook director. From the book's chapters (title + opening) below,
identify the GENRE, the overall narration tone, and rate EACH chapter's dramatic
TENSION from 0 (calm/expository) to 100 (peak action/dread/climax), with a one-word mood.

CHAPTERS:
${chapterBriefs}

Return ONLY valid JSON:
{ "genre": "", "overall_tone": "how the narrator should carry the whole book", "chapters": [ { "index": 0, "tension": 0, "mood": "" } ] }`,
    });

    const byIndex = new Map((res.chapters ?? []).map(c => [c.index, c]));
    const chapters: ChapterDirection[] = book.chapters.map((_, i) => {
      const c = byIndex.get(i);
      const tension = typeof c?.tension === 'number' ? c.tension : 40;
      const s = settingsFor(tension);
      return { index: i, tension, mood: c?.mood ?? '', ...s };
    });
    return { genre: res.genre ?? '', overall_tone: res.overall_tone ?? '', chapters };
  } catch (e) {
    // The model is unavailable, but the book still has a measurable emotional
    // shape. Narrating every chapter at the same neutral setting is the one
    // outcome worth avoiding: a flat two-hour read is what makes an audiobook
    // sound machine-made. The lexicon arc is cruder than the model's reading
    // and infinitely better than nothing.
    console.warn('[audiobook] direction analysis failed — falling back to the measured emotional arc:', (e as Error).message);
    const arc = emotionArc(book.chapters.map((c, i) => ({ label: c.title || `#${i}`, text: c.body })));
    const byLabel = new Map(arc.points.map(p => [p.label, p]));

    return {
      genre: '', overall_tone: '',
      chapters: book.chapters.map((c, i) => {
        const p = byLabel.get(c.title || `#${i}`);
        // Arousal IS tension for delivery purposes: how charged the passage is,
        // regardless of whether the charge is joy or dread.
        const tension = p ? p.arousal : 40;
        return { index: i, tension, mood: '', ...settingsFor(tension) };
      }),
    };
  }
}
