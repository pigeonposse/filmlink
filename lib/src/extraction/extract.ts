/**
 * extract.ts — the single extraction engine.
 *
 * extractFacts(text) reads ANY document once into a normalized `DocumentFacts`
 * that every domain lens (narrative / cinema / poetry) consumes. The expensive
 * per-chunk pass runs on the cheap tier (Haiku) and is cached durably, so:
 *   • re-runs / retries reuse it (no re-burning credit), and
 *   • multiple lenses on one document share a single extraction.
 *
 * extractStyleDNA(text) captures the author's voice fingerprint for the
 * generators (style-cloning) and the proofreader (style preservation).
 */

import { callClaude }      from '@/lib/services/ai-client';
import { parseJSON }       from '@/lib/utils/parse-json';
import { langInstruction } from '@/lib/services/prompt-quality';
import { detectLanguage }  from '@/lib/utils/detect-language';
import { dataPath }        from '@/lib/pipeline/storage-paths';
import { engineFacts } from './engine-facts';
import { createHash }      from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, unlinkSync } from 'fs';
import { join }            from 'path';

import { detectFormat }    from './format';
import type { DocumentFormat } from './format';
import { chunkByWords, segmentVerse, detectChapters } from './chunking';
import { tagForPrompt } from '@/lib/utils/tagged-input';
import type { DocumentFacts, ChunkFacts, StyleDNA } from './document-facts';

// ── Durable cache (survives crashes; reused across lenses & retries) ───────────

const CACHE_DIR = dataPath('filmlink-facts-cache');
// Bump when the ChunkFacts extraction shape changes so old caches are ignored.
// v3: chunks are element-tagged before extraction. The bump matters — without
// it, every document already in the cache would keep serving facts extracted
// from flat text and the change would silently do nothing for existing users.
const EXTRACTION_VERSION = 'facts-v4-engine';
const WORDS_PER_PAGE = 250;
const CHUNK_WORDS    = 2750;

/**
 * Adaptive chunk size. A scene is ~250-400 words; a single chapter fed as one
 * 870-word chunk yields ONE pivotal scene that averages the whole chapter
 * (entry + climax + exit in the same description — the "temporal soup" bug).
 * Small inputs (a chapter, a short story) get scene-sized chunks; full
 * manuscripts keep the coarse window so extraction cost stays bounded
 * (a 90k-word novel at 400 words/chunk would be 225 calls).
 */
export function getOptimalChunkWords(wordCount: number): number {
  if (wordCount <= 400)  return wordCount || 1;          // already one scene
  if (wordCount <= 800)  return Math.ceil(wordCount / 2); // 2 scene chunks
  if (wordCount <= 1500) return Math.ceil(wordCount / 3); // 3 scene chunks
  if (wordCount <= 6000) return 400;                      // chapter-scale: full granularity
  return CHUNK_WORDS;                                     // book-scale: bounded cost
}

function cacheKey(text: string, filename: string, format: DocumentFormat): string {
  return createHash('md5')
    .update(EXTRACTION_VERSION + format + text.slice(0, 5000) + filename)
    .digest('hex');
}

/**
 * How long extracted facts may stay on disk. They are derived from a customer's
 * manuscript (names, events, themes), and the Terms promise it is never retained
 * after the job. The cache exists only so a crashed job can resume without paying
 * for the extraction twice, so it lives as long as a job can reasonably take to be
 * re-driven (matches the 2 h prep-config TTL) and not a minute longer.
 */
const CACHE_TTL_MS = 2 * 60 * 60 * 1000;

/** Delete every cached file older than the TTL. Cheap; runs on each save. */
function sweepCache(): void {
  try {
    const now = Date.now();
    for (const f of readdirSync(CACHE_DIR)) {
      const path = join(CACHE_DIR, f);
      try { if (now - statSync(path).mtimeMs > CACHE_TTL_MS) unlinkSync(path); } catch { /* raced */ }
    }
  } catch { /* directory not created yet */ }
}

function loadCache(key: string): DocumentFacts | null {
  try {
    const path = join(CACHE_DIR, `${key}.json`);
    if (existsSync(path)) {
      if (Date.now() - statSync(path).mtimeMs > CACHE_TTL_MS) { unlinkSync(path); return null; }
      console.log('[extract] facts loaded from cache');
      return JSON.parse(readFileSync(path, 'utf8')) as DocumentFacts;
    }
  } catch { /* ignore */ }
  return null;
}

function saveCache(key: string, facts: DocumentFacts): void {
  try {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(join(CACHE_DIR, `${key}.json`), JSON.stringify(facts));
    console.log('[extract] facts cached');
    sweepCache();
  } catch { /* ignore */ }
}

// ── Options ───────────────────────────────────────────────────────────────────

export interface ExtractOptions {
  /** Force the format (else auto-detected). */
  format?: DocumentFormat;
  /** Force the language (else auto-detected). */
  language?: string;
  /** Page count if known (else estimated from word count). */
  pageCount?: number;
  /** Minimum chunk coverage before throwing (default 0.6; pass 0 to disable). */
  minCoverage?: number;
  /** Also capture the author's StyleDNA (for generators / proofreader). */
  withStyleDNA?: boolean;
  /** Filename — part of the cache key. */
  filename?: string;
  /** Progress callback. */
  onProgress?: (msg: string, pct: number) => void;
}

// ── Per-chunk extraction (superset; cheap tier) ───────────────────────────────

async function extractChunk(
  chunk: string,
  index: number,
  total: number,
  startPage: number,
  endPage: number,
  language: string,
): Promise<ChunkFacts | null> {
  // The chunk is TAGGED before it is read. This is the single highest-leverage
  // place to do it: extractFacts feeds the narrative analysis, the deep digest
  // and the illustration engine, so every one of them inherits a section whose
  // structure is already resolved instead of a wall the model has to parse
  // before it can start analysing.
  const tagged = tagForPrompt(chunk, chunk.length * 2);

  const prompt = `${langInstruction(language)}

You are a professional literary analyst. Read this document excerpt and extract detailed, structured facts. Return ONLY a valid JSON object — no markdown, no preamble.

The excerpt is TAGGED by element ([DIALOGUE], [NARRATION], [SCENE HEADING]…), so
you can tell speech from description without inferring it. The tags are scaffolding:
never quote them back, and never treat one as something that happens in the story.

EXCERPT (section ${index + 1} of ${total}, approx pages ${startPage}–${endPage}):
"""
${tagged.text}
"""

Return exactly this JSON shape, with SPECIFIC content drawn from the actual text:
{
  "characters": [ { "name": "exact name", "role": "2 sentences: function and how they appear here" } ],
  "events": [ { "estimatedPage": ${startPage}-${endPage}, "event": "2 sentences: what happens + significance", "tension": 0-100 } ... 4-6 most significant ],
  "settings": [ "a place/location with a few words on its atmosphere" ... every distinct setting here ],
  "subplotHints": [ "a secondary thread/relationship distinct from the main plot" ... 1-3 if present ],
  "proseObservations": "2-3 sentences on prose style: voice, rhythm, word choice, figurative language with examples",
  "themeHints": [ "a thematic motif with evidence" ... 2-3 ],
  "strengths": [ "a specific craft strength of this section with a brief example" ... 2-3 ],
  "weaknesses": [ "a specific craft weakness of this section with reference to the text" ... 2-3 ],
  "images": [ "a vivid sensory image or motif present in this section" ... 2-4 ],
  "symbols": [ "a symbolic / metaphoric element and what it evokes" ... 1-3 if present ],
  "dialogueNotes": "1-2 sentences on how dialogue works here (or '' if no dialogue)",
  "pivotalScenes": [ { "title": "evocative title", "description": "3 sentences", "purpose": "structural function", "tension": 0-100 } ... 1-3 turning points ],
  "avgTension": 0-100
}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw    = await callClaude({ prompt, max_tokens: 6500, tier: 'cheap' });
      const parsed = parseJSON<Partial<ChunkFacts>>(raw);
      if (parsed) {
        return {
          index,
          startPage,
          endPage,
          characters:        parsed.characters        ?? [],
          events:            parsed.events            ?? [],
          settings:          parsed.settings          ?? [],
          subplotHints:      parsed.subplotHints      ?? [],
          proseObservations: parsed.proseObservations ?? '',
          themeHints:        parsed.themeHints        ?? [],
          strengths:         parsed.strengths         ?? [],
          weaknesses:        parsed.weaknesses        ?? [],
          images:            parsed.images            ?? [],
          symbols:           parsed.symbols           ?? [],
          dialogueNotes:     parsed.dialogueNotes     ?? '',
          pivotalScenes:     parsed.pivotalScenes     ?? [],
          avgTension:        typeof parsed.avgTension === 'number' ? parsed.avgTension : 50,
        };
      }
      console.error(`[extract] chunk ${index + 1} parse failed (attempt ${attempt}/2, first 600):`, raw.slice(0, 600));
    } catch (err) {
      console.error(`[extract] chunk ${index + 1} API failed (attempt ${attempt}/2):`, (err as Error).message);
    }
    if (attempt < 2) await new Promise(r => setTimeout(r, 1500));
  }
  return null;
}

// ── Public: extract facts ─────────────────────────────────────────────────────

export async function extractFacts(text: string, opts: ExtractOptions = {}): Promise<DocumentFacts> {
  const language  = opts.language ?? detectLanguage(text);
  const format    = opts.format   ?? detectFormat(text);
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const pageCount = opts.pageCount ?? Math.max(1, Math.ceil(wordCount / WORDS_PER_PAGE));
  const filename  = opts.filename ?? '';
  const minCov    = opts.minCoverage ?? 0.6;
  // Status/error strings follow the work's language (English work → English UI).
  const es = (language || '').toLowerCase().startsWith('es');
  const T = (en: string, esT: string) => (es ? esT : en);

  const key    = cacheKey(text, filename, format);
  const cached = loadCache(key);
  if (cached) {
    if (opts.withStyleDNA && !cached.styleDNA) {
      cached.styleDNA = await extractStyleDNA(text, language);
      saveCache(key, cached);
    }
    opts.onProgress?.(T('Using cached extraction…', 'Usando extracción en caché…'), 80);
    return cached;
  }

  let facts!: DocumentFacts;

  if (format === 'verse') {
    // Verse: segment into poems here; the poetry lens does per-poem AI close reading.
    opts.onProgress?.(T('Segmenting poems…', 'Segmentando poemas…'), 20);
    const poems = segmentVerse(text);
    facts = { format, language, wordCount, pageCount, chunks: [], poems, coverage: 1 };
  } else if (process.env.EXTRACT_ENGINE !== '0' && (() => {
    // The node engine reads the document in about a second, with no model: this is the default. EXTRACT_ENGINE=0 brings the per-chunk model extraction back.
    try { opts.onProgress?.(T('Reading the document…', 'Leyendo el documento…'), 15); facts = engineFacts(text, format, language); opts.onProgress?.(T('Document read.', 'Documento leído.'), 80); return true; }
    catch (err) { console.error('[extract] engine failed, falling back to the model extraction:', (err as Error).message); return false; }
  })()) {
    // facts filled by the engine above
  } else {
    // Prose / script: per-chunk fact extraction on the cheap tier, in PARALLEL
    // (bounded pool) so a long manuscript extracts in a fraction of the time.
    const chunks = chunkByWords(text, getOptimalChunkWords(wordCount));
    const total  = chunks.length;
    const slots: (ChunkFacts | null)[] = new Array(total).fill(null);
    // Concurrency is env-tunable: under low provider credit (<$5) the rate limit
    // drops to 6 req/min, burst 1, so parallel chunks storm 429s. Default 1 keeps
    // extraction reliable on a tight budget; raise EXTRACT_CONCURRENCY when funded.
    // Sections extract in PARALLEL — the single biggest latency win for any tool
    // that reads a document. Retries + the cheap→smart fallback absorb the odd
    // 429; drop EXTRACT_CONCURRENCY to 1 only if the provider account is under
    // the low-credit rate limit.
    const CONCURRENCY = Math.max(1, Number(process.env.EXTRACT_CONCURRENCY ?? '4'));
    let next = 0, done = 0;
    async function worker() {
      while (next < total) {
        const i = next++;
        const startPage = Math.round(i * (pageCount / total)) + 1;
        const endPage   = Math.round((i + 1) * (pageCount / total));
        slots[i] = await extractChunk(chunks[i], i, total, startPage, endPage, language);
        done++;
        opts.onProgress?.(T(`Extracting section ${done} of ${total}…`, `Extrayendo sección ${done} de ${total}…`), Math.round(10 + (done / total) * 65));
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()));
    const out: ChunkFacts[] = slots.filter((c): c is ChunkFacts => c !== null);
    if (out.length === 0) {
      throw new Error(T('Section extraction failed completely. Check the server logs.', 'La extracción por secciones falló completamente. Revisa los logs del servidor.'));
    }
    const coverage = out.length / total;
    if (total >= 3 && coverage < minCov) {
      throw new Error(T(
        `Extraction only covered ${out.length} of ${total} sections (${Math.round(coverage * 100)}%). The result would be incomplete, so it was stopped. Retry in a few minutes.`,
        `La extracción solo cubrió ${out.length} de ${total} secciones (${Math.round(coverage * 100)}%). El resultado sería incompleto; se detuvo. Reintenta en unos minutos.`,
      ));
    }
    const chapters = detectChapters(text, pageCount);
    facts = { format, language, wordCount, pageCount, chunks: out, chapters, coverage };
  }

  if (opts.withStyleDNA) {
    opts.onProgress?.('Capturando el ADN de estilo…', 78);
    facts.styleDNA = await extractStyleDNA(text, language);
  }

  saveCache(key, facts);
  return facts;
}

// ── Public: extract StyleDNA (voice fingerprint) ──────────────────────────────

/** Head + tail window so very long manuscripts don't blow up input cost. */
function styleWindow(text: string): string {
  const words = text.split(/\s+/);
  if (words.length <= 8000) return text;
  return `${words.slice(0, 6000).join(' ')}\n\n[…texto omitido…]\n\n${words.slice(-1000).join(' ')}`;
}

export async function extractStyleDNA(text: string, language?: string): Promise<StyleDNA> {
  const lang   = language ?? detectLanguage(text);
  const window = styleWindow(text);

  const prompt = `${langInstruction(lang)}

You are an expert literary editor. Read this manuscript and extract the author's STYLE DNA — the precise voice fingerprint, so it can be both PRESERVED (proofreading) and IMITATED (continuation). Distinguish deliberate style choices from accidents.

MANUSCRIPT:
"""
${window}
"""

Return ONLY a valid JSON object (no markdown fences):
{
  "register": "formal / colloquial / literary / journalistic / stream-of-consciousness / …",
  "sentence_rhythm": "sentence length & rhythm, e.g. 'Short declarative sentences; abrupt stops for impact.'",
  "punctuation_style": "specific habits, e.g. 'Em-dashes for asides; ellipses to trail off; quotation-mark dialogue.'",
  "pov_and_tense": "POV and tense, e.g. 'First person, simple past.'",
  "dialogue_style": "how dialogue is formatted/tagged",
  "paragraph_structure": "typical paragraph length & structure",
  "idiosyncrasies": ["a deliberate non-standard choice that IS the voice", "another", "another"],
  "voice_notes": "3-5 sentences AS INSTRUCTIONS for continuing in this exact voice",
  "closest_author": "the published author whose style this most resembles (or '')",
  "genre": "one slug: literary_fiction, magical_realism, thriller, mystery, horror, sci_fi, fantasy, romance, historical_fiction, noir, cyberpunk, dystopian, contemporary, philosophical_fiction, western, dark_fantasy, romantasy, post_apocalyptic"
}`;

  let parsed: Partial<StyleDNA> = {};
  try {
    const raw = await callClaude({ prompt, max_tokens: 2200 });
    parsed = parseJSON<Partial<StyleDNA>>(raw) ?? {};
  } catch (err) {
    console.error('[extract] StyleDNA failed, using fallback:', (err as Error).message);
  }

  return {
    language:            lang,
    register:            parsed.register            ?? 'literary',
    sentence_rhythm:     parsed.sentence_rhythm     ?? 'Varied sentence length.',
    punctuation_style:   parsed.punctuation_style   ?? 'Standard punctuation.',
    pov_and_tense:       parsed.pov_and_tense       ?? 'Third person, past tense.',
    dialogue_style:      parsed.dialogue_style      ?? 'Standard quotation marks.',
    paragraph_structure: parsed.paragraph_structure ?? 'Standard paragraphing.',
    idiosyncrasies:      parsed.idiosyncrasies      ?? [],
    voice_notes:         parsed.voice_notes         ?? 'Maintain the narrative style of the uploaded text.',
    closest_author:      parsed.closest_author      ?? '',
    genre:               parsed.genre               ?? 'literary_fiction',
  };
}
