/**
 * tool-feeds.ts — which part of the node engine feeds each tool, and what is left for the model.
 *
 * Three readers share one engine: `analyzeNodes` (a novel, a story, an article, a biography), `analyzeScreenplay` (the same engine plus the layout of a script) and
 * `analyzePoems` (the poem is the page and the line is the layer). A tool names the reader it needs and the fields of its result it is built from. The table is checked
 * against real results (audit/mechanisms.ts), so a field that does not exist cannot stay in it.
 *
 * `ready` = the engine already produces everything the tool needs from the user's text; `partial` = it produces the evidence and the tool still needs a decision or a
 * text from a model; `generative` = the tool starts from an idea, not from a manuscript, so there is nothing to read until a first draft exists.
 */
import type { NodesResult } from './engine';

export type Reader = 'novel' | 'screenplay' | 'poems' | 'none';
export interface ToolFeed {
  /** the key of the tool in TOOL_ROUTES / its page under /create */
  tool: string; name: string;
  reader: Reader;
  status: 'ready' | 'partial' | 'generative';
  /** fields of the reader’s result that feed it (dotted paths) */
  uses: string[];
  /** what the engine gives the tool */
  gives: string;
  /** what the model still has to do */
  model: string;
}

const NOVEL_CORE = ['nodes', 'forest', 'chapters', 'tension.chapters', 'reportPlan.ai'];

export const TOOL_FEEDS: ToolFeed[] = [
  { tool: 'diagnosis', name: 'Analizar (relato / novela)', reader: 'novel', status: 'ready', uses: [...NOVEL_CORE, 'dossiers', 'arcs', 'map4d.layers', 'tension.pairs', 'morphisms.hierarchy'],
    gives: 'el mapa completo: nodos, árboles, arcos, tono y tensión de personajes y vínculos, capas por página, esqueleto del dossier con las páginas que leer en cada sección', model: 'la prosa de las secciones interpretativas (herida, mentira, want, need, veredicto)' },
  { tool: 'complete', name: 'Completar mi historia', reader: 'novel', status: 'ready', uses: ['completion.endsAt', 'completion.alive', 'completion.openThreads', 'completion.closedThreads', 'map4d.layers', 'tension.curve', 'forest'],
    gives: 'dónde se detiene el texto, quién sigue en escena (lugar, compañía, tono), los hilos abiertos ordenados con las páginas que leer, lo que ya se cerró, la tensión del final', model: 'decidir cómo se cierra cada hilo y escribirlo' },
  { tool: 'sequel', name: 'Secuela', reader: 'novel', status: 'ready', uses: ['completion.openThreads', 'completion.alive', 'arcs', 'worldIdentity', 'morphisms.parallels', 'dossiers'],
    gives: 'qué quedó abierto, quién sobrevive y en qué estado, qué personajes cambiaron y cuáles no, si el mundo vuelve a su origen', model: 'la trama nueva' },
  { tool: 'screenplay', name: 'Analizar guion', reader: 'screenplay', status: 'ready', uses: ['scenes', 'characters', 'places', 'camera', 'learnedTerms', 'acts', 'stats', 'engine.tension'],
    gives: 'encabezados con sus datos (interior/exterior, lugar, subescenario, hora), diálogo por personaje con los paréntesis que lleva debajo, términos de cámara y plano por escena, transiciones, cuatro partes por peso con la escena más tensa de cada una', model: 'la lectura dramática (qué significa la estructura)' },
  { tool: 'finishscript', name: 'Completar guion', reader: 'screenplay', status: 'ready', uses: ['scenes', 'characters', 'engine.completion', 'acts'],
    gives: 'la última escena, quién sigue en ella, hilos abiertos y tensión al final, personajes cuyo diálogo se interrumpe, el peso de estructura que falta', model: 'escribir las escenas que faltan' },
  { tool: 'adapt', name: 'Adaptar a guion', reader: 'novel', status: 'partial', uses: ['chapters', 'placeCasts', 'dossiers', 'tension.chapters', 'map4d.layers'],
    gives: 'candidatas a escena (cada evento de cada capítulo con su lugar, actores, palabras clave, carga y parte de diálogo), el reparto con su voz, dónde vive la historia', model: 'convertir la prosa en acción y diálogo; INT/EXT y hora del día no están en una novela salvo que lo diga' },
  { tool: 'poetry', name: 'Analizar poemas', reader: 'poems', status: 'ready', uses: ['poems', 'motifs', 'kin', 'forms', 'stats'],
    gives: 'por poema: forma, esquema de rima, métrica, encabalgamiento, anáfora, nodos y cómo se enlazan, cómo fluyen los versos unos en otros, tono y su giro, tensión por verso; en la colección: motivos y poemas emparentados', model: 'la lectura del sentido y las mejoras' },
  { tool: 'illupoems', name: 'Ilustrar poemas', reader: 'poems', status: 'ready', uses: ['poems', 'motifs'],
    gives: 'las imágenes de cada poema (palabra exótica de cada verso, nodos, espina), su tono y dónde gira, los motivos que comparte la colección', model: 'el concepto visual de cada ilustración' },
  { tool: 'illuarticle', name: 'Ilustrar artículo', reader: 'novel', status: 'partial', uses: ['sentences', 'wordIndex', 'map4d.layers', 'chapters'],
    gives: 'la frase exótica de cada página y sus palabras, los nodos de cada capa', model: 'el concepto visual' },
  { tool: 'illunovel', name: 'Novela ilustrada', reader: 'novel', status: 'ready', uses: ['chapters', 'dossiers', 'placeCasts', 'tension.curve'],
    gives: 'escenas con lugar, actores, palabras y carga, los rasgos de los personajes, los picos de tensión que ilustrar', model: 'el concepto visual y la coherencia del estilo' },
  { tool: 'storyboard', name: 'Storyboard', reader: 'screenplay', status: 'ready', uses: ['scenes', 'camera', 'characters', 'engine.tension'],
    gives: 'escenas, los planos y movimientos que el guion ya nombra, los personajes en cada una, tensión por escena', model: 'encuadrar donde el guion no dice nada' },
  { tool: 'filmdossier', name: 'Dossier de película', reader: 'screenplay', status: 'ready', uses: ['scenes', 'characters', 'places', 'acts', 'engine.reportPlan', 'engine.tension'],
    gives: 'estructura, reparto, localizaciones, hora del día, curva de tensión, el plan del informe con las páginas que leer', model: 'logline, tono y texto de presentación' },
  { tool: 'filmdossierpro', name: 'Dossier de película PRO', reader: 'screenplay', status: 'ready', uses: ['scenes', 'characters', 'places', 'camera', 'acts', 'engine.dossiers'],
    gives: 'todo el dossier más la ficha de cada personaje y el vocabulario técnico', model: 'la prosa de las fichas' },
  { tool: 'prodplanner', name: 'Plan de producción', reader: 'screenplay', status: 'ready', uses: ['scenes', 'places', 'timeOfDay', 'characters', 'camera'],
    gives: 'localizaciones con sus escenas, interior/exterior y horas del día, tamaño del reparto por escena, términos especiales (V.O., insertos, montaje) que cuestan', model: 'las decisiones de calendario y presupuesto' },
  { tool: 'shortfilm', name: 'Cortometraje', reader: 'screenplay', status: 'ready', uses: ['scenes', 'characters', 'camera', 'engine.tension'],
    gives: 'escenas, reparto, planos, tensión', model: 'el plan de rodaje' },
  { tool: 'camera-lighting', name: 'Cámara e iluminación', reader: 'screenplay', status: 'ready', uses: ['scenes', 'timeOfDay', 'camera', 'engine.tension'],
    gives: 'hora del día e interior/exterior de cada escena, los planos ya nombrados, el tono y la tensión de cada escena', model: 'la elección de luz y de óptica' },
  { tool: 'tvseries', name: 'Serie de TV', reader: 'novel', status: 'partial', uses: ['forest', 'chapters', 'morphisms.parallels', 'tension.chapters', 'dossiers'],
    gives: 'árboles que pueden sostener una temporada, capítulos con su tensión como episodios, estructuras paralelas, el reparto por peso', model: 'la biblia de la serie' },
  { tool: 'docuproject', name: 'Documental', reader: 'novel', status: 'partial', uses: ['nodes', 'timeAxis', 'themeForest', 'places', 'chapters'],
    gives: 'personas, organizaciones y lugares con su extensión, el eje de tiempo, los temas', model: 'el enfoque y el plan de entrevistas' },
  { tool: 'worldbible', name: 'Worldbuilding', reader: 'novel', status: 'ready', uses: ['places', 'placeCasts', 'morphisms.hierarchy', 'timeAxis', 'themeForest', 'worldIdentity'],
    gives: 'los lugares con quién vive en ellos y su peso, contención entre lugares, rangos, propiedad, el eje de tiempo, las palabras invariables y las que derivan del mundo', model: 'las reglas del mundo en prosa' },
  { tool: 'bible', name: 'Biblia de la historia (mejorar)', reader: 'novel', status: 'ready', uses: ['places', 'placeCasts', 'morphisms.hierarchy', 'dossiers', 'timeAxis'],
    gives: 'lugares con quién vive en ellos, contención, rangos, propiedad, fichas de personajes', model: 'las reglas del mundo en prosa' },
  { tool: 'podcast', name: 'Podcast', reader: 'novel', status: 'partial', uses: ['chapters', 'tension.curve', 'dossiers'],
    gives: 'los momentos de mayor tensión, las escenas clave de cada personaje', model: 'el guion y las voces' },
  { tool: 'audiobook', name: 'Audiolibro', reader: 'novel', status: 'ready', uses: ['nodes', 'chapters', 'tension.chapters'],
    gives: 'quién habla y cuánto (voz por nodo), el tono y la tensión de cada capítulo para el ritmo', model: 'las notas de dirección' },
  { tool: 'ebook', name: 'E-book', reader: 'novel', status: 'partial', uses: ['structure', 'chapters'],
    gives: 'portada y final separados del cuerpo, los capítulos reales con sus títulos', model: 'nada: maquetación' },
  { tool: 'collage', name: 'Collage', reader: 'novel', status: 'partial', uses: ['themeForest', 'chapters', 'fields'],
    gives: 'motivos, símbolos y campos semánticos con su tono', model: 'el concepto visual' },
  { tool: 'moodboard', name: 'Moodboard', reader: 'novel', status: 'partial', uses: ['themeForest', 'chapters', 'tension.chapters'],
    gives: 'motivos y el tono de cada tramo', model: 'el concepto visual' },
  { tool: 'launch', name: 'Lanzamiento del libro', reader: 'novel', status: 'partial', uses: ['nodes', 'themeForest', 'chapters', 'tension.peaks'],
    gives: 'el reparto, los temas, la frase exótica de cada capítulo, los picos de tensión', model: 'sinopsis, gancho y texto de venta' },
  { tool: 'proofread', name: 'Corrección', reader: 'novel', status: 'partial', uses: ['equivalenceClasses', 'notNames', 'injectivity', 'wordIndex'],
    gives: 'nombres que varían dentro de una misma entidad, nombres que se pueden confundir, palabras que saturan', model: 'la corrección en sí' },
  { tool: 'threeacts', name: 'Tres actos / desde una idea', reader: 'none', status: 'generative', uses: [],
    gives: 'nada que leer: parte de una idea', model: 'todo — hasta que exista un primer borrador; entonces el mismo motor lo analiza' },
  { tool: 'prompt', name: 'Generar desde una idea', reader: 'none', status: 'generative', uses: [],
    gives: 'nada que leer: parte de una idea', model: 'todo — hasta que exista un primer borrador' },
];

/** The fields a reader result has, resolved from a dotted path («tension.chapters»). */
export function hasPath(obj: unknown, path: string): boolean {
  let cur: unknown = obj;
  for (const k of path.split('.')) { if (cur === null || cur === undefined || typeof cur !== 'object' || !(k in (cur as Record<string, unknown>))) return false; cur = (cur as Record<string, unknown>)[k]; }
  return true;
}

/** A novel’s events as the scenes of a script: the raw material of «adapt to screenplay». */
export interface SceneCandidate { chapter: number; title: string; pages: [number, number]; place: string | null; actors: string[]; words: string[]; charge: number; tension: number | null }
export function sceneCandidates(r: NodesResult): SceneCandidate[] {
  const out: SceneCandidate[] = [];
  for (const c of r.chapters) for (const e of c.events) out.push({ chapter: c.index, title: c.title, pages: e.pages, place: e.place, actors: e.actors, words: e.words.slice(0, 8), charge: e.charge, tension: r.tension.curve.find(x => x.page === e.pages[0])?.tension ?? null });
  return out;
}
