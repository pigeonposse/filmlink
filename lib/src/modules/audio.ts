/** Filmlink · audio — generated barrel, do not edit by hand. */
export { ffmpegAvailable, checksum, audioDuration, mmss, concatChunks, normalizeChapter, silence, assembleBook, packageM4b } from '../audio/audio-processor';
export type { BookMetadata, ChapterMark } from '../audio/audio-processor';
export { buildDirection } from '../audio/audiobook-direction';
export type { ChapterDirection, AudiobookDirection } from '../audio/audiobook-direction';
export { buildAudiobook, WORDS_PER_TWO_HOURS, audiobookPrice } from '../audio/audiobook-pipeline';
export type { ChapterMeta, AudiobookMeta, AudiobookResult } from '../audio/audiobook-pipeline';
export { romanToInt, normalizeForSpeech, speakableWordCount } from '../audio/tts-text';
export { VOICES, voicesByGender, defaultVoiceFor, isKnownVoice } from '../audio/voices';
export type { VoiceGender, NarratorVoice } from '../audio/voices';
