/**
 * film-dossier.ts — "Generate your film dossier".
 *
 * Takes a cinematographic project (a pitch, an idea, a treatment or a full
 * script) and produces the RAW MATERIAL a filmmaker needs to BUILD their own
 * professional dossier (dossier de venta / pitch bible) — a 35-40 page report,
 * NOT the final designed dossier itself.
 *
 * Nine sections (see FilmDossier):
 *   a) Logline            — 3 loglines + rationale
 *   b) Synopsis           — short (1 paragraph) + long treatment (1-3 pages)
 *   c) Narrative depth     — beat sheet + universal themes & subtext
 *   d) Director's note     — nota de intención
 *   e) Characters          — protagonist/antagonist profiles + ideal casting
 *   f) Visual & sound      — 20 similar films + palette + camera/light/design/music
 *   g) Format & tech sheet — genre, runtime, language, locations, shooting format
 *   h) Target & market     — demographics + 2-3 commercial benchmarks
 *   i) Commercial elements — USP/hook + 5-10 taglines + festival/distribution strategy
 *
 * Three synthesis passes keep each JSON response within the token budget.
 */

import { callClaudeJSON }  from '@/lib/services/ai-client';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import { detectLanguage }  from '@/lib/utils/detect-language';
import { readFully }       from '@/lib/extraction/deep-digest';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Logline { text: string; angle: string }        // angle = why it works
export interface Beat    { beat: string; page: string; description: string }
export interface Theme   { theme: string; how_it_appears: string; subtext: string }

export interface CharacterProfile {
  name: string;
  role: string;                 // protagonista / antagonista / secundario clave
  one_line: string;             // one-line essence
  psychology: string;
  motivation: string;           // what they want / need
  arc: string;                  // transformation
  ideal_casting: string;        // 2-3 reference actors + the archetype, not a demand
}

export interface SimilarFilm { title: string; year: string; influence: string }  // what we borrow from it

export interface FilmDossier {
  title: string;
  tagline_hero: string;         // the single strongest tagline (cover)

  // a) Logline
  loglines: Logline[];

  // b) Synopsis
  synopsis_short: string;                 // 1 paragraph
  synopsis_long: string;                  // treatment, 1-3 pages of prose

  // c) Narrative depth & theme
  beat_sheet: Beat[];                     // incidente incitador → punto medio → clímax…
  themes: Theme[];                        // universal themes + subtext

  // d) Director's note
  directors_note: string;                 // nota de intención (1st person, the "why")

  // e) Characters
  characters: CharacterProfile[];

  // f) Visual & sound proposal (moodboard / look & feel)
  similar_films: SimilarFilm[];           // ~20 reference films with the influence taken
  palette: { description: string; rationale: string; colours: string[] };  // colours = plain names
  camera_style: string;
  lighting: string;
  production_design: string;
  sound_music: string;                    // musical references & sound identity

  // g) Format & technical sheet
  tech_sheet: {
    genre: string;
    subgenre: string;
    runtime: string;
    format: string;                       // largometraje / serie / corto
    language: string;
    locations: string;
    shooting_format: string;              // digital 4K / 16mm / anamórfico…
    aspect_ratio: string;
  };

  // h) Target & market (benchmarking)
  target_audience: string;                // demographics + psychographics
  market_benchmarks: { title: string; why: string }[];  // 2-3 successful commercial refs

  // i) Commercial elements & sales
  usp: string;                            // unique selling proposition / the hook
  taglines: string[];                     // 5-10
  festival_strategy: string;              // Sitges / Fantasia / Cannes / San Sebastián / Sundance
  distribution_strategy: string;          // streaming vs salas vs híbrido
}

// ── helpers ───────────────────────────────────────────────────────────────────

const LANG_NAME: Record<string, string> = {
  es: 'español', en: 'English', fr: 'français', de: 'Deutsch',
  pt: 'português', it: 'italiano',
};

function langInstruction(lang: string): string {
  return `Write EVERY value entirely in ${LANG_NAME[lang] ?? 'español'}. Film titles keep their original names.`;
}

// ── Passes ──────────────────────────────────────────────────────────────────────

type PassA = Pick<FilmDossier,
  'title' | 'tagline_hero' | 'loglines' | 'synopsis_short' | 'synopsis_long' |
  'beat_sheet' | 'themes' | 'directors_note'>;

type PassB = Pick<FilmDossier,
  'characters' | 'similar_films' | 'palette' | 'camera_style' | 'lighting' |
  'production_design' | 'sound_music'>;

type PassC = Pick<FilmDossier,
  'tech_sheet' | 'target_audience' | 'market_benchmarks' | 'usp' | 'taglines' |
  'festival_strategy' | 'distribution_strategy'>;

// ── Public API ───────────────────────────────────────────────────────────────────

export async function buildFilmDossier(
  projectText: string,
  onProgress?: (msg: string, pct: number) => void,
  langHint?: string,
): Promise<FilmDossier> {
  const lang = langHint || detectLanguage(projectText);
  const preamble = qualityPreamble(lang);
  const li = langInstruction(lang);
  // A pitch document fits as-is; a full screenplay or novel gets digested so
  // the dossier is built on the whole story, not its first act.
  const project = await readFully(projectText, 24000, { onProgress });

  // ── Pass A: story core (logline, synopsis, beats, themes, director's note) ──
  onProgress?.('Definiendo logline, sinopsis y estructura…', 22);
  const a = await callClaudeJSON<PassA>({
    label: 'film-dossier/story',
    max_tokens: 9000,
    prompt: `${preamble}

You are a development executive and script doctor building the material for a
professional film dossier (dossier de venta) from the project below. This is
the RAW MATERIAL a producer will use to build their pitch — be concrete,
industry-literate and evocative. ${li}

PROJECT:
"""
${project}
"""

Return ONLY valid JSON with this exact shape:
{
  "title": "the project title (infer a strong one if none given)",
  "tagline_hero": "the single strongest one-line tagline for the cover",
  "loglines": [ { "text": "a complete logline (protagonist + goal + obstacle + stakes)", "angle": "why this framing works commercially/dramatically" } ],  // EXACTLY 3, each a different angle
  "synopsis_short": "one tight paragraph (80-120 words) that could open a pitch",
  "synopsis_long": "a full treatment in flowing prose, 4-7 substantial paragraphs, covering the whole story WITH its ending — this is the long synopsis / tratamiento",
  "beat_sheet": [ { "beat": "beat name (e.g. Incidente incitador, Primer punto de giro, Punto medio, Crisis, Clímax, Resolución)", "page": "approx page/minute", "description": "what happens and why it matters dramatically" } ],  // 8-12 beats, MUST include incidente incitador, punto medio and clímax
  "themes": [ { "theme": "a universal theme", "how_it_appears": "how the story dramatises it", "subtext": "the subtext beneath the plot" } ],  // 3-5
  "directors_note": "a first-person nota de intención del director: the personal/artistic 'why', tone, and vision — 2-3 paragraphs, sincere and specific"
}`,
  });

  // ── Pass B: characters + visual/sound proposal (moodboard) ──────────────────
  onProgress?.('Perfilando personajes y propuesta visual y sonora…', 52);
  const b = await callClaudeJSON<PassB>({
    label: 'film-dossier/visual',
    max_tokens: 10000,
    prompt: `${preamble}

Continue building the film dossier for this project. Now the CHARACTERS and the
VISUAL & SOUND proposal (moodboard / look & feel). Be a cinephile: reference
REAL films precisely. ${li}

PROJECT:
"""
${project}
"""

Return ONLY valid JSON with this exact shape:
{
  "characters": [ { "name": "", "role": "protagonista | antagonista | secundario clave", "one_line": "essence in one line", "psychology": "inner life, wound, contradiction", "motivation": "what they want vs what they need", "arc": "their transformation across the story", "ideal_casting": "2-3 reference actors + the archetype (a casting DIRECTION, not a demand)" } ],  // the main cast, 4-7 characters, protagonists AND antagonists
  "similar_films": [ { "title": "real film", "year": "", "influence": "the SPECIFIC thing this project borrows or echoes (tone, palette, structure, world, pacing)" } ],  // EXACTLY 20 real, well-chosen reference films
  "palette": { "description": "the chromatic palette in words (moods and where colours appear)", "rationale": "why this palette serves the story emotionally", "colours": ["plain colour names, e.g. 'azul medianoche', 'ámbar sucio'"] },  // 5-7 colours
  "camera_style": "camera & movement language (lenses, framing, movement, references)",
  "lighting": "lighting design and its emotional intent",
  "production_design": "world, textures, wardrobe, locations look",
  "sound_music": "sound identity + concrete musical references (artists, composers, tracks or genres)"
}`,
  });

  // ── Pass C: tech sheet, market, commercial & distribution strategy ──────────
  onProgress?.('Ficha técnica, mercado y estrategia comercial…', 78);
  const c = await callClaudeJSON<PassC>({
    label: 'film-dossier/market',
    max_tokens: 8000,
    prompt: `${preamble}

Final section of the film dossier: the FORMAT & TECHNICAL SHEET, the TARGET &
MARKET analysis, and the COMMERCIAL & SALES elements including a festival and
distribution strategy. Think like a sales agent and a festival programmer. ${li}

PROJECT:
"""
${project}
"""

Return ONLY valid JSON with this exact shape:
{
  "tech_sheet": { "genre": "", "subgenre": "", "runtime": "estimated runtime", "format": "largometraje | serie | cortometraje", "language": "", "locations": "type & number of locations", "shooting_format": "e.g. digital 4K, 16mm, anamórfico", "aspect_ratio": "e.g. 2.39:1" },
  "target_audience": "primary + secondary audience: demographics AND psychographics (who they are, what they watch)",
  "market_benchmarks": [ { "title": "a commercially successful comparable title", "why": "what its success proves about this project's market" } ],  // 2-3
  "usp": "the Unique Selling Proposition — the single hook that makes buyers pay attention",
  "taglines": ["punchy sales taglines"],  // 5-10
  "festival_strategy": "which festivals to target and why (Sitges, Fantasia, Cannes, San Sebastián, Sundance…), tied to this specific project's identity",
  "distribution_strategy": "the realistic route to audience: streaming vs theatrical vs hybrid, and the reasoning"
}`,
  });

  onProgress?.('Ensamblando el informe…', 92);

  return {
    ...a,
    ...b,
    ...c,
    // guard against missing arrays so the PDF never crashes
    loglines:         a.loglines        ?? [],
    beat_sheet:       a.beat_sheet       ?? [],
    themes:           a.themes           ?? [],
    characters:       b.characters       ?? [],
    similar_films:    b.similar_films    ?? [],
    taglines:         c.taglines         ?? [],
    market_benchmarks: c.market_benchmarks ?? [],
  };
}
