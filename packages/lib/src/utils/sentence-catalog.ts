/**
 * sentence-catalog.ts — the point-by-point ("punto a punto") tier of the
 * internal document catalog.
 *
 * The paragraph/element map (document-map.ts) delimits the BLOCKS of a work. This
 * goes one level finer: it splits every block into individual SENTENCES and
 * classifies each one, so an analysis can address a work not just by block but by
 * the exact clause — and so the matrix can tell story from non-story.
 *
 * WHY THIS EXISTS
 *   • A novel is not flat text: "he ran for the door" (action), "the room smelled
 *     of rust" (sensory description) and "she wondered if it had all been a lie"
 *     (interiority) are different jobs, and an AI extracting data works far better
 *     when they are already separated.
 *   • Front/back matter — a dedication, a table of contents, a copyright page, an
 *     "about the author" — is NOT the story. Tagging it lets a consumer (e.g. the
 *     audiobook) skip narrating a dedication or reading an index aloud.
 *
 * Every sentence keeps its char offset into the ORIGINAL text, so any measurement
 * is traceable back to the exact words.
 *
 * DESIGN: deterministic core (structure, dialogue, front matter — reliable from
 * form) + an OPTIONAL AI refinement for the narration subtypes that need the
 * verbs read, not the layout. The deterministic core runs free and never fails
 * the caller; the AI pass is opt-in.
 */

export type SentenceCategory =
  // Structural / non-story (front & back matter)
  | 'title' | 'byline' | 'dedication' | 'epigraph' | 'toc_entry'
  | 'chapter_heading' | 'scene_break' | 'copyright' | 'acknowledgement'
  | 'about_author'
  // Story — screenplay
  | 'slugline' | 'transition' | 'parenthetical' | 'character_cue'
  // Story — narrative subtypes
  | 'dialogue' | 'dialogue_tag' | 'action' | 'description'
  | 'interiority' | 'exposition' | 'sensory'
  | 'other';

/** Categories that are NOT the narrated story — safe to skip in an audiobook. */
export const NON_STORY: ReadonlySet<SentenceCategory> = new Set([
  'title', 'byline', 'dedication', 'epigraph', 'toc_entry',
  'copyright', 'acknowledgement', 'about_author',
]);

export interface SentenceSpan {
  category: SentenceCategory;
  text: string;
  start: number;   // char offset into the original document
  end: number;
  words: number;
  /** True if the deterministic pass was confident; false ⇒ a candidate for AI. */
  certain: boolean;
}

export interface SentenceCatalog {
  spans: SentenceSpan[];
  totalWords: number;
  byCategory: Partial<Record<SentenceCategory, number>>;   // words per category
  /** Character ranges that are front/back matter (non-story), merged & ordered. */
  nonStoryRanges: { start: number; end: number; category: SentenceCategory }[];
}

const wc = (s: string) => (s.match(/\S+/g) ?? []).length;

// ── Sentence splitting (keeps offsets) ─────────────────────────────────────────

const ABBREV = /(?:Sr|Sra|Srta|Dr|Dra|St|Sto|Sta|Mr|Mrs|Ms|vs|etc|p\.?\s*ej|núm|pág|cap|fig|vol| Av|Gral)\.$/i;

/**
 * Split a block of text into sentences, returning each with its absolute offset.
 * Splits on . ! ? … and their Spanish/English closers, but not inside common
 * abbreviations or decimals. A line with no terminal punctuation is one sentence.
 */
export function splitSentences(text: string, baseOffset = 0): { text: string; start: number; end: number }[] {
  const out: { text: string; start: number; end: number }[] = [];
  let i = 0, sentStart = 0;
  const n = text.length;
  const isCloser = (c: string) => c === '"' || c === '»' || c === '”' || c === '\'' || c === '’' || c === ')';

  while (i < n) {
    const c = text[i];
    if (c === '.' || c === '!' || c === '?' || c === '…') {
      // absorb trailing closers/ellipsis
      let j = i + 1;
      while (j < n && (text[j] === '.' || isCloser(text[j]))) j++;
      const after = text[j];
      const chunk = text.slice(sentStart, j);
      const decimal = c === '.' && /\d$/.test(text[i - 1] ?? '') && /\d/.test(after ?? '');
      const abbrev = c === '.' && ABBREV.test(chunk.trimEnd());
      // Sentence ends when followed by whitespace/end and it isn't a decimal/abbrev.
      if (!decimal && !abbrev && (after === undefined || /\s/.test(after))) {
        const raw = text.slice(sentStart, j);
        const lead = raw.length - raw.trimStart().length;
        const trimmed = raw.trim();
        if (trimmed) out.push({ text: trimmed, start: baseOffset + sentStart + lead, end: baseOffset + sentStart + lead + trimmed.length });
        i = j;
        while (i < n && /\s/.test(text[i])) i++;
        sentStart = i;
        continue;
      }
    }
    i++;
  }
  const tail = text.slice(sentStart);
  const trimmed = tail.trim();
  if (trimmed) {
    const lead = tail.length - tail.trimStart().length;
    out.push({ text: trimmed, start: baseOffset + sentStart + lead, end: baseOffset + sentStart + lead + trimmed.length });
  }
  return out;
}

// ── Deterministic classification ──────────────────────────────────────────────

// Unicode-safe word boundaries: JS \b treats accented vowels (ó, á, é…) as
// non-word chars, so "\bpensó\b" NEVER matches (the trailing \b fails after ó).
// Lookarounds on \p{L} with the /u flag fix that.
const L = (alts: string) => new RegExp(`(?<![\\p{L}])(?:${alts})(?![\\p{L}])`, 'iu');

const DIALOGUE_OPEN = /^\s*[—–«"“'‘¡¿-]/;
const DIALOGUE_TAG  = L('dijo|preguntó|respondió|gritó|susurró|murmuró|añadió|exclamó|replicó|said|asked|replied|whispered|shouted|muttered');
const INTERIORITY   = L('pensó|pensaba|sintió|sentía|recordó|recordaba|se preguntó|se preguntaba|imaginó|creía|temía|deseaba|comprendió|thought|felt|remembered|wondered|realized|realised|feared|wished');
const SENSORY       = L('olor|olía|aroma|hedor|sonido|silencio|frío|calor|áspero|suave|brillo|penumbra|sabor|amargo|dulce|smell|scent|sound|silence|cold|warmth|rough|smooth|taste|glow');
const MOTION        = L('corrió|corría|saltó|golpeó|agarró|abrió|cerró|lanzó|empujó|cayó|levantó|disparó|ran|leapt|grabbed|slammed|threw|pushed|fell|shoved|struck|seized');
const EXPOSITION    = L('años atrás|hacía años|desde niño|había nacido|se decía que|era conocido por|years before|as a child|it was said|everyone knew');

const DEDICATION    = /^\s*(para|a mis?|dedicado a|en memoria de|for |to my |in memory of)\b/i;
const COPYRIGHT     = /(©|copyright|todos los derechos|all rights reserved|isbn|depósito legal|first published|primera edición)/i;
const ACKNOWLEDGE   = /^\s*(agradecimientos|gracias a|acknowledg|with thanks)/i;
const ABOUT_AUTHOR  = /^\s*(sobre (el|la) autora?|acerca de(l| la)? autora?|about the author|el autor|la autora)\b.*\b(nació|es autor|vive|ha publicado|born|is the author|lives|has published)/i;
const SCENE_BREAK   = /^\s*([*#•·–—\-]\s*){1,7}$/;
const TOC_LINE      = /.+[.\s·…]{2,}\s*\d{1,4}\s*$/;      // "Title ....... 45"

export interface ClassifyContext {
  /** 0..1 position of this sentence in the whole document. */
  position: number;
  /** True if it is the only/first sentence of its paragraph. */
  paragraphHead: boolean;
  /** Word count of the paragraph it belongs to. */
  paragraphWords: number;
  isChapterHeading?: (s: string) => boolean;
}

/** Classify one sentence from form alone. `certain:false` flags it for AI. */
export function classifySentence(text: string, ctx: ClassifyContext): { category: SentenceCategory; certain: boolean } {
  const t = text.trim();

  // Front/back matter — mostly near the edges of the document.
  if (ctx.position < 0.08 || ctx.position > 0.9) {
    if (COPYRIGHT.test(t))    return { category: 'copyright', certain: true };
    if (TOC_LINE.test(t))     return { category: 'toc_entry', certain: true };
    if (ACKNOWLEDGE.test(t))  return { category: 'acknowledgement', certain: true };
    if (ABOUT_AUTHOR.test(t)) return { category: 'about_author', certain: true };
    if (ctx.position < 0.08 && ctx.paragraphWords <= 25 && DEDICATION.test(t))
      return { category: 'dedication', certain: true };
  }
  if (SCENE_BREAK.test(t)) return { category: 'scene_break', certain: true };
  if (ctx.isChapterHeading?.(t)) return { category: 'chapter_heading', certain: true };

  // Dialogue is reliable from typography.
  if (DIALOGUE_OPEN.test(t) && !SCENE_BREAK.test(t)) {
    return { category: DIALOGUE_TAG.test(t) ? 'dialogue' : 'dialogue', certain: true };
  }

  // Narration subtypes — heuristic, low confidence (AI refines these).
  if (INTERIORITY.test(t)) return { category: 'interiority', certain: false };
  if (MOTION.test(t))      return { category: 'action', certain: false };
  if (EXPOSITION.test(t))  return { category: 'exposition', certain: false };
  if (SENSORY.test(t))     return { category: 'sensory', certain: false };
  return { category: 'description', certain: false };
}

// ── Build the catalog ──────────────────────────────────────────────────────────

/**
 * Point-by-point catalog of a whole text (deterministic pass). Paragraphs are
 * split on blank lines; each paragraph into sentences; each sentence classified.
 */
export function catalogText(
  text: string,
  opts: { isChapterHeading?: (s: string) => boolean } = {},
): SentenceCatalog {
  const clean = text.replace(/\r\n?/g, '\n');
  const total = clean.length || 1;
  const paras = clean.split(/\n\s*\n/);

  const spans: SentenceSpan[] = [];
  let offset = 0;
  for (const para of paras) {
    const paraOffset = clean.indexOf(para, offset);
    const at = paraOffset >= 0 ? paraOffset : offset;
    offset = at + para.length;
    const trimmed = para.trim();
    if (!trimmed) continue;
    const pWords = wc(para);
    const sentences = splitSentences(para, at);
    sentences.forEach((s, si) => {
      const { category, certain } = classifySentence(s.text, {
        position: s.start / total,
        paragraphHead: si === 0,
        paragraphWords: pWords,
        isChapterHeading: opts.isChapterHeading,
      });
      spans.push({ category, text: s.text, start: s.start, end: s.end, words: wc(s.text), certain });
    });
  }

  const byCategory: Partial<Record<SentenceCategory, number>> = {};
  let totalWords = 0;
  for (const s of spans) { byCategory[s.category] = (byCategory[s.category] ?? 0) + s.words; totalWords += s.words; }

  // Merge adjacent non-story spans into ranges (for clean exclusion).
  const nonStoryRanges: SentenceCatalog['nonStoryRanges'] = [];
  for (const s of spans) {
    if (!NON_STORY.has(s.category)) continue;
    const last = nonStoryRanges[nonStoryRanges.length - 1];
    if (last && last.category === s.category && s.start - last.end < 400) last.end = s.end;
    else nonStoryRanges.push({ start: s.start, end: s.end, category: s.category });
  }

  return { spans, totalWords, byCategory, nonStoryRanges };
}

// ── Optional AI refinement (the hybrid) ────────────────────────────────────────

const NARRATION_SUBTYPES: SentenceCategory[] = ['action', 'description', 'interiority', 'exposition', 'sensory'];

/**
 * Refine the low-confidence narration sentences with the model — the part that
 * needs the verbs read, not the layout. Only `certain:false` narration spans are
 * sent (dialogue, headings and front matter are already sure), in batches, so the
 * cost scales with ambiguity, not with document size. Mutates and returns the
 * catalog. Fails soft: on any error the deterministic guess stands.
 */
export async function refineNarrationWithAI(
  catalog: SentenceCatalog,
  callJSON: <T>(opts: { prompt: string; label?: string; max_tokens?: number }) => Promise<T>,
  batchSize = 40,
): Promise<SentenceCatalog> {
  const targets = catalog.spans
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !s.certain && NARRATION_SUBTYPES.includes(s.category));
  if (targets.length === 0) return catalog;

  for (let b = 0; b < targets.length; b += batchSize) {
    const batch = targets.slice(b, b + batchSize);
    const list = batch.map(({ s }, k) => `${k + 1}. ${s.text.replace(/\s+/g, ' ').slice(0, 240)}`).join('\n');
    const prompt =
`Classify each numbered sentence from a work of fiction into EXACTLY ONE category by what it DOES:
- action: a physical event happening now (movement, an act)
- description: what something/someone looks like or the state of a place
- interiority: a character's thought, feeling, memory or judgement
- exposition: background, history or information about the world
- sensory: a sensation foregrounded (smell, sound, texture, taste, light)

Return ONLY a JSON array of {"n": <number>, "c": "<category>"} for every sentence.

SENTENCES:
${list}`;
    try {
      const res = await callJSON<{ n: number; c: string }[]>({ prompt, label: 'sentence-catalog', max_tokens: 2000 });
      if (Array.isArray(res)) {
        for (const r of res) {
          const target = batch[r.n - 1];
          if (target && NARRATION_SUBTYPES.includes(r.c as SentenceCategory)) {
            catalog.spans[target.i].category = r.c as SentenceCategory;
            catalog.spans[target.i].certain = true;
          }
        }
      }
    } catch (e) {
      console.error('[sentence-catalog] AI refinement batch failed — keeping heuristic labels:', (e as Error).message);
    }
  }

  // Recompute per-category totals after refinement.
  const byCategory: Partial<Record<SentenceCategory, number>> = {};
  for (const s of catalog.spans) byCategory[s.category] = (byCategory[s.category] ?? 0) + s.words;
  catalog.byCategory = byCategory;
  return catalog;
}

/** The story text only — front/back matter stripped. For an audiobook, etc. */
export function storyTextOnly(text: string, catalog?: SentenceCatalog): string {
  const cat = catalog ?? catalogText(text);
  if (cat.nonStoryRanges.length === 0) return text;
  const clean = text.replace(/\r\n?/g, '\n');
  let out = '', cursor = 0;
  for (const r of cat.nonStoryRanges) {
    if (r.start > cursor) out += clean.slice(cursor, r.start);
    cursor = Math.max(cursor, r.end);
  }
  out += clean.slice(cursor);
  return out.replace(/\n{3,}/g, '\n\n').trim();
}
