/**
 * story-memory.ts — Global Memory & Continuity Layer (#2)
 *
 * Tracks story state across all segments so that:
 *  - Dead characters don't reappear alive
 *  - Revealed secrets stay revealed
 *  - Location history is coherent
 *  - Character emotional arcs are respected
 *  - Each panel prompt can include a brief "current story state" context
 *
 * Updated segment by segment as the generator progresses.
 */

import type { ParsedSegment, SegmentScores } from '@/lib/nca/nca-types';

// ── Types ─────────────────────────────────────────────────────────────────────

export type CharacterStatus = 'alive' | 'dead' | 'missing' | 'transformed' | 'unknown';

export interface CharacterState {
  name: string;
  status: CharacterStatus;
  emotionalState: string;    // e.g. "desperate and wounded"
  physicalState: string;     // e.g. "missing left arm after segment 12"
  lastSeenAt: number;        // segment index
  relationship: string;      // current dynamic with protagonist
}

export interface StoryEvent {
  segmentIndex: number;
  type: 'death' | 'revelation' | 'location_change' | 'relationship_shift' | 'major_action';
  description: string;
  affectedCharacters: string[];
}

export interface MemorySnapshot {
  segmentIndex: number;
  activeCharacters: string[];
  currentLocation: string;
  recentEvents: StoryEvent[];   // last 3 events
  atmosphereSummary: string;    // 1-sentence current tone
}

// ── StoryMemory class ─────────────────────────────────────────────────────────

export class StoryMemory {
  private characterStates = new Map<string, CharacterState>();
  private events: StoryEvent[] = [];
  private locationHistory: string[] = [];
  private revealedFacts: string[] = [];
  private totalSegments: number;

  constructor(totalSegments: number) {
    this.totalSegments = totalSegments;
  }

  // ── Update from a processed segment ────────────────────────────────────────

  update(
    segIndex: number,
    segment: ParsedSegment,
    scores: SegmentScores
  ): void {
    // Register/update characters seen in this segment
    for (const name of segment.characters) {
      if (!this.characterStates.has(name)) {
        this.characterStates.set(name, {
          name,
          status: 'alive',
          emotionalState: 'unknown',
          physicalState: 'intact',
          lastSeenAt: segIndex,
          relationship: 'unestablished',
        });
      } else {
        const state = this.characterStates.get(name)!;
        state.lastSeenAt = segIndex;

        // Infer emotional state from keywords
        if (segment.emotionalKeywords.includes('death') ||
            segment.emotionalKeywords.includes('dying') ||
            segment.emotionalKeywords.includes('killed')) {
          state.status = 'dead';
          this.addEvent(segIndex, 'death', `${name} died`, [name]);
        }

        if (segment.emotionalKeywords.length > 0) {
          state.emotionalState = segment.emotionalKeywords.slice(0, 2).join(', ');
        }
      }
    }

    // Track location changes
    if (segment.location && segment.location !== this.currentLocation) {
      this.locationHistory.push(segment.location);
      if (segment.location !== this.locationHistory[this.locationHistory.length - 2]) {
        this.addEvent(segIndex, 'location_change',
          `Scene moves to: ${segment.location}`, segment.characters);
      }
    }

    // Track high-tension revelations
    if (scores.synthesized >= 0.80 && segment.estimatedPhase === 'climax') {
      this.addEvent(segIndex, 'revelation',
        `Major climactic moment at segment ${segIndex}`, segment.characters);
    }
  }

  private addEvent(
    segIndex: number,
    type: StoryEvent['type'],
    description: string,
    characters: string[]
  ): void {
    this.events.push({ segmentIndex: segIndex, type, description, affectedCharacters: characters });
    // Keep only last 20 events
    if (this.events.length > 20) this.events = this.events.slice(-20);
  }

  // ── Queries ─────────────────────────────────────────────────────────────────

  get currentLocation(): string {
    return this.locationHistory[this.locationHistory.length - 1] ?? 'unknown location';
  }

  getCharacterState(name: string): CharacterState | undefined {
    return this.characterStates.get(name);
  }

  isCharacterDead(name: string): boolean {
    return this.characterStates.get(name)?.status === 'dead';
  }

  getAliveCharacters(): string[] {
    return Array.from(this.characterStates.values())
      .filter(c => c.status === 'alive')
      .map(c => c.name);
  }

  getRecentEvents(count = 3): StoryEvent[] {
    return this.events.slice(-count);
  }

  getSnapshot(segIndex: number): MemorySnapshot {
    const recentEvents = this.getRecentEvents(3);
    const activeChars  = this.getAliveCharacters();

    // Build atmosphere summary from recent events and phase
    let atmosphere = 'narrative in progress';
    if (recentEvents.some(e => e.type === 'death'))
      atmosphere = 'grief and urgency following a recent loss';
    else if (recentEvents.some(e => e.type === 'revelation'))
      atmosphere = 'tension following a major revelation';
    else if (recentEvents.some(e => e.type === 'location_change'))
      atmosphere = 'adaptation to a new environment';

    return {
      segmentIndex: segIndex,
      activeCharacters: activeChars,
      currentLocation: this.currentLocation,
      recentEvents,
      atmosphereSummary: atmosphere,
    };
  }

  /**
   * Returns a brief natural-language context string that can be
   * appended to a panel prompt for continuity.
   * Kept very short to avoid bloating the prompt.
   */
  getContinuityContext(segIndex: number): string {
    const snapshot = this.getSnapshot(segIndex);
    const parts: string[] = [];

    if (snapshot.currentLocation !== 'unknown location') {
      parts.push(`Setting: ${snapshot.currentLocation}.`);
    }

    const deadChars = Array.from(this.characterStates.values())
      .filter(c => c.status === 'dead')
      .map(c => c.name);
    if (deadChars.length > 0) {
      parts.push(`Note: ${deadChars.join(', ')} ${deadChars.length === 1 ? 'is' : 'are'} dead — do not depict as alive.`);
    }

    const woundedChars = Array.from(this.characterStates.values())
      .filter(c => c.physicalState !== 'intact' && c.physicalState !== 'unknown')
      .slice(0, 2);
    for (const c of woundedChars) {
      parts.push(`${c.name}: ${c.physicalState}.`);
    }

    if (snapshot.atmosphereSummary !== 'narrative in progress') {
      parts.push(`Atmosphere: ${snapshot.atmosphereSummary}.`);
    }

    return parts.join(' ');
  }

  /**
   * Marks a character as dead (semantic detection via PageBreakdownEngine).
   * Logs a death event if the character was previously alive.
   */
  markCharacterDead(name: string, atSegment: number): void {
    const state = this.characterStates.get(name);
    if (!state) {
      // Register as dead even if not seen before
      this.characterStates.set(name, {
        name,
        status:         'dead',
        emotionalState: 'unknown',
        physicalState:  'deceased',
        lastSeenAt:     atSegment,
        relationship:   'unestablished',
      });
      this.addEvent(atSegment, 'death', `${name} died (narrative analysis)`, [name]);
    } else if (state.status !== 'dead') {
      state.status       = 'dead';
      state.physicalState = 'deceased';
      this.addEvent(atSegment, 'death', `${name} died (narrative analysis)`, [name]);
    }
  }

  /** Mark a character's physical state (e.g. "wounded right shoulder"). */
  setCharacterPhysicalState(name: string, state: string): void {
    const cs = this.characterStates.get(name);
    if (cs) cs.physicalState = state;
  }

  /** Mark a character's emotional state. */
  setCharacterEmotionalState(name: string, state: string): void {
    const cs = this.characterStates.get(name);
    if (cs) cs.emotionalState = state;
  }

  /** Summary for logging / debugging. */
  summary(): string {
    return [
      `Segments processed: up to current`,
      `Characters tracked: ${this.characterStates.size}`,
      `Dead: ${Array.from(this.characterStates.values()).filter(c => c.status === 'dead').map(c => c.name).join(', ') || 'none'}`,
      `Events logged: ${this.events.length}`,
      `Locations visited: ${this.locationHistory.length}`,
    ].join(' | ');
  }
}
