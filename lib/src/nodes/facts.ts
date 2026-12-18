/**
 * facts.ts — what the engine already knows, as short sentences to show while a report is being made.
 *
 * The engine reads the work in a second and without a model, so the wait that follows (the model writing) can be spent telling the author what was found in THEIR work:
 * who the main characters are, where the tension peaks, how long the chapters are, where the story takes place. Every sentence is built from measured data and is dropped
 * when the data is not there (a work with no chapters gets no sentence about chapters). The catalogue has more than a hundred sentences per work; a tool shows the groups
 * that fit it, shuffled with a seed so two runs do not always show the same ones, and spreads the groups out so no topic repeats back to back.
 */
import type { NodesResult } from './engine';
import { plainThread } from './scrub';
import type { ScreenplayReading } from './screenplay';
import type { PoemCollection } from './poetry';

export type Lang = 'es' | 'en';
export interface Fact { id: string; group: string; text: string }
type Def = [id: string, group: string, make: () => string | null];

const T = (es: string, en: string, l: Lang) => l === 'en' ? en : es;
const list = (a: string[], l: Lang) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ${T('y', 'and', l)} ${a[a.length - 1]}`;
const n = (x: number, l: Lang) => x.toLocaleString(l === 'en' ? 'en' : 'es');
const pct = (x: number) => `${Math.round(x * 100)}%`;
const avg = (a: number[]) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const ord = (i: number, l: Lang) => l === 'en' ? `${i}` : `${i}`;
const done = (defs: Def[]): Fact[] => defs.flatMap(([id, group, make]) => { try { const text = make(); return text ? [{ id, group, text }] : []; } catch { return []; } });

/** Sentences for a novel, a story, an essay: anything the node engine reads as running text. */
export function novelFacts(r: NodesResult, l: Lang = 'es'): Fact[] {
  const chars = r.nodes.filter(x => x.kind === 'character'), top = chars.slice(0, 5).map(x => x.name), body = r.chapters.filter(c => c.kind === 'chapter');
  const chs = body.length ? body : r.chapters, byTension = chs.slice().sort((a, b) => b.tension - a.tension), pages = chs.map(c => c.pages[1] - c.pages[0] + 1), words = chs.map(c => c.words);
  const prin = r.dossiers.filter(d => d.kind === 'character' && d.rank === 'primary'), sec = r.dossiers.filter(d => d.kind === 'character' && d.rank === 'secondary');
  const places = r.dossiers.filter(d => d.kind === 'place'), isChar = new Set(chars.map(x => x.name)), cpairs = r.tension.pairs.filter(p => isChar.has(p.a) && isChar.has(p.b)), pairs = cpairs.slice().sort((a, b) => b.tension - a.tension), peakPage = r.tension.peaks[0];
  const chOf = (page: number) => r.chapters.find(c => page >= c.pages[0] && page <= c.pages[1]);
  const defs: Def[] = [
    // ── la obra ──
    ['w.size', 'obra', () => T(`La obra tiene ${n(r.words, l)} palabras, unas ${n(r.layers, l)} páginas de 250 palabras.`, `The work has ${n(r.words, l)} words, about ${n(r.layers, l)} pages of 250 words.`, l)],
    ['w.read', 'obra', () => T(`Leer esta obra a ritmo normal llevaría unas ${Math.round(r.words / 230 / 60 * 10) / 10} horas.`, `Reading this work at a normal pace would take about ${Math.round(r.words / 230 / 60 * 10) / 10} hours.`, l)],
    ['w.lang', 'obra', () => ({ es: T('La obra está escrita en español.', 'The work is written in Spanish.', l), en: T('La obra está escrita en inglés.', 'The work is written in English.', l) } as Record<string, string>)[r.language] ?? null],
    ['w.nodes', 'obra', () => T(`Se han identificado ${chars.length} personajes y ${places.length || r.places.length} lugares con nombre propio.`, `${chars.length} characters and ${places.length || r.places.length} named places were found.`, l)],
    ['w.cat', 'obra', () => r.catalogued ? T(`Se han catalogado ${n(r.catalogued, l)} palabras distintas, cada una con las palabras con las que convive.`, `${n(r.catalogued, l)} distinct words were catalogued, each with the words it keeps company with.`, l) : null],
    ['w.sent', 'obra', () => r.sentences?.total ? T(`El texto tiene ${n(r.sentences.total, l)} frases; cada una se lee como un pequeño sistema de personajes, lugares y acciones.`, `The text has ${n(r.sentences.total, l)} sentences; each one is read as a small system of characters, places and actions.`, l) : null],
    ['w.dlg', 'obra', () => { const d = avg(chs.map(c => c.mix.dialogue)); return d > 0 ? T(`Aproximadamente el ${pct(d)} del texto es diálogo.`, `Roughly ${pct(d)} of the text is dialogue.`, l) : null; }],
    ['w.act', 'obra', () => { const a = avg(chs.map(c => c.mix.action)); return a > 0 ? T(`Las palabras de acción pesan un ${pct(a)} del vocabulario con peso narrativo.`, `Action words make up ${pct(a)} of the narrative vocabulary.`, l) : null; }],
    ['w.front', 'obra', () => r.structure.frontSections?.length ? T(`Antes de la historia hay ${r.structure.frontSections.length} apartados previos (${list(r.structure.frontSections.slice(0, 3).map(x => x.title), l)}).`, `Before the story there are ${r.structure.frontSections.length} front sections (${list(r.structure.frontSections.slice(0, 3).map(x => x.title), l)}).`, l) : null],
    ['w.fast', 'obra', () => T(`Toda esta lectura se ha hecho en ${(Math.max(r.elapsedMs, 1) / 1000).toFixed(1)} segundos, sin inteligencia artificial.`, `All this reading took ${(Math.max(r.elapsedMs, 1) / 1000).toFixed(1)} seconds, with no artificial intelligence.`, l)],
    // ── estructura ──
    ['s.chap', 'estructura', () => chs.length ? T(`La obra tiene ${chs.length} capítulos${r.chapters.some(c => c.kind === 'part') ? ` y ${r.chapters.filter(c => c.kind === 'part').length} partes` : ''}.`, `The work has ${chs.length} chapters${r.chapters.some(c => c.kind === 'part') ? ` and ${r.chapters.filter(c => c.kind === 'part').length} parts` : ''}.`, l) : null],
    ['s.avg', 'estructura', () => pages.length > 1 ? T(`Los capítulos tienen un promedio de ${Math.round(avg(pages))} páginas (${n(Math.round(avg(words)), l)} palabras).`, `Chapters average ${Math.round(avg(pages))} pages (${n(Math.round(avg(words)), l)} words).`, l) : null],
    ['s.long', 'estructura', () => { const c = chs.slice().sort((a, b) => b.words - a.words)[0]; return chs.length > 2 && c ? T(`El capítulo más largo es «${c.title}», con ${n(c.words, l)} palabras.`, `The longest chapter is “${c.title}”, with ${n(c.words, l)} words.`, l) : null; }],
    ['s.short', 'estructura', () => { const c = chs.slice().sort((a, b) => a.words - b.words)[0]; return chs.length > 2 && c ? T(`El capítulo más corto es «${c.title}», con ${n(c.words, l)} palabras.`, `The shortest chapter is “${c.title}”, with ${n(c.words, l)} words.`, l) : null; }],
    ['s.spread', 'estructura', () => { if (chs.length < 4) return null; const mx = Math.max(...words), mn = Math.min(...words); return T(`El capítulo más largo es ${(mx / Math.max(1, mn)).toFixed(1)} veces más extenso que el más corto.`, `The longest chapter is ${(mx / Math.max(1, mn)).toFixed(1)} times as long as the shortest.`, l); }],
    ['s.parts', 'estructura', () => { const p = r.chapters.filter(c => c.kind === 'part'); return p.length ? T(`El libro se divide en partes: ${list(p.slice(0, 4).map(x => x.title), l)}.`, `The book is divided into parts: ${list(p.slice(0, 4).map(x => x.title), l)}.`, l) : null; }],
    ['s.mid', 'estructura', () => chs.length > 4 ? T(`El capítulo central es «${chs[Math.floor(chs.length / 2)].title}».`, `The middle chapter is “${chs[Math.floor(chs.length / 2)].title}”.`, l) : null],
    ['s.first', 'estructura', () => chs[0] ? T(`La historia arranca en «${chs[0].title}», con ${list(chs[0].nodes.slice(0, 3), l) || 'pocos personajes'} en escena.`, `The story opens in “${chs[0].title}”, with ${list(chs[0].nodes.slice(0, 3), l) || 'few characters'} on stage.`, l) : null],
    ['s.last', 'estructura', () => chs.length > 1 ? T(`El último capítulo escrito es «${chs[chs.length - 1].title}».`, `The last chapter written is “${chs[chs.length - 1].title}”.`, l) : null],
    ['s.untitled', 'estructura', () => { const u = r.chapters.filter(c => c.kind === 'untitled').length; return u ? T(`Hay ${u} tramos sin título que el texto separa por su ritmo, no por un encabezado.`, `There are ${u} untitled stretches that the text separates by rhythm, not by a heading.`, l) : null; }],
    ['s.real', 'estructura', () => r.pageMode === 'real-pages' ? T('El documento trae sus propias páginas y se han respetado.', 'The document carries its own pages and they were kept.', l) : T('El documento no trae páginas fijas, así que se ha leído en páginas de 250 palabras.', 'The document has no fixed pages, so it was read in pages of 250 words.', l)],
    // ── personajes ──
    ['c.main', 'personajes', () => top.length ? T(`Los personajes principales son ${list(top.slice(0, 4), l)}.`, `The main characters are ${list(top.slice(0, 4), l)}.`, l) : null],
    ['c.prot', 'personajes', () => top[0] ? T(`El protagonista parece ser ${top[0]}, el nombre con más peso en toda la obra.`, `The protagonist appears to be ${top[0]}, the name with the most weight in the whole work.`, l) : null],
    ['c.count', 'personajes', () => prin.length ? T(`Hay ${prin.length} personajes principales y ${sec.length} secundarios con ficha propia.`, `There are ${prin.length} principal and ${sec.length} secondary characters with a sheet of their own.`, l) : null],
    ['c.second', 'personajes', () => top[1] ? T(`Después de ${top[0]}, el personaje con más presencia es ${top[1]}.`, `After ${top[0]}, the character with the most presence is ${top[1]}.`, l) : null],
    ['c.share', 'personajes', () => prin[0] ? T(`${prin[0].name} aparece en el ${pct(prin[0].presence.chapters.length / Math.max(1, r.chapters.length))} de los capítulos.`, `${prin[0].name} appears in ${pct(prin[0].presence.chapters.length / Math.max(1, r.chapters.length))} of the chapters.`, l) : null],
    ['c.first', 'personajes', () => { const d = prin.slice().sort((a, b) => a.presence.first - b.presence.first)[0]; return d ? T(`El primer personaje en aparecer es ${d.name}, en la página ${d.presence.first}.`, `The first character to appear is ${d.name}, on page ${d.presence.first}.`, l) : null; }],
    ['c.last', 'personajes', () => { const d = prin.slice().sort((a, b) => b.presence.last - a.presence.last)[0]; return d ? T(`${d.name} es el último personaje principal que sale de escena, en la página ${d.presence.last}.`, `${d.name} is the last main character to leave the stage, on page ${d.presence.last}.`, l) : null; }],
    ['c.late', 'personajes', () => { const d = prin.slice().sort((a, b) => b.presence.first - a.presence.first)[0]; return d && d.presence.first > r.layers * 0.15 ? T(`${d.name} tarda en llegar: no aparece hasta la página ${d.presence.first}.`, `${d.name} takes a while: it does not appear until page ${d.presence.first}.`, l) : null; }],
    ['c.talk', 'personajes', () => { const d = prin.slice().sort((a, b) => b.voice.dialogue - a.voice.dialogue)[0]; return d && d.voice.dialogue > 0.05 ? T(`${d.name} es quien más habla: un ${pct(d.voice.dialogue)} de sus apariciones es diálogo.`, `${d.name} speaks the most: ${pct(d.voice.dialogue)} of its appearances are dialogue.`, l) : null; }],
    ['c.act', 'personajes', () => { const d = prin.slice().sort((a, b) => b.voice.action - a.voice.action)[0]; return d && d.voice.action > 0.05 ? T(`${d.name} es el personaje más de acción: se le asocian más verbos de acción que a ningún otro.`, `${d.name} is the most action-driven character: more action verbs are tied to it than to any other.`, l) : null; }],
    ['c.silent', 'personajes', () => { const d = prin.slice().sort((a, b) => a.voice.dialogue - b.voice.dialogue)[0]; return d && prin.length > 2 ? T(`${d.name} es el personaje principal que menos habla.`, `${d.name} is the main character who speaks least.`, l) : null; }],
    ['c.alias', 'personajes', () => { const d = r.dossiers.find(x => x.kind === 'character' && x.aliases.length > 1); return d ? T(`${d.name} aparece con varios nombres: ${list(d.aliases.slice(0, 3), l)}.`, `${d.name} appears under several names: ${list(d.aliases.slice(0, 3), l)}.`, l) : null; }],
    ['c.fusion', 'personajes', () => r.fusions?.length ? T(`El texto llama de varias formas a un mismo personaje: ${r.fusions[0]}.`, `The text calls the same character in several ways: ${r.fusions[0]}.`, l) : null],
    ['c.intro', 'personajes', () => prin[0]?.introduced.line ? T(`${prin[0].name} se presenta en el capítulo ${prin[0].introduced.chapter}.`, `${prin[0].name} is introduced in chapter ${prin[0].introduced.chapter}.`, l) : null],
    ['c.hier', 'personajes', () => { const h = r.morphisms?.hierarchy?.characters?.[0]; return h ? T(`En la jerarquía de la obra, ${h.node} ocupa el nivel más alto.`, `In the work's hierarchy, ${h.node} stands at the highest level.`, l) : null; }],
    ...prin.slice(0, 6).flatMap<Def>(d => [
      [`c.p.${d.name}.where`, 'personajes', () => d.home ? T(`${d.name} vive sobre todo en ${d.home}.`, `${d.name} lives mostly in ${d.home}.`, l) : null],
      [`c.p.${d.name}.rel`, 'personajes', () => d.relations[0] ? T(`El vínculo más fuerte de ${d.name} es con ${d.relations[0].with}.`, `${d.name}'s strongest bond is with ${d.relations[0].with}.`, l) : null],
      [`c.p.${d.name}.span`, 'personajes', () => T(`${d.name} está presente entre la página ${d.presence.first} y la ${d.presence.last}.`, `${d.name} is present from page ${d.presence.first} to page ${d.presence.last}.`, l)],
      [`c.p.${d.name}.arc`, 'personajes', () => d.arc ? T(`${d.name} ${d.arc.identity < 0.35 ? 'cambia mucho' : d.arc.identity > 0.7 ? 'cambia poco' : 'cambia de forma moderada'} entre el principio y el final.`, `${d.name} ${d.arc.identity < 0.35 ? 'changes a lot' : d.arc.identity > 0.7 ? 'changes little' : 'changes moderately'} between the beginning and the end.`, l) : null],
    ]),
    // ── relaciones ──
    ['r.tense', 'relaciones', () => pairs[0] ? T(`La relación más tensa es la de ${pairs[0].a} y ${pairs[0].b}.`, `The tensest relationship is the one between ${pairs[0].a} and ${pairs[0].b}.`, l) : null],
    ['r.warm', 'relaciones', () => { const w = cpairs.filter(p => p.bond === 'warm').sort((a, b) => b.sentences - a.sentences)[0]; return w ? T(`El vínculo más cálido es el de ${w.a} y ${w.b}.`, `The warmest bond is the one between ${w.a} and ${w.b}.`, l) : null; }],
    ['r.most', 'relaciones', () => { const w = cpairs.slice().sort((a, b) => b.sentences - a.sentences)[0]; return w ? T(`${w.a} y ${w.b} son quienes más comparten escena: ${w.sentences} frases juntos.`, `${w.a} and ${w.b} share the most scenes: ${w.sentences} sentences together.`, l) : null; }],
    ['r.esc', 'relaciones', () => { const w = cpairs.filter(p => p.trend === 'escalates').sort((a, b) => b.tension - a.tension)[0]; return w ? T(`La tensión entre ${w.a} y ${w.b} va en aumento a lo largo de la obra.`, `The tension between ${w.a} and ${w.b} keeps rising through the work.`, l) : null; }],
    ['r.ease', 'relaciones', () => { const w = cpairs.filter(p => p.trend === 'eases').sort((a, b) => b.sentences - a.sentences)[0]; return w ? T(`La relación entre ${w.a} y ${w.b} se va relajando con el tiempo.`, `The relationship between ${w.a} and ${w.b} eases over time.`, l) : null; }],
    ['r.hostile', 'relaciones', () => { const k = cpairs.filter(p => p.bond === 'hostile').length; return k ? k === 1 ? T('Hay un vínculo hostil entre los personajes.', 'There is one hostile bond between the characters.', l) : T(`Hay ${k} vínculos hostiles entre los personajes.`, `There are ${k} hostile bonds between the characters.`, l) : null; }],
    ['r.warmn', 'relaciones', () => { const k = cpairs.filter(p => p.bond === 'warm').length; return k ? k === 1 ? T('Hay un vínculo cálido entre los personajes.', 'There is one warm bond between the characters.', l) : T(`Hay ${k} vínculos cálidos entre los personajes.`, `There are ${k} warm bonds between the characters.`, l) : null; }],
    ['r.net', 'relaciones', () => T(`Entre los personajes se han medido ${cpairs.length} relaciones.`, `${cpairs.length} relationships between characters were measured.`, l)],
    ['r.spoken', 'relaciones', () => { const w = cpairs.slice().sort((a, b) => b.spoken - a.spoken)[0]; return w && w.spoken > 0.1 ? T(`${w.a} y ${w.b} se relacionan sobre todo hablando.`, `${w.a} and ${w.b} relate mostly by speaking.`, l) : null; }],
    // ── lugares ──
    ['p.main', 'lugares', () => places.length ? T(`La historia transcurre sobre todo en ${list(places.slice(0, 3).map(x => x.name), l)}.`, `The story takes place mostly in ${list(places.slice(0, 3).map(x => x.name), l)}.`, l) : r.places[0] ? T(`La historia transcurre sobre todo en ${list(r.places.slice(0, 3).map(x => x.name), l)}.`, `The story takes place mostly in ${list(r.places.slice(0, 3).map(x => x.name), l)}.`, l) : null],
    ['p.count', 'lugares', () => r.places.length ? T(`La obra recorre ${r.places.length} lugares con nombre.`, `The work moves through ${r.places.length} named places.`, l) : null],
    ['p.first', 'lugares', () => r.places[0] ? T(`El primer lugar importante es ${r.places[0].name}.`, `The first important place is ${r.places[0].name}.`, l) : null],
    ['p.inhab', 'lugares', () => r.places[0]?.inhabitants[0] ? T(`En ${r.places[0].name} quien más aparece es ${r.places[0].inhabitants[0].name}.`, `In ${r.places[0].name} the character who appears most is ${r.places[0].inhabitants[0].name}.`, l) : null],
    ['p.span', 'lugares', () => r.places[0] ? T(`${r.places[0].name} ocupa desde la página ${r.places[0].core[0]} hasta la ${r.places[0].core[1]}.`, `${r.places[0].name} covers page ${r.places[0].core[0]} to page ${r.places[0].core[1]}.`, l) : null],
    ['p.multi', 'lugares', () => { const m = r.placeCasts.filter(p => p.cast.length > 3)[0]; return m ? T(`${m.place} es un lugar de encuentro: reúne a ${m.cast.length} personajes.`, `${m.place} is a meeting place: it brings together ${m.cast.length} characters.`, l) : null; }],
    ['p.far', 'lugares', () => r.places.length > 1 ? T(`Los lugares principales son ${r.places.length > 4 ? 'muchos' : 'pocos'}: ${r.places.length > 4 ? 'la historia se mueve bastante' : 'la historia se concentra en pocos escenarios'}.`, `The main places are ${r.places.length > 4 ? 'many' : 'few'}: ${r.places.length > 4 ? 'the story moves around a lot' : 'the story is concentrated in a few settings'}.`, l) : null],
    ...places.slice(0, 5).map<Def>(d => [`p.l.${d.name}`, 'lugares', () => T(`${d.name} aparece en ${d.presence.chapters.length} capítulos.`, `${d.name} appears in ${d.presence.chapters.length} chapters.`, l)]),
    // ── tensión y ritmo ──
    ['t.peak', 'tensión', () => peakPage ? T(`La tensión de la obra alcanza su punto más alto en la página ${peakPage}${chOf(peakPage) ? `, dentro de «${chOf(peakPage)!.title}»` : ''}.`, `Tension peaks on page ${peakPage}${chOf(peakPage) ? `, inside “${chOf(peakPage)!.title}”` : ''}.`, l) : null],
    ['t.chap', 'tensión', () => byTension[0] && chs.length > 2 ? T(`El capítulo más tenso es «${byTension[0].title}».`, `The tensest chapter is “${byTension[0].title}”.`, l) : null],
    ['t.calm', 'tensión', () => byTension.length > 2 ? T(`El capítulo más tranquilo es «${byTension[byTension.length - 1].title}».`, `The calmest chapter is “${byTension[byTension.length - 1].title}”.`, l) : null],
    ['t.peaks', 'tensión', () => r.tension.peaks.length > 1 ? T(`La obra tiene ${r.tension.peaks.length} picos de tensión.`, `The work has ${r.tension.peaks.length} tension peaks.`, l) : null],
    ['t.where', 'tensión', () => { if (!peakPage) return null; const q = peakPage / r.layers; return T(`El pico de tensión llega al ${pct(q)} de la obra${q > 0.75 ? ', cerca del final, como en las historias bien construidas' : q < 0.3 ? ', muy pronto' : ''}.`, `The tension peak arrives ${pct(q)} into the work${q > 0.75 ? ', near the end, as in well built stories' : q < 0.3 ? ', very early' : ''}.`, l); }],
    ['t.open', 'tensión', () => { const c = r.tension.curve; if (c.length < 8) return null; const a = avg(c.slice(0, Math.ceil(c.length * 0.1)).map(x => x.tension)), z = avg(c.slice(-Math.ceil(c.length * 0.1)).map(x => x.tension)); return T(`La obra ${a > z ? 'empieza más tensa de lo que termina' : 'termina más tensa de lo que empieza'}.`, `The work ${a > z ? 'starts tenser than it ends' : 'ends tenser than it starts'}.`, l); }],
    ['t.flat', 'tensión', () => { const f = chs.filter(c => c.tension < 25).length; return chs.length > 3 && f ? T(`Hay ${f} capítulos de tensión baja, donde la historia respira.`, `There are ${f} low-tension chapters, where the story takes a breath.`, l) : null; }],
    ['t.high', 'tensión', () => { const f = chs.filter(c => c.tension > 75).length; return chs.length > 3 && f ? T(`Hay ${f} capítulos de tensión muy alta.`, `There are ${f} very high-tension chapters.`, l) : null; }],
    ['t.move', 'tensión', () => r.restructure?.proposals?.length ? T(`Se han encontrado ${r.restructure.proposals.length} bloques que funcionarían mejor en otro lugar.`, `${r.restructure.proposals.length} blocks were found that would work better somewhere else.`, l) : null],
    ['t.fit', 'tensión', () => r.restructure ? T(`La curva de tensión se separa ${r.restructure.before.fit} puntos de la de una historia que crece, respira y culmina.`, `The tension curve sits ${r.restructure.before.fit} points away from that of a story that rises, breathes and peaks.`, l) : null],
    // ── tono ──
    ['o.tone', 'tono', () => { const c = chs.reduce<Record<string, number>>((m, x) => (m[x.tone.label] = (m[x.tone.label] ?? 0) + 1, m), {}), k = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; return k && k[0] !== 'neutral' ? T(`El tono dominante de la obra es ${({ 'violent / dark': 'violento y oscuro', tense: 'tenso', 'tender / bright': 'tierno y luminoso', calm: 'tranquilo', turbulent: 'turbulento', neutral: 'neutro' } as Record<string, string>)[k[0]] ?? k[0]}.`, `The dominant tone of the work is ${k[0]}.`, l) : null; }],
    ['o.dark', 'tono', () => { const c = chs.slice().sort((a, b) => a.tone.valence - b.tone.valence)[0]; return c && chs.length > 2 ? T(`El capítulo más oscuro es «${c.title}».`, `The darkest chapter is “${c.title}”.`, l) : null; }],
    ['o.bright', 'tono', () => { const c = chs.slice().sort((a, b) => b.tone.valence - a.tone.valence)[0]; return c && chs.length > 2 ? T(`El capítulo más luminoso es «${c.title}».`, `The brightest chapter is “${c.title}”.`, l) : null; }],
    ['o.val', 'tono', () => { const v = avg(chs.map(c => c.tone.valence)); return T(`En conjunto, la obra es ${v < -10 ? 'más bien oscura' : v > 10 ? 'más bien luminosa' : 'equilibrada entre luz y sombra'}.`, `Overall, the work is ${v < -10 ? 'rather dark' : v > 10 ? 'rather bright' : 'balanced between light and shadow'}.`, l); }],
    ['o.node', 'tono', () => { const t = r.tension.nodes.filter(x => x.kind === 'character').sort((a, b) => b.tension - a.tension)[0]; return t ? T(`${t.node} es el personaje asociado a la carga más tensa.`, `${t.node} is the character tied to the tensest charge.`, l) : null; }],
    ['o.bright2', 'tono', () => { const t = r.tension.nodes.filter(x => x.kind === 'character').sort((a, b) => b.valence - a.valence)[0]; return t ? T(`${t.node} es el personaje con el entorno más luminoso.`, `${t.node} is the character with the brightest surroundings.`, l) : null; }],
    // ── temas y mundo ──
    ['m.theme', 'temas', () => r.themeForest?.[0] ? T(`Uno de los elementos que más se repite en la obra es «${r.themeForest[0].root}».`, `One of the most recurrent elements in the work is “${r.themeForest[0].root}”.`, l) : null],
    ['m.themes', 'temas', () => r.themeForest?.length > 3 ? T(`El texto gira en torno a ${list(r.themeForest.slice(0, 4).map(x => `«${x.root}»`), l)}.`, `The text revolves around ${list(r.themeForest.slice(0, 4).map(x => `“${x.root}”`), l)}.`, l) : null],
    ['m.field', 'temas', () => r.fields?.[0] ? T(`Uno de los campos de significado de la obra reúne palabras como ${list(r.fields[0].label.slice(0, 4), l)}.`, `One of the semantic fields of the work gathers words such as ${list(r.fields[0].label.slice(0, 4), l)}.`, l) : null],
    ['m.fields', 'temas', () => r.fields?.length ? T(`Se han encontrado ${r.fields.length} campos de significado en el vocabulario de la obra.`, `${r.fields.length} semantic fields were found in the vocabulary of the work.`, l) : null],
    ['m.return', 'temas', () => r.worldIdentity ? T(`El mundo de la obra ${r.completion?.returnsToStart ? 'termina donde empezó' : 'cambia entre el principio y el final'}.`, `The world of the work ${r.completion?.returnsToStart ? 'ends where it began' : 'changes between the beginning and the end'}.`, l) : null],
    ['m.sym', 'temas', () => { const s = chs.flatMap(c => c.symbols.slice(0, 1)).map(x => x.label.slice(0, 3).join(', ')).filter(Boolean)[0]; return s ? T(`Aparece un campo simbólico recurrente: ${s}.`, `A recurrent symbolic field appears: ${s}.`, l) : null; }],
    ['m.par', 'temas', () => r.morphisms?.parallels?.length ? T(`Hay ${r.morphisms.parallels.length} capítulos con el mismo esqueleto de relaciones, como si la historia se repitiera con otro reparto.`, `There are ${r.morphisms.parallels.length} chapters with the same skeleton of relations, as if the story repeated itself with another cast.`, l) : null],
    // ── lo pendiente (obra incompleta) ──
    ['x.stop', 'final', () => r.completion?.endsAt ? T(`La historia se detiene en la página ${r.completion.endsAt.page} de ${r.completion.endsAt.of}, en «${r.completion.endsAt.chapterTitle}».`, `The story stops on page ${r.completion.endsAt.page} of ${r.completion.endsAt.of}, in “${r.completion.endsAt.chapterTitle}”.`, l) : null],
    ['x.open', 'final', () => r.completion?.summary.open ? T(`Hay ${r.completion.summary.open} hilos abiertos que la historia empezó y no cerró.`, `There are ${r.completion.summary.open} open threads that the story started and did not close.`, l) : null],
    ['x.ends', 'final', () => r.completion ? T(`El texto ${r.completion.summary.ends === 'on a peak' ? 'termina en un punto de máxima tensión' : r.completion.summary.ends === 'resolving' ? 'termina en plena resolución' : 'termina en un tramo plano'}.`, `The text ${r.completion.summary.ends === 'on a peak' ? 'ends on a peak of tension' : r.completion.summary.ends === 'resolving' ? 'ends in resolution' : 'ends in a flat stretch'}.`, l) : null],
    ['x.alive', 'final', () => r.completion?.alive?.length ? T(`Al final de lo escrito siguen en escena ${list(r.completion.alive.slice(0, 3).map(x => x.name), l)}.`, `At the end of what is written, ${list(r.completion.alive.slice(0, 3).map(x => x.name), l)} are still on stage.`, l) : null],
    ['x.gone', 'final', () => { const g = r.completion?.openThreads.find(t => t.kind === 'vanished character'); return g ? T(`${g.subject} desaparece de la historia sin despedida.`, `${g.subject} vanishes from the story without a farewell.`, l) : null; }],
    ['x.urgent', 'final', () => { const t = r.completion?.openThreads.find(x => `${x.kind}: ${x.subject}` === r.completion.summary.mostUrgent) ?? r.completion?.openThreads[0]; return t ? T(`El hilo más urgente por cerrar: ${plainThread(t, 'es').replace(/\.$/, '').toLowerCase().replace(/^./, c => c.toUpperCase())}.`, `The most urgent thread to close: ${plainThread(t, 'en').replace(/\.$/, '')}.`, l) : null; }],
    ['x.closed', 'final', () => r.completion?.closedThreads?.length ? T(`Ya se han cerrado ${r.completion.closedThreads.length} hilos de la historia.`, `${r.completion.closedThreads.length} threads of the story are already closed.`, l) : null],
  ];
  return done(defs);
}

/** Sentences for a screenplay. */
export function screenplayFacts(s: ScreenplayReading, l: Lang = 'es'): Fact[] {
  const chars = s.characters.slice().sort((a, b) => b.words - a.words), sc = s.scenes, tense = sc.filter(x => x.tension != null).sort((a, b) => (b.tension ?? 0) - (a.tension ?? 0));
  const place = s.places.slice().sort((a, b) => b.scenes.length - a.scenes.length), night = s.timeOfDay.night ?? 0, day = s.timeOfDay.day ?? 0;
  const defs: Def[] = [
    ['g.size', 'guion', () => T(`El guion tiene ${s.stats.pages} páginas, unos ${s.stats.minutes} minutos de película.`, `The script has ${s.stats.pages} pages, about ${s.stats.minutes} minutes of film.`, l)],
    ['g.scenes', 'guion', () => s.stats.scenes === 1 ? T(`Tiene una sola escena, de ${Math.round(s.stats.avgSceneLines)} líneas.`, `It has a single scene, ${Math.round(s.stats.avgSceneLines)} lines long.`, l) : T(`Tiene ${s.stats.scenes} escenas, de ${Math.round(s.stats.avgSceneLines)} líneas de media.`, `It has ${s.stats.scenes} scenes, averaging ${Math.round(s.stats.avgSceneLines)} lines.`, l)],
    ['g.dlg', 'guion', () => T(`El ${pct(s.stats.dialogueShare)} del guion es diálogo.`, `${pct(s.stats.dialogueShare)} of the script is dialogue.`, l)],
    ['g.speak', 'guion', () => T(`Hablan ${s.stats.speakers} personajes.`, `${s.stats.speakers} characters speak.`, l)],
    ['g.lead', 'guion', () => chars[0] ? T(`El personaje con más texto es ${chars[0].name}, con el ${pct(chars[0].share)} de los diálogos.`, `The character with the most lines is ${chars[0].name}, with ${pct(chars[0].share)} of the dialogue.`, l) : null],
    ['g.main', 'guion', () => chars.length > 2 ? T(`Los personajes principales son ${list(chars.slice(0, 3).map(x => x.name), l)}.`, `The main characters are ${list(chars.slice(0, 3).map(x => x.name), l)}.`, l) : null],
    ['g.first', 'guion', () => chars.length ? T(`${chars.slice().sort((a, b) => a.firstScene - b.firstScene)[0].name} es el primero en hablar.`, `${chars.slice().sort((a, b) => a.firstScene - b.firstScene)[0].name} is the first to speak.`, l) : null],
    ['g.scn', 'guion', () => chars[0] && sc.length > 1 ? T(`${chars[0].name} aparece en ${chars[0].scenes} de las ${sc.length} escenas.`, `${chars[0].name} appears in ${chars[0].scenes} of the ${sc.length} scenes.`, l) : null],
    ['g.place', 'guion', () => place[0] && place[0].scenes.length > 1 ? T(`El decorado más usado es ${place[0].place}, con ${place[0].scenes.length} escenas.`, `The most used set is ${place[0].place}, with ${place[0].scenes.length} scenes.`, l) : null],
    ['g.places', 'guion', () => s.places.length > 1 ? T(`El guion usa ${s.places.length} localizaciones distintas.`, `The script uses ${s.places.length} different locations.`, l) : null],
    ['g.night', 'guion', () => night + day > 0 ? T(`${night > day ? 'Predominan las escenas de noche' : 'Predominan las escenas de día'}: ${night} de noche y ${day} de día.`, `${night > day ? 'Night scenes dominate' : 'Day scenes dominate'}: ${night} at night and ${day} by day.`, l) : null],
    ['g.tense', 'guion', () => tense[0] ? T(`La escena más tensa es la ${tense[0].index}, en ${tense[0].heading.place || 'el decorado'}.`, `The tensest scene is scene ${tense[0].index}, at ${tense[0].heading.place || 'the set'}.`, l) : null],
    ['g.acts', 'guion', () => s.acts[0] && sc.length > 3 ? T(`El guion se reparte en cuatro partes de ${Math.round(s.stats.pages / 4)} páginas, cada una con su escena culminante.`, `The script splits into four parts of ${Math.round(s.stats.pages / 4)} pages, each with its peak scene.`, l) : null],
    ['g.mid', 'guion', () => s.acts[1]?.peakScene ? T(`El punto medio del guion cae en la escena ${s.acts[1].peakScene}.`, `The midpoint falls on scene ${s.acts[1].peakScene}.`, l) : null],
    ['g.cam', 'guion', () => s.camera[0] ? T(`El término técnico más repetido es «${s.camera[0].term}», ${s.camera[0].count} veces.`, `The most repeated technical term is “${s.camera[0].term}”, ${s.camera[0].count} times.`, l) : null],
    ['g.trans', 'guion', () => s.transitions[0] ? T(`La transición más usada es «${s.transitions[0].text}».`, `The most used transition is “${s.transitions[0].text}”.`, l) : null],
    ['g.vo', 'guion', () => { const v = chars.find(c => Object.keys(c.extensions).some(k => /V\.?O/i.test(k))); return v ? T(`${v.name} tiene voz en off.`, `${v.name} has voice-over.`, l) : null; }],
    ['g.long', 'guion', () => { const c = sc.slice().sort((a, b) => (b.lines[1] - b.lines[0]) - (a.lines[1] - a.lines[0]))[0]; return c ? T(`La escena más larga es la ${c.index}, de ${c.lines[1] - c.lines[0] + 1} líneas.`, `The longest scene is scene ${c.index}, ${c.lines[1] - c.lines[0] + 1} lines long.`, l) : null; }],
    ['g.mute', 'guion', () => { const m = sc.filter(x => x.dialogueLines === 0).length; return m ? T(`${m} escenas no tienen ni una línea de diálogo.`, `${m} scenes have not a single line of dialogue.`, l) : null; }],
    ['g.fast', 'guion', () => T('Todo esto se ha leído sin inteligencia artificial, en una fracción de segundo.', 'All of this was read with no artificial intelligence, in a fraction of a second.', l)],
    ...chars.slice(0, 4).map<Def>(c => [`g.c.${c.name}`, 'guion', () => T(`${c.name} tiene ${c.cues} intervenciones y ${n(c.words, l)} palabras de diálogo.`, `${c.name} has ${c.cues} speeches and ${n(c.words, l)} words of dialogue.`, l)]),
  ];
  return done(defs);
}

/** Sentences for a collection of poems. */
export function poetryFacts(c: PoemCollection, l: Lang = 'es'): Fact[] {
  const P = c.poems, longest = P.slice().sort((a, b) => b.lines.length - a.lines.length)[0], forms = Object.entries(c.forms).sort((a, b) => b[1] - a[1]);
  const regular = P.slice().sort((a, b) => b.meter.regularity - a.meter.regularity)[0], dark = P.slice().sort((a, b) => a.tone.valence - b.tone.valence)[0], bright = P.slice().sort((a, b) => b.tone.valence - a.tone.valence)[0], rhymed = P.slice().sort((a, b) => b.rhymeDensity - a.rhymeDensity)[0];
  const defs: Def[] = [
    ['q.n', 'poemas', () => T(`La colección tiene ${c.stats.poems} poemas y ${c.stats.lines} versos.`, `The collection has ${c.stats.poems} poems and ${c.stats.lines} lines.`, l)],
    ['q.avg', 'poemas', () => T(`Cada poema tiene de media ${Math.round(c.stats.avgLines)} versos.`, `Each poem averages ${Math.round(c.stats.avgLines)} lines.`, l)],
    ['q.rhyme', 'poemas', () => c.stats.rhymed > 0 ? T(`${c.stats.rhymed} de los ${c.stats.poems} poemas riman.`, `${c.stats.rhymed} of the ${c.stats.poems} poems rhyme.`, l) : null],
    ['q.form', 'poemas', () => forms[0] ? T(`La forma más habitual es «${forms[0][0]}», en ${forms[0][1]} poemas.`, `The most common form is “${forms[0][0]}”, in ${forms[0][1]} poems.`, l) : null],
    ['q.forms', 'poemas', () => forms.length > 1 ? T(`Hay ${forms.length} formas distintas en la colección.`, `There are ${forms.length} different forms in the collection.`, l) : null],
    ['q.long', 'poemas', () => longest ? T(`El poema más largo es «${longest.title}», con ${longest.lines.length} versos.`, `The longest poem is “${longest.title}”, with ${longest.lines.length} lines.`, l) : null],
    ['q.reg', 'poemas', () => regular && regular.meter.regularity > 0.6 ? T(`«${regular.title}» es el poema de métrica más regular.`, `“${regular.title}” is the poem with the most regular meter.`, l) : null],
    ['q.dark', 'poemas', () => dark && P.length > 2 ? T(`«${dark.title}» es el poema más oscuro de la colección.`, `“${dark.title}” is the darkest poem of the collection.`, l) : null],
    ['q.bright', 'poemas', () => bright && P.length > 2 ? T(`«${bright.title}» es el poema más luminoso.`, `“${bright.title}” is the brightest poem.`, l) : null],
    ['q.rd', 'poemas', () => rhymed && rhymed.rhymeDensity > 0.2 ? T(`«${rhymed.title}» es el poema con más rima.`, `“${rhymed.title}” is the poem with the most rhyme.`, l) : null],
    ['q.motif', 'poemas', () => c.motifs[0] ? T(`La palabra que más vuelve entre poemas es «${c.motifs[0].word}», en ${c.motifs[0].poems.length} de ellos.`, `The word that comes back most across poems is “${c.motifs[0].word}”, in ${c.motifs[0].poems.length} of them.`, l) : null],
    ['q.motifs', 'poemas', () => c.motifs.length > 2 ? T(`Los motivos de la colección son ${list(c.motifs.slice(0, 4).map(x => `«${x.word}»`), l)}.`, `The motifs of the collection are ${list(c.motifs.slice(0, 4).map(x => `“${x.word}”`), l)}.`, l) : null],
    ['q.kin', 'poemas', () => c.kin[0] ? T(`Los poemas ${c.kin[0].a} y ${c.kin[0].b} son los más parecidos: comparten ${list(c.kin[0].shared.slice(0, 3), l)}.`, `Poems ${c.kin[0].a} and ${c.kin[0].b} are the most alike: they share ${list(c.kin[0].shared.slice(0, 3), l)}.`, l) : null],
    ['q.ana', 'poemas', () => { const a = P.filter(p => p.anaphora.length).length; return a ? T(`${a} poemas usan la anáfora, repitiendo el comienzo de varios versos.`, `${a} poems use anaphora, repeating the opening of several lines.`, l) : null; }],
    ['q.enj', 'poemas', () => { const e = P.slice().sort((a, b) => b.enjambment - a.enjambment)[0]; return e && e.enjambment > 0.2 ? T(`«${e.title}» es el poema con más encabalgamientos.`, `“${e.title}” is the poem with the most enjambment.`, l) : null; }],
    ['q.turn', 'poemas', () => { const t = P.filter(p => p.tone.turn != null).length; return t ? T(`En ${t} poemas el tono da un giro a mitad del poema.`, `In ${t} poems the tone turns halfway through.`, l) : null; }],
    ['q.dk', 'poemas', () => { const d = P.filter(p => p.tone.direction === 'darkens').length; return d ? T(`En ${d} poemas el tono se oscurece según avanzan los versos.`, `In ${d} poems the tone darkens as the lines go on.`, l) : null; }],
    ['q.fast', 'poemas', () => T('Toda esta lectura se ha hecho sin inteligencia artificial, verso a verso.', 'All this reading was done with no artificial intelligence, line by line.', l)],
  ];
  return done(defs);
}

/** Which groups of sentences fit each tool (a tool not listed shows all of them). */
export const TOOL_FACT_GROUPS: Record<string, string[]> = {
  '/create/analyze': ['obra', 'estructura', 'personajes', 'relaciones', 'lugares', 'tensión', 'tono', 'temas', 'final'],
  '/create/complete': ['final', 'tensión', 'personajes', 'estructura', 'obra', 'lugares'],
  '/create/sequel': ['final', 'personajes', 'relaciones', 'temas', 'lugares', 'obra'],
  '/create/worldbuilding': ['lugares', 'temas', 'obra', 'personajes', 'estructura'],
  '/create/documentary': ['personajes', 'lugares', 'tensión', 'temas', 'estructura', 'obra'],
  '/create/film-dossier': ['personajes', 'relaciones', 'lugares', 'tensión', 'tono', 'estructura', 'obra'],
  '/create/film-dossier-pro': ['personajes', 'relaciones', 'lugares', 'tensión', 'tono', 'estructura', 'obra'],
  '/create/book-launch': ['obra', 'temas', 'personajes', 'tono', 'tensión'],
  '/create/proofread': ['obra', 'estructura'],
  '/create/analyze-screenplay': ['guion'], '/create/complete-screenplay': ['guion'], '/create/storyboard': ['guion'], '/create/shortfilm': ['guion'],
  '/create/analyze-poems': ['poemas'], '/create/illustrate-poems': ['poemas'],
};

const rng = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
/**
 * The sentences to show, in order: the groups of the tool taken in turns (never the same topic twice in a row), each group shuffled with the seed.
 * `max` caps the list; a long wait simply asks for more.
 */
export function progressFeed(facts: Fact[], opts: { route?: string; seed?: number; max?: number } = {}): string[] {
  const allow = opts.route ? TOOL_FACT_GROUPS[opts.route] : undefined, rnd = rng(opts.seed ?? Date.now() % 100000), by = new Map<string, Fact[]>();
  for (const f of facts) if (!allow || allow.includes(f.group)) (by.get(f.group) ?? by.set(f.group, []).get(f.group)!).push(f);
  const groups = (allow ?? [...by.keys()]).filter(g => by.has(g)).map(g => { const a = by.get(g)!.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; });
  const out: string[] = []; for (let k = 0; out.length < (opts.max ?? 1e9) && groups.some(g => g.length > k); k++) for (const g of groups) if (g[k] && out.length < (opts.max ?? 1e9)) out.push(g[k].text);
  return out;
}
