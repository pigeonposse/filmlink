/**
 * creative-bible.ts — Professional Creative Bible Generator
 *
 * Generates an 8-section creative bible from a story idea:
 *   1. Cover info (title, format, author note)
 *   2. Logline & Taglines
 *   3. Synopsis
 *   4. Characters (protagonist, antagonist, secondary)
 *   5. World & Context
 *   6. Tone, Style & References
 *   7. Plot Map (subplots, optional episode guide)
 *   8. Author's Notes
 *
 * Uses TWO callClaude calls (max 5000 tokens each).
 */

import { callClaude }  from '@/lib/services/ai-client';
import { parseJSON as parseJSONUtil } from '@/lib/utils/parse-json';
import { richnessDirective } from '@/lib/services/prompt-quality';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CreativeBible {
  // Section 1: Cover
  title: string;
  format: string; // e.g. "Psychological Thriller Novel / 300 pages"
  author_note: string;

  // Section 2: Logline & Tagline
  taglines: { text: string; symbolism: string; percentage: number }[];  // 3 items
  loglines: { text: string; symbolism: string; percentage: number }[];  // 3 items

  // Section 3: Synopsis
  synopsis: string; // 2-3 paragraphs, reveals ending

  // Section 4: Characters
  protagonist: {
    name: string;
    age: string;
    psychology: string;
    internal_conflict: string;
    arc: string;
    casting_note: string;
  };
  antagonist: {
    name: string;
    age: string;
    psychology: string;
    motivation: string;
    arc: string;
    casting_note: string;
  };
  secondary_characters: {
    name: string;
    role: string;
    relationship_to_protagonist: string;
  }[];

  // Section 5: World & Context
  setting: string;
  time_period: string;
  world_rules: string[];
  world_role: string; // how the world acts as obstacle/catalyst

  // Section 6: Tone, Style & References
  tone: string;
  visual_references: string[]; // "Film X meets Film Y" style
  color_palette: string;
  narrative_rhythm: string;

  // Section 7: Plot Map
  subplots: { name: string; description: string; intersection: string }[];
  episode_guide: {
    number: number;
    title: string;
    summary: string;
    hook: string;
    cliffhanger: string;
  }[]; // optional, for series

  // Section 8: Author's Notes
  why_now: string;  // market relevance
  why_me: string;   // personal connection
  themes: string[];

  // Section 9: McKee Story Structure
  mckee_story: {
    controlling_idea:           string;   // value + cause: "X triumphs/fails because Y"
    object_of_desire:           string;   // what protagonist consciously wants
    object_of_need:             string;   // what protagonist actually needs (often unaware)
    value_charge:               string;   // the primary value at stake and how it shifts
    inciting_incident:          string;   // event that throws the world out of balance
    progressive_complications:  string[]; // key turning points (value shifts +→- or -→+)
    crisis:                     string;   // the dilemma: the hardest choice protagonist must make
    climax:                     string;   // the decisive action taken at the crisis
    resolution:                 string;   // final state of the story's world after climax
    story_gap:                  string;   // the gap between desire and need — what must close
  };
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function generateCreativeBible(
  jobId:       string,
  text:        string,
  act1:        string,
  act2:        string,
  act3:        string,
  genre:       string,
  lang:        string,
  onProgress?: (msg: string, pct: number) => void,
): Promise<CreativeBible> {

  const language = lang === 'es' ? 'Spanish' : lang === 'fr' ? 'French' : 'English';

  onProgress?.('Reading your idea...', 10);

  // Build context from act inputs
  const contextLines = [
    `GENRE: ${genre}`,
    `OUTPUT LANGUAGE: ${language}`,
    '',
    act1 ? `WHAT HAPPENS IN ACT I:\n${act1}` : '',
    act2 ? `WHAT HAPPENS IN ACT II:\n${act2}` : '',
    act3 ? `WHAT HAPPENS IN ACT III:\n${act3}` : '',
    text ? `\nADDITIONAL CONTEXT:\n${text}` : '',
  ].filter(Boolean);
  const contextBlock = contextLines.join('\n\n');

  // ── PART 1: title, format, taglines, loglines, synopsis, protagonist, antagonist ──
  onProgress?.('Building synopsis and loglines...', 25);

  const prompt1 = `${richnessDirective()}

You are a professional story developer and script consultant. Create the FIRST part of a creative bible for this story project.

${contextBlock}

Return ONLY a valid JSON object (no markdown fences, no extra text):
{
  "title": "The single best working title for this project",
  "format": "e.g. Psychological Thriller Novel / 300 pages — or Feature Film / 110 min",
  "author_note": "A 1-sentence note from the author about the core vision for this project",
  "taglines": [
    { "text": "Short punchy marketing tagline (max 12 words)", "symbolism": "What this tagline evokes or implies", "percentage": 85 },
    { "text": "Alternative tagline — different angle", "symbolism": "What this tagline evokes", "percentage": 78 },
    { "text": "Third tagline option — poetic or question-based", "symbolism": "What this tagline evokes", "percentage": 72 }
  ],
  "loglines": [
    { "text": "One-sentence logline: PROTAGONIST wants GOAL but OBSTACLE stands in the way (specific, active, 30-50 words)", "symbolism": "The deeper theme this logline implies", "percentage": 90 },
    { "text": "Alternative logline — different structural emphasis", "symbolism": "The thematic angle here", "percentage": 82 },
    { "text": "Third logline option — more emotional focus", "symbolism": "The emotional resonance here", "percentage": 75 }
  ],
  "synopsis": "2-3 paragraphs. Paragraph 1: world and protagonist setup + inciting incident. Paragraph 2: escalating conflict and midpoint revelation. Paragraph 3: climax and resolution — REVEALS THE ENDING. Be specific to this story.",
  "protagonist": {
    "name": "Full name",
    "age": "Age or range",
    "psychology": "2-3 sentences: core psychology, deepest fear, primary desire, how they relate to others",
    "internal_conflict": "The protagonist's internal contradiction that the story forces them to resolve",
    "arc": "Who they are at the start → what transforms them → who they become by the end",
    "casting_note": "The type of actor/performer this role demands — qualities, not names"
  },
  "antagonist": {
    "name": "Full name",
    "age": "Age or range",
    "psychology": "2-3 sentences: their worldview, what justifies their actions in their own mind",
    "motivation": "What they want and why — their goal and the wound driving it",
    "arc": "Their trajectory — do they change, double down, or are they destroyed?",
    "casting_note": "The type of performer this role demands"
  }
}`;

  let raw1: string;
  try {
    raw1 = await callClaude({ prompt: prompt1, max_tokens: 8000 });
  } catch (err) {
    console.error('[creative-bible] Part 1 failed:', (err as Error).message);
    throw new Error(`Error generating loglines and synopsis: ${(err as Error).message}`);
  }

  // ── PART 2: secondary chars, world, tone, subplots, author notes ──────────────
  onProgress?.('Developing world, tone and plot map...', 60);

  const prompt2 = `${richnessDirective()}

You are a professional story developer. Create the SECOND part of a creative bible.

${contextBlock}

Return ONLY a valid JSON object (no markdown fences, no extra text):
{
  "secondary_characters": [
    {
      "name": "Full name",
      "role": "Their function in the story (ally, mentor, love interest, foil, etc.)",
      "relationship_to_protagonist": "How they connect to and affect the protagonist"
    }
  ],
  "setting": "Detailed description of the primary setting — geography, feel, specific locations within it",
  "time_period": "When this story takes place — era, season, duration of story events",
  "world_rules": [
    "A rule or constraint of this world that shapes what characters can/cannot do",
    "Another defining rule of this world",
    "A social, physical, or magical rule that creates story pressure"
  ],
  "world_role": "1-2 sentences: how the world itself acts as an obstacle, catalyst, or mirror for the protagonist's journey",
  "tone": "2-3 sentences describing the emotional register, darkness level, comedic or dramatic weight, and the feeling audiences should leave with",
  "visual_references": [
    "Film/series A meets Film/series B — explained in one clause",
    "Another reference pairing or single strong reference",
    "A tonal or aesthetic reference (a book, a painting, a music artist)"
  ],
  "color_palette": "Describe the visual/emotional colour world of this story — key tones, contrast levels, light quality",
  "narrative_rhythm": "How the story moves — fast cuts vs. slow burns, chapter lengths, POV shifts, narrative devices used",
  "subplots": [
    {
      "name": "Subplot name",
      "description": "What this subplot is about and who it involves",
      "intersection": "How and when it crosses the main plot — what it illuminates or complicates"
    }
  ],
  "episode_guide": [],
  "why_now": "Why this story is culturally relevant TODAY — what conversation it enters, what audience need it meets",
  "why_me": "The author's unique access to this material — personal experience, research, perspective, or obsession",
  "themes": [
    "Central theme stated as a question or tension",
    "Secondary theme",
    "Third thematic thread"
  ]
}`;

  let raw2: string;
  try {
    raw2 = await callClaude({ prompt: prompt2, max_tokens: 8000 });
  } catch (err) {
    console.error('[creative-bible] Part 2 failed:', (err as Error).message);
    throw new Error(`Error generating world and tone sections: ${(err as Error).message}`);
  }

  // ── PART 3: McKee Story Structure ────────────────────────────────────────────
  onProgress?.('Applying McKee Story structure...', 75);

  const prompt3 = `${richnessDirective()}

You are a story consultant trained in Robert McKee's STORY principles. Analyse this story project through the McKee lens.

${contextBlock}

Return ONLY a valid JSON object (no markdown fences, no extra text):
{
  "controlling_idea": "The moral premise in McKee's formula: 'VALUE triumphs/fails because CAUSE'. E.g. 'Love triumphs because loyalty is chosen over desire.' Must be a single declarative sentence.",
  "object_of_desire": "What the protagonist consciously wants — the external goal they pursue throughout the story",
  "object_of_need": "What the protagonist unconsciously needs — the inner truth they resist but must face",
  "value_charge": "The primary human value at stake (e.g. Life/Death, Freedom/Slavery, Love/Hate) and how it charges from the opening to the ending",
  "inciting_incident": "The event that radically throws the protagonist's world out of balance and sets the story in motion. Be specific to this story.",
  "progressive_complications": [
    "First major turning point — a value shift that forces a new course of action",
    "Second turning point — escalation, raises stakes or reveals a reversal",
    "Third turning point — midpoint crisis or revelation that changes everything",
    "Fourth turning point — all seems lost moment or second act break",
    "Fifth turning point — the final complication before the climax"
  ],
  "crisis": "The dilemma the protagonist faces at the story's darkest moment. Describe it as a choice between two irreconcilable goods or two unavoidable evils. What is at stake on each side?",
  "climax": "The decisive action the protagonist takes to resolve the crisis. What do they do, and why does it matter?",
  "resolution": "The final state of the story world after the climax — what has changed, been gained, or been lost? What is the protagonist's new condition?",
  "story_gap": "The gap between what the protagonist DESIRES (conscious goal) and what they NEED (unconscious truth). Describe how the story forces this gap to close — or tragically refuses to close it."
}`;

  let raw3: string;
  try {
    raw3 = await callClaude({ prompt: prompt3, max_tokens: 5000 });
  } catch (err) {
    console.error('[creative-bible] Part 3 (McKee) failed:', (err as Error).message);
    raw3 = '{}';
  }

  onProgress?.('Assembling creative bible...', 88);

  // Required parts MUST parse — a silent {} fallback here produces an empty
  // bible PDF, which is exactly the failure mode we are eliminating.
  function parseRequired<T>(raw: string, label: string): Partial<T> {
    const result = parseJSONUtil<T>(raw);
    if (!result) {
      console.error(`[creative-bible] ${label} JSON parse failed. Preview:`, raw.slice(0, 600));
      throw new Error(
        `The AI did not return valid JSON for "${label}". The response was likely ` +
        `truncated or malformed — please retry.`,
      );
    }
    return result as Partial<T>;
  }

  // McKee section is supplementary — best-effort, never blocks the bible.
  function parseOptional<T>(raw: string, label: string): Partial<T> {
    const result = parseJSONUtil<T>(raw);
    if (!result) console.error(`[creative-bible] ${label} JSON parse failed (optional). Preview:`, raw.slice(0, 300));
    return (result ?? {}) as Partial<T>;
  }

  type Part1 = Pick<CreativeBible, 'title' | 'format' | 'author_note' | 'taglines' | 'loglines' | 'synopsis' | 'protagonist' | 'antagonist'>;
  type Part2 = Pick<CreativeBible, 'secondary_characters' | 'setting' | 'time_period' | 'world_rules' | 'world_role' | 'tone' | 'visual_references' | 'color_palette' | 'narrative_rhythm' | 'subplots' | 'episode_guide' | 'why_now' | 'why_me' | 'themes'>;
  type Part3 = Pick<CreativeBible, 'mckee_story'>;

  const p1 = parseRequired<Part1>(raw1, 'creative bible — loglines & synopsis');
  const p2 = parseRequired<Part2>(raw2, 'creative bible — world & tone');
  const p3 = parseOptional<Part3>(raw3, 'creative bible — McKee story');

  const defaultMckee: CreativeBible['mckee_story'] = {
    controlling_idea:          '',
    object_of_desire:          '',
    object_of_need:            '',
    value_charge:              '',
    inciting_incident:         '',
    progressive_complications: [],
    crisis:                    '',
    climax:                    '',
    resolution:                '',
    story_gap:                 '',
  };

  const defaultProtagonist: CreativeBible['protagonist'] = {
    name: 'Protagonist',
    age: 'Unknown',
    psychology: '',
    internal_conflict: '',
    arc: '',
    casting_note: '',
  };

  const defaultAntagonist: CreativeBible['antagonist'] = {
    name: 'Antagonist',
    age: 'Unknown',
    psychology: '',
    motivation: '',
    arc: '',
    casting_note: '',
  };

  const bible: CreativeBible = {
    title:               p1.title               ?? 'Untitled',
    format:              p1.format              ?? genre,
    author_note:         p1.author_note         ?? '',
    taglines:            p1.taglines            ?? [],
    loglines:            p1.loglines            ?? [],
    synopsis:            p1.synopsis            ?? text.slice(0, 600),
    protagonist:         p1.protagonist         ?? defaultProtagonist,
    antagonist:          p1.antagonist          ?? defaultAntagonist,
    secondary_characters: p2.secondary_characters ?? [],
    setting:             p2.setting             ?? '',
    time_period:         p2.time_period         ?? '',
    world_rules:         p2.world_rules         ?? [],
    world_role:          p2.world_role          ?? '',
    tone:                p2.tone                ?? '',
    visual_references:   p2.visual_references   ?? [],
    color_palette:       p2.color_palette       ?? '',
    narrative_rhythm:    p2.narrative_rhythm    ?? '',
    subplots:            p2.subplots            ?? [],
    episode_guide:       p2.episode_guide       ?? [],
    why_now:             p2.why_now             ?? '',
    why_me:              p2.why_me              ?? '',
    themes:              p2.themes              ?? [],
    mckee_story:         p3.mckee_story         ?? defaultMckee,
  };

  onProgress?.('Done!', 100);
  return bible;
}
