/**
 * storage-paths.ts — Single source of truth for the durable data directory.
 *
 * Everything that must SURVIVE A SERVER CRASH (job records, the pre-payment
 * config with the user's manuscript, and per-stage checkpoints) is written
 * under one root directory. That root is configurable:
 *
 *   • Local dev          → /tmp (default) — fine, we don't need crash-durability.
 *   • Production          → set FILMLINK_DATA_DIR=/data and mount a persistent
 *                            Volume at /data. A container’s normal
 *                            filesystem (incl. /tmp) is WIPED on crash/redeploy;
 *                            only a mounted Volume persists. Pointing storage at
 *                            the Volume is what makes "click continue after a
 *                            crash" actually work — at no extra cost.
 *
 * Keeping this in one place means job-store, config-store and the checkpoint
 * store all agree on where durable state lives.
 */

import { join } from 'path';

/** Root for all crash-durable state. Override with FILMLINK_DATA_DIR in prod. */
export const DATA_DIR = process.env.FILMLINK_DATA_DIR ?? '/tmp';

/** Build a path under the durable data directory. */
export function dataPath(...segments: string[]): string {
  return join(DATA_DIR, ...segments);
}

/**
 * Where finished PDFs are written and served from. Durable too: a job that
 * completes right before a crash must still be downloadable when the user
 * returns, so the output can't live on the wiped /tmp.
 */
export const PDF_DIR = dataPath('filmlink-pdfs');
