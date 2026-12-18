/**
 * podcast.ts — "Generate podcast episodes" (Podcast Bible).
 *
 * From a 4-field brief (concept, tone/format, audience, season size) builds a
 * 40-60 page podcast bible in four blocks:
 *   1. Show strategy & branding (listener persona, differentiation, voice guide)
 *   2. The master run-sheet (minute-by-minute episode template)
 *   3. Per-episode production sheets (SEO titles, opening hook, structured
 *      run-sheet, and a FACT-CHECKING ANNEX built from REAL retrieved data —
 *      Wikipedia + SciELO, with URLs)
 *   4. Distribution & virality kit (show notes, micro-content planner)
 *
 * The fact-checking annex is the honest differentiator: for each episode the
 * model proposes the key topics, we RETRIEVE real facts from open sources, and
 * only those real snippets (with links) go into the annex.
 */

import { tensionTargets, tensionTargetsLine } from '@/lib/nodes/tool-data';
import { callClaudeJSON }   from '@/lib/services/ai-client';
import { richnessPreamble } from '@/lib/services/prompt-quality';
import { detectLanguage }   from '@/lib/utils/detect-language';
import { retrieveFacts }    from '@/lib/services/knowledge-retrieval';
import type { RetrievedFact } from '@/lib/services/knowledge-retrieval';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PodcastConfig {
  concept:  string;
  tone:     string;   // e.g. "informative but humorous"
  format:   string;   // solo | co-hosted | interviews
  audience: string;
  episodes: number;   // 6-10
}

export interface RunSheetBlock { time: string; segment: string; detail: string }

export interface EpisodeSheet {
  number: number;
  titles: string[];               // 3 SEO-friendly title options
  opening_hook: string;           // scripted first ~40 seconds
  run_sheet: RunSheetBlock[];     // structured timing
  verified_facts: RetrievedFact[];// REAL retrieved facts (Wikipedia/SciELO)
  show_notes: string;             // ready-to-paste description
  clip_moments: { moment: string; caption: string }[]; // micro-content planner
}

export interface PodcastBible {
  title: string;
  format: string;

  strategy: {
    listener_persona: string;
    differentiation: string;      // vs similar podcasts + the unique angle
    voice_tone_guide: string;     // how the host should speak
    music_sfx: string;            // music + SFX direction
  };
  master_run_sheet: RunSheetBlock[];
  episodes: EpisodeSheet[];
  note: string;
}

export function clampPodcast(cfg: PodcastConfig): PodcastConfig {
  return {
    concept:  (cfg.concept  || '').slice(0, 4000),
    tone:     (cfg.tone     || 'informative').slice(0, 200),
    format:   (cfg.format   || 'solo').slice(0, 40),
    audience: (cfg.audience || '').slice(0, 500),
    episodes: Math.min(10, Math.max(6, Math.round(cfg.episodes) || 8)),
  };
}

const NOTE =
  'The fact-checking annex is built from live open sources (Wikipedia, SciELO) ' +
  'with links — verify each fact at its source before recording, as source ' +
  'articles can change.';

// ── Public API ────────────────────────────────────────────────────────────────

type Core = Pick<PodcastBible, 'title' | 'format' | 'strategy' | 'master_run_sheet'>;

export async function buildPodcastBible(
  rawCfg: PodcastConfig,
  onProgress?: (msg: string, pct: number) => void,
  langHint?: string,
  sourceContext = '',
): Promise<PodcastBible> {
  const cfg      = clampPodcast(rawCfg);
  const lang     = langHint || detectLanguage(cfg.concept);
  const preamble = richnessPreamble(lang);
  const formatLine = `${cfg.episodes} episodes · ${cfg.format} · ${cfg.tone}`;
  const existing = sourceContext.trim()
    ? `\n\nCONTEXT FROM THE USER'S EXISTING PODCAST (match its tone, build on what's there, do NOT repeat episodes it already has):\n"""\n${sourceContext.trim().slice(0, 2500)}\n"""`
    : '';

  // ── Pass A: strategy + master run-sheet ─────────────────────────────────────
  onProgress?.('Building show strategy and branding…', 10);
  const core = await callClaudeJSON<Core>({
    label: 'podcast/core',
    max_tokens: 6000,
    prompt: `${preamble}

You are a podcast showrunner. From the brief below, build the show's STRATEGY &
BRANDING and a MASTER RUN-SHEET (the minute-by-minute template of a standard
episode). Be concrete and production-ready.

BRIEF:
- Concept: ${cfg.concept}
- Tone: ${cfg.tone}
- Format: ${cfg.format}
- Audience: ${cfg.audience}
- Season: ${cfg.episodes} episodes${existing}
- ${tensionTargetsLine(cfg.episodes, 'en')}

Return ONLY valid JSON:
{
  "title": "the show title (infer a strong one if absent)",
  "format": "${formatLine}",
  "strategy": {
    "listener_persona": "demographic + psychological profile of the ideal listener and why they'll get hooked",
    "differentiation": "similar podcasts that exist + the unique angle this show must take to stand out",
    "voice_tone_guide": "how the host should speak: vocabulary, pace, energy",
    "music_sfx": "music style + sound-effects direction"
  },
  "master_run_sheet": [ { "time": "0-1 min", "segment": "The Hook", "detail": "what happens in this block" } ]
}`,
  });

  const coreBrief = JSON.stringify({ title: core.title, persona: core.strategy.listener_persona, angle: core.strategy.differentiation }).slice(0, 2000);

  // ── Passes per episode: sheet + REAL fact retrieval ─────────────────────────
  const episodes: EpisodeSheet[] = [];
  for (let n = 1; n <= cfg.episodes; n++) {
    const pct = 18 + Math.round((n - 1) / cfg.episodes * 74);
    onProgress?.(`Writing episode ${n} of ${cfg.episodes}…`, pct);

    // 1) Draft the episode + the topics whose facts we must verify.
    const draft = await callClaudeJSON<Omit<EpisodeSheet, 'number' | 'verified_facts'> & { fact_topics: string[] }>({
      label: `podcast/episode-${n}`,
      max_tokens: 4000,
      prompt: `${preamble}

You are writing production sheet for EPISODE ${n} of ${cfg.episodes} of the
podcast below. Design the episode's angle, then list the real-world TOPICS whose
facts must be verified (names, events, studies, dates the host will mention).

SHOW: """${coreBrief}"""
Concept: ${cfg.concept}
Target intensity for this episode: ${tensionTargets(cfg.episodes)[n - 1]}/100 (the season builds to its strongest episode near the end).

Return ONLY valid JSON:
{
  "titles": ["3 SEO-friendly title options for Spotify/YouTube"],
  "opening_hook": "the scripted first ~40 seconds, verbatim",
  "run_sheet": [ { "time": "0-1 min", "segment": "", "detail": "" } ],
  "show_notes": "ready-to-paste episode description",
  "clip_moments": [ { "moment": "the most clippable moment", "caption": "hook caption for TikTok/Reels" } ],
  "fact_topics": ["3-5 concrete topics/entities to fact-check for this episode"]
}`,
    });

    // 2) Retrieve REAL facts for those topics (Wikipedia + SciELO).
    onProgress?.(`Verifying facts for episode ${n}…`, pct + 3);
    const verified = await retrieveFacts(draft.fact_topics ?? [], lang, 6).catch(() => []);

    episodes.push({
      number: n,
      titles: draft.titles ?? [],
      opening_hook: draft.opening_hook ?? '',
      run_sheet: draft.run_sheet ?? [],
      verified_facts: verified,
      show_notes: draft.show_notes ?? '',
      clip_moments: draft.clip_moments ?? [],
    });
  }

  onProgress?.('Assembling the podcast bible…', 95);
  return { ...core, episodes, note: NOTE };
}
