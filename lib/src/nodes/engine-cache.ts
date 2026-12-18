/** engine-cache.ts — the engine's reading of a text, remembered for the next few calls (a job reads the same text for its facts, its extraction and its report). */
import { createHash } from 'crypto';
import { analyzeNodes, type NodesResult } from './engine';

const MEMO = new Map<string, NodesResult>();
export function cachedNodes(text: string): NodesResult {
  const key = createHash('md5').update(String(text.length)).update(text.slice(0, 4000)).update(text.slice(-4000)).digest('hex');
  const hit = MEMO.get(key); if (hit) return hit;
  const r = analyzeNodes(text, {}); MEMO.set(key, r); if (MEMO.size > 3) MEMO.delete(MEMO.keys().next().value as string);
  return r;
}

