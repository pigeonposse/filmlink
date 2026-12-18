/**
 * stat-facts.ts — what the engine MEASURED in the work, as percentages, to show while a report is being made.
 *
 * Zero compute beyond the reading the engine already did: every line is one measured share of the work (the part of the text that is dialogue, the part of the
 * words held by the longest chapter, the part of the chapters where the main character stands…). Nothing is quoted from the work — no title, no name, no sentence of the
 * author — only figures, so a line can be shown to anyone and still says something true. Every line starts with its figure ("23% of the text is dialogue"), in the
 * language of the site, and is dropped when the data is not there.
 *
 * facts.ts keeps the sentences the model reads; this file is what the author sees.
 */
import type { NodesResult } from './engine';
import type { ScreenplayReading } from './screenplay';
import type { PoemCollection } from './poetry';
import type { Fact, Lang } from './facts';

type Def = [id: string, group: string, make: () => string | null];

const avg = (a: number[]) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** "23% …" — a share (0–1) and what it is a share of, in both languages; nothing under 1% and nothing that is not a number */
const line = (share: number, es: string, en: string, l: Lang): string | null => {
  if (!Number.isFinite(share)) return null;
  const p = Math.round(clamp01(share) * 100);
  return p < 1 ? null : `${p}% ${l === 'en' ? en : es}`;
};
const done = (defs: Def[]): Fact[] => defs.flatMap(([id, group, make]) => { try { const text = make(); return text ? [{ id, group, text }] : []; } catch { return []; } });
/** the curve of a work read against its own range, so "high" and "low" mean high and low for THIS work */
const normalised = (c: { tension: number }[]) => { const v = c.map(x => x.tension), lo = Math.min(...v), hi = Math.max(...v); return v.map(x => hi > lo ? (x - lo) / (hi - lo) : 0); };

/** Percentages for a novel, a story, an essay: anything the node engine reads as running text. */
export function novelStats(r: NodesResult, l: Lang = 'es'): Fact[] {
  const body = r.chapters.filter(c => c.kind === 'chapter'), chs = body.length ? body : r.chapters, W = Math.max(1, sum(chs.map(c => c.words)));
  const weighted = (pick: (c: (typeof chs)[number]) => number) => sum(chs.map(c => pick(c) * c.words)) / W;
  const chars = r.nodes.filter(n => n.kind === 'character'), places = r.nodes.filter(n => n.kind === 'place');
  const prin = r.dossiers.filter(d => d.kind === 'character' && d.rank === 'primary'), placeDossiers = r.dossiers.filter(d => d.kind === 'place');
  const charMentions = Math.max(1, sum(chars.map(n => n.mentions))), placeMentions = Math.max(1, sum(places.map(n => n.mentions)));
  const words = Object.values(r.wordIndex), totalWords = Math.max(1, sum(words.map(w => w.n)));
  const pairs = r.tension.pairs.filter(p => chars.some(c => c.name === p.a) && chars.some(c => c.name === p.b));
  const norm = normalised(r.tension.curve), tenth = Math.max(1, Math.ceil(norm.length * 0.1)), peakPage = r.tension.peaks[0];
  const sorted = chs.map(c => c.words).sort((a, b) => b - a), mean = avg(chs.map(c => c.words));
  const sentences = r.sentences, fields = r.fields ?? [], fieldTotal = Math.max(1, sum(fields.map(f => f.size)));
  const defs: Def[] = [
    // ── the work ──
    ['o.dlg', 'obra', () => line(weighted(c => c.mix.dialogue), 'del texto es diálogo.', 'of the text is dialogue.', l)],
    ['o.act', 'obra', () => line(weighted(c => c.mix.action), 'del vocabulario con peso narrativo son palabras de acción.', 'of the narrative vocabulary is action words.', l)],
    ['o.place', 'obra', () => line(weighted(c => c.mix.place), 'del vocabulario con peso narrativo describe lugares.', 'of the narrative vocabulary describes places.', l)],
    ['o.obj', 'obra', () => line(weighted(c => c.mix.object), 'del vocabulario con peso narrativo nombra objetos.', 'of the narrative vocabulary names objects.', l)],
    ['o.fn', 'obra', () => line(sum(words.filter(w => w.function).map(w => w.n)) / totalWords, 'de las palabras son palabras de enlace (artículos, preposiciones, conjunciones).', 'of the words are connecting words (articles, prepositions, conjunctions).', l)],
    ['o.hapax', 'obra', () => line(words.filter(w => w.n === 1).length / Math.max(1, words.length), 'de las palabras distintas aparecen una sola vez en toda la obra.', 'of the distinct words appear only once in the whole work.', l)],
    ['o.top', 'obra', () => line(sum(words.filter(w => !w.function).sort((a, b) => b.n - a.n).slice(0, 10).map(w => w.n)) / totalWords, 'del texto lo forman solo sus 10 palabras con contenido más repetidas.', 'of the text is made of just its 10 most repeated content words.', l)],
    ['o.rare', 'obra', () => sentences?.total ? line(sum(sentences.classes.slice(3)) / sentences.total, 'de las frases usan vocabulario poco común.', 'of the sentences use uncommon vocabulary.', l) : null],
    ['o.common', 'obra', () => sentences?.total ? line((sentences.classes[0] ?? 0) / sentences.total, 'de las frases están hechas de vocabulario muy corriente.', 'of the sentences are built from very common vocabulary.', l) : null],
    ['o.front', 'obra', () => r.layers ? line(r.structure.frontMatter.length / r.layers, 'del documento es material previo a la historia.', 'of the document is material before the story.', l) : null],
    ['o.back', 'obra', () => r.layers ? line(r.structure.backMatter.length / r.layers, 'del documento es material posterior a la historia.', 'of the document is material after the story.', l) : null],
    ['o.chars', 'obra', () => line(chars.length / Math.max(1, chars.length + places.length), 'de los nombres propios recurrentes son personajes; el resto son lugares.', 'of the recurring proper names are characters; the rest are places.', l)],
    // ── structure ──
    ['s.long', 'estructura', () => chs.length > 2 ? line(sorted[0] / W, 'de la obra está en su capítulo más largo.', 'of the work sits in its longest chapter.', l) : null],
    ['s.top3', 'estructura', () => chs.length > 5 ? line(sum(sorted.slice(0, 3)) / W, 'de la obra está en solo sus 3 capítulos más largos.', 'of the work sits in just its 3 longest chapters.', l) : null],
    ['s.above', 'estructura', () => chs.length > 3 ? line(chs.filter(c => c.words > mean).length / chs.length, 'de los capítulos superan la longitud media.', 'of the chapters are longer than the average.', l) : null],
    ['s.var', 'estructura', () => chs.length > 3 && mean ? line(Math.sqrt(avg(chs.map(c => (c.words - mean) ** 2))) / mean, 'es lo que varía la longitud de los capítulos respecto a la media.', 'is how much the chapter lengths vary around the average.', l) : null],
    ['s.dlg', 'estructura', () => chs.length > 2 ? line(chs.filter(c => c.mix.dialogue > 0.05).length / chs.length, 'de los capítulos tienen diálogo de forma apreciable.', 'of the chapters have a noticeable amount of dialogue.', l) : null],
    ['s.inf', 'estructura', () => r.chapters.length > 3 ? line(r.chapters.filter(c => c.inferred).length / r.chapters.length, 'de los límites entre capítulos se han deducido por el ritmo del texto, no por un título.', 'of the chapter limits were deduced from the rhythm of the text, not from a heading.', l) : null],
    ['s.part', 'estructura', () => r.chapters.length > 3 ? line(r.chapters.filter(c => c.kind === 'untitled').length / r.chapters.length, 'de los tramos no llevan título propio.', 'of the stretches carry no title of their own.', l) : null],
    // ── characters (figures only: no names) ──
    ['c.top', 'personajes', () => chars.length > 1 ? line(chars[0].mentions / charMentions, 'de las menciones de personajes pertenecen al más presente.', 'of all character mentions belong to the most present one.', l) : null],
    ['c.top3', 'personajes', () => chars.length > 4 ? line(sum(chars.slice(0, 3).map(n => n.mentions)) / charMentions, 'de las menciones de personajes las reúnen solo 3 personajes.', 'of all character mentions are held by just 3 characters.', l) : null],
    ['c.pres', 'personajes', () => prin[0] ? line(prin[0].presence.chapters.length / Math.max(1, r.chapters.length), 'de los capítulos incluyen al personaje más presente.', 'of the chapters include the most present character.', l) : null],
    ['c.multi', 'personajes', () => prin.length > 1 ? line(prin.filter(d => d.presence.chapters.length > r.chapters.length / 2).length / prin.length, 'de los personajes principales están en más de la mitad de los capítulos.', 'of the main characters stand in more than half of the chapters.', l) : null],
    ['c.dlg', 'personajes', () => chars.length > 1 ? line(sum(chars.map(n => n.voice.dialogue * n.mentions)) / charMentions, 'de las apariciones de personajes ocurren dentro de un diálogo.', 'of the character appearances happen inside a dialogue.', l) : null],
    ['c.act', 'personajes', () => chars.length > 1 ? line(sum(chars.map(n => n.voice.action * n.mentions)) / charMentions, 'de las apariciones de personajes van unidas a una acción.', 'of the character appearances are tied to an action.', l) : null],
    ['c.nar', 'personajes', () => chars.length > 1 ? line(sum(chars.map(n => n.voice.narration * n.mentions)) / charMentions, 'de las apariciones de personajes ocurren en narración pura.', 'of the character appearances happen in plain narration.', l) : null],
    ['c.early', 'personajes', () => prin.length > 2 ? line(prin.filter(d => d.presence.first <= r.layers * 0.25).length / prin.length, 'de los personajes principales aparecen en el primer cuarto de la obra.', 'of the main characters appear in the first quarter of the work.', l) : null],
    ['c.end', 'personajes', () => prin.length > 2 ? line(prin.filter(d => d.presence.last >= r.layers * 0.9).length / prin.length, 'de los personajes principales siguen presentes en el último décimo de la obra.', 'of the main characters are still present in the last tenth of the work.', l) : null],
    ['c.alias', 'personajes', () => prin.length > 2 ? line(prin.filter(d => d.aliases.length > 1).length / prin.length, 'de los personajes principales reciben más de un nombre en el texto.', 'of the main characters go by more than one name in the text.', l) : null],
    // ── relations ──
    ['r.host', 'relaciones', () => pairs.length > 2 ? line(pairs.filter(p => p.bond === 'hostile').length / pairs.length, 'de las relaciones entre personajes son hostiles.', 'of the relationships between characters are hostile.', l) : null],
    ['r.warm', 'relaciones', () => pairs.length > 2 ? line(pairs.filter(p => p.bond === 'warm').length / pairs.length, 'de las relaciones entre personajes son cálidas.', 'of the relationships between characters are warm.', l) : null],
    ['r.esc', 'relaciones', () => pairs.length > 2 ? line(pairs.filter(p => p.trend === 'escalates').length / pairs.length, 'de las relaciones van ganando tensión a lo largo de la obra.', 'of the relationships gain tension as the work goes on.', l) : null],
    ['r.spoken', 'relaciones', () => pairs.length > 2 ? line(avg(pairs.map(p => p.spoken)), 'de lo que comparten los personajes en pareja sucede hablando.', 'of what paired characters share happens through speech.', l) : null],
    // ── places ──
    ['p.top', 'lugares', () => places.length > 1 ? line(places[0].mentions / placeMentions, 'de las menciones de lugares corresponden al más citado.', 'of all place mentions belong to the most cited one.', l) : null],
    ['p.chap', 'lugares', () => placeDossiers[0] ? line(placeDossiers[0].presence.chapters.length / Math.max(1, r.chapters.length), 'de los capítulos transcurren en el lugar más usado.', 'of the chapters take place in the most used place.', l) : null],
    ['p.meet', 'lugares', () => r.placeCasts.length > 1 ? line(r.placeCasts.filter(p => p.cast.length > 3).length / r.placeCasts.length, 'de los lugares reúnen a más de tres personajes.', 'of the places bring together more than three characters.', l) : null],
    // ── tension ──
    ['t.peak', 'tensión', () => peakPage && r.layers ? line(peakPage / r.layers, 'de la obra ha transcurrido cuando la tensión llega a su punto más alto.', 'of the work has gone by when the tension reaches its highest point.', l) : null],
    ['t.high', 'tensión', () => chs.length > 3 ? line(chs.filter(c => c.tension > 75).length / chs.length, 'de los capítulos tienen una tensión muy alta.', 'of the chapters carry very high tension.', l) : null],
    ['t.low', 'tensión', () => chs.length > 3 ? line(chs.filter(c => c.tension < 25).length / chs.length, 'de los capítulos tienen una tensión baja, donde la historia respira.', 'of the chapters carry low tension, where the story breathes.', l) : null],
    ['t.above', 'tensión', () => norm.length > 7 ? line(norm.filter(x => x > 0.5).length / norm.length, 'de las páginas superan la mitad de la tensión máxima de la obra.', 'of the pages sit above half of the work’s peak tension.', l) : null],
    ['t.open', 'tensión', () => norm.length > 9 ? line(avg(norm.slice(0, tenth)), 'de la tensión máxima es lo que alcanza el primer décimo de la obra.', 'of the peak tension is what the first tenth of the work reaches.', l) : null],
    ['t.close', 'tensión', () => norm.length > 9 ? line(avg(norm.slice(-tenth)), 'de la tensión máxima es lo que alcanza el último décimo de la obra.', 'of the peak tension is what the last tenth of the work reaches.', l) : null],
    // ── tone ──
    ['o.dark', 'tono', () => chs.length > 3 ? line(chs.filter(c => c.tone.valence < -10).length / chs.length, 'de los capítulos tienen un tono oscuro.', 'of the chapters have a dark tone.', l) : null],
    ['o.bright', 'tono', () => chs.length > 3 ? line(chs.filter(c => c.tone.valence > 10).length / chs.length, 'de los capítulos tienen un tono luminoso.', 'of the chapters have a bright tone.', l) : null],
    ['o.arousal', 'tono', () => chs.length > 3 ? line(avg(chs.map(c => c.tone.arousal)) / 100, 'es la intensidad emocional media de los capítulos, sobre el máximo posible.', 'is the average emotional intensity of the chapters, out of the maximum possible.', l) : null],
    // ── themes and world ──
    ['m.field', 'temas', () => fields.length > 1 ? line(Math.max(...fields.map(f => f.size)) / fieldTotal, 'del vocabulario temático pertenece a su campo de significado más grande.', 'of the thematic vocabulary belongs to its largest semantic field.', l) : null],
    ['m.theme', 'temas', () => r.themeForest?.[0] ? line(r.themeForest[0].share, 'de los capítulos llevan el elemento más recurrente de la obra.', 'of the chapters carry the most recurrent element of the work.', l) : null],
    ['m.motif', 'temas', () => r.themeForest?.length > 2 ? line(r.themeForest.filter(t => t.flow === 'constant motif').length / r.themeForest.length, 'de los elementos recurrentes son un motivo constante de principio a fin.', 'of the recurring elements are a constant motif from start to end.', l) : null],
    // ── what is left open ──
    ['x.closed', 'final', () => { const c = r.completion; if (!c) return null; const open = c.summary.open, closed = c.closedThreads?.length ?? 0; return open + closed > 2 ? line(closed / (open + closed), 'de los hilos que la historia abre ya están cerrados.', 'of the threads the story opens are already closed.', l) : null; }],
    ['x.alive', 'final', () => { const c = r.completion; return c?.alive?.length && prin.length > 2 ? line(c.alive.filter(a => a.kind === 'character').length / prin.length, 'de los personajes principales siguen en escena en el punto donde se detiene lo escrito.', 'of the main characters are still on stage where the writing stops.', l) : null; }],
  ];
  return done(defs);
}

/** Percentages for a screenplay. */
export function screenplayStats(s: ScreenplayReading, l: Lang = 'es'): Fact[] {
  const chars = s.characters.slice().sort((a, b) => b.words - a.words), sc = s.scenes, totalWords = Math.max(1, sum(chars.map(c => c.words)));
  const tv = sc.map(x => x.tension).filter((x): x is number => x != null), lo = Math.min(...tv), hi = Math.max(...tv), lens = sc.map(x => x.lines[1] - x.lines[0] + 1), mean = avg(lens);
  const night = s.timeOfDay.night ?? 0, day = s.timeOfDay.day ?? 0, timed = night + day, places = s.places.slice().sort((a, b) => b.scenes.length - a.scenes.length);
  const defs: Def[] = [
    ['g.dlg', 'guion', () => line(s.stats.dialogueShare, 'del guion es diálogo.', 'of the script is dialogue.', l)],
    ['g.lead', 'guion', () => chars[0] ? line(chars[0].share, 'de los diálogos los dice el personaje con más texto.', 'of the dialogue is spoken by the character with the most lines.', l) : null],
    ['g.top3', 'guion', () => chars.length > 4 ? line(sum(chars.slice(0, 3).map(c => c.words)) / totalWords, 'de los diálogos los dicen solo 3 personajes.', 'of the dialogue is spoken by just 3 characters.', l) : null],
    ['g.scn', 'guion', () => chars[0] && sc.length > 2 ? line(chars[0].scenes / sc.length, 'de las escenas incluyen al personaje con más texto.', 'of the scenes include the character with the most lines.', l) : null],
    ['g.half', 'guion', () => chars.length > 2 && sc.length > 2 ? line(chars.filter(c => c.scenes > sc.length / 2).length / chars.length, 'de los personajes con texto salen en más de la mitad de las escenas.', 'of the speaking characters appear in more than half of the scenes.', l) : null],
    ['g.mute', 'guion', () => sc.length > 2 ? line(sc.filter(x => x.dialogueLines === 0).length / sc.length, 'de las escenas no tienen ni una línea de diálogo.', 'of the scenes have not a single line of dialogue.', l) : null],
    ['g.night', 'guion', () => timed > 1 ? line(night / timed, 'de las escenas con hora indicada transcurren de noche.', 'of the scenes with a stated time take place at night.', l) : null],
    ['g.day', 'guion', () => timed > 1 ? line(day / timed, 'de las escenas con hora indicada transcurren de día.', 'of the scenes with a stated time take place by day.', l) : null],
    ['g.set', 'guion', () => places[0] && sc.length > 2 ? line(places[0].scenes.length / sc.length, 'de las escenas se ruedan en el decorado más usado.', 'of the scenes are shot on the most used set.', l) : null],
    ['g.longer', 'guion', () => sc.length > 3 ? line(lens.filter(x => x > mean).length / sc.length, 'de las escenas son más largas que la escena media.', 'of the scenes are longer than the average scene.', l) : null],
    ['g.tense', 'guion', () => tv.length > 3 && hi > lo ? line(tv.filter(x => (x - lo) / (hi - lo) > 0.66).length / tv.length, 'de las escenas están en el tercio más tenso del guion.', 'of the scenes sit in the tensest third of the script.', l) : null],
    ['g.vo', 'guion', () => chars.length > 2 ? line(chars.filter(c => Object.keys(c.extensions).some(k => /V\.?O/i.test(k))).length / chars.length, 'de los personajes con texto tienen voz en off.', 'of the speaking characters have voice-over.', l) : null],
    ['g.cues', 'guion', () => chars.length > 2 ? line(chars.filter(c => c.cues <= 2).length / chars.length, 'de los personajes con texto intervienen una o dos veces.', 'of the speaking characters speak only once or twice.', l) : null],
  ];
  return done(defs);
}

/** Percentages for a collection of poems. */
export function poetryStats(c: PoemCollection, l: Lang = 'es'): Fact[] {
  const P = c.poems, n = Math.max(1, P.length), forms = Object.entries(c.forms).sort((a, b) => b[1] - a[1]), mean = avg(P.map(p => p.lines.length));
  const defs: Def[] = [
    ['q.rhyme', 'poemas', () => line(c.stats.rhymed / n, 'de los poemas riman.', 'of the poems rhyme.', l)],
    ['q.rd', 'poemas', () => line(avg(P.map(p => p.rhymeDensity)), 'de los versos de la colección cierran con rima.', 'of the lines in the collection end in rhyme.', l)],
    ['q.reg', 'poemas', () => line(avg(P.map(p => p.meter.regularity)), 'es la regularidad métrica media de los poemas.', 'is the average metrical regularity of the poems.', l)],
    ['q.enj', 'poemas', () => line(avg(P.map(p => p.enjambment)), 'de los versos se encabalgan con el siguiente.', 'of the lines run on into the next.', l)],
    ['q.ana', 'poemas', () => line(P.filter(p => p.anaphora.length).length / n, 'de los poemas usan la anáfora, repitiendo el comienzo de varios versos.', 'of the poems use anaphora, repeating the opening of several lines.', l)],
    ['q.turn', 'poemas', () => line(P.filter(p => p.tone.turn != null).length / n, 'de los poemas dan un giro de tono a mitad de camino.', 'of the poems turn in tone halfway through.', l)],
    ['q.dk', 'poemas', () => line(P.filter(p => p.tone.direction === 'darkens').length / n, 'de los poemas se oscurecen según avanzan los versos.', 'of the poems darken as the lines go on.', l)],
    ['q.br', 'poemas', () => line(P.filter(p => p.tone.direction === 'brightens').length / n, 'de los poemas se aclaran según avanzan los versos.', 'of the poems brighten as the lines go on.', l)],
    ['q.dark', 'poemas', () => P.length > 2 ? line(P.filter(p => p.tone.valence < 0).length / n, 'de los poemas tienen un tono oscuro.', 'of the poems have a dark tone.', l) : null],
    ['q.form', 'poemas', () => forms[0] && P.length > 2 ? line(forms[0][1] / n, 'de los poemas comparten la forma más habitual de la colección.', 'of the poems share the collection’s most common form.', l) : null],
    ['q.long', 'poemas', () => P.length > 3 ? line(P.filter(p => p.lines.length > mean).length / n, 'de los poemas son más largos que el poema medio.', 'of the poems are longer than the average poem.', l) : null],
    ['q.motif', 'poemas', () => c.motifs[0] && P.length > 2 ? line(c.motifs[0].poems.length / n, 'de los poemas comparten la palabra que más vuelve entre ellos.', 'of the poems share the word that comes back most among them.', l) : null],
  ];
  return done(defs);
}
