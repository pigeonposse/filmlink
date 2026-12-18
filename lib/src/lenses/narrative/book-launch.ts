/**
 * book-launch.ts — "Book Launch Campaigner" (campaña de lanzamiento).
 *
 * From the author's manuscript, builds a complete sales & marketing dossier —
 * working ENTIRELY from the model's own knowledge (no live web), with its own
 * expert angle: market positioning + the winning selling angle, reader persona,
 * ready-to-use store assets (blurb, keywords, categories), and ad campaigns
 * (Amazon Ads copy, TikTok/Reels hooks, audience targeting, comp authors).
 *
 * Multi-pass so each JSON response stays inside the token budget:
 *   1. Positioning: genre, comps, the winning angle, USP, reader persona,
 *      what 5-star readers of this niche love and what 1-star readers hate.
 *   2. Store assets: blurb/description, keywords, categories, taglines.
 *   3. Ad campaigns: Amazon Ads, TikTok/Reels hooks, targeting, comp authors,
 *      and a simple launch timeline.
 */

import { callClaudeJSON }  from '@/lib/services/ai-client';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import { detectLanguage }  from '@/lib/utils/detect-language';
import { readFully } from '@/lib/extraction/deep-digest';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Comp { title: string; author: string; why: string }

export interface AdCopy { headline: string; body: string; note: string }
export interface SocialHook { platform: string; hook: string; caption: string }
export interface Audience { label: string; who: string; why: string }

export interface BookLaunchDossier {
  title: string;
  genre: string;

  positioning: {
    genre_precise: string;          // exact sub-genre + shelf
    comps: Comp[];                  // 3-5 comparable titles (from knowledge)
    winning_angle: string;          // "sell it as X because that niche wants Y now"
    usp: string;                    // the one-sentence unique hook
    reader_persona: string;         // demographic + psychological profile
    five_star_wants: string[];      // what fans of this niche reward
    one_star_hates: string[];       // what sinks books like this — to avoid
  };

  assets: {
    blurb: string;                  // ready-to-paste store description
    short_pitch: string;            // one-liner
    taglines: string[];
    keywords: string[];             // 7 store keywords/phrases
    categories: string[];           // 2-3 recommended store categories
  };

  campaigns: {
    amazon_ads: AdCopy[];           // 3-4 ad variations
    social_hooks: SocialHook[];     // TikTok / Reels / Shorts hooks
    audiences: Audience[];          // targeting recommendations
    comp_authors: string[];         // authors to target fans of
    launch_timeline: { phase: string; when: string; actions: string[] }[];
  };

  note: string;
}

// ── Public API ────────────────────────────────────────────────────────────────

type P1 = Pick<BookLaunchDossier, 'title' | 'genre' | 'positioning'>;
type P2 = Pick<BookLaunchDossier, 'assets'>;
type P3 = Pick<BookLaunchDossier, 'campaigns'>;

const NOTE =
  'This campaign is generated from the manuscript using the model\'s own market ' +
  'knowledge — comps, categories and audiences are expert estimates to validate ' +
  'against live store data before spending on ads.';

export async function buildBookLaunchDossier(
  manuscriptText: string,
  onProgress?: (msg: string, pct: number) => void,
  langHint?: string,
): Promise<BookLaunchDossier> {
  const lang     = langHint || detectLanguage(manuscriptText);
  const preamble = qualityPreamble(lang);
  // Positioning a book on its first 4 000 words is guesswork: comps, the arc
  // and the payoff live in the whole manuscript. Read all of it.
  onProgress?.('Reading the complete manuscript…', 6);
  const sample = await readFully(manuscriptText, 16000, { onProgress });

  // ── Pass 1: positioning ──────────────────────────────────────────────────────
  onProgress?.('Positioning your book in the market…', 15);
  const p1 = await callClaudeJSON<P1>({
    label: 'book-launch/positioning',
    max_tokens: 6000,
    prompt: `${preamble}

You are a seasoned book marketing strategist. Working ONLY from your own market
knowledge (no live web), position the manuscript below for launch. Be concrete
and commercial without being generic: name real comparable titles you know,
pick the ONE angle that a hungry niche is buying right now, and profile the
reader precisely.

MANUSCRIPT (full-coverage digest — every section read, with verbatim anchors):
"""
${sample}
"""

Return ONLY valid JSON:
{
  "title": "the book's title (infer if absent)",
  "genre": "the marketing genre",
  "positioning": {
    "genre_precise": "exact sub-genre + where it sits on the shelf",
    "comps": [ { "title": "", "author": "", "why": "what it shares + what this book does differently" } ],   // 3-5 real, known titles
    "winning_angle": "the single angle to sell it under and WHY that niche wants it now (e.g. 'enemies-to-lovers with dark academia because that reader is starving for X')",
    "usp": "the one-sentence unique selling hook",
    "reader_persona": "demographic + psychological profile of the ideal buyer",
    "five_star_wants": ["what readers of this niche reward with 5 stars"],
    "one_star_hates": ["what sinks books like this in 1-star reviews — to avoid"]
  }
}`,
  });

  const brief = JSON.stringify({ title: p1.title, genre: p1.genre, angle: p1.positioning.winning_angle, usp: p1.positioning.usp, persona: p1.positioning.reader_persona }).slice(0, 3000);

  // ── Pass 2: store assets ─────────────────────────────────────────────────────
  onProgress?.('Writing your store listing and keywords…', 45);
  const p2 = await callClaudeJSON<P2>({
    label: 'book-launch/assets',
    max_tokens: 5000,
    prompt: `${preamble}

You are a book copywriter. Write the ready-to-paste STORE ASSETS for this book,
tuned to its winning angle. The blurb must hook in the first line and sell the
promise of the genre without spoiling the ending.

BOOK: """${brief}"""
MANUSCRIPT (full-coverage digest — every section read, with verbatim anchors): """${sample.slice(0, 6000)}"""

Return ONLY valid JSON:
{
  "assets": {
    "blurb": "the full store description, punchy, 120-200 words",
    "short_pitch": "one-line pitch",
    "taglines": ["3-4 taglines"],
    "keywords": ["7 store search keywords/phrases buyers actually type"],
    "categories": ["2-3 recommended store categories/BISAC-style shelves"]
  }
}`,
  });

  // ── Pass 3: ad campaigns ─────────────────────────────────────────────────────
  onProgress?.('Building your ad campaigns and targeting…', 75);
  const p3 = await callClaudeJSON<P3>({
    label: 'book-launch/campaigns',
    max_tokens: 6000,
    prompt: `${preamble}

You are a performance marketer for books. Produce the launch campaigns for this
book, all tied to its winning angle. Ad copy must be specific to THIS book, not
template filler. Targeting must name real comparable authors and concrete
audience segments.

BOOK: """${brief}"""

Return ONLY valid JSON:
{
  "campaigns": {
    "amazon_ads": [ { "headline": "", "body": "the ad copy", "note": "why it works / what it targets" } ],   // 3-4
    "social_hooks": [ { "platform": "TikTok|Reels|Shorts", "hook": "the first-3-seconds hook script", "caption": "the post caption + hashtags" } ],   // 3-5
    "audiences": [ { "label": "short name", "who": "the concrete segment", "why": "why they convert for this book" } ],   // 3-5
    "comp_authors": ["authors whose fans to target"],
    "launch_timeline": [ { "phase": "Pre-launch|Launch week|Post-launch", "when": "e.g. 4 weeks before", "actions": ["concrete actions"] } ]
  }
}`,
  });

  onProgress?.('Assembling your launch dossier…', 94);
  return { ...p1, ...p2, ...p3, note: NOTE };
}
