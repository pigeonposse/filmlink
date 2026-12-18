/**
 * story-development.ts — Story Bible Generator
 *
 * Given what the author wants to happen in Act I, Act II, and Act III,
 * the system creates a full creative bible WITHOUT writing the novel.
 * This preserves human creativity while providing professional structure.
 *
 * Output (StoryBible):
 *   • 3 title ideas
 *   • Full synopsis (~1 page)
 *   • Plot structure: Introducción / Nudo / Desenlace (Save the Cat internally)
 *   • Character profiles (physical + psychological)
 *   • Plot map with key tension moments
 *   • Locations
 *   • Extra creative ideas
 */

import { callClaude } from '@/lib/services/ai-client';
import { parseJSON as parseJSONUtil } from '@/lib/utils/parse-json';
import { richnessDirective } from '@/lib/services/prompt-quality';
import { craftCanonBlock } from '@/lib/lenses/craft-canon';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PlotSection {
  summary:       string;
  beats:         string[];    // concrete narrative beats for this section
  emotional_arc: string;      // how the reader/protagonist feels
}

export interface NudoSection extends PlotSection {
  midpoint: string;           // the story's central pivot moment
}

export interface StoryBible {
  title_ideas:     string[];   // exactly 3 title suggestions

  synopsis:        string;     // long synopsis (~1 page)

  plot_structure: {
    introduccion: PlotSection;
    nudo:         NudoSection;
    desenlace:    PlotSection;
  };

  characters: {
    name:                   string;
    role:                   string;   // Protagonista / Antagonista / Aliado / etc.
    age:                    string;
    physical_description:   string;
    psychological_profile:  string;
    arc:                    string;
    key_relationships:      string;
  }[];

  plot_map: {
    key_points: {
      moment:       string;    // what happens
      position:     string;    // 'Introducción' | 'Nudo - inicio' | 'Punto medio' | etc.
      significance: string;    // why it matters
    }[];
    tension_curve: string;     // description of how tension builds
  };

  locations: {
    name:         string;
    description:  string;
    atmosphere:   string;
    significance: string;
  }[];

  extra_ideas: string[];       // 4-6 creative suggestions
}

// ── Save the Cat phase hints ──────────────────────────────────────────────────

const STC_INTRO = `Opening Image, Theme Stated, Set-Up, Catalyst, Debate, Break into Two`;
const STC_NUDO  = `B Story, Fun and Games, Midpoint, Bad Guys Close In, All Is Lost, Dark Night of the Soul`;
const STC_DES   = `Break into Three, Finale (Gathering the Team → Executing the Plan → High Tower Surprise → Dig Deep → Execution of New Plan), Final Image`;

// ── Main export ───────────────────────────────────────────────────────────────

export async function developStory(
  idea:      string,
  genre:     string,
  pages:     number,
  language:  string,
  onProgress?: (msg: string, pct: number) => void,
  act1Input?: string,
  act2Input?: string,
  act3Input?: string,
): Promise<StoryBible> {

  const lang = language === 'es' ? 'Spanish' : language === 'fr' ? 'French' : 'English';

  onProgress?.('Leyendo tu idea...', 10);

  // ── Build context block from act inputs or full idea ─────────────────────────
  let contextBlock: string;
  if (act1Input || act2Input || act3Input) {
    contextBlock = [
      `GENRE: ${genre}`,
      `TARGET LENGTH: ~${pages} pages`,
      `OUTPUT LANGUAGE: ${lang}`,
      '',
      act1Input ? `WHAT HAPPENS IN ACT I (INTRODUCCIÓN):\n${act1Input}` : '',
      act2Input ? `WHAT HAPPENS IN ACT II (NUDO):\n${act2Input}` : '',
      act3Input ? `WHAT HAPPENS IN ACT III (DESENLACE):\n${act3Input}` : '',
      idea ? `\nADDITIONAL CONTEXT:\n${idea}` : '',
    ].filter(Boolean).join('\n\n');
  } else {
    contextBlock = `STORY CONCEPT:\n${idea}\n\nGENRE: ${genre}\nTARGET LENGTH: ~${pages} pages\nOUTPUT LANGUAGE: ${lang}`;
  }

  // ── PART 1: title ideas + synopsis + plot structure ───────────────────────────
  onProgress?.('Construyendo sinopsis y estructura de la trama...', 25);

  const prompt1 = `${richnessDirective()}
${craftCanonBlock()}

You are a professional story architect and novelist. Create the FIRST part of a story development bible for an author who will write the novel themselves.

${contextBlock}

SAVE THE CAT STRUCTURE REFERENCE:
- INTRODUCCIÓN uses beats: ${STC_INTRO}
- NUDO uses beats: ${STC_NUDO}
- DESENLACE uses beats: ${STC_DES}

Do NOT write the novel. Create a GUIDE. The author needs structure, not prose.

Return ONLY a valid JSON object (no markdown fences, no extra text):
{
  "title_ideas": [
    "Title Option 1 — evocative, specific to this story",
    "Title Option 2 — different angle or tone",
    "Title Option 3 — poetic or thematic"
  ],
  "synopsis": "A full-page synopsis (minimum 4 paragraphs): setup and protagonist introduction, inciting incident and act break, escalating conflict and midpoint revelation, climax and resolution. Be specific to THIS story.",
  "plot_structure": {
    "introduccion": {
      "summary": "2-3 paragraph summary of the INTRODUCCIÓN (Act I). Specific events, not generic descriptions.",
      "beats": [
        "Concrete beat 1 specific to this story",
        "Concrete beat 2 — the inciting incident",
        "Concrete beat 3 — the protagonist's decision",
        "Concrete beat 4 — crossing the threshold into Act II"
      ],
      "emotional_arc": "How the protagonist and reader feel at the start vs. end of the Introducción"
    },
    "nudo": {
      "summary": "2-3 paragraph summary of the NUDO (Act II). Two halves: before and after the midpoint.",
      "beats": [
        "Concrete beat 1 — entering the new world",
        "Concrete beat 2 — first real test",
        "Concrete beat 3 — B story introduction",
        "Concrete beat 4 — fun and games / protagonist trying new skills",
        "Concrete beat 5 — midpoint shift",
        "Concrete beat 6 — bad guys close in / escalation",
        "Concrete beat 7 — All Is Lost moment",
        "Concrete beat 8 — Dark Night of the Soul"
      ],
      "midpoint": "The exact pivot moment at the center of the story — what changes, what the protagonist realizes",
      "emotional_arc": "The emotional journey from false hope through loss to the decision to fight"
    },
    "desenlace": {
      "summary": "2-3 paragraph summary of the DESENLACE (Act III). The sprint to the end.",
      "beats": [
        "Concrete beat 1 — Break into Three / new decision",
        "Concrete beat 2 — gathering resources / team",
        "Concrete beat 3 — the plan in action",
        "Concrete beat 4 — high tower surprise / twist",
        "Concrete beat 5 — dig deep / protagonist's final transformation",
        "Concrete beat 6 — climax and resolution",
        "Concrete beat 7 — Final Image (mirrors the opening)"
      ],
      "emotional_arc": "How the protagonist is transformed by the end — what they have become"
    }
  }
}`;

  let raw1: string;
  try {
    raw1 = await callClaude({ prompt: prompt1, max_tokens: 8000 });
  } catch (err) {
    console.error('[story-development] Part 1 failed:', (err as Error).message);
    throw new Error(`Error al generar la sinopsis y trama: ${(err as Error).message}`);
  }

  // ── PART 2: characters + plot map + locations + extra ideas ───────────────────
  onProgress?.('Desarrollando personajes, localizaciones e ideas...', 60);

  const prompt2 = `${richnessDirective()}
${craftCanonBlock()}

You are a professional story architect and novelist. Create the SECOND part of a story development bible.

${contextBlock}

Return ONLY a valid JSON object (no markdown fences, no extra text):
{
  "characters": [
    {
      "name": "Full Name",
      "role": "Protagonista / Antagonista / Aliado / etc.",
      "age": "age or range, e.g. '28' or 'early 30s'",
      "physical_description": "Visual description in 2-3 sentences: height, build, hair, eyes, distinctive features, typical clothing",
      "psychological_profile": "2-3 sentences: core personality, fears, desires, how they relate to others, their internal conflict",
      "arc": "2-3 sentences: who they are at the start, what forces change them, who they become by the end",
      "key_relationships": "1-2 sentences: their most important relationship(s) and how it drives the story"
    }
  ],
  "plot_map": {
    "key_points": [
      {
        "moment": "Specific event that happens — active voice, present tense",
        "position": "Introducción / Nudo-inicio / Punto Medio / Nudo-final / Desenlace",
        "significance": "Why this moment changes everything"
      }
    ],
    "tension_curve": "2-3 sentences describing how tension builds and releases across the three acts"
  },
  "locations": [
    {
      "name": "Location name",
      "description": "2-3 sentences: physical details, size, layout, what it looks/smells/sounds like",
      "atmosphere": "The emotional feel — what characters and readers experience here",
      "significance": "Why this place matters to the story — what scenes happen here, what it represents"
    }
  ],
  "extra_ideas": [
    "Creative suggestion 1 — a subplot, visual motif, or thematic element to consider",
    "Creative suggestion 2 — a character detail or relationship dynamic",
    "Creative suggestion 3 — a scene that would be powerful",
    "Creative suggestion 4 — a narrative technique that fits this story",
    "Creative suggestion 5 — an unexpected twist or complication to consider"
  ]
}`;

  let raw2: string;
  try {
    raw2 = await callClaude({ prompt: prompt2, max_tokens: 8000 });
  } catch (err) {
    console.error('[story-development] Part 2 failed:', (err as Error).message);
    throw new Error(`Error al generar personajes y localizaciones: ${(err as Error).message}`);
  }

  onProgress?.('Ensamblando la biblia narrativa...', 88);

  // Both parts are required — a silent {} fallback here yields a bible PDF with
  // placeholder "Sin título" content, which is the empty-file failure mode we
  // are eliminating. Surface parse failures as a job error instead.
  function parseJson<T>(raw: string, label: string): Partial<T> {
    const result = parseJSONUtil<T>(raw);
    if (!result) {
      console.error(`[story-development] ${label} JSON parse failed. Preview:`, raw.slice(0, 600));
      throw new Error(
        `La IA no devolvió un JSON válido para "${label}". La respuesta probablemente ` +
        `se truncó o llegó malformada — por favor reintenta.`,
      );
    }
    return result as Partial<T>;
  }

  type Part1 = Pick<StoryBible, 'title_ideas' | 'synopsis' | 'plot_structure'>;
  type Part2 = Pick<StoryBible, 'characters' | 'plot_map' | 'locations' | 'extra_ideas'>;

  const p1 = parseJson<Part1>(raw1, 'story development — synopsis & plot');
  const p2 = parseJson<Part2>(raw2, 'story development — characters & locations');

  const bible: StoryBible = {
    title_ideas:     p1.title_ideas     ?? ['Sin título (opción 1)', 'Sin título (opción 2)', 'Sin título (opción 3)'],
    synopsis:        p1.synopsis        ?? idea.slice(0, 600),
    plot_structure:  p1.plot_structure  ?? {
      introduccion: { summary: '', beats: [], emotional_arc: '' },
      nudo:         { summary: '', beats: [], midpoint: '', emotional_arc: '' },
      desenlace:    { summary: '', beats: [], emotional_arc: '' },
    },
    characters:      p2.characters      ?? [],
    plot_map:        p2.plot_map        ?? { key_points: [], tension_curve: '' },
    locations:       p2.locations       ?? [],
    extra_ideas:     p2.extra_ideas     ?? [],
  };

  onProgress?.('¡Listo!', 100);
  return bible;
}
