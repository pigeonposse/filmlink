/**
 * concept-art-engine.ts — Motor de Concept Art de Referencia
 *
 * Genera imágenes internas de referencia para:
 *  - Personajes (concept art de cada personaje extraído)
 *  - Localizaciones clave (concept art de escenarios)
 *
 * Estas imágenes NO se muestran al usuario — son referencias internas usadas
 * por el motor de renderizado de viñetas para mantener consistencia visual
 * entre paneles (equivalente a IP-Adapter / img2img conditioning).
 *
 * Flujo:
 *  1. Se llama generateAllConceptArt() tras la extracción de personajes
 *  2. Las URLs se almacenan en ConceptArtLibrary (Map<name, url>)
 *  3. Al renderizar cada viñeta, renderPanelWithReference() recupera las
 *     imágenes relevantes y las pasa como conditioning a Flux Dev img2img
 *
 * Modelo: black-forest-labs/flux-dev-img2img via the model runtime
 * (prompt_strength=0.35 → fuerte conditioning, sutil variación de pose/luz)
 */

import { createRuntime, isRuntimeConfigured } from '@/lib/providers/runtime';
import type { CharacterCard } from '@/lib/consistency/character-extractor';

const runtime = createRuntime();

// ── Types ─────────────────────────────────────────────────────────────────────

export interface ConceptArtEntry {
  name:        string;
  type:        'character' | 'location';
  description: string;
  referenceUrl: string;
  /** Timestamp of generation */
  generatedAt: number;
}

export interface LocationConceptInput {
  name:        string;
  description: string;
  genre:       string;
}

// ── Library ────────────────────────────────────────────────────────────────────

/**
 * In-memory store of concept art references for the current job.
 * Key = character name (lowercased) or location slug.
 */
export class ConceptArtLibrary {
  private readonly store = new Map<string, ConceptArtEntry>();

  set(name: string, entry: ConceptArtEntry): void {
    this.store.set(name.toLowerCase(), entry);
  }

  get(name: string): ConceptArtEntry | undefined {
    return this.store.get(name.toLowerCase());
  }

  has(name: string): boolean {
    return this.store.has(name.toLowerCase());
  }

  /**
   * Returns all reference URLs for the given character names (found in library).
   * Used to select conditioning images when rendering a panel.
   */
  getReferencesForCharacters(names: string[]): string[] {
    return names
      .map(n => this.get(n)?.referenceUrl)
      .filter((u): u is string => !!u);
  }

  /** Returns reference URL for a location slug, if available. */
  getLocationReference(locationKey: string): string | undefined {
    return this.get(locationKey)?.referenceUrl;
  }

  getAll(): ConceptArtEntry[] {
    return [...this.store.values()];
  }

  size(): number {
    return this.store.size;
  }
}

// ── Concept art prompt builders ───────────────────────────────────────────────

/**
 * Builds a detailed concept art prompt for a character.
 * Designed to produce a clean, front-facing reference sheet suitable for
 * img2img conditioning — not a dramatic action scene.
 */
function buildCharacterConceptPrompt(char: CharacterCard, genre: string): string {
  const desc = [
    char.physicalPromptSnippet,
    char.detail.clothing         ? `Clothing: ${char.detail.clothing}` : '',
    char.detail.distinctiveFeatures ? `Distinctive: ${char.detail.distinctiveFeatures}` : '',
  ].filter(Boolean).join('. ');

  return [
    `Full-body character reference sheet, ${genre} comic book art style.`,
    `Character: ${char.name}.`,
    desc ? `Appearance: ${desc}.` : '',
    `Neutral front-facing pose, arms slightly away from body.`,
    `Clean white background, bright even lighting.`,
    `Show full costume and face clearly.`,
    `Concept art quality, professional illustration, sharp lines, no background clutter.`,
    `This is an internal character design reference — maximum visual clarity.`,
  ].filter(Boolean).join(' ');
}

/**
 * Builds a concept art prompt for a location/setting.
 * Produces an establishing-shot reference of the environment.
 */
function buildLocationConceptPrompt(loc: LocationConceptInput): string {
  return [
    `Establishing shot concept art for a ${loc.genre} comic book.`,
    `Location: ${loc.name}.`,
    `Description: ${loc.description}.`,
    `Wide angle, full environment visible, good lighting to show all details.`,
    `No characters present — pure environment reference.`,
    `Professional concept art quality, sharp lines, detailed architecture and atmosphere.`,
  ].filter(Boolean).join(' ');
}

// ── Model runtime helpers ─────────────────────────────────────────────────────────

/**
 * Generates a concept art image via Flux Dev (standard quality, 28 steps).
 * Returns the provider CDN URL.
 */
async function generateConceptImage(prompt: string): Promise<string> {
  const output = await runtime.run(
    'black-forest-labs/flux-dev' as `${string}/${string}`,
    {
      input: {
        prompt,
        width:               768,
        height:              1024,
        num_inference_steps: 28,
        guidance_scale:      3.5,
        output_format:       'webp',
        output_quality:      95,
      },
    }
  );
  return Array.isArray(output) ? String(output[0]) : String(output);
}

/**
 * Renders a comic panel using a reference image for character consistency.
 *
 * Uses flux-dev img2img with low prompt_strength (0.30–0.45) so the model
 * adapts the reference image to the panel's composition, pose, and action
 * without drifting from the character's established appearance.
 *
 * @param panelPrompt   Full multi-stage prompt for the panel
 * @param referenceUrl  Concept art URL to use as conditioning image
 * @param strength      How much the prompt overrides the reference (0.0–1.0).
 *                      Lower = more faithful to reference appearance.
 *                      Default 0.38 = strong character consistency, flexible pose.
 */
export async function renderPanelWithReference(
  panelPrompt:  string,
  referenceUrl: string,
  width:        number,
  height:       number,
  strength      = 0.38,
): Promise<string> {
  const output = await runtime.run(
    'black-forest-labs/flux-dev' as `${string}/${string}`,
    {
      input: {
        prompt:              panelPrompt,
        image:               referenceUrl,
        prompt_strength:     strength,
        width,
        height,
        num_inference_steps: 28,
        guidance_scale:      3.5,
        output_format:       'webp',
        output_quality:      92,
      },
    }
  );
  return Array.isArray(output) ? String(output[0]) : String(output);
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Generates concept art for all characters in the registry.
 * Runs in parallel batches of 3 to avoid provider rate limits.
 *
 * @param characters  Array of CharacterCards from the character extractor
 * @param genre       Story genre (for style consistency)
 * @param library     ConceptArtLibrary to populate with results
 * @param onProgress  Optional progress callback
 */
export async function generateCharacterConceptArt(
  characters:  CharacterCard[],
  genre:       string,
  library:     ConceptArtLibrary,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const BATCH = 3;
  let done    = 0;
  const total = characters.length;

  for (let i = 0; i < characters.length; i += BATCH) {
    const batch = characters.slice(i, i + BATCH);

    await Promise.all(
      batch.map(async char => {
        try {
          const prompt = buildCharacterConceptPrompt(char, genre);
          const url    = await generateConceptImage(prompt);

          library.set(char.name, {
            name:         char.name,
            type:         'character',
            description:  char.physicalPromptSnippet ?? '',
            referenceUrl: url,
            generatedAt:  Date.now(),
          });

          console.log(`[concept-art] Generated reference for character: ${char.name}`);
        } catch (err) {
          console.warn(`[concept-art] Failed for ${char.name}:`, (err as Error).message);
          // Failure is non-fatal — panel rendering falls back to text-only prompts
        } finally {
          done++;
          onProgress?.(done, total);
        }
      })
    );
  }
}

/**
 * Generates concept art for unique locations extracted from the PageCards.
 * Deduplicates similar location names before generating.
 *
 * @param locations  Array of location inputs
 * @param library    ConceptArtLibrary to populate
 */
export async function generateLocationConceptArt(
  locations: LocationConceptInput[],
  library:   ConceptArtLibrary,
): Promise<void> {
  const BATCH = 2;

  for (let i = 0; i < locations.length; i += BATCH) {
    const batch = locations.slice(i, i + BATCH);

    await Promise.all(
      batch.map(async loc => {
        const key = slugify(loc.name);
        if (library.has(key)) return;   // already generated

        try {
          const prompt = buildLocationConceptPrompt(loc);
          const url    = await generateConceptImage(prompt);

          library.set(key, {
            name:         loc.name,
            type:         'location',
            description:  loc.description,
            referenceUrl: url,
            generatedAt:  Date.now(),
          });

          console.log(`[concept-art] Generated reference for location: ${loc.name}`);
        } catch (err) {
          console.warn(`[concept-art] Location failed for ${loc.name}:`, (err as Error).message);
        }
      })
    );
  }
}

/**
 * Extracts unique location inputs from a set of PageCards.
 * Deduplicates by similarity (first 30 chars of location string).
 */
export function extractUniqueLocations(
  pageCards: { location: string }[],
  genre:     string,
): LocationConceptInput[] {
  const seen = new Set<string>();
  const result: LocationConceptInput[] = [];

  for (const card of pageCards) {
    const key = card.location.slice(0, 30).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!seen.has(key) && card.location.trim().length > 0) {
      seen.add(key);
      result.push({
        name:        card.location.slice(0, 60),
        description: card.location,
        genre,
      });
    }
  }

  return result;
}

// ── Utility ───────────────────────────────────────────────────────────────────

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
