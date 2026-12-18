/**
 * visual-reference-index.ts — the collection's visual memory.
 *
 * THE PROBLEM THIS SOLVES
 * Every illustration used to be generated in isolation from the others. The
 * user's style references kept the *technique* consistent, but nothing kept the
 * *subjects* consistent: the protagonist could be a bearded man in illustration
 * 2 and clean-shaven in illustration 5, because the model had never seen
 * illustration 2 when it drew illustration 5.
 *
 * THE FIX
 * As each illustration is produced it becomes a reference for the ones that
 * follow. The index records, per character and per element, which finished
 * images it appears in. When a later scene features the same character, those
 * images are fed back to the generator as visual references, so illustration 5
 * is drawn already knowing what that character looks like.
 *
 * This makes generation ORDER-DEPENDENT: the set must be rendered in sequence,
 * because image N depends on images 1..N-1. That is a deliberate trade of
 * throughput for continuity — the thing that separates a collection from a pile
 * of unrelated pictures.
 */

import type { SceneFacts } from './scene-extraction';

export interface VisualEntry {
  /** Data URIs of finished illustrations this subject appears in, newest last. */
  references: string[];
  /** Running visual description, refined as more illustrations show the subject. */
  consolidated: string;
  /** How many scenes this subject has appeared in. */
  appearances: number;
}

export interface VisualReferenceIndex {
  characters: Record<string, VisualEntry>;
  elements: Record<string, VisualEntry>;
}

/** How many past images of one subject to carry forward. */
const MAX_REFS_PER_SUBJECT = 3;

/** How many subject references may accompany a single generation. */
const MAX_REFS_PER_SCENE = 2;

export function createIndex(): VisualReferenceIndex {
  return { characters: {}, elements: {} };
}

/** Names differ in case and accents between scenes; match on a stable key. */
function key(name: string): string {
  return name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Words that carry no identity on their own. */
const STOP = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'the', 'a', 'an', 'of']);

/** The identifying words of a name, without articles or prepositions. */
function contentWords(k: string): string[] {
  return k.split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !STOP.has(w));
}

/**
 * Find an existing entry for a subject the text may have named differently.
 *
 * Prose does not repeat a name verbatim: chapter 1 writes "el bosque de Aldán"
 * and chapter 12 writes "el bosque". An exact key match would treat those as
 * two different forests and the continuity would silently never happen — which
 * is the whole failure this index exists to prevent.
 *
 * A candidate matches when one name's content words are a subset of the
 * other's, which pairs "bosque" with "bosque de Aldán" while keeping "bosque"
 * and "castillo" apart.
 */
function findEntry(bucket: Record<string, VisualEntry>, name: string): string | undefined {
  const k = key(name);
  if (bucket[k]) return k;

  const words = contentWords(k);
  if (words.length === 0) return undefined;

  for (const existing of Object.keys(bucket)) {
    const ew = contentWords(existing);
    if (ew.length === 0) continue;
    const subset = words.every(w => ew.includes(w)) || ew.every(w => words.includes(w));
    if (subset) return existing;
  }
  return undefined;
}

function touch(bucket: Record<string, VisualEntry>, name: string, image: string, description: string) {
  // Reuse the entry a differently-worded mention already created, so the same
  // subject does not fork into two.
  const k = findEntry(bucket, name) ?? key(name);
  if (!k) return;
  const entry = bucket[k] ?? { references: [], consolidated: '', appearances: 0 };
  entry.references = [...entry.references, image].slice(-MAX_REFS_PER_SUBJECT);
  entry.appearances += 1;
  // The first description wins as the base; later scenes append only what is new,
  // so the consolidated look does not drift with every restatement.
  if (!entry.consolidated) entry.consolidated = description.trim();
  else if (description.trim() && !entry.consolidated.includes(description.trim().slice(0, 40))) {
    entry.consolidated = `${entry.consolidated}; ${description.trim()}`.slice(0, 400);
  }
  bucket[k] = entry;
}

/**
 * Record a finished illustration against every character and element the scene
 * literally contained. Called after the image exists, never before.
 */
export function registerIllustration(
  index: VisualReferenceIndex,
  facts: SceneFacts | undefined,
  imageDataUri: string,
): void {
  if (!facts || !imageDataUri) return;

  for (const c of facts.characters ?? []) {
    if (!c?.name) continue;
    touch(index.characters, c.name, imageDataUri, c.position ?? '');
  }

  // The setting's named location is worth keeping consistent: a recurring room
  // or landscape should look like itself across the collection.
  const place = facts.setting?.location?.trim();
  if (place && place.toLowerCase() !== 'no descrita') {
    const materials = (facts.setting?.materials ?? []).join(', ');
    touch(index.elements, place, imageDataUri, materials);
  }

  // Recurring subjects the passage named — a forest, a portrait, a sword. These
  // are the reason chapter 12's forest can look like chapter 1's.
  for (const el of facts.key_elements ?? []) {
    if (!el?.name) continue;
    touch(index.elements, el.name, imageDataUri, el.description ?? '');
  }
}

export interface CarriedReferences {
  /** Past illustrations to feed the generator as visual references. */
  images: string[];
  /** A prompt line naming what continuity those images are enforcing. */
  continuityNote: string;
}

/**
 * The references a scene should inherit: past illustrations of the characters
 * and places this scene actually contains — nothing else, so an unrelated image
 * can never bleed into the frame.
 */
export function referencesForScene(
  index: VisualReferenceIndex,
  facts: SceneFacts | undefined,
): CarriedReferences {
  if (!facts) return { images: [], continuityNote: '' };

  const picked: { name: string; entry: VisualEntry }[] = [];

  const take = (bucket: Record<string, VisualEntry>, name?: string) => {
    if (!name?.trim()) return;
    const k = findEntry(bucket, name);
    const entry = k ? bucket[k] : undefined;
    if (entry?.references.length && !picked.some(p => p.entry === entry)) {
      picked.push({ name, entry });
    }
  };

  for (const c of facts.characters ?? []) take(index.characters, c?.name);
  take(index.elements, facts.setting?.location);
  for (const el of facts.key_elements ?? []) take(index.elements, el?.name);

  if (!picked.length) return { images: [], continuityNote: '' };

  // Most-seen subjects first: they are the ones a reader will notice changing.
  picked.sort((a, b) => b.entry.appearances - a.entry.appearances);
  const chosen = picked.slice(0, MAX_REFS_PER_SCENE);

  return {
    images: chosen.map(p => p.entry.references[p.entry.references.length - 1]),
    continuityNote:
      `CONTINUITY (the attached illustrations are from THIS SAME collection): ` +
      chosen.map(p => `${p.name} must look like the same ${p.name} already drawn` +
        (p.entry.consolidated ? ` (${p.entry.consolidated.slice(0, 90)})` : '')).join('; ') +
      `. Match their identity — face, build, hair, clothing, and the look of the place — ` +
      `while composing this NEW moment. Do not copy their composition or pose.`,
  };
}

/** Snapshot for the audit sidecar, without the (huge) image payloads. */
export function indexSummary(index: VisualReferenceIndex) {
  const strip = (b: Record<string, VisualEntry>) =>
    Object.fromEntries(Object.entries(b).map(([k, v]) => [k, {
      appearances: v.appearances,
      references: v.references.length,
      consolidated: v.consolidated,
    }]));
  return { characters: strip(index.characters), elements: strip(index.elements) };
}
