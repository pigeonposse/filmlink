/**
 * tv-series.ts — "Generate a TV series".
 *
 * From the user's three-act series idea + genre + episode count + episode
 * duration, builds a complete professional series bible:
 *
 *   1. Short synopsis
 *   2. Long synopsis
 *   3. Characters and their season-long threads
 *   4. Series concept (engine, tone, world, themes)
 *   5. PER EPISODE (~3 pages each): episode synopsis · full beat sheet
 *      (escaleta) with threads/characters per beat · each character's acts
 *      in the episode
 *   6. Reference concepts: films, series and music useful for tone/ambience
 *
 * Multi-pass to keep every JSON response inside the token budget:
 *   A. Series core (title, synopses, concept, characters, references).
 *   B..N. One pass per episode, fed with the core + the previous episode's
 *         ending so the season chains causally (no reset between episodes).
 */

import { tensionTargets, tensionTargetsLine } from '@/lib/nodes/tool-data';
import { callClaudeJSON }     from '@/lib/services/ai-client';
import { richnessPreamble }   from '@/lib/services/prompt-quality';
import { detectLanguage }     from '@/lib/utils/detect-language';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TvSeriesConfig {
  genre:    string;   // drama, thriller, sci-fi…
  episodes: number;   // chapters in the season (clamped 6-25)
  minutes:  number;   // duration per episode (clamped 9-50)
}

export interface SeriesCharacter {
  name: string;
  role: string;             // protagonist / antagonist / ally / supporting
  description: string;      // who they are, want, fear
  season_thread: string;    // their arc across the whole season
}

export interface EpisodeBeat {
  beat: string;             // what happens
  thread: string;           // which plot thread it advances (A/B/C + name)
  characters: string[];     // who is in it
}

export interface EpisodeCharacterAct {
  name: string;
  acts: string;             // what they do in THIS episode and how it moves their thread
}

export interface EpisodePlan {
  number: number;
  title: string;
  synopsis: string;         // the episode in rich prose (~1 page)
  beats: EpisodeBeat[];     // the escaleta: everything that happens, in order
  character_acts: EpisodeCharacterAct[];
  ending_hook: string;      // the cliffhanger/turn that forces the next episode
}

export interface ReferenceItem { title: string; why: string }
export interface ReferenceConcepts {
  films:  ReferenceItem[];
  series: ReferenceItem[];
  music:  ReferenceItem[];  // artists, scores or pieces for tone/ambience
}

export interface TvSeriesBible {
  title: string;
  taglines: string[];
  genre: string;
  format: string;                     // "8 episodes × 45 min"
  synopsis_short: string;             // one tight pitch paragraph
  synopsis_long: string;              // the whole season, with its ending
  concept: {
    premise_engine: string;           // the machine that generates episodes
    tone: string;
    world: string;
    themes: string[];
  };
  characters: SeriesCharacter[];
  episodes: EpisodePlan[];
  references: ReferenceConcepts;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export function clampConfig(cfg: TvSeriesConfig): TvSeriesConfig {
  return {
    genre:    (cfg.genre || 'drama').slice(0, 40),
    episodes: Math.min(25, Math.max(6, Math.round(cfg.episodes) || 8)),
    minutes:  Math.min(50, Math.max(9, Math.round(cfg.minutes) || 30)),
  };
}

/** Beats per episode scale with its duration (~1 beat per 3-4 min of screen). */
function beatsFor(minutes: number): string {
  if (minutes <= 15) return '5-7';
  if (minutes <= 30) return '8-10';
  if (minutes <= 45) return '12-14';
  return '13-16';
}

type SeriesCore = Omit<TvSeriesBible, 'episodes'>;

// ── Public API ────────────────────────────────────────────────────────────────

export async function buildTvSeriesBible(
  ideaText: string,
  rawCfg: TvSeriesConfig,
  onProgress?: (msg: string, pct: number) => void,
  langHint?: string,
  notes = '',
): Promise<TvSeriesBible> {
  const cfg      = clampConfig(rawCfg);
  const lang     = langHint || detectLanguage(ideaText);
  const preamble = richnessPreamble(lang);
  const idea     = ideaText.slice(0, 12000);
  const formatLine = `${cfg.episodes} episodes × ${cfg.minutes} min`;
  const steering = notes.trim()
    ? `\nAUTHOR'S NOTES (honor them wherever they don't break series logic):\n"""\n${notes.trim().slice(0, 1500)}\n"""\n`
    : '';

  // ── Pass A: series core ──────────────────────────────────────────────────────
  onProgress?.('Building the heart of the series…', 12);
  const core = await callClaudeJSON<SeriesCore>({
    label: 'tv-series/core',
    max_tokens: 9000,
    prompt: `${preamble}

You are a seasoned TV showrunner developing a series bible from the author's
three-act idea below. Genre: ${cfg.genre}. Season format: ${formatLine}.
${tensionTargetsLine(cfg.episodes, 'en')}
Honor the author's three acts as the season's spine: act 1 ≈ first third of
the episodes, act 2 ≈ middle, act 3 ≈ final stretch. Series storytelling, not
film: every character needs a season-long thread, and the premise must be an
ENGINE that can generate episodes, not a single event.

AUTHOR'S THREE-ACT IDEA:
"""
${idea}
"""
${steering}

Return ONLY valid JSON with this exact shape:
{
  "title": "the series title (infer a strong one if absent)",
  "taglines": ["2-3 sharp taglines"],
  "genre": "${cfg.genre}",
  "format": "${formatLine}",
  "synopsis_short": "one tight pitch paragraph (80-120 words) that sells the season",
  "synopsis_long": "the FULL season in 4-7 substantial paragraphs, act by act, INCLUDING the ending",
  "concept": {
    "premise_engine": "the machine that generates episodes: the recurring conflict/situation that renews every week",
    "tone": "the tonal signature (comparables welcome): pacing, humor/darkness balance, visual feel",
    "world": "the world and its rules — where the series lives",
    "themes": ["3-5 themes the season argues about"]
  },
  "characters": [ { "name": "", "role": "protagonist|antagonist|ally|supporting", "description": "who they are, what they want, what they fear", "season_thread": "their arc across the season: where they start → what breaks/changes them → where episode ${cfg.episodes} leaves them" } ],   // 5-8 characters
  "references": {
    "films":  [ { "title": "", "why": "what to take from it (tone, structure, look)" } ],   // 3-5
    "series": [ { "title": "", "why": "what to take from it" } ],                            // 3-5
    "music":  [ { "title": "artist / score / piece", "why": "how it serves the ambience" } ] // 3-5
  }
}`,
  });

  // ── Passes B..N: one episode at a time, chained causally ─────────────────────
  const coreBrief = JSON.stringify({
    title: core.title, synopsis_long: core.synopsis_long, concept: core.concept,
    characters: core.characters,
  }).slice(0, 11000);

  const episodes: EpisodePlan[] = [];
  for (let n = 1; n <= cfg.episodes; n++) {
    const pct = 20 + Math.round((n - 1) / cfg.episodes * 70);
    onProgress?.(`Developing episode ${n} of ${cfg.episodes}…`, pct);
    const prev = episodes[episodes.length - 1];
    const ep = await callClaudeJSON<EpisodePlan>({
      label: `tv-series/episode-${n}`,
      max_tokens: 7000,
      prompt: `${preamble}

You are breaking EPISODE ${n} of ${cfg.episodes} (${cfg.minutes} min) of the
series below. Every episode must have its own complete arc AND advance the
season's threads; episode endings are HOOKS that force the next episode.
Strict causality: each beat exists because of a decision in a previous beat —
never "coincidentally".

SERIES BIBLE:
"""
${coreBrief}
"""

${prev ? `PREVIOUS EPISODE (${prev.number} — "${prev.title}") ended with: ${prev.ending_hook}\nThis episode OPENS from the consequences of that hook.` : `This is the SEASON PREMIERE: it must establish world, characters and the premise engine while telling a complete story of its own.`}
Target tension for this episode: ${tensionTargets(cfg.episodes)[n - 1]}/100 (the season rises, breathes and peaks near the end; land the episode's climax at that level).
${n === cfg.episodes ? 'This is the SEASON FINALE: it pays the season\'s threads, delivers the third act of the author\'s idea, and lands the ending of the long synopsis.' : ''}

Return ONLY valid JSON:
{
  "number": ${n},
  "title": "the episode title",
  "synopsis": "the episode in rich prose, 2-4 substantial paragraphs (what happens, what it means, what changes)",
  "beats": [ { "beat": "what happens in this beat", "thread": "which plot thread it advances (A: main, B: secondary, C: runner — with the thread's name)", "characters": ["who is in it"] } ],   // ${beatsFor(cfg.minutes)} beats covering the WHOLE episode in order
  "character_acts": [ { "name": "character", "acts": "what they DO in this episode and how it moves their season thread" } ],   // every character who appears
  "ending_hook": "the final turn/cliffhanger that forces episode ${n + 1 <= cfg.episodes ? n + 1 : '— (season close: the image/state the season ends on)'}"
}`,
    });
    ep.number = n;
    episodes.push(ep);
  }

  onProgress?.('Assembling the series bible…', 93);
  return { ...core, format: formatLine, episodes };
}
