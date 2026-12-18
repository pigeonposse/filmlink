/**
 * document-xray.ts — a FREE, instant, AI-FREE analysis of an uploaded document.
 *
 * Everything here is deterministic string/statistics work: zero model calls,
 * zero cost, milliseconds. Its job is to prove to the user — BEFORE they pay —
 * that the system has genuinely read and understood the shape of their file:
 * chapters with real titles, front matter, cast, dialogue density, pacing,
 * reading and narration time.
 *
 * It doubles as the honest "what you're about to buy" preview: if the x-ray
 * shows 6 chapters and a 2 h narration, that is exactly what the paid pipeline
 * will work on.
 */

import { parseProse, weighProse } from './prose-parser';
import { readability, keyPhrases, topicClusters } from './text-metrics';
import { emotionArc, arcSparkline } from './emotion-arc';
import { structureBookOffline } from './book-structure';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface XrayChapter {
  index: number;
  title: string;
  words: number;
  kind: 'front' | 'chapter' | 'back';
  narrate: boolean;
}

export interface DocumentXray {
  words: number;
  characters: number;
  pages: number;            // manuscript pages @250 w/p
  readingTime: string;      // silent reading @200 wpm
  narrationTime: string;    // audiobook @150 wpm
  language: string;
  chapters: XrayChapter[];
  frontMatter: string[];    // detected non-story sections (dedication, TOC…)
  structureMethod: 'toc' | 'headings' | 'even';  // how chapters were found
  cast: { name: string; mentions: number }[];
  dialoguePercent: number;   // % of WORDS spoken rather than narrated
  avgSentenceWords: number;
  avgParagraphWords: number;
  /** 0-100 rhythm: short paragraphs and sentences read fast. */
  pace: number;
  sceneBreaks: number;
  vocabularyRichness: number; // unique/total, 0-100
  /** Readability, measured rather than guessed. */
  readingEase: number;
  readingLevel: string;
  /** What the book keeps returning to, by term co-occurrence. */
  keyPhrases: string[];
  themes: string[];
  /** The emotional curve, measured by lexicon — free, repeatable, crude. */
  emotionShape: string;
  emotionCurve: string;
  darkestChapter: string;
  brightestChapter: string;
  longestChapter: string;
  shortestChapter: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtTime(minutes: number): string {
  const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

/** Cheap language guess from stopword hits (no dependency, no AI). */
function guessLanguage(text: string): string {
  const s = ' ' + text.slice(0, 20000).toLowerCase() + ' ';
  const score = (words: string[]) => words.reduce((n, w) => n + (s.split(` ${w} `).length - 1), 0);
  const es = score(['que', 'de', 'la', 'el', 'los', 'una', 'pero', 'como', 'con']);
  const en = score(['the', 'and', 'of', 'to', 'that', 'was', 'with', 'for', 'but']);
  const fr = score(['le', 'la', 'les', 'des', 'que', 'pour', 'dans', 'avec']);
  const pt = score(['que', 'não', 'uma', 'para', 'com', 'como', 'mais']);
  const best = Math.max(es, en, fr, pt);
  if (best === 0) return 'unknown';
  return best === es ? 'es' : best === en ? 'en' : best === fr ? 'fr' : 'pt';
}

/** Words that look like names but aren't (sentence starters, common words). */
const NAME_STOP = new Set([
  'el','la','los','las','un','una','y','o','pero','que','de','del','al','en','con','por','para','sin','sobre','como','cuando','donde','si','no','sí','su','sus','mi','me','te','se','lo','le','ya','muy','más','todo','todos','esta','este','esa','ese','aquel','entonces','después','antes','ahora','aquí','allí','así','bien','tan','cada','otro','otra','hasta','desde','entre','durante','mientras','aunque','porque','pues','entonces',
  'the','a','an','and','or','but','that','of','to','in','on','with','by','for','from','as','at','it','he','she','they','we','you','i','this','then','when','where','if','not','his','her','their','my','so','all','one','two','there','here','now','after','before','while','because','although','what','who','how','why',
]);

function detectCast(text: string): { name: string; mentions: number }[] {
  // Capitalised tokens NOT at the start of a sentence → likely proper nouns.
  const counts = new Map<string, number>();
  // A capitalised word only counts as a name when it is NOT sentence-initial.
  // Besides real sentence starts, dialogue openers ("—Escucha…", "«Pero…") also
  // capitalise the next word, so they must be excluded too or verbs leak in as
  // characters.
  const re = /(?<![.!?¡¿:;]\s|^|\n|[—–«»""'"]\s?)\b([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,})\b/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const w = m[1];
    if (NAME_STOP.has(w.toLowerCase())) continue;
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= 5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, mentions]) => ({ name, mentions }));
}

// ── Public API ────────────────────────────────────────────────────────────────

export function xrayDocument(text: string): DocumentXray {
  const clean = text.replace(/\r/g, '');
  const words = (clean.match(/\S+/g) ?? []).length;
  const characters = clean.length;

  // ── Chapters via the shared (AI-free) structurer: TOC → headings → even ────
  const structured = structureBookOffline(clean);
  const chapters: XrayChapter[] = structured.chapters.map((c, i) => ({
    index: i,
    title: c.title,
    words: (c.body.match(/\S+/g) ?? []).length,
    kind: c.kind,
    narrate: c.narrate,
  }));
  const frontMatter = structured.frontMatter;

  // ── Prose statistics ─────────────────────────────────────────────────────────
  const sentences = clean.split(/[.!?…]+/).filter(s => s.trim().length > 1);
  const avgSentenceWords = sentences.length ? Math.round(words / sentences.length) : 0;

  // Measured by the prose parser rather than by counting lines: it works on
  // paragraphs (the unit a novel is built from) and weighs by WORDS, so one
  // long speech no longer counts the same as one short interjection.
  const chapterTitles = new Set(structured.chapters.map(c => c.title.trim().toLowerCase()));
  const proseWeights = weighProse(parseProse(clean, p => chapterTitles.has(p.trim().toLowerCase())));
  const dialoguePercent = proseWeights.dialoguePercent;

  const lang = guessLanguage(clean);
  const read = readability(clean, lang);
  const arc = emotionArc(
    structured.chapters.filter(c => c.narrate).map((c, i) => ({ label: c.title || `#${i}`, text: c.body })),
  );

  const tokens = (clean.toLowerCase().match(/[a-záéíóúñüà-ÿ']{2,}/g) ?? []);
  const vocabularyRichness = tokens.length
    ? Math.round((new Set(tokens).size / tokens.length) * 100)
    : 0;

  const story = chapters.filter(c => c.narrate && c.kind === 'chapter');
  const byWords = [...(story.length ? story : chapters)].sort((a, b) => b.words - a.words);

  return {
    words,
    characters,
    pages: Math.max(1, Math.round(words / 250)),
    readingTime: fmtTime(words / 200),
    narrationTime: fmtTime(words / 150),
    language: lang,
    structureMethod: structured.method,
    chapters,
    frontMatter,
    cast: detectCast(clean),
    dialoguePercent,
    avgSentenceWords,
    avgParagraphWords: proseWeights.avgParagraphWords,
    pace: proseWeights.pace,
    sceneBreaks: proseWeights.sceneBreaks,
    vocabularyRichness,
    readingEase: read.ease,
    readingLevel: read.level,
    keyPhrases: keyPhrases(clean, lang, 8).map(p => p.phrase),
    themes: topicClusters(clean, lang, 4).map(t => t.terms.slice(0, 4).join(', ')),
    emotionShape: arc.shape,
    emotionCurve: arcSparkline(arc),
    darkestChapter: arc.lowest ? `${arc.lowest.label} (${arc.lowest.valence})` : '—',
    brightestChapter: arc.highest ? `${arc.highest.label} (${arc.highest.valence})` : '—',
    longestChapter: byWords[0] ? `${byWords[0].title} (${byWords[0].words.toLocaleString()} words)` : '—',
    shortestChapter: byWords.at(-1) ? `${byWords.at(-1)!.title} (${byWords.at(-1)!.words.toLocaleString()} words)` : '—',
  };
}
