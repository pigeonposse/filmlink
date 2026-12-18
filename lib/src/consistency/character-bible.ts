/**
 * character-bible.ts — Persistent VISUAL identity bible for a comic project.
 *
 * The make-or-break of AI comics is character consistency. A text prompt alone
 * drifts, so we anchor each character with a durable, reusable VISUAL identity:
 *
 *   • lockedDescriptor — a frozen canonical description (face, hair, eyes, build,
 *     signature clothing, marks). Extracted ONCE and injected VERBATIM into every
 *     panel — never re-summarised (re-summarising is what makes characters drift).
 *   • referenceImageUrl — a canonical model-sheet image generated ONCE; passed to
 *     every panel render as IDENTITY conditioning (IP-Adapter / PuLID style), not
 *     as text. This is the visual anchor.
 *   • seed — a deterministic per-character seed so the stochastic identity is stable.
 *   • loraUrl — optional trained LoRA (premium) for the strongest lock.
 *
 * The whole bible is persisted to the durable data dir, so the system ALWAYS has
 * the character's visual info for the entire book and across crashes/resumes.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { dataPath } from '@/lib/pipeline/storage-paths';

const BIBLE_DIR = dataPath('filmlink-bibles');

export interface CharacterVisualIdentity {
  name:              string;
  /** Frozen canonical description — injected verbatim into every panel prompt. */
  lockedDescriptor:  string;
  /** Canonical model-sheet / portrait used as identity conditioning per panel. */
  referenceImageUrl?: string;
  /** Optional extra reference angles/expressions. */
  extraRefs?:        string[];
  /** Deterministic per-character seed. */
  seed:              number;
  /** Optional trained character LoRA (premium tiers). */
  loraUrl?:          string;
}

export interface CharacterBible {
  projectId:  string;
  /** Global style seed shared across the whole book. */
  styleSeed:  number;
  characters: Record<string, CharacterVisualIdentity>;
  createdAt:  number;
  updatedAt:  number;
}

// ── Deterministic seeds (same name → same seed, every run) ─────────────────────

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 2_000_000_000;
}

const norm = (name: string) => name.trim().toLowerCase();

// ── Durable persistence ────────────────────────────────────────────────────────

function biblePath(projectId: string): string {
  const safe = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
  return join(BIBLE_DIR, `${safe}.json`);
}

export function saveBible(bible: CharacterBible): void {
  try {
    if (!existsSync(BIBLE_DIR)) mkdirSync(BIBLE_DIR, { recursive: true });
    bible.updatedAt = Date.now();
    writeFileSync(biblePath(bible.projectId), JSON.stringify(bible), 'utf-8');
  } catch (err) {
    console.error(`[character-bible] save failed for ${bible.projectId}:`, (err as Error).message);
  }
}

export function loadBible(projectId: string): CharacterBible | undefined {
  try {
    const p = biblePath(projectId);
    if (!existsSync(p)) return undefined;
    return JSON.parse(readFileSync(p, 'utf-8')) as CharacterBible;
  } catch (err) {
    console.error(`[character-bible] load failed for ${projectId}:`, (err as Error).message);
    return undefined;
  }
}

// ── Build / update ─────────────────────────────────────────────────────────────

export interface BibleCharacterInput {
  name: string;
  /** A precise physical description (from extraction / user / registry snippet). */
  descriptor: string;
}

/**
 * Creates (or rehydrates) the bible for a project from extracted characters. The
 * locked descriptor and seed are set ONCE and never change on later loads, so a
 * resumed job keeps the exact same identities.
 */
export function buildBible(projectId: string, characters: BibleCharacterInput[]): CharacterBible {
  const existing = loadBible(projectId);
  const bible: CharacterBible = existing ?? {
    projectId,
    styleSeed: hashSeed(`style:${projectId}`),
    characters: {},
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  for (const c of characters) {
    const key = norm(c.name);
    if (bible.characters[key]) continue; // never overwrite a locked identity
    bible.characters[key] = {
      name: c.name.trim(),
      lockedDescriptor: c.descriptor.trim(),
      seed: hashSeed(`${projectId}:${key}`),
    };
  }

  saveBible(bible);
  return bible;
}

/** Records the generated reference image (the visual anchor) for a character. */
export function setReferenceImage(bible: CharacterBible, name: string, url: string, loraUrl?: string): void {
  const id = bible.characters[norm(name)];
  if (!id) return;
  id.referenceImageUrl = url;
  if (loraUrl) id.loraUrl = loraUrl;
  saveBible(bible);
}

export function getIdentity(bible: CharacterBible, name: string): CharacterVisualIdentity | undefined {
  return bible.characters[norm(name)];
}

// ── Per-panel conditioning ──────────────────────────────────────────────────────

export interface PanelConditioning {
  /** Identity reference image for the primary character (IP-Adapter style). */
  referenceImageUrl?: string;
  /** Frozen descriptors for every character in the panel, joined for the prompt. */
  descriptor: string;
  /** Seed to use for this panel (primary character's seed, else style seed). */
  seed: number;
  /** LoRA for the primary character, if trained. */
  loraUrl?: string;
}

/**
 * Builds the consistency conditioning for a panel given who is in frame. The
 * FIRST listed character is treated as the visual lead (its reference image +
 * seed drive identity); the rest are anchored by their locked descriptors.
 */
export function conditioningForPanel(bible: CharacterBible, charactersInPanel: string[]): PanelConditioning {
  const ids = charactersInPanel
    .map(n => getIdentity(bible, n))
    .filter((x): x is CharacterVisualIdentity => !!x);

  const lead = ids[0];
  return {
    referenceImageUrl: lead?.referenceImageUrl,
    descriptor: ids.map(i => `${i.name}: ${i.lockedDescriptor}`).join(' | '),
    seed: lead?.seed ?? bible.styleSeed,
    loraUrl: lead?.loraUrl,
  };
}
