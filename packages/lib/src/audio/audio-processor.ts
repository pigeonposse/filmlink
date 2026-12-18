/**
 * audio-processor.ts — mastering and packaging, via ffmpeg.
 *
 * WHAT A REAL AUDIOBOOK NEEDS, AND WHY THIS FILE LOOKS LIKE IT DOES
 *
 *   • Chapters are separated by SILENCE, not crossfaded. An earlier version
 *     crossfaded chapter joins, which is a music technique: it bleeds the last
 *     words of one chapter into the first words of the next. A listener needs a
 *     beat of silence to register that a chapter ended.
 *   • Loudness is normalized PER CHAPTER and then across the finished book.
 *     Normalizing only the whole file leaves a quiet chapter quiet — the single
 *     most common complaint about machine-made audiobooks.
 *   • The deliverable carries ID3 metadata and, when ffmpeg can produce it, an
 *     M4B with real chapter markers. M4B is the format Audible, Apple Books and
 *     every serious audiobook player expect; a bare MP3 with no marks is a file,
 *     not an audiobook.
 *
 * ffmpeg is not guaranteed on every host, so availability is detected once and
 * everything DEGRADES GRACEFULLY: without it the clips are concatenated raw
 * (still playable) and the result is flagged unmastered rather than failing.
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { createHash } from 'crypto';

const run = promisify(execFile);

let ffmpegChecked = false;
let ffmpegOk = false;
let ffprobeOk = false;

async function detect(bin: string): Promise<boolean> {
  try { await run(bin, ['-version']); return true; } catch { return false; }
}

export async function ffmpegAvailable(): Promise<boolean> {
  if (!ffmpegChecked) {
    [ffmpegOk, ffprobeOk] = await Promise.all([detect('ffmpeg'), detect('ffprobe')]);
    ffmpegChecked = true;
    console.log(`[audio] ffmpeg ${ffmpegOk ? 'available' : 'NOT available (raw-concat fallback)'}, ffprobe ${ffprobeOk ? 'available' : 'absent'}`);
  }
  return ffmpegOk;
}

/** SHA-256 integrity checksum of an audio buffer. */
export function checksum(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

/** Duration in seconds: exact via ffprobe, else estimated from a 128 kbps CBR. */
export async function audioDuration(buf: Buffer): Promise<number> {
  await ffmpegAvailable();
  if (ffprobeOk) {
    const dir = mkdtempSync(join(tmpdir(), 'abk-dur-'));
    try {
      const f = join(dir, 'a.mp3'); writeFileSync(f, buf);
      const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', f]);
      const d = parseFloat(stdout.trim());
      if (isFinite(d) && d > 0) return d;
    } catch { /* fall through */ } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  return Math.round(buf.length / 16000); // 128 kbps ≈ 16 000 bytes/s
}

export function mmss(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(r).padStart(2, '0')}`;
}

/** Concatenate a chapter's chunk clips into one continuous chapter buffer. */
export async function concatChunks(chunks: Buffer[]): Promise<Buffer> {
  const clips = chunks.filter(b => b && b.length);
  if (clips.length === 0) return Buffer.alloc(0);
  if (clips.length === 1) return clips[0];
  if (!(await ffmpegAvailable())) return Buffer.concat(clips);
  const dir = mkdtempSync(join(tmpdir(), 'abk-cat-'));
  try {
    const list: string[] = [];
    clips.forEach((c, i) => { const f = join(dir, `c${i}.mp3`); writeFileSync(f, c); list.push(`file '${f}'`); });
    const listFile = join(dir, 'list.txt'); writeFileSync(listFile, list.join('\n'));
    const out = join(dir, 'out.mp3');
    await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', out],
      { maxBuffer: 1024 * 1024 * 64 });
    return readFileSync(out);
  } catch (e) {
    console.warn('[audio] concat via ffmpeg failed, raw-concat fallback:', (e as Error).message);
    return Buffer.concat(clips);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/**
 * Even out one chapter to the audiobook loudness target.
 *
 * Done per chapter, before assembly, so a chapter the engine happened to render
 * quietly is lifted to match its neighbours instead of staying quiet inside an
 * otherwise correctly-normalized book.
 */
export async function normalizeChapter(buf: Buffer): Promise<Buffer> {
  if (!buf.length || !(await ffmpegAvailable())) return buf;
  const dir = mkdtempSync(join(tmpdir(), 'abk-norm-'));
  try {
    const inp = join(dir, 'in.mp3'), out = join(dir, 'out.mp3');
    writeFileSync(inp, buf);
    await run('ffmpeg', ['-y', '-i', inp, '-af', 'loudnorm=I=-18:TP=-2:LRA=11',
      '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', out], { maxBuffer: 1024 * 1024 * 64 });
    return readFileSync(out);
  } catch (e) {
    console.warn('[audio] chapter normalize failed, using raw chapter:', (e as Error).message);
    return buf;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** A block of digital silence, used to space chapters and to follow a title. */
export async function silence(ms: number): Promise<Buffer> {
  if (ms <= 0 || !(await ffmpegAvailable())) return Buffer.alloc(0);
  const dir = mkdtempSync(join(tmpdir(), 'abk-sil-'));
  try {
    const out = join(dir, 's.mp3');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono',
      '-t', (ms / 1000).toFixed(3), '-c:a', 'libmp3lame', '-b:a', '128k', out]);
    return readFileSync(out);
  } catch { return Buffer.alloc(0); } finally { rmSync(dir, { recursive: true, force: true }); }
}

export interface BookMetadata {
  title: string;
  author: string;
  genre?: string;
  year?: string;
}

export interface ChapterMark {
  title: string;
  start_s: number;
  end_s: number;
}

/**
 * Assemble the finished book: chapters joined by real silence, loudness settled
 * across the whole file, gentle top/tail fades, and ID3 metadata written in.
 */
export async function assembleBook(
  chapters: Buffer[],
  meta: BookMetadata,
  gapMs = 1500,
): Promise<Buffer> {
  const clips = chapters.filter(b => b && b.length);
  if (clips.length === 0) return Buffer.alloc(0);
  if (!(await ffmpegAvailable())) return Buffer.concat(clips);

  const gap = await silence(gapMs);
  const spaced: Buffer[] = [];
  clips.forEach((c, i) => {
    spaced.push(c);
    if (i < clips.length - 1 && gap.length) spaced.push(gap);
  });

  const dir = mkdtempSync(join(tmpdir(), 'abk-book-'));
  try {
    const list: string[] = [];
    spaced.forEach((c, i) => { const f = join(dir, `p${i}.mp3`); writeFileSync(f, c); list.push(`file '${f}'`); });
    const listFile = join(dir, 'list.txt'); writeFileSync(listFile, list.join('\n'));
    const out = join(dir, 'book.mp3');

    await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listFile,
      '-af', 'loudnorm=I=-18:TP=-2:LRA=11,afade=t=in:st=0:d=0.8',
      '-metadata', `title=${meta.title}`,
      '-metadata', `artist=${meta.author}`,
      '-metadata', `album=${meta.title}`,
      '-metadata', `genre=${meta.genre ?? 'Audiobook'}`,
      '-metadata', `date=${meta.year ?? new Date().getFullYear()}`,
      '-metadata', 'comment=Produced by filmlink',
      '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', out],
      { maxBuffer: 1024 * 1024 * 256 });
    return readFileSync(out);
  } catch (e) {
    console.warn('[audio] book assembly failed, raw-concat fallback:', (e as Error).message);
    return Buffer.concat(spaced);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Escape a value for ffmpeg's FFMETADATA format. */
const esc = (s: string) => s.replace(/([=;#\\\n])/g, '\\$1');

/**
 * Package the book as M4B with chapter markers — the format audiobook players
 * expect, and what lets a listener jump to "Chapter 7" or resume where they
 * stopped. Returns null when ffmpeg cannot produce it, so callers can simply
 * ship the MP3 instead of failing.
 */
export async function packageM4b(
  mp3: Buffer,
  meta: BookMetadata,
  marks: ChapterMark[],
): Promise<Buffer | null> {
  if (!mp3.length || !(await ffmpegAvailable())) return null;
  const dir = mkdtempSync(join(tmpdir(), 'abk-m4b-'));
  try {
    const inp = join(dir, 'in.mp3'); writeFileSync(inp, mp3);

    const lines = [
      ';FFMETADATA1',
      `title=${esc(meta.title)}`,
      `artist=${esc(meta.author)}`,
      `album=${esc(meta.title)}`,
      `genre=${esc(meta.genre ?? 'Audiobook')}`,
      'media_type=2',                                   // 2 = audiobook
    ];
    for (const m of marks) {
      lines.push('[CHAPTER]', 'TIMEBASE=1/1000',
        `START=${Math.max(0, Math.round(m.start_s * 1000))}`,
        `END=${Math.max(1, Math.round(m.end_s * 1000))}`,
        `title=${esc(m.title)}`);
    }
    const metaFile = join(dir, 'meta.txt');
    writeFileSync(metaFile, lines.join('\n') + '\n');

    const out = join(dir, 'book.m4b');
    await run('ffmpeg', ['-y', '-i', inp, '-i', metaFile, '-map_metadata', '1',
      '-c:a', 'aac', '-b:a', '64k', '-ar', '44100', '-f', 'mp4', out],
      { maxBuffer: 1024 * 1024 * 256 });
    return readFileSync(out);
  } catch (e) {
    console.warn('[audio] M4B packaging failed, MP3 only:', (e as Error).message);
    return null;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
