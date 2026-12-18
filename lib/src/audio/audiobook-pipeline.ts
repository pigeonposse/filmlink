/**
 * audiobook-pipeline.ts — full-novel narration: resilient, verified, mastered.
 *
 * The whole book is narrated: an opening ("Title, by Author"), then every
 * chapter in order. Front matter (dedication, epigraph, table of contents) is
 * excluded — the structurer flags it, and a TOC heuristic here backs that up for
 * documents with no detectable index block.
 *
 * DESIGN GOALS
 *   • CORRECT — prose is normalized into speakable text before synthesis (roman
 *     numerals, years, abbreviations, regnal numbers), because a TTS engine
 *     reads glyphs, not meaning.
 *   • VERIFIED — every chapter's rendered duration is checked against the
 *     duration its word count predicts. A chapter that came back far too short
 *     means the engine truncated it, and the job fails loudly instead of
 *     shipping a book with a hole in it. This is the check that answers "is it
 *     really the complete novel?" with evidence rather than hope.
 *   • RESILIENT — each chunk is checkpointed to disk atomically the moment it
 *     succeeds. A crash or re-drive resumes at the exact chunk it stopped at;
 *     completed chunks are reused, never re-billed.
 *   • FAST — chunks are synthesized through a bounded concurrency pool. The
 *     engine's prosody continuity comes from the previous/next text passed with
 *     each request, not from call ordering, so parallelism costs nothing.
 *   • MASTERED — chapters are loudness-normalized individually and again across
 *     the book, separated by real silence, tagged, and packaged as M4B with
 *     chapter markers when ffmpeg allows.
 *
 * On a persistent server this runs as a detached background job, so a
 * multi-hour render is not bound by the HTTP request timeout.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, statSync } from 'fs';
import { join } from 'path';
import { synthesizeChunk, chunkForTts, ttsLanguageCode } from '@/lib/services/tts-client';
import {
  concatChunks, assembleBook, normalizeChapter, silence, packageM4b,
  audioDuration, checksum, mmss, ffmpegAvailable,
  type ChapterMark,
} from './audio-processor';
import { buildDirection } from './audiobook-direction';
import { normalizeForSpeech, speakableWordCount } from './tts-text';
import { dataPath } from '@/lib/pipeline/storage-paths';
import type { StructuredBook } from '@/lib/utils/book-structure';

/** Words per minute a narrator actually delivers; used to predict duration. */
const NARRATION_WPM = 150;

/** A chapter shorter than this fraction of its predicted duration is truncated. */
const MIN_DURATION_RATIO = 0.6;

/** Parallel TTS requests. Above this, the provider starts throttling. */
const CONCURRENCY = 4;

const CHAPTER_GAP_MS = 1500;   // silence between chapters
const TITLE_GAP_MS = 700;      // beat after announcing a chapter title

export interface ChapterMeta {
  index: number;
  title: string;
  duration: string;
  duration_s: number;
  expected_s: number;
  words: number;
  chunks: number;
  retry_count: number;
  checksum: string;
  stability: number;
  speed: number;
  status: 'completed' | 'suspect';
}

export interface AudiobookMeta {
  title: string;
  author: string;
  genre: string;
  language: string;
  generated_at: string;
  total_duration: string;
  total_duration_s: number;
  bitrate: string;
  format: string;
  mastered: boolean;
  /** Every chapter rendered at a plausible length for its word count. */
  verified_complete: boolean;
  words_narrated: number;
  chapters: ChapterMeta[];
}

export interface AudiobookResult {
  buffer: Buffer;              // the mastered MP3
  m4b: Buffer | null;          // chapterised M4B, when ffmpeg could build it
  meta: AudiobookMeta;
  chunks: number;
  chapters: number;
}

type Progress = (msg: string, pct: number) => void;

/** Is this chapter a table of contents / index? (must NOT be narrated). */
function isToc(ch: { title: string; body: string }): boolean {
  const t = ch.title.toLowerCase();
  if (/^\s*(table of contents|contents|índice|indice|sumario|tabla de contenidos)\s*$/.test(t)) return true;
  const lines = ch.body.split(/\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length >= 4) {
    const tocLike = lines.filter(l => /[.…]{2,}\s*\d+\s*$|\s\d{1,4}\s*$/.test(l) && l.length < 80).length;
    if (tocLike / lines.length > 0.6) return true;
  }
  return false;
}

/** Synthesize one chunk with up to 3 attempts; returns [buffer, retries]. */
async function synthChunkResilient(
  text: string, voice: string | undefined, languageCode: string,
  prev: string | undefined, next: string | undefined,
  stability: number, speed: number,
): Promise<[Buffer, number]> {
  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const buf = await synthesizeChunk({ text, voice, languageCode, previousText: prev, nextText: next, stability, speed });
      if (!buf.length) throw new Error('engine returned an empty clip');
      return [buf, attempt];
    } catch (e) {
      lastErr = (e as Error).message;
      if (/402|insufficient credit|401|unauthorized|invalid/i.test(lastErr)) break; // permanent
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  throw new Error(`chunk failed after retries: ${lastErr}`);
}

/** Run tasks with a bounded number in flight, preserving result order. */
async function pool<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results = new Array<T>(tasks.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= tasks.length) return;
      results[i] = await tasks[i]();
    }
  });
  await Promise.all(workers);
  return results;
}

export async function buildAudiobook(
  book: StructuredBook,
  jobId: string,
  opts: { voice?: string; langHint?: string } = {},
  onProgress?: Progress,
): Promise<AudiobookResult> {
  const lang = opts.langHint || book.language || 'en';
  const languageCode = ttsLanguageCode(lang);
  const workDir = dataPath(`audiobook-${jobId}`);
  mkdirSync(workDir, { recursive: true });

  onProgress?.('Analyzing genre and tension…', 4);
  const direction = await buildDirection(book);

  const narrated = book.chapters.filter(ch => ch.narrate !== false && !isToc(ch));
  if (narrated.length === 0) throw new Error('No narratable chapters were found in this document.');

  // Prose → speakable text, once, before anything is chunked or billed.
  onProgress?.('Preparing the text for narration…', 7);
  const spoken = narrated.map(ch => normalizeForSpeech(ch.body, lang));
  const chapterChunks = spoken.map(body => chunkForTts(body));

  const totalChunks = 1 + chapterChunks.reduce((s, c) => s + c.length, 0);
  let doneChunks = 0;
  const tick = (label: string) => {
    doneChunks++;
    onProgress?.(label, 9 + Math.round((doneChunks / totalChunks) * 76));
  };

  /**
   * Disk-checkpointed synth. The clip is written to a temporary name and then
   * renamed, so a crash mid-write can never leave a truncated file that a later
   * resume would happily reuse forever. A zero-byte survivor is re-generated.
   */
  async function chunkFile(name: string, gen: () => Promise<[Buffer, number]>): Promise<[Buffer, number]> {
    const p = join(workDir, name);
    if (existsSync(p)) {
      try { if (statSync(p).size > 0) return [readFileSync(p), 0]; } catch { /* regenerate */ }
    }
    const [buf, retries] = await gen();
    const tmp = `${p}.part`;
    writeFileSync(tmp, buf);
    renameSync(tmp, p);
    return [buf, retries];
  }

  // ── Opening ─────────────────────────────────────────────────────────────────
  const openingText = normalizeForSpeech(`${book.title}.${book.author ? ` By ${book.author}.` : ''}`, lang);
  const [openingBuf] = await chunkFile('opening.mp3', () =>
    synthChunkResilient(openingText, opts.voice, languageCode, undefined, chapterChunks[0]?.[0], 0.55, 1));
  tick('Narrating the opening…');

  const titleGap = await silence(TITLE_GAP_MS);

  // ── Chapters ────────────────────────────────────────────────────────────────
  const chapterBuffers: Buffer[] = [];
  const chapterMetas: ChapterMeta[] = [];

  for (let ci = 0; ci < narrated.length; ci++) {
    const ch = narrated[ci];
    const dir = direction.chapters[book.chapters.indexOf(ch)] ?? { tension: 40, mood: '', stability: 0.5, speed: 1 };
    const pieces = chapterChunks[ci];
    const chunkBufs: Buffer[] = [];
    let retriesForChapter = 0;

    // Announce the chapter title, then leave a beat before the prose starts.
    if (ch.title && !/^opening$/i.test(ch.title)) {
      const spokenTitle = normalizeForSpeech(ch.title, lang);
      const [tBuf, r] = await chunkFile(`ch${ci}_title.mp3`, () =>
        synthChunkResilient(spokenTitle + '.', opts.voice, languageCode, openingText, pieces[0], 0.6, 1));
      chunkBufs.push(tBuf);
      if (titleGap.length) chunkBufs.push(titleGap);
      retriesForChapter += r;
    }

    const bodyBufs = await pool(
      pieces.map((piece, pi) => () => chunkFile(`ch${ci}_p${pi}.mp3`, () =>
        synthChunkResilient(
          piece, opts.voice, languageCode,
          pi > 0 ? pieces[pi - 1] : ch.title,
          pi + 1 < pieces.length ? pieces[pi + 1] : undefined,
          dir.stability, dir.speed,
        )).then(res => { tick(`Narrating chapter ${ci + 1} of ${narrated.length}…`); return res; })),
      CONCURRENCY,
    );
    for (const [buf, r] of bodyBufs) { chunkBufs.push(buf); retriesForChapter += r; }

    // Assemble, then settle this chapter's loudness on its own.
    const joined = ci === 0
      ? Buffer.concat([openingBuf, await concatChunks(chunkBufs)])
      : await concatChunks(chunkBufs);
    const merged = await normalizeChapter(joined);
    writeFileSync(join(workDir, `chapter${ci}.mp3`), merged);
    chapterBuffers.push(merged);

    // Verify: did this chapter really get narrated end to end?
    const words = speakableWordCount(spoken[ci]);
    const expected = (words / NARRATION_WPM) * 60;
    const dur = await audioDuration(merged);
    const suspect = expected > 20 && dur < expected * MIN_DURATION_RATIO;
    if (suspect) {
      console.warn(`[audiobook] chapter ${ci + 1} "${ch.title}" is ${mmss(dur)} but ${words} words predict ~${mmss(expected)}`);
    }

    chapterMetas.push({
      index: ci, title: ch.title, duration: mmss(dur), duration_s: dur,
      expected_s: Math.round(expected), words,
      chunks: pieces.length, retry_count: retriesForChapter, checksum: checksum(merged),
      stability: dir.stability, speed: dir.speed,
      status: suspect ? 'suspect' : 'completed',
    });
  }

  // A truncated chapter is a defect, not a warning: say so instead of shipping
  // a book with a hole in it.
  const suspects = chapterMetas.filter(c => c.status === 'suspect');
  if (suspects.length) {
    throw new Error(
      `Narration came back short on ${suspects.length} chapter(s): ` +
      suspects.map(c => `"${c.title}" (${c.duration}, expected ~${mmss(c.expected_s)})`).join(', ') +
      '. The completed chapters are checkpointed, so re-running resumes without re-billing them.',
    );
  }

  // ── Assemble and package ────────────────────────────────────────────────────
  onProgress?.('Mastering the audiobook…', 88);
  const bookMeta = { title: book.title, author: book.author, genre: direction.genre };
  const master = await assembleBook(chapterBuffers, bookMeta, CHAPTER_GAP_MS);

  // Chapter marks follow the assembled timeline, gaps included.
  const marks: ChapterMark[] = [];
  let cursor = 0;
  chapterMetas.forEach((c, i) => {
    marks.push({ title: c.title, start_s: cursor, end_s: cursor + c.duration_s });
    cursor += c.duration_s + (i < chapterMetas.length - 1 ? CHAPTER_GAP_MS / 1000 : 0);
  });

  onProgress?.('Packaging with chapter markers…', 94);
  const m4b = await packageM4b(master, bookMeta, marks);

  const meta: AudiobookMeta = {
    title: book.title, author: book.author, genre: direction.genre, language: languageCode,
    generated_at: new Date().toISOString(),
    total_duration: mmss(cursor), total_duration_s: Math.round(cursor),
    bitrate: '128kbps', format: m4b ? 'mp3 + m4b' : 'mp3',
    mastered: await ffmpegAvailable(),
    verified_complete: true,
    words_narrated: chapterMetas.reduce((s, c) => s + c.words, 0),
    chapters: chapterMetas,
  };

  return { buffer: master, m4b, meta, chunks: totalChunks, chapters: narrated.length };
}

/**
 * Price by NARRATION LENGTH rather than word count, because that is what the
 * buyer is actually purchasing. Two hours of audio is ~18 000 words at the
 * 150 wpm a narrator delivers.
 */
export const WORDS_PER_TWO_HOURS = NARRATION_WPM * 60 * 2;   // 18 000

export function audiobookPrice(words: number): number {
  return words <= WORDS_PER_TWO_HOURS ? 39.99 : 49.99;
}
