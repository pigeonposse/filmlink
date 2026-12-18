/**
 * Job store with disk-backed persistence.
 *
 * Jobs live in an in-memory Map for fast access (and to survive hot-reloads in
 * dev), but are ALSO mirrored to /tmp/filmlink-jobs/<jobId>.json so that a job
 * survives a server restart. Without this, a restart mid-job orphaned every
 * in-flight poll and every finished download — the user saw a job that simply
 * vanished. getJob() transparently rehydrates from disk on a cache miss.
 *
 * In production: replace the disk layer with Redis or Supabase.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { dataPath } from './storage-paths';

const JOB_DIR = dataPath('filmlink-jobs');

function jobPath(jobId: string): string {
  // jobId is a server-generated UUID, but guard against path traversal anyway.
  const safe = jobId.replace(/[^a-zA-Z0-9_-]/g, '');
  return join(JOB_DIR, `${safe}.json`);
}

function persist(job: JobRecord): void {
  try {
    if (!existsSync(JOB_DIR)) mkdirSync(JOB_DIR, { recursive: true });
    writeFileSync(jobPath(job.jobId), JSON.stringify(job), 'utf-8');
  } catch (err) {
    console.error(`[job-store] Failed to persist job ${job.jobId}:`, (err as Error).message);
  }
}

function loadFromDisk(jobId: string): JobRecord | undefined {
  try {
    const path = jobPath(jobId);
    if (!existsSync(path)) return undefined;
    return JSON.parse(readFileSync(path, 'utf-8')) as JobRecord;
  } catch (err) {
    console.error(`[job-store] Failed to read job ${jobId} from disk:`, (err as Error).message);
    return undefined;
  }
}

// ── Illustration metadata stored per-image ────────────────────────────────────

export interface IllustrationRecord {
  index:            number;   // 1-based
  pageReference:    number;   // estimated novel page
  imageUrl:         string;
  sceneDescription: string;
}

// ── Multiple download links per job ──────────────────────────────────────────

export interface JobDownloads {
  /** A report delivered in the format the author chooses: PDF, Word, or both in one zip */
  pdf?:  string;
  /** which of the three the author is advised to take (reports: PDF; documents to keep editing: Word) */
  recommended?: 'pdf' | 'docx' | 'both';
  docx?: string;
  both?: string;
  /** Assembled illustrated novel PDF */
  novelPdf?:    string;
  /** Fully laid-out film dossier PDF (pro maquetador) */
  dossierProPdf?: string;
  /** Camera & lighting setup report PDF */
  cameraLightingPdf?: string;
  /** Illustration bundle (ZIP of images named by chapter/page) */
  illustrationsZip?: string;
  /** A single illustration image (when only one was generated) */
  illustration?: string;
  /** Analysis or story-development report PDF */
  reportPdf?:   string;
  /** Comic book PDF */
  comicPdf?:    string;
  /** Screenplay analysis report PDF */
  analysisPdf?: string;
  /** Completion guide PDF (novel or screenplay) */
  guidePdf?:    string;
  /** Poem collection analysis PDF */
  poemAnalysisPdf?: string;
  /** Illustrated poem collection PDF */
  poemIllustrationsPdf?: string;
  /** Article illustrations PDF */
  articleIllustrationsPdf?: string;
  /** Film project dossier PDF */
  dossierPdf?: string;
  /** Worldbuilding encyclopedia (world bible) PDF */
  encyclopediaPdf?: string;
  /** Sequel / trilogy continuation report PDF */
  sequelReportPdf?: string;
  /** TV series bible PDF */
  tvSeriesPdf?: string;
  /** Documentary project dossier PDF */
  docuProjectPdf?: string;
  /** Production budget & schedule plan PDF */
  prodPlanPdf?: string;
  /** Moodboard-to-story bible PDF */
  moodboardStoryPdf?: string;
  /** Film colour book PDF (Palette Creator) */
  palettePdf?: string;
  /** Book launch campaign PDF */
  bookLaunchPdf?: string;
  /** Formatted EPUB ebook */
  ebookEpub?: string;
  /** Assembled audiobook MP3 */
  audiobookMp3?: string;
  audiobookM4b?: string;
  storyboardPdf?: string;
  coloredScript?: string;
  /** Podcast bible PDF */
  podcastBiblePdf?: string;
}

export interface JobRecord {
  jobId:            string;
  status:           string;
  statusMessage:    string;
  progress:         number;
  previewUrls:      string[];
  /** Rich download links (novel PDF, report PDF). */
  downloads:        JobDownloads;
  /** sentences about the author's own work (read by the engine, no model) shown while the tool runs; see lib/nodes/job-facts.ts */
  facts?:           { es: string[]; en: string[] };
  /** @deprecated Use downloads.reportPdf — kept for backwards compat with existing routes */
  downloadUrl:      string | null;
  /** Individual illustration records (url + metadata) for loose-image gallery. */
  illustrationUrls: IllustrationRecord[];
  error:            string | null;
  createdAt:        number;
  /** Stamp of the last updateJob() — used to detect a dead worker (stale job). */
  updatedAt:        number;
}

/**
 * A job is "stale" when it's still in a working state but hasn't been touched
 * for a while — the classic signature of a server crash that killed the
 * background worker. Each stage emits a progress update, so any healthy job
 * updates well within this window. Past it, the job is presumed dead and is
 * eligible to be re-driven from its persisted inputs.
 */
export const STALE_AFTER_MS = 5 * 60 * 1000; // 5 minutes without a heartbeat

/** True if `job` looks dead (working state, but no update for STALE_AFTER_MS). */
export function isJobStale(job: JobRecord): boolean {
  if (job.status === 'done' || job.status === 'error') return false;
  return Date.now() - (job.updatedAt ?? job.createdAt) > STALE_AFTER_MS;
}

// Global singleton (survives hot-reloads in dev)
const global = globalThis as unknown as { __jobStore?: Map<string, JobRecord> };
if (!global.__jobStore) global.__jobStore = new Map();
export const jobStore = global.__jobStore;

/**
 * Resolve the job id for an incoming generation request.
 *
 * Normal first run → mint a fresh UUID and create the job.
 * Re-drive after a crash → the caller passes the original `resumeJobId`; we
 * reuse that exact id so the per-stage checkpoints written during the first
 * (crashed) run line up and get reused instead of recomputed. If the job
 * record itself was lost but the id is well-formed, we recreate it under the
 * same id (its checkpoints may still be on the durable Volume).
 */
export function resolveJob(resumeJobId?: string | null): string {
  const valid = resumeJobId && /^[a-zA-Z0-9_-]+$/.test(resumeJobId) ? resumeJobId : null;
  if (valid) {
    if (getJob(valid)) {
      updateJob(valid, { status: 'parsing', statusMessage: 'Reanudando trabajo…', error: null });
    } else {
      createJob(valid);
    }
    return valid;
  }
  const jobId = randomUUID();
  createJob(jobId);
  return jobId;
}

export function createJob(jobId: string): JobRecord {
  const job: JobRecord = {
    jobId,
    status:           'parsing',
    statusMessage:    'Leyendo manuscrito...',
    progress:         5,
    previewUrls:      [],
    downloads:        {},
    downloadUrl:      null,
    illustrationUrls: [],
    error:            null,
    createdAt:        Date.now(),
    updatedAt:        Date.now(),
  };
  jobStore.set(jobId, job);
  persist(job);
  return job;
}

export function updateJob(jobId: string, patch: Partial<JobRecord>) {
  const existing = jobStore.get(jobId) ?? loadFromDisk(jobId);
  if (!existing) return;
  // Stamp updatedAt on every write so isJobStale() can spot a dead worker.
  const updated = { ...existing, ...patch, updatedAt: Date.now() };
  jobStore.set(jobId, updated);
  persist(updated);
}

export function getJob(jobId: string): JobRecord | undefined {
  const cached = jobStore.get(jobId);
  if (cached) return cached;
  // Cache miss — rehydrate from disk (survives server restart).
  const fromDisk = loadFromDisk(jobId);
  if (fromDisk) jobStore.set(jobId, fromDisk);
  return fromDisk;
}

// ── Session → Job index (resume / idempotency) ────────────────────────────────
// Maps an external session id (e.g. a checkout or queue session) to the job it started. This lets a caller
// be idempotent: if the user's connection drops or their machine restarts and they
// reopen the success page, we RECONNECT them to the same job instead of starting
// (and charging compute for) a duplicate — or failing because the one-time prep
// config was already consumed. Stored next to the job files in the same /tmp dir.

function sessionPath(sessionId: string): string {
  const safe = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
  return join(JOB_DIR, `session-${safe}.json`);
}

/** Records that `sessionId` started `jobId`, so a returning user can resume it. */
export function linkSessionToJob(sessionId: string, jobId: string): void {
  try {
    if (!existsSync(JOB_DIR)) mkdirSync(JOB_DIR, { recursive: true });
    writeFileSync(
      sessionPath(sessionId),
      JSON.stringify({ jobId, linkedAt: Date.now() }),
      'utf-8',
    );
  } catch (err) {
    console.error(`[job-store] Failed to link session ${sessionId}:`, (err as Error).message);
  }
}

/** Returns the jobId previously started by this session, if any. */
export function getJobIdForSession(sessionId: string): string | undefined {
  try {
    const path = sessionPath(sessionId);
    if (!existsSync(path)) return undefined;
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as { jobId?: string };
    return parsed.jobId;
  } catch (err) {
    console.error(`[job-store] Failed to read session ${sessionId}:`, (err as Error).message);
    return undefined;
  }
}
