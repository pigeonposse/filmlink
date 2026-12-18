/**
 * scrub.ts — nothing of how the analysis works may reach the author.
 *
 * The engine's notes are written in its own working words ("dark arc", "unresolved bond", "tension 48 and rising over 21 sentences", "its surroundings change", "charge falls").
 * They are clues for the model, never content: a document that shows them reveals the mechanism. The prompts hand the model plain descriptions instead (`plainThread`), and this
 * is the last line of defence: any sentence that still carries one of those words is cut before it is printed, in the PDF and in the Word file.
 */
/** the engine's working words and shapes of sentence, in English and Spanish */
export const ENGINE_JARGON = new RegExp([
  '\\b(dark arcs?|unresolved bonds?|vanished characters?|building themes?|tension left high|abandoned places?|missing chapters?|bonds? that eased|characters? unchanged)\\b',
  '\\bits (surroundings|circle|charge)\\b', '\\bthe charge (falls|rises)\\b', '\\bcharge (falls|rises) from\\b', '\\bsurroundings (change|at the end)\\b',
  '\\btension \\d+( and (rising|falling))?\\b', '\\b(over|across) \\d+ sentences\\b', '\\bpeak of the bond\\b', '\\blost [^.\\n]{0,60}[·•] gained\\b',
  '\\b(hostile|strained|warm|calm),? tension\\b',
  '\\bcircle [AB]\\b', '\\bidentity function\\b', '\\binjectiv', '\\bmorphisms?\\b', '\\bsolar system\\b', '\\bnode engine\\b', '\\bword chains?\\b',
  '\\bdossier\\b', '\\bnotas? de lectura\\b', '\\bsistema solar\\b', '\\bcadenas? de palabras\\b', '\\bhallazgos? del motor\\b', '\\btaxonom[ií]a de v[ií]nculos\\b', '\\bfunci[oó]n identidad\\b', '\\bmotor de nodos\\b', '\\bnodos?\\b(?! de)',
  '\\bvalence\\b', '\\barousal\\b', '\\bPPMI\\b', '\\bembedding\\b',
].join('|'), 'i');

export const hasJargon = (t: string) => ENGINE_JARGON.test(t);

const EN_WORDS = new Set('the of and to in is its that for with from at by as are was were has have been be it this which their his her they not but or on an'.split(' '));
const ES_WORDS = new Set('de la el en que y los las con por para un una se del al es su sus lo como más pero sin sobre entre'.split(' '));
const words = (s: string) => s.toLowerCase().match(/[a-záéíóúñü']+/g) ?? [];
/** a stretch of English inside a text written in Spanish (an English sentence of the engine's notes pasted in, or quoted) */
export function looksEnglish(s: string): boolean {
  const w = words(s); if (w.length < 4) return false;
  const en = w.filter(x => EN_WORDS.has(x)).length / w.length, es = w.filter(x => ES_WORDS.has(x)).length / w.length;
  return en >= 0.22 && es <= 0.06;
}
/** quoted fragments ("…", '…', «…») that are English: they come from the notes, never from a Spanish work */
const QUOTED = /"([^"\n]{12,200})"|“([^”\n]{12,200})”|'([^'\n]{12,200})'/g;
const hasEnglishQuote = (s: string) => { for (const m of s.matchAll(QUOTED)) if (looksEnglish(m[1] ?? m[2] ?? m[3] ?? '')) return true; return false; };

/**
 * The text without the sentences that carry engine words, and — in a Spanish report — without the sentences that are English or quote English (a Spanish work never does).
 * A paragraph break stays a paragraph break.
 */
export function scrubEngine(text: string, lang: string = 'es'): string {
  if (!text) return text;
  // a mention of the notes as a source is cut out, the sentence stays: «(p. 49, notas)» -> «(p. 49)», «según las notas, …» -> «…»
  text = text.replace(/,\s*notas?\)/gi, ')').replace(/\b(seg[uú]n|de acuerdo con|como (?:indican|señalan|muestran|reflejan)) las notas( de lectura)?\b,?\s*/gi, '').replace(/\b(las|la) nota(s)? de lectura\b/gi, 'el texto');
  const bad = (s: string) => ENGINE_JARGON.test(s) || (lang !== 'en' && (looksEnglish(s) || hasEnglishQuote(s)));
  if (!text.split(/\n/).some(bad) && !(lang !== 'en' && /[.!?]/.test(text) && text.split(/(?<=[.!?])\s+/).some(bad))) return text;
  return text.split(/\n/).map(line => bad(line) ? line.split(/(?<=[.!?])\s+/).filter(sn => !bad(sn)).join(' ') : line).join('\n');
}

const ES_PAIR = (s: string) => s.split(' + ').join(' y ');
/** an open thread in plain words: what a reader would say, with no kind, no measure, no page range */
export function plainThread(t: { kind: string; subject: string }, lang: 'es' | 'en' = 'es'): string {
  const es = lang === 'es';
  switch (t.kind) {
    case 'vanished character': return es ? `${t.subject} desaparece de la historia sin que se cierre su camino.` : `${t.subject} vanishes from the story without a farewell.`;
    case 'unresolved bond': return es ? `La relación entre ${ES_PAIR(t.subject)} se ha ido tensando y sigue sin resolverse.` : `The relationship between ${t.subject.split(' + ').join(' and ')} keeps tightening and is unresolved.`;
    case 'building theme': return es ? `El motivo «${t.subject}» crece a lo largo de la obra y aún no ha encontrado su cierre.` : `The motif “${t.subject}” grows through the work and has not found its close.`;
    case 'dark arc': return es ? `El recorrido de ${t.subject} se ha ido oscureciendo y queda sin resolver.` : `${t.subject}'s path has been darkening and is left unresolved.`;
    case 'tension left high': return es ? 'La tensión queda muy alta cuando el texto se detiene.' : 'The tension is left very high where the text stops.';
    case 'missing chapter': return es ? 'Falta un tramo de la historia que el propio libro anuncia.' : 'A stretch of the story that the book itself announces is missing.';
    case 'abandoned place': return es ? `${t.subject} se abandona sin haber cerrado lo que allí ocurría.` : `${t.subject} is left behind with what happened there unresolved.`;
    default: return es ? `Queda abierto algo que implica a ${t.subject}.` : `Something involving ${t.subject} is left open.`;
  }
}
