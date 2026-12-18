/**
 * character-extractor.ts — Character Consistency Engine, Part 1 (#1)
 *
 * Two-pass extraction — works on novels of any length:
 *
 *  PASS 1 — Name Scan
 *    Scans the full manuscript in 30k-char chunks.
 *    Each chunk sends a lightweight prompt that only asks for character names.
 *    Result: a de-duplicated set of up to 15 named characters.
 *
 *  PASS 2 — Profile Builder
 *    For each name, searches the full text for all mentions,
 *    collects up to 3k chars of surrounding context,
 *    and sends batches of 5 characters to Claude for visual profiling.
 *    Result: precise CharacterCards ready for injection into panel prompts.
 *
 * Improvement over the old approach (single 20k excerpt):
 *  - Characters introduced mid-novel or at the end are captured
 *  - Profiles are built from actual description passages, not the opening pages
 *  - Max 15 characters (was 10) with proper visual detail
 */

import { callClaude }  from '@/lib/services/ai-client';
import { parseJSON }   from '@/lib/utils/parse-json';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CharacterCard {
  name: string;
  /** Short physical description ready for injection (≤ 40 words). */
  physicalPromptSnippet: string;
  /** Full breakdown for registry / debugging. */
  detail: {
    age:                 string;
    build:               string;
    hairColor:           string;
    hairStyle:           string;
    eyeColor:            string;
    skinTone:            string;
    distinctiveFeatures: string;
    clothing:            string;
    expressionDefault:   string;
  };
  /** Optional LoRA trigger word — preserved from user-supplied config. */
  triggerWord?: string;
}

// ── Pass 1: Name scan ─────────────────────────────────────────────────────────

const NAMES_SYSTEM =
  `Extract all named human characters (or humanoid beings with a visual form) from this text excerpt.\n` +
  `Return ONLY a JSON array of name strings — no descriptions, no markdown, no explanation.\n` +
  `Example: ["Elena", "Marcus", "The Watcher"]\n` +
  `Exclude: place names, organisations, animals, abstract concepts. Maximum 20 names per chunk.`;

async function extractAllCharacterNames(
  text:        string,
  preExisting: string[],
): Promise<string[]> {
  const SCAN_CHUNK = 30000;
  const nameSet    = new Set<string>(preExisting.map(n => n.trim()).filter(Boolean));

  for (let start = 0; start < text.length; start += SCAN_CHUNK) {
    const chunk = text.slice(start, start + SCAN_CHUNK);
    try {
      const raw   = await callClaude({ system: NAMES_SYSTEM, prompt: chunk, max_tokens: 1024 });
      const names = parseJSON<string[]>(raw) ?? [];
      names.forEach(n => typeof n === 'string' && n.trim() && nameSet.add(n.trim()));
    } catch {
      // Non-fatal — partial name set is still useful
    }
  }

  return Array.from(nameSet);
}

// ── Pass 2: Context finder ────────────────────────────────────────────────────

/**
 * Finds all occurrences of `name` in `text` and returns up to `maxChars` of
 * surrounding context (150 chars before + 400 chars after each mention).
 */
function findCharacterContext(text: string, name: string, maxChars = 3000): string {
  const contexts:   string[] = [];
  let totalLen      = 0;
  let searchFrom    = 0;
  const lowerText   = text.toLowerCase();
  const lowerName   = name.toLowerCase();

  while (totalLen < maxChars) {
    const idx = lowerText.indexOf(lowerName, searchFrom);
    if (idx === -1) break;

    const contextStart = Math.max(0, idx - 150);
    const contextEnd   = Math.min(text.length, idx + 400);
    const ctx          = text.slice(contextStart, contextEnd).trim();

    contexts.push(ctx);
    totalLen  += ctx.length;
    searchFrom = idx + name.length;
  }

  return contexts.slice(0, 6).join('\n---\n');
}

// ── Pass 2: Profile builder ───────────────────────────────────────────────────

const PROFILE_SYSTEM =
  `You are a comic book character designer and literary analyst.\n` +
  `Build precise visual descriptions for the characters listed below, using the provided text excerpts.\n` +
  `Focus ONLY on physical and visual attributes an image model can use.\n` +
  `Return ONLY a valid JSON array — no markdown, no explanation.\n\n` +
  `For each character return:\n` +
  `{"name":string,"age":string,"build":string,"hairColor":string,"hairStyle":string,` +
  `"eyeColor":string,"skinTone":string,"distinctiveFeatures":string,"clothing":string,"expressionDefault":string}\n\n` +
  `If physical description is scarce, infer from role and personality.\n` +
  `Keep descriptions visual and concise.`;

async function buildProfilesFromContext(
  text:  string,
  names: string[],
): Promise<CharacterCard[]> {
  // Build context for each name
  const contexts = names
    .map(name => ({ name, context: findCharacterContext(text, name) }))
    .filter(c => c.context.length > 0);

  if (contexts.length === 0) return buildFallbackCards(names);

  const BATCH_SIZE = 5;
  const allCards:  CharacterCard[] = [];

  for (let i = 0; i < contexts.length; i += BATCH_SIZE) {
    const batch      = contexts.slice(i, i + BATCH_SIZE);
    const userPrompt = batch
      .map(c => `CHARACTER: ${c.name}\nCONTEXT EXCERPTS:\n${c.context}`)
      .join('\n\n===\n\n');

    try {
      const raw    = await callClaude({ system: PROFILE_SYSTEM, prompt: userPrompt, max_tokens: 2048 });
      const parsed = parseJSON<Record<string, string>[]>(raw) ?? [];
      allCards.push(...parsed.map(buildCard));
    } catch {
      // Fallback for failed batch
      allCards.push(...batch.map(c => ({
        name:                  c.name,
        physicalPromptSnippet: c.name,
        detail: {
          age: '', build: '', hairColor: '', hairStyle: '',
          eyeColor: '', skinTone: '', distinctiveFeatures: '',
          clothing: '', expressionDefault: '',
        },
      })));
    }
  }

  return allCards;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Two-pass character extraction.
 *  Pass 1: scan full text for all character names (any length novel)
 *  Pass 2: build visual profiles from aggregated context excerpts
 */
export async function extractCharacterCards(
  manuscriptText:   string,
  preExistingNames: string[] = [],
): Promise<CharacterCard[]> {
  try {
    // Pass 1: find all names from the full text
    const allNames  = await extractAllCharacterNames(manuscriptText, preExistingNames);
    const capped    = allNames.slice(0, 15);      // cap at 15 characters

    console.log(`[character-extractor] Found ${allNames.length} characters, profiling top ${capped.length}`);

    if (capped.length === 0) return buildFallbackCards(preExistingNames);

    // Pass 2: build visual profiles from actual text passages
    return await buildProfilesFromContext(manuscriptText, capped);
  } catch (err) {
    console.warn('[character-extractor] Two-pass extraction failed:', (err as Error).message);
    return buildFallbackCards(preExistingNames);
  }
}

// ── Card builder ──────────────────────────────────────────────────────────────

function buildCard(raw: Record<string, string>): CharacterCard {
  const name     = (raw.name ?? 'Unknown').trim();
  const age      = raw.age      ?? '';
  const build    = raw.build    ?? '';
  const hair     = [raw.hairStyle, raw.hairColor].filter(Boolean).join(' ') || '';
  const eyes     = raw.eyeColor ?? '';
  const skin     = raw.skinTone ?? '';
  const distinct = raw.distinctiveFeatures ?? '';
  const clothing = raw.clothing ?? '';
  const expr     = raw.expressionDefault ?? '';

  const parts = [
    build    && `${build} build`,
    skin     && `${skin} skin`,
    hair     && `${hair} hair`,
    eyes     && `${eyes} eyes`,
    age      && `age ${age}`,
    distinct || undefined,
    clothing && `wearing ${clothing}`,
    expr     && `expression: ${expr}`,
  ].filter(Boolean);

  return {
    name,
    physicalPromptSnippet: `${name}: ${parts.slice(0, 6).join(', ')}`,
    detail: {
      age,
      build,
      hairColor:           raw.hairColor ?? '',
      hairStyle:           raw.hairStyle ?? '',
      eyeColor:            eyes,
      skinTone:            skin,
      distinctiveFeatures: distinct,
      clothing,
      expressionDefault:   expr,
    },
  };
}

/** Minimal fallback cards when both passes fail. */
function buildFallbackCards(names: string[]): CharacterCard[] {
  return names.map(name => ({
    name,
    physicalPromptSnippet: name,
    detail: {
      age: '', build: '', hairColor: '', hairStyle: '',
      eyeColor: '', skinTone: '', distinctiveFeatures: '',
      clothing: '', expressionDefault: '',
    },
  }));
}
