/**
 * character-registry.ts — Character Consistency Engine, Part 2 (#1)
 *
 * Central registry that maps character names → CharacterCards.
 * Merges Claude-extracted cards with user-supplied LoRA descriptions.
 * Used by the Prompt Engine to inject consistent character visuals.
 */

import type { CharacterCard } from './character-extractor';
import type { CharacterDescriptions } from '@/lib/nca/nca-types';
import type { ParsedSegment } from '@/lib/nca/nca-types';

// ── Registry ──────────────────────────────────────────────────────────────────

export class CharacterRegistry {
  private cards = new Map<string, CharacterCard>();

  /**
   * Loads extracted character cards and merges them with
   * user-supplied character descriptions (which may include LoRA trigger words).
   */
  load(
    extractedCards: CharacterCard[],
    userDescriptions: CharacterDescriptions = {}
  ): void {
    // First load extracted cards
    for (const card of extractedCards) {
      this.cards.set(this.normalise(card.name), card);
    }

    // Merge user-supplied descriptions (these take priority for triggerWord and snippet)
    for (const [rawName, entry] of Object.entries(userDescriptions)) {
      const key = this.normalise(rawName);
      const existing = this.cards.get(key);

      if (typeof entry === 'string') {
        // Plain string description — merge into snippet
        if (existing) {
          existing.physicalPromptSnippet = `${rawName}: ${entry}`;
        } else {
          this.cards.set(key, {
            name: rawName,
            physicalPromptSnippet: `${rawName}: ${entry}`,
            detail: {
              age: '', build: '', hairColor: '', hairStyle: '',
              eyeColor: '', skinTone: '', distinctiveFeatures: '',
              clothing: '', expressionDefault: '',
            },
          });
        }
      } else {
        // Object with prompt + optional triggerWord
        const snippet = entry.triggerWord
          ? `${rawName}: ${entry.triggerWord}, ${entry.prompt}`
          : `${rawName}: ${entry.prompt}`;

        if (existing) {
          existing.physicalPromptSnippet = snippet;
          existing.triggerWord = entry.triggerWord;
        } else {
          this.cards.set(key, {
            name: rawName,
            physicalPromptSnippet: snippet,
            triggerWord: entry.triggerWord,
            detail: {
              age: '', build: '', hairColor: '', hairStyle: '',
              eyeColor: '', skinTone: '', distinctiveFeatures: '',
              clothing: '', expressionDefault: '',
            },
          });
        }
      }
    }
  }

  /** Get a single card by name (case-insensitive). */
  get(name: string): CharacterCard | undefined {
    return this.cards.get(this.normalise(name));
  }

  /**
   * Returns the prompt snippet for a name.
   * Falls back to just the name if not registered.
   */
  getPromptSnippet(name: string): string {
    return this.cards.get(this.normalise(name))?.physicalPromptSnippet ?? name;
  }

  /**
   * Returns prompt snippets for all characters present in a segment.
   * Filters out dead characters if storyMemory is provided.
   */
  getSnippetsForSegment(
    segment: ParsedSegment,
    deadCharacters: string[] = []
  ): string[] {
    return segment.characters
      .filter(name => !deadCharacters.map(d => this.normalise(d)).includes(this.normalise(name)))
      .map(name => this.getPromptSnippet(name))
      .filter(Boolean);
  }

  /**
   * Builds a single combined character string for injection into a prompt.
   * Format: "Name1: desc1. Name2: desc2."
   */
  buildCharacterBlock(
    segment: ParsedSegment,
    deadCharacters: string[] = []
  ): string {
    const snippets = this.getSnippetsForSegment(segment, deadCharacters);
    return snippets.join('. ');
  }

  size(): number {
    return this.cards.size;
  }

  allNames(): string[] {
    return Array.from(this.cards.values()).map(c => c.name);
  }

  private normalise(name: string): string {
    return name.trim().toLowerCase();
  }
}
