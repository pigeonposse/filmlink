/**
 * video-assembler.ts — stitch the shot clips into one shortfilm, via ffmpeg.
 *
 * Clips come from different model runs at (potentially) different sizes/fps, so
 * a raw concat demuxer would refuse them. We normalise every clip to a common
 * resolution/fps/codec first, then concatenate. ffmpeg availability is detected
 * once; without it the caller keeps the individual clips.
 */

import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdirSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';

const run = promisify(execFile);

let ffmpegOk: boolean | null = null;
export async function ffmpegAvailable(): Promise<boolean> {
  if (ffmpegOk !== null) return ffmpegOk;
  try { await run('ffmpeg', ['-version']); ffmpegOk = true; }
  catch { ffmpegOk = false; }
  return ffmpegOk;
}

const DIMS = { '16:9': [1280, 720], '9:16': [720, 1280] } as const;

/**
 * Concatenate clip files into one mp4. Each clip is re-encoded to a uniform
 * spec first so the join is seamless. Returns the output path.
 */
export async function concatClips(
  clipPaths: string[],
  outputDir: string,
  outName: string,
  aspect: '16:9' | '9:16' = '16:9',
  fps = 30,
): Promise<string> {
  if (clipPaths.length === 0) throw new Error('No clips to assemble.');
  if (!(await ffmpegAvailable())) throw new Error('ffmpeg is not available on this host.');
  mkdirSync(outputDir, { recursive: true });

  const [w, h] = DIMS[aspect];
  const workDir = join(outputDir, `${outName}-parts`);
  mkdirSync(workDir, { recursive: true });

  // 1. Normalise every clip (scale + pad to exact dims, uniform fps/codec).
  const normalised: string[] = [];
  for (let i = 0; i < clipPaths.length; i++) {
    if (!existsSync(clipPaths[i])) continue;
    const out = join(workDir, `n${String(i).padStart(3, '0')}.mp4`);
    await run('ffmpeg', [
      '-y', '-i', clipPaths[i],
      '-vf', `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,fps=${fps},format=yuv420p`,
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-an',
      out,
    ]);
    normalised.push(out);
  }
  if (normalised.length === 0) throw new Error('No usable clips after normalisation.');

  // 2. Concat via the demuxer (all clips now share a spec).
  const listPath = join(workDir, 'list.txt');
  writeFileSync(listPath, normalised.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
  const outPath = join(outputDir, `${outName}-shortfilm.mp4`);
  await run('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', outPath]);
  return outPath;
}
