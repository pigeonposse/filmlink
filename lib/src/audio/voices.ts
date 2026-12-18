/**
 * voices.ts — the narrator voices offered for an audiobook.
 *
 * These are ElevenLabs' own pre-made voices, which their multilingual model
 * speaks in every language we offer, so the same catalogue works for a Spanish
 * novel and an English one.
 *
 * The identifiers can be overridden per deployment through
 * NEXT_PUBLIC_TTS_VOICES (a JSON array of the same shape), so a voice that gets
 * renamed upstream can be corrected without a release.
 */

export type VoiceGender = 'female' | 'male';

export interface NarratorVoice {
  /** Value sent to the TTS engine. */
  id: string;
  /** Shown to the author. */
  name: string;
  gender: VoiceGender;
  /** One line on how it reads, to help pick without listening to all of them. */
  character: string;
}

const DEFAULT_VOICES: NarratorVoice[] = [
  { id: 'Rachel',    name: 'Rachel',    gender: 'female', character: 'Calm and even — literary fiction, memoir' },
  { id: 'Charlotte', name: 'Charlotte', gender: 'female', character: 'Warm, low — historical and romance' },
  { id: 'Alice',     name: 'Alice',     gender: 'female', character: 'Clear and brisk — YA, contemporary' },
  { id: 'Matilda',   name: 'Matilda',   gender: 'female', character: 'Bright, expressive — adventure, comedy' },
  { id: 'George',    name: 'George',    gender: 'male',   character: 'Deep and steady — classic narration' },
  { id: 'Brian',     name: 'Brian',     gender: 'male',   character: 'Grave, resonant — thriller, noir' },
  { id: 'Callum',    name: 'Callum',    gender: 'male',   character: 'Textured, intense — horror, dark fantasy' },
  { id: 'Liam',      name: 'Liam',      gender: 'male',   character: 'Young, direct — contemporary, YA' },
];

function parseOverride(): NarratorVoice[] | null {
  const raw = process.env.NEXT_PUBLIC_TTS_VOICES;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as NarratorVoice[];
    return Array.isArray(parsed) && parsed.every(v => v?.id && v?.gender) ? parsed : null;
  } catch {
    console.warn('[voices] NEXT_PUBLIC_TTS_VOICES is not valid JSON — using the built-in catalogue');
    return null;
  }
}

export const VOICES: NarratorVoice[] = parseOverride() ?? DEFAULT_VOICES;

export const voicesByGender = (g: VoiceGender) => VOICES.filter(v => v.gender === g);

/** The voice used when the author expresses a gender but picks no specific voice. */
export function defaultVoiceFor(gender: VoiceGender): string {
  return voicesByGender(gender)[0]?.id ?? VOICES[0]?.id ?? '';
}

/** Guard the value that arrives from the client before it reaches the engine. */
export function isKnownVoice(id: string): boolean {
  return VOICES.some(v => v.id === id);
}
