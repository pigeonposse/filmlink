/**
 * job-facts.ts — what the engine finds in the author's work, ready to show while ANY tool is running.
 *
 * The engine reads a document in about a second with no model, so every tool that receives a document can tell the author something real about it during the wait
 * (the share of the text that is dialogue, the share of the work held by its longest chapter…) while its own pipeline works. Only measured percentages are shown, never a phrase
 * of the work itself (see stat-facts.ts). A tool calls `attachJobFacts(jobId, text, route)` once, right after it creates the job;
 * the sentences are stored on the job in BOTH languages and the polling route picks the one for the site's language and rotates it with the clock, so there are no timers to
 * leak and a page that reloads picks up where it was. Nothing in here can fail a job: any problem just means no sentences.
 */
import { cachedNodes } from './engine-cache';
import { analyzeScreenplay } from './screenplay';
import { analyzePoems } from './poetry';
import { progressFeed, TOOL_FACT_GROUPS } from './facts';
import { novelStats, screenplayStats, poetryStats } from './stat-facts';
import { detectFormat } from '@/lib/extraction/format';
import { updateJob } from '@/lib/pipeline/job-store';
import { buildBrief } from './job-brief';
import { briefStore } from './job-context';

const SCRIPT_ROUTES = new Set(['/create/analyze-screenplay', '/create/complete-screenplay', '/create/storyboard', '/create/shortfilm', '/create/adapt-to-screenplay', '/create/camera-lighting']);
const VERSE_ROUTES  = new Set(['/create/analyze-poems', '/create/illustrate-poems']);

export interface JobFacts { es: string[]; en: string[] }

/** the sentences of a text for a tool, in both languages (empty when the text is too short to say anything true) */
export function factsFor(text: string, route: string): JobFacts {
  const none: JobFacts = { es: [], en: [] };
  if (text.trim().split(/\s+/).length < 150) return none;
  try {
    const both = (make: (l: 'es' | 'en') => string[]): JobFacts => ({ es: make('es'), en: make('en') });
    // what the document is: the tool says it when it can; otherwise a script is recognised by its headings and cues BEFORE verse (an extracted script has short lines like a poem)
    const forced = SCRIPT_ROUTES.has(route) ? 'script' : VERSE_ROUTES.has(route) ? 'verse' : undefined;
    const fmt = forced ?? detectFormat(text);
    if (forced === 'script' || fmt === 'script' || fmt === 'verse') {
      const s = forced === 'verse' ? undefined : analyzeScreenplay(text, {});
      if (s?.isScreenplay) return both(l => progressFeed(screenplayStats(s, l), { seed: 11 }));
      if (forced !== 'verse' && fmt !== 'verse' && s) return both(l => progressFeed(novelStats(s.engine, l), { seed: 11 }));
    }
    if (forced === 'verse' || fmt === 'verse') {
      const p = analyzePoems(text, {});
      if (p.poems.length > 1) return both(l => progressFeed(poetryStats(p, l), { seed: 11 }));
    }
    const r = cachedNodes(text);
    // the groups a tool prefers first; if the text has none of them (a short pitch, a script read as prose) every group the engine could fill is used
    return both(l => { const f = novelStats(r, l), mine = progressFeed(f, { route: TOOL_FACT_GROUPS[route] ? route : '/create/analyze', seed: 11 }); return mine.length ? mine : progressFeed(f, { seed: 11 }); });
  } catch (e) { console.error('[job-facts] could not read the text:', (e as Error).message); return none; }
}

/** call right after the job exists; it returns at once and fills the sentences a moment later */
export function attachJobFacts(jobId: string, text: string | undefined | null, route: string, fileName?: string): void {
  if (!text) return;
  // the engine's reading of the work for THIS tool travels with the job: every model call the tool makes from here on carries it (see callClaude)
  if (process.env.JOB_BRIEF !== '0') { const brief = buildBrief(text, route, fileName); if (brief) briefStore.enterWith(brief); }
  setImmediate(() => { const facts = factsFor(text, route); if (facts.es.length || facts.en.length) updateJob(jobId, { facts }); });
}

/** the sentence to show right now: rotates every 6 seconds through the job's sentences */
export function currentTip(facts: JobFacts | undefined, lang: 'es' | 'en', now = Date.now()): string | undefined {
  const list = facts?.[lang]; if (!list?.length) return undefined;
  return list[Math.floor(now / 6000) % list.length];
}
