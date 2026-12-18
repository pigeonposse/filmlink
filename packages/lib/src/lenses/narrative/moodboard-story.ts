/**
 * moodboard-story.ts — "Moodboard to Story" (De imagen a trama).
 *
 * The user uploads N images, writes a short intent under each one, and picks a
 * genre. The tool READS every image (GPT-5 vision, Claude fallback), fuses each
 * visual reading with the user's caption into a "story seed", and from all the
 * seeds + the genre builds a complete ~40 page story bible: premise, logline,
 * synopsis, characters, world, a three-act beat sheet, themes, and — the part
 * unique to this tool — a MOODBOARD MAP that ties every image to what it
 * inspired in the story, so the author sees exactly where each picture landed.
 *
 * Multi-pass so each JSON response stays inside the token budget:
 *   0. Per-image reading (vision) → story seed per image.
 *   1. Story core (title, logline, premise, synopsis, themes).
 *   2. Characters + world.
 *   3. Three-act structure + the image→scene moodboard map.
 */

import { callGpt5VisionJSON, callClaudeJSON } from '@/lib/services/ai-client';
import { richnessPreamble, langInstruction } from '@/lib/services/prompt-quality';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface MoodboardImageInput {
  dataUri: string;      // "data:image/…;base64,…"
  filename: string;
  caption: string;      // what the user wants from THIS image (may be empty)
}

export interface StorySeed {
  index: number;
  filename: string;
  caption: string;
  reading: string;      // what the image literally shows + its mood/atmosphere
  symbol: string;       // the symbolic/emotional charge the image carries
  contributes: string;  // what it contributes to the story (character/place/tone/turn)
}

export interface StoryCharacter {
  name: string;
  role: string;         // protagonist / antagonist / ally / catalyst
  description: string;  // who they are, want, fear
  arc: string;          // where they start → where they end
  from_images: string;  // which images informed them
}

export interface StoryBeat {
  act: string;          // Act 1 / 2 / 3
  title: string;
  what_happens: string;
  emotional_beat: string;
  from_image: string;   // which image (if any) this beat grew from
}

export interface MoodboardMapEntry {
  filename: string;
  became: string;       // the concrete story element this image turned into
}

export interface MoodboardStory {
  title: string;
  genre: string;
  logline: string;
  taglines: string[];
  premise: string;             // the engine of the story
  synopsis: string;            // full arc, present tense, WITH the ending
  themes: string[];
  tone: string;
  world: {
    summary: string;
    places: { name: string; description: string }[];
    rules: string;             // how this world works (if speculative) or its social logic
  };
  characters: StoryCharacter[];
  structure: {
    overview: string;
    beats: StoryBeat[];
  };
  seeds: StorySeed[];
  moodboard_map: MoodboardMapEntry[];
  closing_note: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const CLOSING_NOTE =
  'This story bible was grown from your images and your intent for each one: ' +
  'the plot, characters and structure are a proposal to develop in your own ' +
  'voice, not a finished manuscript. The moodboard map shows where every image ' +
  'landed so you can keep or redirect each thread.';

/** Read ONE image + its caption into a story seed (vision, with text fallback). */
async function readImage(img: MoodboardImageInput, i: number, lang: string): Promise<StorySeed> {
  const prompt = `${langInstruction(lang)}

You are a story-minded visual analyst. Read the attached image for its NARRATIVE
potential, then fuse it with the author's intent for it. Describe what is
actually there and the atmosphere it carries; do not invent a whole plot yet.

AUTHOR'S INTENT FOR THIS IMAGE:
"""${(img.caption || '(no caption — infer from the image alone)').slice(0, 800)}"""

Return ONLY valid JSON:
{
  "reading": "what the image shows + its mood/atmosphere, concrete and specific",
  "symbol": "the symbolic or emotional charge it carries for a story",
  "contributes": "what it could contribute: a character, a place, a tone, a turning point — honoring the author's intent above"
}`;
  const base = { index: i, filename: img.filename, caption: img.caption };
  try {
    const r = await callGpt5VisionJSON<{ reading: string; symbol: string; contributes: string }>({
      label: `moodboard/read-${i}`, prompt, images: [img.dataUri], max_tokens: 1200,
    });
    return { ...base, reading: r.reading ?? '', symbol: r.symbol ?? '', contributes: r.contributes ?? '' };
  } catch (e) {
    console.error(`[moodboard] image ${i + 1} vision failed (non-fatal):`, (e as Error).message);
    // Fall back to the caption alone so one bad image never sinks the report.
    return { ...base, reading: img.caption || '(image unreadable)', symbol: '', contributes: img.caption };
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

type Core = Pick<MoodboardStory, 'title' | 'logline' | 'taglines' | 'premise' | 'synopsis' | 'themes' | 'tone'>;
type CharsWorld = Pick<MoodboardStory, 'characters' | 'world'>;
type Structure = Pick<MoodboardStory, 'structure' | 'moodboard_map'>;

export async function buildMoodboardStory(
  images: MoodboardImageInput[],
  genre: string,
  lang = 'en',
  onProgress?: (msg: string, pct: number) => void,
): Promise<MoodboardStory> {
  const preamble = richnessPreamble(lang);

  // ── Pass 0: read every image (bounded concurrency) ──────────────────────────
  onProgress?.('Reading your images…', 12);
  const seeds: StorySeed[] = new Array(images.length);
  let next = 0;
  async function worker() {
    while (next < images.length) {
      const i = next++;
      seeds[i] = await readImage(images[i], i, lang);
      onProgress?.(`Reading image ${i + 1} of ${images.length}…`, 12 + Math.round((i / images.length) * 28));
    }
  }
  await Promise.all(Array.from({ length: Math.min(2, images.length) }, () => worker()));

  const seedBrief = JSON.stringify(seeds.map(s => ({
    file: s.filename, intent: s.caption, reading: s.reading, symbol: s.symbol, contributes: s.contributes,
  }))).slice(0, 14000);

  // ── Pass 1: story core ───────────────────────────────────────────────────────
  onProgress?.('Finding the story in your moodboard…', 48);
  const core = await callClaudeJSON<Core>({
    label: 'moodboard/core',
    max_tokens: 7000,
    prompt: `${preamble}

You are a story architect. From the MOODBOARD SEEDS below (each = an image, the
author's intent for it, and its visual/symbolic reading) build the core of ONE
coherent story in the genre "${genre}". Weave the images together — do not just
list them. The synopsis must cover the whole arc INCLUDING the ending.

MOODBOARD SEEDS:
"""
${seedBrief}
"""

Return ONLY valid JSON:
{
  "title": "the story's title",
  "logline": "one-sentence logline",
  "taglines": ["2-3 taglines"],
  "premise": "the engine of the story — the central dramatic question",
  "synopsis": "3-5 cinematic paragraphs, present tense, covering the full arc WITH the ending",
  "themes": ["3-5 themes"],
  "tone": "the tonal signature, faithful to the genre and the images' mood"
}`,
  });

  const coreBrief = JSON.stringify({ title: core.title, premise: core.premise, synopsis: core.synopsis, tone: core.tone }).slice(0, 6000);

  // ── Pass 2: characters + world ───────────────────────────────────────────────
  onProgress?.('Casting characters and building the world…', 66);
  const cw = await callClaudeJSON<CharsWorld>({
    label: 'moodboard/chars-world',
    max_tokens: 8000,
    prompt: `${preamble}

Develop the CHARACTERS and the WORLD of this story. Tie people and places back
to the moodboard images that inspired them wherever it fits.

STORY CORE: """${coreBrief}"""
MOODBOARD SEEDS: """${seedBrief.slice(0, 8000)}"""

Return ONLY valid JSON:
{
  "characters": [ { "name": "", "role": "protagonist|antagonist|ally|catalyst", "description": "who they are, want, fear", "arc": "start → end", "from_images": "which image(s) informed them, or 'invented'" } ],   // 4-7
  "world": { "summary": "the world and its logic", "places": [ { "name": "", "description": "" } ], "rules": "how this world works (magic/tech/society) or its social logic" }
}`,
  });

  // ── Pass 3: structure + moodboard map ────────────────────────────────────────
  onProgress?.('Structuring the plot and mapping your images…', 84);
  const st = await callClaudeJSON<Structure>({
    label: 'moodboard/structure',
    max_tokens: 8000,
    prompt: `${preamble}

Structure this story as a THREE-ACT beat sheet, and produce the MOODBOARD MAP:
for EVERY image below, one line saying what story element it became (a character,
a place, a scene, a turn, a motif). Strict causality between beats.

STORY CORE: """${coreBrief}"""
CHARACTERS: ${JSON.stringify((cw.characters ?? []).map(c => c.name)).slice(0, 800)}
IMAGES (filenames + intent): ${JSON.stringify(seeds.map(s => ({ file: s.filename, intent: s.caption }))).slice(0, 3000)}

Return ONLY valid JSON:
{
  "structure": {
    "overview": "how the three acts distribute the story",
    "beats": [ { "act": "Act 1|Act 2|Act 3", "title": "", "what_happens": "", "emotional_beat": "", "from_image": "filename if this beat grew from an image, else ''" } ]   // 9-14 beats
  },
  "moodboard_map": [ { "filename": "each image filename", "became": "the concrete story element it turned into" } ]   // ONE per image
}`,
  });

  onProgress?.('Assembling your story bible…', 94);
  return {
    genre,
    ...core,
    ...cw,
    ...st,
    seeds,
    closing_note: CLOSING_NOTE,
  };
}
