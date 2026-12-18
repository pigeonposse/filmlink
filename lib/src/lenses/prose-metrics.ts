/**
 * prose-metrics.ts — facts about the prose that CODE can measure, so the model
 * does not have to guess them.
 *
 * Counting sentences, dialogue lines, "-ly"/"-mente" adverbs or passive
 * constructions is exact work a few lines of code do instantly and for free; asking
 * a language model to estimate them costs tokens and gets them wrong. The numbers
 * are heuristics (a regex cannot parse grammar perfectly), so they are labelled
 * "approximate" everywhere they are shown — but they are measured, not invented.
 */

export interface ProseMetrics {
  words:               number;
  sentences:           number;
  avgSentenceWords:    number;    // mean words per sentence
  longSentencePct:     number;    // % of sentences longer than 30 words
  shortSentencePct:    number;    // % of sentences of 6 words or fewer
  paragraphs:          number;
  avgParagraphWords:   number;
  dialoguePct:         number;    // % of paragraphs that are spoken lines
  passivePer1000:      number;    // approximate passive constructions per 1000 words
  adverbPer1000:       number;    // "-ly" (en) / "-mente" (es) adverbs per 1000 words
  lexicalDiversityPct: number;    // distinct words / words, over the first 5000 words
  overusedWords:       { word: string; count: number }[];
  language:            string;
}

const STOP: Record<string, Set<string>> = {
  en: new Set(('the and was were that with this from have had for not but his her they them she him you your its our out all one are been has she would could there their what when who will more into than then just like about over only some very much how can did does said say').split(' ')),
  es: new Set(('que los las del con una uno por para como pero más sus sus muy era fue han había habia hay esta este esto ese esa eso ya sin sobre entre cuando también tan todo todos todas desde hasta donde nos les lo le se su al es un en de la el y a o ni si no mi tu me te').split(' ')),
};

/** Words ending like adverbs that are not adverbs (keeps the count honest). */
const NOT_ADVERB_EN = new Set(['family', 'only', 'early', 'lonely', 'belly', 'bully', 'holy', 'July', 'ugly', 'silly', 'lily', 'reply', 'supply', 'apply', 'rely', 'fly', 'ally', 'jelly', 'italy', 'daily', 'friendly', 'lovely', 'lively', 'likely', 'deadly', 'orderly', 'elderly', 'monthly', 'weekly', 'yearly', 'curly', 'goodly', 'sly', 'butterfly', 'anomaly', 'assembly', 'rally', 'tally']);

const BE_EN = '(?:is|are|was|were|be|been|being|am|get|gets|got)';
const PASSIVE_EN = new RegExp(`\\b${BE_EN}\\s+(?:\\w+ly\\s+)?(?:\\w+ed|\\w+en|known|made|seen|done|given|taken|written|built|shown|found|left|held|kept|told|brought|caught|taught|thought|bought|sold|lost)\\b`, 'gi');
const BE_ES = '(?:es|son|fue|fueron|era|eran|será|serán|sido|siendo|ser|está|están|estaba|estaban)';
const PASSIVE_ES = new RegExp(`\\b${BE_ES}\\s+(?:\\w+mente\\s+)?\\w+(?:ado|ada|ados|adas|ido|ida|idos|idas|to|ta|tos|tas|cho|cha|chos|chas)\\b`, 'gi');

const r1 = (n: number) => Math.round(n * 10) / 10;

export function measureProse(text: string, language = 'en'): ProseMetrics {
  const lang = language === 'es' ? 'es' : 'en';
  const clean = (text || '').replace(/\r/g, '');
  const wordList = clean.match(/[\p{L}\p{N}'’-]+/gu) ?? [];
  const words = wordList.length;

  // Sentences: split on terminal punctuation followed by space/newline; ignore tiny fragments.
  const sentenceList = clean
    .split(/(?<=[.!?…])["”’')\]]*\s+|\n{2,}/)
    .map(s => s.trim())
    .filter(s => (s.match(/[\p{L}]+/gu) ?? []).length >= 2);
  const sentenceLens = sentenceList.map(s => (s.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length);
  const sentences = sentenceLens.length;
  const avgSentenceWords = sentences ? words / sentences : 0;
  const longSentencePct  = sentences ? (sentenceLens.filter(n => n > 30).length / sentences) * 100 : 0;
  const shortSentencePct = sentences ? (sentenceLens.filter(n => n <= 6).length / sentences) * 100 : 0;

  // Paragraphs and dialogue: a spoken line starts with a dash or an opening quote.
  const paragraphList = clean.split(/\n\s*\n|\n/).map(p => p.trim()).filter(p => p.length > 0);
  const paragraphs = paragraphList.length;
  const dialogueCount = paragraphList.filter(p => /^[—–-]\s*\S|^["“«]/.test(p)).length;

  const passiveHits = (clean.match(lang === 'es' ? PASSIVE_ES : PASSIVE_EN) ?? []).length;

  const adverbRe = lang === 'es' ? /\b\p{L}{4,}mente\b/giu : /\b\p{L}{3,}ly\b/giu;
  const adverbHits = (clean.match(adverbRe) ?? []).filter(w => lang === 'es' || !NOT_ADVERB_EN.has(w.toLowerCase())).length;

  // Lexical diversity over the first 5000 words (a fixed window so length does not skew it).
  const window = wordList.slice(0, 5000).map(w => w.toLowerCase());
  const lexicalDiversityPct = window.length ? (new Set(window).size / window.length) * 100 : 0;

  // Over-used content words.
  const stop = STOP[lang];
  const freq = new Map<string, number>();
  for (const w of wordList) {
    const lw = w.toLowerCase();
    if (lw.length < 4 || stop.has(lw)) continue;
    freq.set(lw, (freq.get(lw) ?? 0) + 1);
  }
  const overusedWords = [...freq.entries()]
    .filter(([, c]) => c >= 6 && c / Math.max(1, words) > 0.0015)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word, count]) => ({ word, count }));

  return {
    words, sentences,
    avgSentenceWords:    r1(avgSentenceWords),
    longSentencePct:     r1(longSentencePct),
    shortSentencePct:    r1(shortSentencePct),
    paragraphs,
    avgParagraphWords:   paragraphs ? r1(words / paragraphs) : 0,
    dialoguePct:         paragraphs ? r1((dialogueCount / paragraphs) * 100) : 0,
    passivePer1000:      words ? r1((passiveHits / words) * 1000) : 0,
    adverbPer1000:       words ? r1((adverbHits / words) * 1000) : 0,
    lexicalDiversityPct: r1(lexicalDiversityPct),
    overusedWords,
    language: lang,
  };
}

/** The measured facts as a prompt block: the model must use them, not re-estimate. */
export function proseMetricsBlock(m?: ProseMetrics): string {
  if (!m || !m.words) return '';
  const over = m.overusedWords.map(o => `${o.word} (${o.count})`).join(', ') || 'none notable';
  return `MEASURED PROSE FACTS (computed by code from the full text — exact counts, approximate grammar heuristics; treat as ground truth and do NOT re-estimate them):
- ${m.words} words · ${m.sentences} sentences · average sentence ${m.avgSentenceWords} words · ${m.longSentencePct}% of sentences over 30 words · ${m.shortSentencePct}% of 6 words or fewer
- ${m.paragraphs} paragraphs · average ${m.avgParagraphWords} words · ${m.dialoguePct}% of paragraphs are spoken lines
- approx. passive constructions: ${m.passivePer1000} per 1000 words · approx. adverbs (${m.language === 'es' ? '-mente' : '-ly'}): ${m.adverbPer1000} per 1000 words
- lexical diversity (first 5000 words): ${m.lexicalDiversityPct}% distinct
- most repeated content words: ${over}
In "prose_discipline", cite these numbers instead of guessing, and judge them against the genre.`;
}
