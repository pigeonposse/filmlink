/**
 * config-store.ts — Pre-payment configuration store
 *
 * Stores form data (fields + file buffers) keyed by a UUID prepKey.
 * The prepKey can travel through any payment or queue metadata so the generation
 * can be retrieved and started after payment is confirmed.
 *
 * DURABILITY: the record lives in an in-memory Map for speed, but is ALSO
 * mirrored to /tmp/filmlink-config/<prepKey>.json. This is the precondition
 * for server-crash recovery: if the process dies between payment and the
 * generation finishing, the INPUTS (manuscript + fields) survive on disk, so
 * a returning user's job can be re-driven instead of being lost forever.
 * getConfig() transparently rehydrates from disk on a cache miss.
 *
 * In production: replace the disk layer with Redis or Supabase.
 *
 * TTL: 2 hours — long enough to match the resume window in the success page /
 * ResumeBanner, so the inputs are still around when a user comes back after a
 * crash. Cleaned on every write.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync, readdirSync } from 'fs';
import { join } from 'path';
import { dataPath } from './storage-paths';

export interface PrepFile {
  name: string;
  type: string;
  data: Buffer;
}

export interface PrepRecord {
  tool:       string;         // e.g. 'diagnosis', 'illunovel'
  apiRoute:   string;         // e.g. '/api/analyze'
  fields:     Record<string, string>;
  files:      Record<string, PrepFile[]>;   // field name → array of files
  createdAt:  number;
}

const TTL_MS = 2 * 60 * 60 * 1000; // 2 hours — matches the resume window
const CONFIG_DIR = dataPath('filmlink-config');

const g = globalThis as unknown as { __configStore?: Map<string, PrepRecord> };
if (!g.__configStore) g.__configStore = new Map();
export const configStore = g.__configStore;

// ── Disk serialization (Buffers need explicit base64 round-tripping) ───────────

function configPath(key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9_-]/g, '');
  return join(CONFIG_DIR, `${safe}.json`);
}

interface SerializedFile { name: string; type: string; data: string } // data = base64
interface SerializedRecord {
  tool: string;
  apiRoute: string;
  fields: Record<string, string>;
  files: Record<string, SerializedFile[]>;
  createdAt: number;
}

function serialize(rec: PrepRecord): SerializedRecord {
  const files: Record<string, SerializedFile[]> = {};
  for (const [field, list] of Object.entries(rec.files)) {
    files[field] = list.map(f => ({ name: f.name, type: f.type, data: f.data.toString('base64') }));
  }
  return { tool: rec.tool, apiRoute: rec.apiRoute, fields: rec.fields, files, createdAt: rec.createdAt };
}

function deserialize(s: SerializedRecord): PrepRecord {
  const files: Record<string, PrepFile[]> = {};
  for (const [field, list] of Object.entries(s.files)) {
    files[field] = list.map(f => ({ name: f.name, type: f.type, data: Buffer.from(f.data, 'base64') }));
  }
  return { tool: s.tool, apiRoute: s.apiRoute, fields: s.fields, files, createdAt: s.createdAt };
}

function persist(key: string, rec: PrepRecord): void {
  try {
    if (!existsSync(CONFIG_DIR)) mkdirSync(CONFIG_DIR, { recursive: true });
    writeFileSync(configPath(key), JSON.stringify(serialize(rec)), 'utf-8');
  } catch (err) {
    console.error(`[config-store] Failed to persist config ${key}:`, (err as Error).message);
  }
}

function loadFromDisk(key: string): PrepRecord | undefined {
  try {
    const path = configPath(key);
    if (!existsSync(path)) return undefined;
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as SerializedRecord;
    return deserialize(parsed);
  } catch (err) {
    console.error(`[config-store] Failed to read config ${key} from disk:`, (err as Error).message);
    return undefined;
  }
}

function removeFromDisk(key: string): void {
  try {
    const path = configPath(key);
    if (existsSync(path)) unlinkSync(path);
  } catch (err) {
    console.error(`[config-store] Failed to delete config ${key} from disk:`, (err as Error).message);
  }
}

function evict() {
  const cutoff = Date.now() - TTL_MS;
  // In-memory
  for (const [key, rec] of configStore) {
    if (rec.createdAt < cutoff) configStore.delete(key);
  }
  // Disk
  try {
    if (!existsSync(CONFIG_DIR)) return;
    for (const file of readdirSync(CONFIG_DIR)) {
      if (!file.endsWith('.json')) continue;
      const rec = loadFromDisk(file.replace(/\.json$/, ''));
      if (rec && rec.createdAt < cutoff) removeFromDisk(file.replace(/\.json$/, ''));
    }
  } catch (err) {
    console.error('[config-store] Disk eviction failed:', (err as Error).message);
  }
}

export function storeConfig(key: string, record: PrepRecord): void {
  evict();
  configStore.set(key, record);
  persist(key, record);
}

export function getConfig(key: string): PrepRecord | undefined {
  const cached = configStore.get(key);
  if (cached) return cached;
  // Cache miss — rehydrate from disk (survives server restart).
  const fromDisk = loadFromDisk(key);
  if (fromDisk) configStore.set(key, fromDisk);
  return fromDisk;
}

export function deleteConfig(key: string): void {
  configStore.delete(key);
  removeFromDisk(key);
}
