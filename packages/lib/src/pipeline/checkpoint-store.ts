/**
 * checkpoint-store.ts — Per-stage durable memoization for resumable jobs.
 *
 * THE PROBLEM IT SOLVES
 * A generation is a chain of expensive stages (each one is a model
 * call that costs money and minutes). If the server crashes mid-chain, re-running
 * the job from scratch wastes everything already computed — and charges the AI
 * bill twice. The user asked for exactly this: "repetir todo, pero aprovechando
 * la información que se ha desarrollado hasta el momento que se ha detenido."
 *
 * HOW IT WORKS
 * Each stage is wrapped in `checkpoint(jobId, stageName, () => ...)`. The first
 * time a stage runs, its result is written to disk under the durable data dir
 * (see storage-paths.ts — in production, point it at a persistent volume). If the job is
 * re-driven after a crash, `checkpoint()` finds the saved result and returns it
 * WITHOUT re-running the stage. So a re-run replays instantly up to the point it
 * died, then continues with fresh work from there.
 *
 * CONSTRAINTS
 * • Results must be JSON-serializable (analysis objects, strings, image URLs —
 *   all fine; raw Buffers are not — store those as base64 strings if needed).
 * • Checkpoints are keyed by jobId, so re-driving the SAME job reuses them. A
 *   brand-new job starts clean.
 * • Call `clearCheckpoints(jobId)` once the job is fully done to reclaim space.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { dataPath } from './storage-paths';

const CHECKPOINT_ROOT = dataPath('filmlink-checkpoints');

function jobDir(jobId: string): string {
  const safe = jobId.replace(/[^a-zA-Z0-9_-]/g, '');
  return join(CHECKPOINT_ROOT, safe);
}

function stagePath(jobId: string, stage: string): string {
  const safe = stage.replace(/[^a-zA-Z0-9_-]/g, '');
  return join(jobDir(jobId), `${safe}.json`);
}

/** Returns the saved result for a stage, or undefined if it hasn't run yet. */
function load<T>(jobId: string, stage: string): T | undefined {
  try {
    const path = stagePath(jobId, stage);
    if (!existsSync(path)) return undefined;
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as { result: T };
    return parsed.result;
  } catch (err) {
    // A corrupt checkpoint should never break the job — just recompute.
    console.error(`[checkpoint] Failed to read ${jobId}/${stage}:`, (err as Error).message);
    return undefined;
  }
}

function save<T>(jobId: string, stage: string, result: T): void {
  try {
    const dir = jobDir(jobId);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(stagePath(jobId, stage), JSON.stringify({ result, savedAt: Date.now() }), 'utf-8');
  } catch (err) {
    // Failing to persist a checkpoint is non-fatal: worst case we recompute on
    // a future crash. Never let it abort the actual generation.
    console.error(`[checkpoint] Failed to save ${jobId}/${stage}:`, (err as Error).message);
  }
}

/**
 * Run `fn` for a named stage, memoized durably per job.
 *
 * • If this stage already completed in a previous (crashed) run of the same
 *   jobId, its saved result is returned immediately — `fn` is NOT called.
 * • Otherwise `fn` runs, its result is persisted, and then returned.
 *
 * @param jobId  the durable job id (same id across a re-drive)
 * @param stage  a stable name for this step, unique within the job
 * @param fn     the expensive work to run once
 */
export async function checkpoint<T>(jobId: string, stage: string, fn: () => Promise<T>): Promise<T> {
  const cached = load<T>(jobId, stage);
  if (cached !== undefined && cached !== null) {
    console.log(`[checkpoint] reuse ${jobId}/${stage} (skipped re-run)`);
    return cached;
  }
  const result = await fn();
  // Never checkpoint a failure (null/undefined): a re-run must retry it, not
  // replay the empty result forever.
  if (result !== null && result !== undefined) save(jobId, stage, result);
  return result;
}

/** True if a stage has a saved result (useful for progress reporting). */
export function hasCheckpoint(jobId: string, stage: string): boolean {
  return existsSync(stagePath(jobId, stage));
}

/** Remove all checkpoints for a job. Call once the job is fully complete. */
export function clearCheckpoints(jobId: string): void {
  try {
    const dir = jobDir(jobId);
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  } catch (err) {
    console.error(`[checkpoint] Failed to clear ${jobId}:`, (err as Error).message);
  }
}
