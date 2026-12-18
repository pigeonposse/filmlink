/**
 * detect-language.ts — simple frequency-based language detector
 * Supports: es, en, fr, de, pt, it
 */

const STOP_WORDS: Record<string, string[]> = {
  es: ['de','la','el','en','que','y','es','se','los','del','las','por','con','una','un','su','para','al','lo','como'],
  en: ['the','and','of','to','a','in','is','it','you','that','he','was','for','on','are','with','as','his','they','at'],
  fr: ['de','la','le','les','et','en','un','une','des','du','il','que','qui','dans','se','au','est','sur','ce','par'],
  de: ['der','die','und','in','den','von','zu','das','mit','sich','des','auf','für','ist','im','dem','nicht','ein','eine','als'],
  pt: ['de','a','o','que','e','do','da','em','um','para','é','com','uma','os','no','se','na','por','mais','as'],
  it: ['di','il','la','in','e','che','un','una','del','le','i','dei','gli','al','lo','per','si','con','nel','una'],
};

export function detectLanguage(text: string): string {
  const words = text.toLowerCase().split(/\W+/).filter(w => w.length > 1).slice(0, 800);
  const wordSet = new Set(words);
  const scores: Record<string, number> = {};
  for (const [lang, stops] of Object.entries(STOP_WORDS)) {
    scores[lang] = stops.filter(w => wordSet.has(w)).length;
    // bonus weight for frequency
    for (const w of stops) {
      scores[lang] += words.filter(x => x === w).length * 0.3;
    }
  }
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return best[0];
}
