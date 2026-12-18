/**
 * doc-pipeline.ts — the pipeline every report goes through before it is laid out.
 *
 * A report is planned as a whole, not written page by page: every page of the document and every section inside it is registered up front, and each title is CLAIMED once. Nothing
 * that reaches the layout can repeat a title that another part of the document already holds — neither the model's (it echoes the title it was given, or the title of the page the
 * section sits on), nor the layout's own headings. And no page is left without data: whatever the model wrote or failed to write, every page carries what the engine measured of
 * what the page is about (percentages of the work), computed here without a model.
 *
 *   shapeReport     titles unique across the document; pages the model left empty get a measured section; an empty outline is rebuilt from the chapters
 *   pageData        the measured figures of a page (the layout draws them as a panel of bars in PDF and a table in Word)
 *   fillData        the same for a piece of the completion report
 *   TitleBook       the registry of titles
 *
 * Nothing in here calls a model.
 */
import type { NodesResult, Dossier } from './engine';
import type { PageTexts, SectionText } from './report-writer';
import type { Fill } from './completion-writer';
import { novelStats } from './stat-facts';

export interface Stat { pct: number; label: string }
export interface DocAudit { pages: number; titlesRenamed: number; sectionsDropped: number; dataSections: number }

const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const ES = (lang: string) => lang === 'es';
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
const share = (a: number, b: number) => b > 0 ? Math.max(0, Math.min(1, a / b)) : NaN;

/** The registry of titles of a document: every heading is claimed here once. */
export class TitleBook {
  private used = new Set<string>();
  private reserved: string[] = [];
  renamed = 0;
  /** headings the layout itself prints (page titles, tabs, the contents): a section may not repeat them or be the same words with a few more */
  reserve(...titles: string[]) { for (const t of titles) if (t) this.reserved.push(norm(t)); }
  private clash(k: string) {
    if (!k || this.used.has(k)) return true;
    return this.reserved.some(r => r === k || (r.length >= 5 && k.length >= 5 && (r.startsWith(k + ' ') || k.startsWith(r + ' '))));
  }
  /** the first of `title`, then the title seen from its subject, then each alternative (also from its subject), then a number */
  claim(title: string, o: { subject?: string; alts?: string[]; qualify?: boolean } = {}): string {
    const base = title.trim() || (o.alts?.[0] ?? '');
    const withSubject = (t: string) => o.subject ? `${t} · ${o.subject}` : t;
    const candidates = [...(o.qualify ? [withSubject(base)] : [base, withSubject(base)]), ...(o.alts ?? []).flatMap(a => o.qualify ? [withSubject(a)] : [a, withSubject(a)])];
    for (const c of candidates) { const k = norm(c); if (!this.clash(k)) { this.used.add(k); if (c !== title.trim()) this.renamed++; return c; } }
    for (let n = 2; ; n++) { const c = `${candidates[0]} (${n})`, k = norm(c); if (!this.clash(k)) { this.used.add(k); this.renamed++; return c; } }
  }
}

interface SecDef { id: string; es: string; en: string; /** another name for it when the first one is already taken */ alt?: [string, string] }
const D = (id: string, es: string, en: string, alt?: [string, string]): SecDef => ({ id, es, en, alt });

/** the sections of every kind of page, in order, as the model was asked for them */
const DEFS = {
  technical: [D('resumen', 'Resumen ejecutivo', 'Executive summary'), D('queEs', 'Qué obra es esta', 'What this work is'), D('recuerda', 'A qué recuerda', 'What it recalls'), D('distingue', 'Lo que la distingue', 'What sets it apart'), D('estilo', 'Voz y estilo', 'Voice and style')],
  compare: [D('comparables', 'Títulos comparables', 'Comparable titles'), D('convenciones', 'Convenciones del género', 'Genre conventions'), D('lector', 'A qué lector se dirige', 'Intended reader'), D('potencial', 'Potencial y recorrido', 'Potential')],
  cinema: [D('adaptacion', 'Adaptabilidad al cine', 'Adaptability to film'), D('escenas', 'Las escenas con más fuerza visual', 'The most visual scenes'), D('reparto', 'Reparto y tono visual', 'Cast and visual tone')],
  synopsis: [D('sinopsis', 'Sinopsis', 'Synopsis', ['El argumento, de principio a fin', 'The plot, from start to end'])],
  rhythm: [D('ritmo', 'Ritmo de la historia', 'Rhythm of the story', ['Cómo respira la historia', 'How the story breathes']), D('movimientos', 'Dónde un bloque funcionaría mejor', 'Where a block would work better', ['Qué mover y por qué', 'What to move and why'])],
  principal: [D('anatomia', 'Quién es y cómo se le ve', 'Who it is and how it is seen'), D('manierismos', 'Manierismos y registro de voz', 'Mannerisms and voice register'), D('herida', 'Herida original', 'Original wound'), D('mentira', 'La mentira', 'The lie'),
    D('want', 'Lo que cree querer', 'What it believes it wants'), D('need', 'Lo que necesita', 'What it needs'), D('obstaculos', 'Obstáculos', 'Obstacles'), D('pasos', 'Evolución paso a paso', 'Step-by-step evolution'),
    D('agencia', 'Decisiones y peso en la trama', 'Decisions and weight in the plot'), D('ecos', 'Ecos y motivos', 'Echoes and motifs'), D('referentes', 'Referentes: a quién recuerda', 'References: who it recalls')],
  secondary: [D('funcion', 'Función dramática', 'Dramatic function'), D('perfil', 'Perfil', 'Profile'), D('dinamica', 'Cómo afecta y le afectan', 'How it affects and is affected'), D('subtrama', 'Subtrama y evolución', 'Subplot and evolution'), D('referentes', 'Referentes', 'References')],
  network: [D('taxonomia', 'Los vínculos de la obra', 'The bonds of the work', ['Tipos de vínculo', 'Kinds of bond']), D('sociograma', 'Grupos y circulación de información', 'Groups and flow of information'), D('poder', 'Poder y puntos de fricción', 'Power and friction points')],
  world: [D('marco', 'Reglas y atmósfera', 'Rules and atmosphere')],
  location: [D('sensorial', 'Descripción y simbolismo', 'Description and symbolism'), D('habitantes', 'Quién vive o transita aquí', 'Who lives or passes through'), D('eventos', 'Lo que ocurre aquí', 'What happens here'), D('referentes', 'Referentes', 'References')],
  conclusion: [D('valoracion', 'Valoración', 'Assessment', ['Veredicto', 'Verdict'])],
  completion: [D('estado', 'Cómo se queda la historia', 'How the story is left'), D('hilos', 'Hilos abiertos', 'Open threads'), D('ritmo', 'Ajustes de ritmo antes de seguir', 'Pacing adjustments before continuing'), D('mapa', 'Qué falta', 'What is missing')],
} as const;

/** the headings the layout prints itself, per kind of page (es, en): the sections of that page may not repeat them */
const PRINTED: Record<string, [string, string][]> = {
  technical: [['Visión de conjunto', 'Overview'], ['Visión de conjunto y resumen ejecutivo', 'Overview and executive summary']],
  compare: [['Análisis comparativo y posicionamiento', 'Comparative analysis and positioning'], ['Posicionamiento', 'Positioning'], ['Comparables, convenciones del género, lector y recorrido', 'Comparables, genre conventions, reader and path']],
  cinema: [['Lectura cinematográfica', 'Cinematic reading'], ['Cine', 'Cinema']],
  synopsis: [['Sinopsis y escaleta', 'Synopsis and outline'], ['Lo que cuenta lo escrito', 'What the text tells'], ['Escaleta: capítulo a capítulo', 'Outline: chapter by chapter']],
  rhythm: [['Ritmo', 'Rhythm'], ['Dónde un bloque funcionaría mejor', 'Where a block would work better'], ['Ritmo: dónde un bloque funcionaría mejor', 'Rhythm: where a block would work better']],
  network: [['Mapa de relaciones', 'Relationship map'], ['Los vínculos de la obra', 'The bonds of the work']],
  world: [['Mundo y ubicaciones', 'World and locations'], ['Mundo', 'World'], ['Marco global', 'Global frame']],
  conclusion: [['Conclusiones', 'Conclusions'], ['Valoración global', 'Global assessment'], ['Conclusiones y valoración global', 'Conclusions and global assessment']],
};

// ── what each page says in figures ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** the figures of the work as a whole each kind of page draws on (ids of stat-facts.ts); a figure belongs to ONE page, so no two pages show the same line */
const PAGE_STATS: Record<string, string[]> = {
  'technical//1':   ['o.dlg', 'o.act', 'o.place', 'o.obj', 'o.chars', 'o.front', 'o.back'],
  'compare//1':     ['o.fn', 'o.hapax', 'o.top', 'o.rare', 'o.common'],
  'cinema//1':      ['s.dlg', 'c.act', 'p.top', 'o.dark', 'o.bright', 'o.arousal'],
  'synopsis//1':    ['s.long', 's.top3', 's.above', 's.var', 's.inf', 's.part'],
  'rhythm//1':      ['t.peak', 't.high', 't.low', 't.above', 't.open', 't.close'],
  'network//1':     ['r.host', 'r.warm', 'r.esc', 'r.spoken', 'c.top', 'c.top3', 'c.multi'],
  'world//frame':   ['p.chap', 'p.meet', 'o.chars', 'c.nar'],
  'themes//all':    ['m.field', 'm.theme', 'm.motif'],
  'strengths//all': ['c.dlg', 'c.pres', 'c.early', 'c.alias'],
  'weaknesses//all': ['t.low', 'o.top', 's.dlg', 'c.end'],
  'conclusion//1':  ['x.closed', 'x.alive', 'o.arousal', 'c.pres'],
  'completion//state': ['x.closed', 'x.alive', 't.close', 't.peak'],
};

const toStat = (text: string): Stat | null => { const m = text.match(/^(\d{1,3})%\s+(.*)$/); return m ? { pct: Math.min(100, +m[1]), label: m[2] } : null; };

/** the figures a page shows. Pages of one subject (a character, a place) read the subject's own dossier; the others read the work. */
export function pageData(r: NodesResult, key: string, lang: string): Stat[] {
  const l = ES(lang) ? 'es' : 'en', out: Stat[] = [], push = (s: number, es: string, en: string) => { const p = Math.round(s * 100); if (Number.isFinite(s) && p >= 1) out.push({ pct: Math.min(100, p), label: l === 'es' ? es : en }); };
  const subject = key.includes('/') && !key.includes('//') ? key.slice(key.indexOf('/') + 1) : '';
  const kind = key.split('/')[0];
  if (subject && (kind === 'principals' || kind === 'secondaries' || kind === 'world')) {
    const d = r.dossiers.find(x => x.name === subject); if (!d) return [];
    return d.kind === 'place' ? placeStats(r, d, push, out) : characterStats(r, d, push, out);
  }
  let stats: Stat[];
  try { const ids = PAGE_STATS[key]; const all = novelStats(r, l); stats = ids ? ids.flatMap(id => { const f = all.find(x => x.id === id); const s = f && toStat(f.text); return s ? [s] : []; }) : []; } catch { stats = []; }
  return stats;
}
function characterStats(r: NodesResult, d: Dossier, push: (s: number, es: string, en: string) => void, out: Stat[]): Stat[] {
  const chars = r.nodes.filter(n => n.kind === 'character'), total = Math.max(1, sum(chars.map(n => n.mentions))), slices = d.presence.density, active = slices.filter(x => x > 0).length;
  push(share(d.presence.chapters.length, r.chapters.length), `de los tramos de la obra incluyen a ${d.name}.`, `of the stretches of the work include ${d.name}.`);
  push(share(d.presence.mentions, total), 'de las menciones de personajes de toda la obra le pertenecen.', 'of all character mentions in the work belong to it.');
  push(share(d.presence.first, r.layers), 'de la obra ha transcurrido cuando aparece por primera vez.', 'of the work has gone by when it first appears.');
  push(share(d.presence.last, r.layers), 'de la obra ha transcurrido cuando sale por última vez.', 'of the work has gone by when it appears for the last time.');
  push(share(d.presence.last - d.presence.first, r.layers), 'de la obra queda entre su primera y su última aparición.', 'of the work lies between its first and its last appearance.');
  push(share(active, slices.length), 'de los tramos en los que se divide la obra tienen al menos una mención suya.', 'of the slices the work is cut into hold at least one mention of it.');
  push(d.voice.dialogue, 'de sus apariciones ocurren dentro de un diálogo.', 'of its appearances happen inside a dialogue.');
  push(d.voice.action, 'de sus apariciones van unidas a una acción.', 'of its appearances are tied to an action.');
  push(d.voice.narration, 'de sus apariciones son narración pura.', 'of its appearances are plain narration.');
  if (d.relations[0] && active) push(share(d.relations[0].together, active), `de los tramos en que aparece lo hace junto a ${d.relations[0].with}.`, `of the slices where it appears are shared with ${d.relations[0].with}.`);
  if (d.arc) push(d.arc.identity, 'de lo que le rodea es igual al principio y al final de la obra.', 'of what stands around it is the same at the start and at the end of the work.');
  return out;
}
function placeStats(r: NodesResult, d: Dossier, push: (s: number, es: string, en: string) => void, out: Stat[]): Stat[] {
  const places = r.nodes.filter(n => n.kind === 'place'), total = Math.max(1, sum(places.map(n => n.mentions))), slices = d.presence.density, active = slices.filter(x => x > 0).length;
  push(share(d.presence.chapters.length, r.chapters.length), 'de los tramos de la obra transcurren, en parte, aquí.', 'of the stretches of the work take place here, in part.');
  push(share(d.presence.mentions, total), 'de las menciones de lugares de toda la obra son de este.', 'of all place mentions in the work are of this one.');
  push(share(d.presence.first, r.layers), 'de la obra ha transcurrido cuando se menciona por primera vez.', 'of the work has gone by when it is first mentioned.');
  push(share(d.presence.last, r.layers), 'de la obra ha transcurrido cuando se menciona por última vez.', 'of the work has gone by when it is mentioned for the last time.');
  push(share(active, slices.length), 'de los tramos en los que se divide la obra lo mencionan.', 'of the slices the work is cut into mention it.');
  const cast = r.placeCasts.find(p => p.place === d.name); if (cast) push(share(cast.cast.length, Math.max(1, r.nodes.filter(n => n.kind === 'character').length)), 'de los personajes recurrentes viven o pasan por aquí.', 'of the recurring characters live or pass through here.');
  return out;
}

/** the figures of a piece of the completion report: what it has to carry and where it stands on the way to the end */
export function fillData(r: NodesResult, f: Fill, lang: string): Stat[] {
  const out: Stat[] = [], es = ES(lang), open = r.completion?.summary.open ?? 0;
  const push = (s: number, e: string, n: string) => { const p = Math.round(s * 100); if (Number.isFinite(s) && p >= 1) out.push({ pct: Math.min(100, p), label: es ? e : n }); };
  push(share(f.order, f.of), 'del camino hasta el final se habrá recorrido al terminar esta pieza.', 'of the way to the end will be covered when this piece is done.');
  push(share(f.tensionTarget, 100), 'es la tensión que esta pieza debe alcanzar, sobre el máximo de la historia.', 'is the tension this piece has to reach, out of the story’s maximum.');
  if (open > 0) push(share(f.threads.length, open), 'de los hilos abiertos de la historia le toca cerrar o avanzar.', 'of the story’s open threads it has to close or advance.');
  const alive = r.completion?.alive?.length ?? 0; if (alive > 0) push(share(f.cast.length, alive), 'de los personajes que siguen en escena aparecen en esta pieza.', 'of the characters still on stage appear in this piece.');
  return out;
}

// ── shaping ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const enough = (s: SectionText | undefined): s is SectionText => !!s && (s.texto ?? '').trim().length >= 40;

/**
 * Plans the whole document and returns the texts ready for the layout. Every section gets a title claimed in the document's registry (so no two headings read the same, and none
 * repeats the heading of its own page), a section the model left empty is dropped rather than printed as a placeholder, and the outline the model did not write is rebuilt from
 * the chapters. The layouts then put the panel of measured figures (pageData) on every page, so no page depends on the model to have something to say.
 */
export function shapeReport(r: NodesResult, pt: PageTexts, lang: string, meta: { title?: string } = {}): { pt: PageTexts; audit: DocAudit } {
  const es = ES(lang), book = new TitleBook(), out: PageTexts = new Map(), audit: DocAudit = { pages: 0, titlesRenamed: 0, sectionsDropped: 0, dataSections: 0 };
  const pick = (d: SecDef) => es ? d.es : d.en, alt = (d: SecDef) => d.alt ? [es ? d.alt[0] : d.alt[1]] : [];
  for (const k of Object.keys(PRINTED)) book.reserve(...PRINTED[k].map(p => es ? p[0] : p[1]));
  if (meta.title) book.reserve(meta.title);
  // every sheet name of the document is a heading too: a section may not take it
  for (const d of r.dossiers) book.reserve(d.name);

  const page = (key: string, defs: readonly SecDef[], o: { subject?: string; always?: boolean } = {}) => {
    const got = pt.get(key) ?? [], mine: SectionText[] = [];
    const take = (s: SectionText, def?: SecDef) => {
      if (!enough(s)) { audit.sectionsDropped++; return; }
      if (s.id === 'logline') { mine.push(s); return; }                                  // the logline is a quote, not a heading
      const asked = (s.titulo ?? '').trim(), fallback = def ? pick(def) : (asked || s.id);
      // the model's own title is kept when it is free and short; a heading that repeats the page, another section or a sibling sheet falls back to the planned title
      const claimed = book.claim(asked && asked.length <= 90 ? asked : fallback, { subject: o.subject, qualify: !!o.subject, alts: [...(fallback !== asked ? [fallback] : []), ...(def ? alt(def) : [])] });
      mine.push({ ...s, titulo: claimed });
    };
    for (const def of defs) { const s = got.find(x => x.id === def.id); if (s) take(s, def); }
    for (const s of got) if (!defs.some(d => d.id === s.id) && s.id !== 'logline') take(s);
    const lg = got.find(x => x.id === 'logline'); if (lg && enough(lg)) mine.unshift(lg);
    if (mine.length || got.length || o.always) out.set(key, mine);
    audit.pages++;
  };

  page('technical//1', DEFS.technical, { always: true });
  page('compare//1', DEFS.compare, { always: true });
  if (pt.has('cinema//1')) page('cinema//1', DEFS.cinema, { always: true });
  page('synopsis//1', DEFS.synopsis, { always: true });
  // the outline: one entry per chapter; when the model wrote none, it is rebuilt from what was measured of each chapter
  const outline = (pt.get('synopsis//outline') ?? []).filter(enough);
  if (outline.length) out.set('synopsis//outline', outline);
  else {
    const W = Math.max(1, sum(r.chapters.map(c => c.words)));
    out.set('synopsis//outline', r.chapters.map((c, i) => ({
      id: String(i + 1), titulo: c.kind === 'untitled' ? (es ? `Tramo ${i + 1}` : `Stretch ${i + 1}`) : c.title,
      texto: es ? `${Math.max(1, Math.round(c.words / W * 100))}% de la obra · tensión ${Math.round(c.tension)}% · ${c.nodes.length ? `en escena: ${c.nodes.slice(0, 4).join(', ')}.` : 'sin personajes con nombre en escena.'}`
                : `${Math.max(1, Math.round(c.words / W * 100))}% of the work · tension ${Math.round(c.tension)}% · ${c.nodes.length ? `on stage: ${c.nodes.slice(0, 4).join(', ')}.` : 'no named character on stage.'}`,
    })));
    audit.dataSections++;
  }
  page('rhythm//1', DEFS.rhythm, { always: true });
  for (const sh of r.reportPlan.blocks.find(b => b.id === 'principals')?.sheets ?? []) page(`principals/${sh.name}`, DEFS.principal, { subject: sh.name, always: true });
  for (const sh of r.reportPlan.blocks.find(b => b.id === 'secondaries')?.sheets ?? []) page(`secondaries/${sh.name}`, DEFS.secondary, { subject: sh.name, always: true });
  page('network//1', DEFS.network, { always: true });
  page('world//frame', DEFS.world, { always: true });
  for (const sh of r.reportPlan.blocks.find(b => b.id === 'world')?.sheets ?? []) page(`world/${sh.name}`, DEFS.location, { subject: sh.name, always: true });
  for (const key of ['themes//all', 'strengths//all', 'weaknesses//all']) page(key, [], { always: true });
  page('conclusion//1', DEFS.conclusion, { always: true });
  audit.titlesRenamed = book.renamed;
  return { pt: out, audit };
}

/** the completion report: the same rules for its three state sections (their titles must not repeat each other or the headings the layout prints) */
export function shapeCompletion(r: NodesResult, pt: PageTexts, lang: string): { pt: PageTexts; audit: DocAudit } {
  const es = ES(lang), book = new TitleBook(), audit: DocAudit = { pages: 1, titlesRenamed: 0, sectionsDropped: 0, dataSections: 0 };
  book.reserve(...(es ? ['Dónde se detiene la historia', 'Estado de la obra', 'Lo que quedó abierto', 'Mapa de lo que falta por escribir', 'Dónde se detiene', 'Lo que falta'] : ['Where the story stops', 'State of the work', 'What was left open', 'Map of what is left to write', 'Where it stops', 'What is missing']));
  const out: PageTexts = new Map(pt), mine: SectionText[] = [];
  for (const s of pt.get('completion//state') ?? []) {
    if (!enough(s)) { audit.sectionsDropped++; continue; }
    const def = DEFS.completion.find(d => d.id === s.id), fallback = def ? (es ? def.es : def.en) : (s.titulo || s.id);
    mine.push({ ...s, titulo: book.claim((s.titulo ?? '').trim() || fallback, { alts: [fallback] }) });
  }
  out.set('completion//state', mine); audit.titlesRenamed = book.renamed;
  return { pt: out, audit };
}
