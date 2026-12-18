/**
 * engine-facts.ts — the facts of a document, read by the node engine instead of by a model.
 *
 * `extractFacts` used to send every 2,750 words to a cheap model and wait. The node engine reads the same document in about a second with no model, and its measurements are
 * exactly the fields the lenses read: who is on stage, what happens, where, how tense it is, which themes come back, which strengths and weaknesses the code can see.
 * This adapter writes them in the `DocumentFacts` shape so every tool that reads a document (analysis, dossiers, documentary, illustration, comic, completion…) gets them
 * for free. The sentences are plain statements of what was measured; the model that comes after turns them into prose.
 */
import type { NodesResult, ChapterReading } from '@/lib/nodes/engine';
import { cachedNodes } from '@/lib/nodes/engine-cache';
import { analyzeScreenplay } from '@/lib/nodes/screenplay';
import type { DocumentFacts, ChunkFacts } from './document-facts';
import type { DocumentFormat } from './format';

const WORDS_PER_PAGE = 250;
const L = (es: string, en: string, lang: string) => lang.toLowerCase().startsWith('es') ? es : en;
const list = (a: string[], lang: string) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ${L('y', 'and', lang)} ${a[a.length - 1]}`;
const TONE: Record<string, [string, string]> = { 'violent / dark': ['violento y oscuro', 'violent and dark'], tense: ['tenso', 'tense'], 'tender / bright': ['tierno y luminoso', 'tender and bright'], calm: ['en calma', 'calm'], turbulent: ['turbulento', 'turbulent'], neutral: ['neutro', 'neutral'] };

/** the stretches the document is read in: its chapters, or windows of about 11 pages when it has none */
function stretches(r: NodesResult): ChapterReading[] {
  const real = r.chapters.filter(c => c.kind !== 'part');
  return real.length ? real : r.chapters;
}

export function factsFromNodes(r: NodesResult, format: DocumentFormat, language: string): DocumentFacts {
  const lang = language, chs = stretches(r), chars = new Set(r.nodes.filter(n => n.kind === 'character').map(n => n.name));
  const dossier = new Map(r.dossiers.map(d => [d.name, d])), plan = r.reportPlan.blocks;
  const findings = (id: string) => plan.find(b => b.id === id)?.sections.filter(s => s.finding).map(s => `${s.title}${s.finding!.evidence?.length ? ' — ' + s.finding!.evidence.slice(0, 3).join('; ') : ''}`) ?? [];
  const strengths = findings('strengths'), weaknesses = findings('weaknesses');
  const pairs = r.tension.pairs.filter(p => chars.has(p.a) && chars.has(p.b));

  const chunks: ChunkFacts[] = chs.map((c, i) => {
    const inCh = (pg: [number, number]) => pg[0] <= c.pages[1] && pg[1] >= c.pages[0];
    const cast = c.nodes.filter(n => chars.has(n));
    const characters = cast.slice(0, 12).map(name => { const d = dossier.get(name);
      return { name, role: d ? L(`${d.rank === 'primary' ? 'Personaje principal' : 'Personaje secundario'}; presente en ${d.presence.chapters.length} de ${r.chapters.length} tramos${d.relations[0] ? `; su vínculo más fuerte es con ${d.relations[0].with}` : ''}${d.home ? `; vive sobre todo en ${d.home}` : ''}.`, `${d.rank === 'primary' ? 'Main character' : 'Secondary character'}; present in ${d.presence.chapters.length} of ${r.chapters.length} stretches${d.relations[0] ? `; strongest bond is with ${d.relations[0].with}` : ''}${d.home ? `; lives mostly in ${d.home}` : ''}.`, lang) : L('Aparece en este tramo.', 'Appears in this stretch.', lang) }; });
    const events = c.events.slice(0, 6).map((e, k) => ({ estimatedPage: e.pages[0], event: L(`${e.actors.length ? list(e.actors.slice(0, 3), lang) : 'Sin personajes con nombre'}${e.place ? ` en ${e.place}` : ''}: ${e.words.slice(0, 8).join(', ')}.${k === 0 && c.island ? ` Frase clave del tramo: «${c.island.slice(0, 220)}»` : ''}`, `${e.actors.length ? list(e.actors.slice(0, 3), lang) : 'No named characters'}${e.place ? ` at ${e.place}` : ''}: ${e.words.slice(0, 8).join(', ')}.${k === 0 && c.island ? ` Key sentence of the stretch: “${c.island.slice(0, 220)}”` : ''}`, lang), tension: Math.max(0, Math.min(100, Math.round(c.tension + e.charge * 0))) }));
    const peak = r.tension.peaks.filter(p => p >= c.pages[0] && p <= c.pages[1]);
    const tone = TONE[c.tone.label] ?? [c.tone.label, c.tone.label];
    return {
      index: i, startPage: c.pages[0], endPage: c.pages[1], characters, events,
      settings: [...new Set(c.events.map(e => e.place).filter((p): p is string => !!p))].slice(0, 6),
      subplotHints: pairs.filter(p => inCh(p.pages)).sort((a, b) => b.sentences - a.sentences).slice(0, 3).map(p => L(`${p.a} y ${p.b}: vínculo ${({ hostile: 'hostil', strained: 'tenso', warm: 'cálido', calm: 'en calma' } as Record<string, string>)[p.bond]}, la tensión ${({ escalates: 'crece', eases: 'se relaja', steady: 'se mantiene' } as Record<string, string>)[p.trend]}.`, `${p.a} and ${p.b}: ${p.bond} bond, tension ${p.trend}.`, lang)),
      proseObservations: L(`Tono ${tone[0]}; diálogo ${Math.round(c.mix.dialogue * 100)}%, acción ${Math.round(c.mix.action * 100)}% de las palabras con peso narrativo; ${c.words} palabras.`, `Tone ${tone[1]}; dialogue ${Math.round(c.mix.dialogue * 100)}%, action ${Math.round(c.mix.action * 100)}% of narrative-weight words; ${c.words} words.`, lang),
      themeHints: r.themeForest.filter(t => t.chapters.includes(c.index)).slice(0, 3).map(t => L(`«${t.root}» (${t.peaks.includes(c.index) ? 'pico en este tramo' : 'presente'})`, `“${t.root}” (${t.peaks.includes(c.index) ? 'peaks in this stretch' : 'present'})`, lang)),
      strengths: i === 0 ? strengths.slice(0, 6) : [], weaknesses: i === 0 ? weaknesses.slice(0, 6) : [],
      images: c.symbols.slice(0, 3).map(s => s.label.slice(0, 4).join(', ')), symbols: c.symbols.slice(0, 3).map(s => s.label.slice(0, 3).join(', ')),
      dialogueNotes: L(`${Math.round(c.mix.dialogue * 100)}% del tramo es diálogo.`, `${Math.round(c.mix.dialogue * 100)}% of the stretch is dialogue.`, lang),
      pivotalScenes: peak.slice(0, 2).map(p => ({ title: L(`Pico de tensión, página ${p}`, `Tension peak, page ${p}`, lang), description: c.island ?? '', purpose: L('Punto de máxima tensión medido.', 'Measured point of maximum tension.', lang), tension: Math.round(r.tension.curve.find(x => x.page === p)?.tension ?? c.tension) })),
      avgTension: c.tension,
    };
  });
  return { format, language, wordCount: r.words, pageCount: r.layers, chunks, chapters: r.chapters.filter(c => c.kind === 'chapter' || c.kind === 'part').map(c => ({ title: c.title, startPage: c.pages[0] })), coverage: 1 };
}

/** Facts for a script: the engine over the text, plus the script reader's acts and scenes. */
export function factsFromScript(text: string, language: string): DocumentFacts {
  const s = analyzeScreenplay(text, { language: language.toLowerCase().startsWith('es') ? 'es' : 'en' }), lang = language;
  const base = factsFromNodes(s.engine, 'script', language);
  if (!s.isScreenplay || !s.scenes.length) return base;
  const chunks: ChunkFacts[] = s.acts.map((a, i) => {
    const sc = s.scenes.filter(x => x.index >= a.scenes[0] && x.index <= a.scenes[1]);
    const cast = [...new Set(sc.flatMap(x => x.cast))];
    return { index: i, startPage: sc[0]?.pages[0] ?? 1, endPage: sc[sc.length - 1]?.pages[1] ?? s.stats.pages,
      characters: cast.slice(0, 12).map(name => ({ name, role: L(`Habla en ${s.characters.find(c => c.name === name)?.scenes ?? 0} escenas del guion.`, `Speaks in ${s.characters.find(c => c.name === name)?.scenes ?? 0} scenes of the script.`, lang) })),
      events: sc.slice(0, 8).map(x => ({ estimatedPage: x.pages[0], event: L(`Escena ${x.index}: ${x.heading.place || 'sin decorado'} (${x.heading.time || 'sin hora'}); ${x.cast.length ? list(x.cast.slice(0, 3), lang) : 'sin diálogo'}.`, `Scene ${x.index}: ${x.heading.place || 'no set'} (${x.heading.time || 'no time'}); ${x.cast.length ? list(x.cast.slice(0, 3), lang) : 'no dialogue'}.`, lang), tension: Math.round(x.tension ?? 50) })),
      settings: [...new Set(sc.map(x => x.heading.place).filter(Boolean))].slice(0, 8), subplotHints: [], proseObservations: L(`Parte ${a.part}: ${sc.length} escenas.`, `Part ${a.part}: ${sc.length} scenes.`, lang), themeHints: [], strengths: [], weaknesses: [], images: [], symbols: [],
      dialogueNotes: L(`${Math.round(avgShare(sc) * 100)}% de las líneas son diálogo.`, `${Math.round(avgShare(sc) * 100)}% of lines are dialogue.`, lang),
      pivotalScenes: a.peakScene ? [{ title: L(`Escena ${a.peakScene}`, `Scene ${a.peakScene}`, lang), description: sc.find(x => x.index === a.peakScene)?.heading.place ?? '', purpose: L('Escena más tensa de la parte.', 'Tensest scene of the part.', lang), tension: Math.round(sc.find(x => x.index === a.peakScene)?.tension ?? 60) }] : [],
      avgTension: Math.round(sc.reduce((t, x) => t + (x.tension ?? 50), 0) / Math.max(1, sc.length)) };
  });
  return { ...base, chunks: chunks.length ? chunks : base.chunks, pageCount: s.stats.pages || base.pageCount };
}
const avgShare = (sc: { dialogueShare: number }[]) => sc.length ? sc.reduce((a, x) => a + x.dialogueShare, 0) / sc.length : 0;

/** One door: the facts of any prose or script document, no model involved. */
export function engineFacts(text: string, format: DocumentFormat, language: string): DocumentFacts {
  if (format === 'script') return factsFromScript(text, language);
  return factsFromNodes(cachedNodes(text), format, language);
}
export { WORDS_PER_PAGE };
