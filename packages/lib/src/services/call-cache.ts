/**
 * call-cache.ts — exact reuse of a model's answer (the L0 idea of SFSA's MATE engine: the same question never costs compute twice).
 *
 * A call is identified by what it asks: model, system prompt, prompt and answer limit. If the same call was made before — a retry, a job resumed after a crash, a manuscript
 * analysed twice, a re-run of a test — the stored answer is returned in milliseconds and costs nothing. Identical calls made at the same moment share ONE request
 * (single flight). The store is on disk, so a restart does not lose it, and it is swept by age and size. Approximate reuse is never done: only an identical question gets a stored answer.
 */
import { createHash } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, unlinkSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { dataPath } from '@/lib/pipeline/storage-paths';

const TTL_MS = 30 * 24 * 3600_000, MAX_FILES = 4000;
let dir: string | null = null;
function store(): string {
  if (dir) return dir;
  let base = join(tmpdir(), 'filmlink');
  try { base = dataPath('ai-call-cache'); } catch { base = join(tmpdir(), 'filmlink-ai-call-cache'); }
  try { mkdirSync(base, { recursive: true }); } catch { /* the cache is optional */ }
  return (dir = base);
}

export const CACHE_STATS = { hits: 0, misses: 0, shared: 0, savedMs: 0 };
export const callKey = (model: string, system: string, prompt: string, maxTokens: number | undefined) =>
  createHash('sha256').update(model).update('\0').update(system).update('\0').update(prompt).update('\0').update(String(maxTokens ?? '')).digest('hex');

function read(key: string): string | null {
  try { const f = join(store(), `${key}.txt`); if (!existsSync(f)) return null; if (Date.now() - statSync(f).mtimeMs > TTL_MS) { unlinkSync(f); return null; } return readFileSync(f, 'utf8'); } catch { return null; }
}
function write(key: string, value: string) {
  try { writeFileSync(join(store(), `${key}.txt`), value); if (Math.random() < 0.01) sweep(); } catch { /* the cache is optional */ }
}
function sweep() {
  try { const d = store(), files = readdirSync(d).map(n => ({ n, t: statSync(join(d, n)).mtimeMs })).sort((a, b) => a.t - b.t); for (const f of files.slice(0, Math.max(0, files.length - MAX_FILES))) unlinkSync(join(d, f.n)); } catch { /* ignore */ }
}

const inflight = new Map<string, Promise<string>>();
/** the stored answer to this exact call, or the answer of `make()` (stored for next time); concurrent identical calls share one request */
export async function reuse(key: string, make: () => Promise<string>, avgMs = 40_000): Promise<string> {
  if (process.env.AI_CACHE === '0') return make();
  const hit = read(key); if (hit !== null) { CACHE_STATS.hits++; CACHE_STATS.savedMs += avgMs; return hit; }
  const running = inflight.get(key); if (running) { CACHE_STATS.shared++; return running; }
  CACHE_STATS.misses++;
  const p = make().then(v => { write(key, v); return v; }).finally(() => inflight.delete(key));
  inflight.set(key, p); return p;
}
