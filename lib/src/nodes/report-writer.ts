/**
 * report-writer.ts — the model writes the report; the engine only tells it what is true.
 *
 * The engine produces DATA (a JSON brief per page of the report: what was measured, and which pages of the work to read). That brief is the only thing handed to the
 * model — never a PDF, never a table of the engine's terms. The model reads it, reads the pointed pages, understands them and writes the analysis in its own words;
 * the report that reaches the author contains that analysis, not the engine's labels. Words the engine detected are clues for the model, not content.
 *
 * One call per PAGE of the plan (three for a principal character, two for a secondary, one for a place) and one synthesis call each for themes, strengths and
 * weaknesses, where the model decides how many sections the work really has and discards what is noise. Calls run a few at a time, each is priced before it is made and
 * logged with its tokens and time, and a hard budget stops the run before it spends more than it was given.
 */
import { plainThread, hasJargon } from './scrub';
import { sceneCandidates } from './tool-feeds';
import type { NodesResult, Dossier } from './engine';

export interface CallFn { (o: { system: string; prompt: string; max_tokens: number; tier?: 'deep' | 'fast' }): Promise<string> }
export interface Job { key: string; title: string; words: number; system: string; prompt: string; maxTokens: number; pagesRead: number; brief: unknown; /** 'deep': where judgement and knowledge of the tradition matter; 'fast': mechanical writing from the notes */ tier: 'deep' | 'fast' }
export interface LedgerRow { key: string; inTok: number; outTok: number; usd: number; ms: number; ok: boolean; error?: string }
export interface Prices { in: number; out: number }            // $ per million tokens
/** list prices per million tokens (check the provider's own page): the writing model and the fast model */
export const GEMINI_FLASH: Prices = { in: 0.3, out: 2.5 };
export const GPT41_MINI: Prices = { in: 0.4, out: 1.6 };
export const SONNET: Prices = { in: 3, out: 15 };
export const HAIKU: Prices = { in: 1, out: 5 };
const HAIKU_PRICES = GPT41_MINI;
export const CHARS_PER_TOKEN = 3.4;                              // Spanish prose through the Claude tokenizer

export class Ledger {
  rows: LedgerRow[] = []; spent = 0;
  constructor(public budget: number, public prices: Prices = GEMINI_FLASH) {}
  cost(inChars: number, outChars: number) { return (inChars / CHARS_PER_TOKEN * this.prices.in + outChars / CHARS_PER_TOKEN * this.prices.out) / 1e6; }
  /** worst case of a call before making it: the whole prompt plus the largest answer allowed */
  worst(inChars: number, maxTokens: number) { return (inChars / CHARS_PER_TOKEN * this.prices.in + maxTokens * this.prices.out) / 1e6; }
  get totals() { return { calls: this.rows.length, inTok: this.rows.reduce((a, r) => a + r.inTok, 0), outTok: this.rows.reduce((a, r) => a + r.outTok, 0), usd: this.rows.reduce((a, r) => a + r.usd, 0), ms: this.rows.reduce((a, r) => a + r.ms, 0) }; }
}

/** what one page of the report holds once the model has written it */
export interface SectionText { id: string; titulo: string; texto: string }
export type PageTexts = Map<string, SectionText[]>;

export const SYSTEM = (lang: string) => `Eres un crítico literario y editor de primer nivel, con oficio de lector de manuscritos, guionista y analista de género. Redactas las páginas de un informe profesional de análisis de una obra, que leerá su propio autor. Escribes en ${({ es: 'español', en: 'inglés', fr: 'francés', de: 'alemán', pt: 'portugués', it: 'italiano' } as Record<string, string>)[lang] ?? 'el idioma de la obra'}, con voz de experto: serena, precisa, exigente y generosa a la vez.

Trabajas con DOS capas de conocimiento, y no las mezcles:
1) HECHOS DE LA OBRA (qué ocurre, quién, dónde, qué dice el texto): solo de las NOTAS DE LECTURA y de las PÁGINAS que se te dan. No inventes sucesos, nombres ni escenas. Si algo no se puede afirmar con eso, dilo con claridad («el texto no lo muestra»).
2) LECTURA CRÍTICA (género, tradición, referentes, oficio): aquí usa TODO tu conocimiento y ve mucho más allá del texto. Sitúa la obra y a sus personajes en la tradición: a qué novelas, autores, películas, series, mitos o arquetipos recuerdan, en qué se parecen y en qué se diferencian; qué convenciones del género siguen o rompen; qué marcos de oficio explican lo que ocurre (viaje del héroe, estructura en tres actos, arquetipos de Jung y Vogler, Truby, McKee, Snyder, la regla de Chéjov…). Los referentes son lecturas tuyas y se presentan como tales («recuerda a…», «dialoga con…», «es un primo lejano de…»); cita solo obras y personajes que existen de verdad y no inventes títulos.

Exigencias de calidad:
- Analiza, no resumas. Cada afirmación importante lleva su porqué. Ve más allá de lo literal: subtexto, intención, efecto sobre el lector, lo que el autor parece buscar y no consigue o consigue.
- Sé específico: nada de generalidades que valdrían para cualquier novela. Cita brevemente el texto (entre comillas, pocas palabras) con la página entre paréntesis: (p. 34).
- Cuando señales un problema, propón una solución concreta y accionable.
- Escribe con la extensión pedida: página llena de análisis, no de relleno.

Idioma: escribe TODO en el idioma del informe, también las citas de las notas. Las notas de lectura pueden venir en otro idioma o en un lenguaje técnico: son tuyas para entender, nunca las cites, las traduzcas literalmente ni las menciones («la nota indica…», «según las notas…»). Solo se citan frases del propio texto de la obra, entre comillas y con su página.

Rigor con las referencias: cita solo obras, autores y personajes de cuya existencia y autoría estés seguro; si dudas del título o del autor, nómbralo por su tipo («una novela de duelo de Coetzee») o no lo uses. Nunca inventes títulos ni atribuyas obras a quien no las escribió. Menos referencias exactas valen más que muchas dudosas.

Reglas del informe: las NOTAS DE LECTURA son medidas hechas sobre la obra para que la entiendas; son pistas para ti, nunca contenido: no menciones «el motor», «el sistema», «el dossier», «las notas», «nodos», «cadenas de palabras», «sistema solar», «relieve», «hallazgo» ni cifras internas (pesos, puntuaciones, valores como «tono de -75»). No enumeres palabras sueltas como resultado. Si una pista es ruido (una palabra genérica, un nombre mal detectado, un vínculo sin sentido, un «capítulo» que en realidad es un tramo sin título), descártala sin comentarla.
La obra puede estar INCOMPLETA: analiza lo escrito como obra en desarrollo; no reproches lo que aún no existe ni hables de capítulos que no están.
Formato: texto corrido en párrafos separados por una línea en blanco; sin Markdown, sin títulos dentro del texto, sin emojis; sin repetir el título de la sección ni presentarte. Responde SOLO con un objeto JSON válido: {"secciones":[{"id":"...","titulo":"...","texto":"..."}]} (los saltos de párrafo dentro de "texto" como \\n\\n).`;

const short = (s: string, n: number) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
const j = (o: unknown) => JSON.stringify(o);

/** the text of the pages a page of the report points at, merged and capped */
export function pagesBlock(r: NodesResult, ranges: [number, number][], maxChars = 8000): { text: string; pages: number } {
  const seen = new Set<number>(); const parts: string[] = []; let pages = 0, used = 0;
  for (const [a, b] of ranges) for (let p = a; p <= b; p++) { if (seen.has(p) || !r.pageText?.[p - 1]) continue; seen.add(p); const t = r.pageText[p - 1]; if (used + t.length > maxChars) return { text: parts.join('\n\n'), pages }; parts.push(`[página ${p}]\n${t}`); used += t.length; pages++; }
  return { text: parts.join('\n\n'), pages };
}
const merge = (rs: [number, number][][]): [number, number][] => rs.flat();

/** the dossier of a character or place as the model gets it: facts about the work, in plain keys */
function brief(d: Dossier) {
  return {
    nombre: d.name, tipo: d.kind, rango: d.rank, alias: d.aliases,
    presencia: { menciones: d.presence.mentions, capitulos: d.presence.chapters, primeraPagina: d.presence.first, ultimaPagina: d.presence.last, pesoEnLaObra: d.presence.share },
    voz: d.voice, primeraAparicion: d.introduced, ultimaVez: d.lastSeen, hogar: d.home, lugares: d.places, ruta: d.route,
    circulo: { suyo: d.circle.inner.slice(0, 12), ajeno: d.circle.outer.slice(0, 8), propio: d.circle.proper.slice(0, 6) },
    rasgos: d.traits,
    relaciones: d.relations.map(x => ({ con: x.with, vinculo: x.tone?.bond ?? x.relation, juntos: x.together, tension: x.tone?.tension, tono: x.tone?.valence, evolucion: x.tone?.trend ?? x.trend, lugaresComunes: x.sharedPlaces })),
    genera: d.generates, posicion: d.standing, posee: d.owns, arco: d.arc, escenasClave: d.keyMoments, climax: d.climax, tono: d.tone && { valencia: d.tone.valence, tension: d.tone.tension, tendencia: d.tone.trend, porCapitulo: d.tone.byChapter },
    ecos: d.parallels, motivos: d.themes,
  };
}

export interface BuildCtx { title: string; lang: string; /** the reader's own notes and the sections to deepen (the block of analysis-guidance.ts) */ guidance?: string; /** what the code measured of the prose */ prose?: Record<string, unknown>; /** the reader asked for the cinematic layer */ cinema?: boolean; /** the work is unfinished: parts of the beginning and the middle, no ending */ incomplete?: boolean }

interface Item { key: string; title: string; words: number; spec: string; dossier: unknown; readPages: [number, number][]; synth: boolean; note?: string; subject: string }

/** what counts as a chapter: only the titled ones; parts and stretches without a title are said apart */
export function structureCounts(r: NodesResult) {
  const chapters = r.chapters.filter(c => c.kind === 'chapter').length, parts = r.chapters.filter(c => c.kind === 'part').length, untitled = r.chapters.filter(c => c.kind === 'untitled').length;
  return { chapters, parts, untitled, text: `${chapters} capítulos con título${parts ? `, ${parts} partes (${r.chapters.filter(c => c.kind === 'part').map(c => c.title).join(', ')})` : ''}${untitled ? ` y ${untitled} tramos sin título (recuperados por el ritmo del texto: pueden no ser capítulos)` : ''}` };
}

/** The pages of the report, grouped into a handful of calls: everything about one character (its notes and the pages that tell its story) is read ONCE and all its sections are written together. */
export function buildJobs(r: NodesResult, ctx: BuildCtx, opts: { principalsPerCall?: number; secondariesPerCall?: number } = {}): Job[] {
  const plan = r.reportPlan, sys = SYSTEM(ctx.lang), items: Item[] = [], sc = structureCounts(r);
  const cast = r.nodes.filter(n => n.kind === 'character').slice(0, 10).map(n => n.name);
  const head = `OBRA: «${ctx.title}»  ·  ${r.words.toLocaleString('es')} palabras, ${r.layers} páginas de 250 palabras. Estructura: ${sc.text}. Personajes principales: ${cast.join(', ')}.${ctx.incomplete ? '\nLA OBRA ESTÁ INCOMPLETA: solo contiene partes del principio y del medio; no hay final. Analízala como obra en desarrollo.' : ''}${ctx.guidance ? '\n' + ctx.guidance : ''}`;
  const S = (id: string, titulo: string, words: number, que: string) => ({ id, titulo, words, que });
  const add = (key: string, title: string, words: number, sections: { id: string; titulo: string; words: number; que: string }[] | string, dossier: unknown, readPages: [number, number][], o: { synth?: boolean; note?: string; subject?: string } = {}) => {
    const spec = typeof sections === 'string' ? sections : sections.map(x => `- id "${key}|${x.id}", título "${x.titulo}", unas ${x.words} palabras: ${x.que}`).join('\n');
    items.push({ key, title, words, spec, dossier, readPages, synth: !!o.synth, note: o.note, subject: o.subject ?? key });
  };
  const chapterBrief = r.chapters.map(c => ({ n: c.index, tipo: c.kind === 'chapter' ? 'capítulo' : c.kind === 'part' ? 'parte del libro' : 'tramo sin título (puede no ser capítulo)', titulo: c.kind === 'untitled' ? null : c.title, paginas: c.pages, reparto: c.nodes.slice(0, 4), tension: c.tension, tono: c.tone.label, escena: c.events[0] && { lugar: c.events[0].place, actores: c.events[0].actors }, fraseClave: short(c.island ?? '', 150) }));
  const chapterPages = r.chapters.map(c => [c.pages[0], c.pages[0]] as [number, number]);
  const castBrief = r.dossiers.filter(d => d.kind === 'character').slice(0, 12).map(d => ({ nombre: d.name, rango: d.rank, menciones: d.presence.mentions, voz: d.voice, relaciones: d.relations.slice(0, 3).map(x => x.with) }));

  // ── global: the work as a whole ──
  add('technical//1', 'Visión de conjunto', 2000, [
    S('resumen', 'Resumen ejecutivo', 450, 'Un resumen completo y profesional de lo que esta obra es y de lo que consigue: premisa, mundo, conflicto central, tono y lo más característico de su construcción.'),
    S('queEs', 'Qué obra es esta', 350, 'Género y subgénero, tradición en la que se inscribe y qué pacto le propone al lector.'),
    S('recuerda', 'A qué recuerda', 400, 'Con qué obras, autores, películas, series o mitos dialoga: parecidos concretos (premisa, atmósfera, estructura, personajes) y en qué se separa de cada uno.'),
    S('distingue', 'Lo que la distingue', 300, 'Lo que la hace singular frente a lo que recuerda; su apuesta más propia.'),
    S('estilo', 'Voz y estilo', 350, 'Cómo escribe el autor: ritmo, registro, uso del diálogo y la descripción, y con qué estilos de otros autores se emparenta.'),
    S('logline', 'Logline', 45, 'Una sola frase que condense la historia.')],
    { obra: { palabras: r.words, paginas: r.layers, estructura: sc.text, idioma: r.language }, medidasDeProsa: ctx.prose, reparto: castBrief, lugares: r.places.slice(0, 6), previos: r.structure.frontSections.map(x => x.title), primerCapitulo: r.chapters[0]?.island, ultimoTramo: r.chapters[r.chapters.length - 1]?.island, dondeSeInterrumpe: r.completion.endsAt, tonoPorTramo: r.chapters.map(c => c.tone.label), vozGlobal: { dialogo: r.chapters.map(c => c.mix.dialogue) } }, [[r.structure.body?.[0] ?? 1, (r.structure.body?.[0] ?? 1) + 2], ...(r.tension.peaks.slice(0, 2).map(p => [p, p] as [number, number]))], { subject: 'global' });
  add('compare//1', 'Análisis comparativo y posicionamiento', 1550, [
    S('comparables', 'Títulos comparables', 450, 'Entre cuatro y seis obras comparables (novelas, películas o series que existan de verdad): por qué se compara con cada una y qué aprende o diverge.'),
    S('convenciones', 'Convenciones del género: lo que sigue y lo que rompe', 400, 'Qué convenciones de su género cumple y cuáles subvierte, y con qué efecto.'),
    S('lector', 'A qué lector se dirige', 350, 'El lector objetivo, qué espera encontrar y dónde puede decepcionarse.'),
    S('potencial', 'Potencial y recorrido', 350, 'Qué recorrido narrativo y editorial permite lo escrito si se completa y se pule. Honesto: no valores el mercado, que no se conoce desde el texto.')],
    { generoProbable: 'dedúcelo de las páginas', reparto: castBrief, mundo: r.places.slice(0, 5), tonoGlobal: r.chapters.map(c => c.tone.label), arcos: r.arcs.filter(a => a.confidence >= 0.5).slice(0, 6).map(a => ({ personaje: a.node, cambia: a.verdict })), estructura: sc.text, dondeSeInterrumpe: r.completion.endsAt }, [[r.structure.body?.[0] ?? 1, (r.structure.body?.[0] ?? 1) + 2]], { subject: 'compare' });
  add('synopsis//1', 'Sinopsis', 900, [S('sinopsis', 'Sinopsis', 880, 'La historia de lo escrito, en orden y con claridad y con intención de análisis (no solo lo que pasa sino hacia dónde lo lleva), hasta el punto exacto donde se interrumpe. No inventes un desenlace que el texto no tiene.')], { tramos: chapterBrief, cierre: r.completion.endsAt }, chapterPages, { subject: 'syn' });
  add('synopsis//outline', 'Escaleta', 1300, `- Una sección por cada CAPÍTULO CON TÍTULO, con id "synopsis//outline|n" (n = el número que figura en la lista de tramos), título el del capítulo y unas 40 palabras: qué ocurre, quién y dónde, y si es un giro o un pico de tensión. Las partes del libro y los tramos sin título NO son capítulos: no les hagas sección.`, { tramos: chapterBrief, picosDeTension: r.tension.peaks }, chapterPages, { subject: 'outline' });
  add('rhythm//1', 'Ritmo', 750, [S('ritmo', 'Ritmo de la historia', 300, 'Cómo sube y baja la tensión a lo largo de lo escrito, dónde se queda plano y dónde llega tarde, comparado con lo que cabría esperar de una historia de este género.'), S('movimientos', 'Dónde un bloque funcionaría mejor', 450, 'Para cada propuesta con sentido narrativo, qué capítulo cambiar de sitio, por qué ahí funciona mejor y qué cuidar (continuidad, quién se presenta dónde). Descarta las que no lo tengan.')],
    { tensionPorTramo: r.chapters.map(c => ({ n: c.index, tipo: c.kind, titulo: c.kind === 'untitled' ? null : c.title, tension: c.tension })), propuestas: r.restructure.proposals.map(p => ({ capitulo: p.title, de: p.from, a: p.to, tras: p.afterTitle, mejora: p.gain, tension: p.tension, hechos: p.facts, conserva: p.keeps })), curvaDeReferencia: r.restructure.target }, r.restructure.proposals.flatMap(p => p.readPages), { subject: 'rhythm' });

  // ── characters: every section of a character shares its notes and its pages ──
  const pb = plan.blocks.find(b => b.id === 'principals');
  for (const sh of pb?.sheets ?? []) { const d = r.dossiers.find(x => x.name === sh.name); if (!d) continue; const all = merge(sh.sections.map(x => x.readPages)), who = `Habla de «${sh.name}» (personaje principal).`;
    add(`principals/${sh.name}`, `Personaje principal: ${sh.name}`, 1870, [
      S('anatomia', 'Quién es y cómo se le ve', 150, `${who} Ficha: papel, procedencia, aspecto, solo lo que el texto deja ver.`), S('manierismos', 'Manierismos y registro de voz', 110, 'Cómo habla, qué hace de forma habitual y cómo suena.'),
      S('herida', 'Herida original', 160, 'La carga del pasado que condiciona su mirada; si el texto no la narra, dilo y di cómo se intuye.'), S('mentira', 'La mentira', 160, 'La creencia falsa sobre sí mismo o el mundo que la historia pone a prueba.'),
      S('want', 'Lo que cree querer', 180, 'Su deseo consciente a lo largo de lo escrito.'), S('need', 'Lo que necesita', 180, 'Lo que debería aprender o aceptar para madurar, según se lee.'),
      S('obstaculos', 'Obstáculos', 160, 'Qué y quién se interpone, por dentro y por fuera, y dónde choca.'), S('pasos', 'Evolución paso a paso', 240, 'Punto de partida, catalizador, crisis, momento más oscuro y estado en que lo deja lo escrito.'),
      S('agencia', 'Decisiones y peso en la trama', 180, 'Las decisiones que lo definen y cuánto descansa la historia sobre él.'), S('ecos', 'Ecos y motivos', 90, 'Qué situaciones suyas se repiten con otro reparto y qué motivos lo acompañan.'),
      S('referentes', 'Referentes: a quién recuerda', 260, 'Personajes de otras obras (literatura, cine, mito) a los que recuerda, y el arquetipo que encarna (Jung, Vogler); en qué se parece a cada uno y en qué se aparta. Es lectura tuya, con obras reales.')],
      brief(d), all, { subject: `P:${sh.name}`, note: sh.sections.find(x => x.id === 'wound')?.limit }); }
  const sb = plan.blocks.find(b => b.id === 'secondaries');
  for (const sh of sb?.sheets ?? []) { const d = r.dossiers.find(x => x.name === sh.name); if (!d) continue; const all = merge(sh.sections.map(x => x.readPages)), who = `Habla de «${sh.name}» (personaje secundario).`;
    add(`secondaries/${sh.name}`, `Personaje secundario: ${sh.name}`, 880, [
      S('funcion', 'Función dramática', 200, `${who} Qué papel cumple en la estructura (espejo, catalizador, obstáculo, mentor, antagonista…) y su conexión con la trama principal.`), S('perfil', 'Perfil', 150, 'Quién es, cómo aparece y se despide en lo escrito, y cómo habla.'),
      S('dinamica', 'Cómo afecta y le afectan', 180, 'Su relación con los protagonistas y cómo cambia.'), S('subtrama', 'Subtrama y evolución', 200, 'Su línea propia desde que aparece hasta el último punto escrito.'),
      S('referentes', 'Referentes', 150, 'A qué personajes de otras obras o arquetipos se parece, y qué aporta ese parecido a su lectura.')], brief(d), all, { subject: `S:${sh.name}` }); }

  // ── network and world ──
  const top = r.nodes.filter(n => n.kind === 'character').slice(0, 11).map(n => n.name), tp = r.tension.pairs.filter(p => top.includes(p.a) && top.includes(p.b));
  add('network//1', 'Mapa de relaciones y mecánicas de red', 1200, [
    S('taxonomia', 'Los vínculos de la obra', 400, 'Clasifica los vínculos importantes: alianzas, dependencias, jerarquías de poder, enemistades latentes; explícalo como un lector experto y compara con dinámicas de grupo de obras conocidas.'),
    S('sociograma', 'Grupos y circulación de información', 400, 'Cómo se agrupan los personajes en núcleos y qué circula entre ellos (confianza, traición, secretos que el texto muestre).'),
    S('poder', 'Poder y puntos de fricción', 400, 'Dónde se tensa la red, quién condiciona a quién y cómo cambia el equilibrio al avanzar lo escrito.')],
    { vinculos: tp.map(p => ({ a: p.a, b: p.b, clase: p.bond, tension: p.tension, tono: p.valence, evolucion: p.trend, pico: p.peak })), jerarquia: r.morphisms.hierarchy.characters.slice(0, 8).map(x => ({ personaje: x.node, nivel: x.level, evidencia: x.evidence })), encuentros: r.placeCasts.flatMap(p => p.meetings.slice(0, 2).map(m => ({ lugar: p.place, ...m }))).slice(0, 6) }, r.tension.peaks.map(p => [p, p] as [number, number]), { subject: 'network' });
  add('world//frame', 'Mundo', 450, [S('marco', 'Reglas y atmósfera del mundo', 420, 'Dónde ocurre la obra, qué reglas físicas, sociales o temporales sugiere el texto, cómo se organiza su geografía humana y con qué mundos de la ficción emparenta.')], { lugares: r.places.slice(0, 8), repartoPorLugar: r.placeCasts.slice(0, 6).map(p => ({ lugar: p.place, paginas: p.pages, reparto: p.cast.slice(0, 4) })), contencion: r.morphisms.hierarchy.containment.slice(0, 6) }, r.placeCasts.slice(0, 3).map(p => [p.pages[0], p.pages[0]] as [number, number]), { subject: 'world' });
  for (const sh of plan.blocks.find(b => b.id === 'world')?.sheets ?? []) { const d = r.dossiers.find(x => x.name === sh.name); if (!d) continue; const pc = r.placeCasts.find(p => p.place === sh.name);
    add(`world/${sh.name}`, `Ubicación: ${sh.name}`, 520, [S('sensorial', 'Descripción y simbolismo', 150, `Lugar: «${sh.name}». Cómo es, qué sugiere y qué simboliza, solo con lo que el texto muestra.`), S('habitantes', 'Quién vive o transita aquí', 120, 'Quiénes lo habitan o pasan por él y qué relación tienen con el espacio.'), S('eventos', 'Lo que ocurre aquí', 150, 'Los sucesos dramáticos más importantes de este lugar.'), S('referentes', 'Referentes', 100, 'Con qué espacios de otras obras emparenta y qué aporta ese parecido.')], { ...brief(d), reparto: pc?.cast, encuentros: pc?.meetings }, merge(sh.sections.map(x => x.readPages)), { subject: `L:${sh.name}` }); }

  // ── synthesis: the model decides what the work really has ──
  const themesCand = r.themeForest.slice(0, 18).map(t => ({ elemento: t.root, clase: t.class, flujo: t.flow, tramos: t.chapters, picos: t.peaks, creceJuntoA: t.branches.slice(0, 5).map(b => b.word) })), fields = r.fields.slice(0, 10).map(f => ({ palabras: f.label, valencia: f.valence }));
  const synthSpec = (key: string, what: string) => `- ${what} Cada sección es UNA página; usa ids "${key}|1", "${key}|2"… (y para el plan, si se pide, "${key}|plan"), con títulos propios que digan algo sobre la obra.`;
  add('themes//all', 'Temas, símbolos y subtexto profundo', 480, synthSpec('themes//all', 'Las páginas del informe sobre el tema central (tesis y contrapunto), los subtemas y el subtexto, y la simbología y los motivos. Entre 4 y 6 secciones de unas 480 palabras; cada una analiza un tema con su tradición literaria (a qué debate o a qué obras se asocia), cómo se manifiesta en la obra y qué le falta. Descarta como ruido las palabras genéricas que no sostengan un tema.'), { candidatos: themesCand, camposSemanticos: fields, mundoQueRegresa: r.worldIdentity, palabrasInvariantes: r.worldIdentity?.invariant.slice(0, 8), simbolosPorTramo: r.chapters.slice(0, 40).map(c => ({ n: c.index, simbolos: c.symbols.slice(0, 2) })), tonoGlobal: r.chapters.map(c => c.tone.label) }, themesCand.flatMap(t => (t.picos.length ? t.picos : t.tramos.slice(0, 2)).map(c => r.chapters[c - 1]?.pages).filter((x): x is [number, number] => !!x)).slice(0, 14), { synth: true, subject: 'synth:temas' });
  const strengths = r.reportPlan.blocks.find(b => b.id === 'strengths')?.sections.filter(s => s.finding).map(s => ({ candidato: s.title, familia: s.finding!.family, pistas: s.finding!.evidence })) ?? [];
  add('strengths//all', 'Fortalezas y elementos potentes', 480, synthSpec('strengths//all', 'Los elementos más potentes de lo escrito, uno por página, hiperanalizado. Entre 4 y 6 secciones de unas 480 palabras; para cada uno: en qué se nota (con citas), qué técnica lo sostiene, con qué obras o autores admirados comparte ese recurso y cómo aprovecharlo aún más. Busca de verdad: voz, imaginario, construcción de personajes, ritmo de escenas, atmósfera, ideas. Solo los que estén ahí.'), { candidatos: strengths, arcos: r.arcs.filter(a => a.confidence >= 0.5).slice(0, 8).map(a => ({ personaje: a.node, cambia: a.verdict, pierde: a.lost.slice(0, 4), gana: a.gained.slice(0, 4) })), paralelos: r.morphisms.parallels.slice(0, 4), vocesDistintas: r.dossiers.filter(d => d.kind === 'character' && d.presence.mentions >= 15).map(d => ({ personaje: d.name, dialogo: d.voice.dialogue })), picosDeTension: r.tension.peaks, reparto: castBrief }, r.tension.peaks.map(p => [p, p] as [number, number]), { synth: true, subject: 'synth:fortalezas' });
  const weak = r.reportPlan.blocks.find(b => b.id === 'weaknesses')?.sections.filter(s => s.finding).map(s => ({ candidato: s.title, familia: s.finding!.family, pistas: s.finding!.evidence })) ?? [];
  add('weaknesses//all', 'Debilidades, diagnóstico y plan de mejora', 480, synthSpec('weaknesses//all', 'Las debilidades reales de lo escrito, una por página, de unas 480 palabras cada una (entre 4 y 7): qué se ve en el texto (con citas), por qué debilita la obra, qué hacen en ese punto las obras de referencia y cómo corregirlo paso a paso con un ejemplo de cómo quedaría. Piensa como editor: estructura, ritmo, motivación de personajes, diálogo, tono, claridad, hilos sueltos, coherencia del mundo. Como última sección con id "weaknesses//all|plan" (unas 600 palabras), el plan de optimización por prioridad con las reubicaciones de bloques que tengan sentido. Las pistas que sean ruido (nombres mal detectados, palabras genéricas, tramos sin título que no son capítulos) se descartan sin comentarlas.'), { candidatos: weak, tramosSinTitulo: r.chapters.filter(c => c.kind === 'untitled').map(c => c.index), capitulosSinDialogo: r.chapters.filter(c => c.kind === 'chapter' && c.mix.dialogue < 0.02 && c.words > 300).map(c => ({ n: c.index, titulo: c.title })), personajesQueDesaparecen: r.completion.openThreads.filter(t => t.kind === 'vanished character').map(t => ({ personaje: t.subject, ultimaPagina: t.lastSeen?.page })), hilosAbiertos: r.completion.openThreads.slice(0, 8).map(t => plainThread(t)), propuestasDeMovimiento: r.restructure.proposals.map(p => ({ capitulo: p.title, de: p.from, a: p.to, tras: p.afterTitle })), tensionAlFinal: r.completion.endsAt.tension }, r.completion.openThreads.slice(0, 5).flatMap(t => t.readPages), { synth: true, subject: 'synth:debilidades' });
  add('conclusion//1', 'Conclusiones y valoración global', 700, [S('valoracion', 'Valoración global', 650, 'El valor literario de lo escrito, lo que lo hace singular, a qué obras se acerca y de cuáles se separa, qué le falta para estar completo y a qué lector interesaría. Sé honesto con la parte incompleta; termina con los tres pasos más importantes para el autor.')], { reparto: cast.slice(0, 5), temas: themesCand.slice(0, 5).map(t => t.elemento), final: r.completion.endsAt, hilosAbiertos: r.completion.openThreads.length, termina: r.completion.summary.ends, mundoQueRegresa: r.completion.returnsToStart }, r.completion.endsAt.page > 2 ? [[r.completion.endsAt.page - 2, r.completion.endsAt.page]] : [], { subject: 'synth:conclusion' });

  if (ctx.cinema) {
    const cand = sceneCandidates(r).filter(c => c.place || c.actors.length).sort((a, b) => (b.tension ?? b.charge) - (a.tension ?? a.charge)).slice(0, 24);
    add('cinema//1', 'Lectura cinematográfica', 950, [
      S('adaptacion', 'Adaptabilidad al cine', 350, 'Cómo se adaptaría esta obra a la pantalla: formato más natural (largometraje, serie, corto), qué se gana y qué se pierde, qué hay que condensar o inventar.'),
      S('escenas', 'Las escenas con más fuerza visual', 350, 'Las escenas más cinematográficas, con su imagen central, el plano que pedirían y por qué funcionan en pantalla.'),
      S('reparto', 'Reparto y tono visual', 250, 'Qué tipo de intérprete pide cada personaje principal y qué fotografía, ritmo y paleta sugiere el conjunto, con referencias reales.')],
      { escenas: cand.map(c => ({ capitulo: c.chapter, lugar: c.place, quien: c.actors.slice(0, 3), momento: c.words.slice(0, 6), tension: c.tension })), reparto: castBrief, lugares: r.places.slice(0, 6) }, cand.slice(0, 6).map(c => c.pages), { subject: 'cinema' });
  }

  // ── grouping: as few calls as the work allows; judgement goes to the strong model, mechanical writing to the fast one ──
  const subjects = (pred: (s: string) => boolean) => [...new Set(items.filter(i => pred(i.subject)).map(i => i.subject))];
  const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
  // Express: no call writes more than about 4–7k tokens (about 40–60 s); the long blocks are split so they run side by side. The provider throttles bursts, so the calls stay few (≈17), not dozens.
  const groups: { name: string; subjects: string[]; tier: Job['tier'] }[] = [
    { name: 'visión de conjunto', subjects: ['global'], tier: 'deep' }, { name: 'comparativo', subjects: ['compare'], tier: 'deep' },
    { name: 'sinopsis', subjects: ['syn'], tier: 'deep' }, { name: 'ritmo', subjects: ['rhythm'], tier: 'deep' }, { name: 'escaleta', subjects: ['outline'], tier: 'fast' },
    { name: 'red de relaciones', subjects: ['network'], tier: 'deep' }, { name: 'mundo y lugares', subjects: ['world', ...subjects(s => s.startsWith('L:'))], tier: 'deep' },
    ...chunk(subjects(s => s.startsWith('P:')), opts.principalsPerCall ?? 1).map((g, i) => ({ name: `principales ${i + 1}`, subjects: g, tier: 'deep' as const })),
    ...chunk(subjects(s => s.startsWith('S:')), opts.secondariesPerCall ?? 3).map((g, i) => ({ name: `secundarios ${i + 1}`, subjects: g, tier: 'fast' as const })),
    ...(ctx.cinema ? [{ name: 'cine', subjects: ['cinema'], tier: 'deep' as const }] : []),
    { name: 'temas', subjects: ['synth:temas'], tier: 'deep' }, { name: 'fortalezas', subjects: ['synth:fortalezas'], tier: 'deep' },
    { name: 'debilidades', subjects: ['synth:debilidades'], tier: 'deep' }, { name: 'conclusión', subjects: ['synth:conclusion'], tier: 'deep' },
  ];
  const jobs: Job[] = [];
  for (const g of groups) {
    const its = items.filter(i => g.subjects.includes(i.subject)); if (!its.length) continue;
    const blocks: string[] = []; let pagesRead = 0, words = 0, maxWords = 0;
    for (const subj of g.subjects) {
      const si = its.filter(i => i.subject === subj); if (!si.length) continue;
      const pg = pagesBlock(r, si.flatMap(i => i.readPages), si[0].synth ? 9000 : 10000); pagesRead += pg.pages; words += si.reduce((a, i) => a + i.words, 0); maxWords += si.reduce((a, i) => a + (i.synth ? i.words * 7 : i.words), 0);
      const first = si[0], note = si.find(i => i.note)?.note;
      const pagesSpec = si.map(i => `PÁGINAS DEL INFORME: ${i.title}\n${i.synth ? 'SECCIONES: decide tú cuántas y cuáles.\n' : 'SECCIONES A ESCRIBIR (en este orden y con estos ids):\n'}${i.spec}`).join('\n\n');
      blocks.push(`══════ ${first.title} ══════\n${pagesSpec}\n${note ? `LÍMITE DE LO QUE SE PUEDE SABER: ${note}\n` : ''}\nNOTAS DE LECTURA (medidas sobre la obra; son pistas para ti, no las cites):\n${short(j(first.dossier), 10000)}\n\n${pg.pages ? `PÁGINAS DEL TEXTO QUE DEBES LEER PARA ESTE BLOQUE (solo estas):\n${pg.text}` : 'No hay páginas señaladas: trabaja solo con las notas.'}`);
    }
    const prompt = `${head}\n\nEn esta tarea escribes VARIAS partes del informe; cada bloque trae sus propias notas y sus propias páginas. Devuelve un único JSON con todas las secciones de todos los bloques; el "id" de cada sección es exactamente el que se indica.\n\n${blocks.join('\n\n')}`;
    jobs.push({ key: g.name, title: g.name, words, system: sys, prompt, maxTokens: Math.min(g.tier === 'deep' ? 24000 : 12000, Math.round(maxWords * 2.6) + 300), pagesRead, brief: its.map(i => ({ pagina: i.key, dossier: i.dossier })), tier: g.tier });
  }
  return jobs;
}

/** the model's answer, as sections; if it is not the JSON asked for, the whole text becomes one section rather than being lost */
export function parseSections(raw: string): SectionText[] {
  const body = raw.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  const m = body.match(/\{[\s\S]*\}/);
  if (m) { try { const o = JSON.parse(m[0]); const arr = (o.secciones ?? o.sections ?? []) as { id?: string; titulo?: string; texto?: string }[]; const out = arr.map((x, i) => ({ id: String(x.id ?? i + 1), titulo: String(x.titulo ?? ''), texto: String(x.texto ?? '').trim() })).filter(x => x.texto); if (out.length) return out; } catch { /* the answer was cut or malformed: salvage the sections that are complete */ } }
  // a truncated answer still holds whole sections: take every {"id", "titulo", "texto"} object that closed
  const out: SectionText[] = [], re = /\{\s*"id"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"titulo"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"texto"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g;
  for (let k = re.exec(body); k; k = re.exec(body)) { try { out.push({ id: JSON.parse(`"${k[1]}"`), titulo: JSON.parse(`"${k[2]}"`), texto: JSON.parse(`"${k[3]}"`).trim() }); } catch { /* skip */ } }
  return out;
}

/** words the author must never read in the report: they come from the engine's notes, not from the work */
export const leaks = (t: string) => hasJargon(t) || /\btono de -?\d+|\bhallazgos?\b/i.test(t);

/** run the jobs a few at a time; stop before the budget is crossed */
export async function runJobs(jobs: Job[], call: CallFn, ledger: Ledger, opts: { concurrency?: number; onDone?: (r: LedgerRow, left: number) => void; onSave?: (out: PageTexts) => void } = {}): Promise<PageTexts> {
  const out: PageTexts = new Map(), queue = jobs.slice(); let stop = false;
  const worker = async () => {
    while (queue.length && !stop) {
      const job = queue.shift()!, inChars = job.system.length + job.prompt.length;
      const pr = job.tier === 'fast' ? HAIKU_PRICES : ledger.prices, L = new Ledger(0, pr);
      if (ledger.spent + L.worst(inChars, job.maxTokens) > ledger.budget) { stop = true; ledger.rows.push({ key: job.key, inTok: 0, outTok: 0, usd: 0, ms: 0, ok: false, error: 'budget' }); break; }
      const t0 = Date.now(); let text = '', ok = true, error: string | undefined;
      try { text = (await call({ system: job.system, prompt: job.prompt, max_tokens: job.maxTokens, tier: job.tier })).trim(); } catch (e) { ok = false; error = (e as Error).message.slice(0, 160); }
      const usd = L.cost(inChars, text.length); ledger.spent += usd;
      const row: LedgerRow = { key: job.key, inTok: Math.round(inChars / CHARS_PER_TOKEN), outTok: Math.round(text.length / CHARS_PER_TOKEN), usd, ms: Date.now() - t0, ok, error }; ledger.rows.push(row);
      if (ok && text) { for (const sec of parseSections(text)) { const cut = sec.id.lastIndexOf('|'); const key = cut > 0 ? sec.id.slice(0, cut) : job.key, id = cut > 0 ? sec.id.slice(cut + 1) : sec.id; (out.get(key) ?? out.set(key, []).get(key)!).push({ ...sec, id }); } }
      opts.onSave?.(out); opts.onDone?.(row, queue.length);
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 5 }, worker));
  return out;
}
