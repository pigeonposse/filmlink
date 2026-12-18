/** Filmlink · services — generated barrel, do not edit by hand. */
export { AI_STATS, AI_LAST, resetAiStats, callClaude, callGpt5Vision, callGpt5VisionJSON, callClaudeJSON } from '../services/ai-client';
export type { ClaudeCallOptions } from '../services/ai-client';
export { getMockResponse, synthFromSchema } from '../services/ai-mock';
export { CACHE_STATS, callKey, reuse } from '../services/call-cache';
export { fetchWikipedia, fetchScielo, retrieveFacts } from '../services/knowledge-retrieval';
export type { RetrievedFact } from '../services/knowledge-retrieval';
export { analyzeNovel } from '../services/novel-analysis';
export { fetchPodcastContext } from '../services/podcast-source';
export { langName, langInstruction, depthDirective, richnessDirective, qualityPreamble, richnessPreamble, extractArray } from '../services/prompt-quality';
export { shapeJson } from '../services/shape-json';
export { ttsLanguageCode, synthesizeChunk, chunkForTts } from '../services/tts-client';
export type { TtsChunkOptions } from '../services/tts-client';
