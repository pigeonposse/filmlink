/**
 * completion-writer.ts — finish a story that stops, with a plan the map can defend.
 *
 * The engine already says where the text stops, who is still on stage, which threads are open and which parts are missing (a book that numbers its parts
 * «primera, segunda, tercera… quinta» and has no «cuarta»). This turns that into what is left to write — each part or chapter to fill — and into the prompts that ask
 * a model for two pages per piece: a plan (its function in the structure, its beats, the threads it closes, the tension it has to reach) and a draft of its opening in
 * the voice of the author, written with two excerpts of the author’s own pages as the only style reference.
 */
import { plainThread, hasJargon } from './scrub';
import type { NodesResult } from './engine';
import { SYSTEM as REPORT_SYSTEM, pagesBlock, type CallFn } from './report-writer';

export interface Fill {
  id: string; kind: 'missing part' | 'ending';
  /** where it goes: right after this chapter of the work (null = after the last) */
  after: number | null; afterTitle: string | null;
  /** a placeholder name, and what it is */
  label: string; order: number; of: number;
  /** the tension this stretch has to reach, from the curve of a story that has to peak and resolve */
  tensionTarget: number;
  cast: string[]; place: string | null;
  /** the open threads this piece is asked to close or advance */
  threads: { kind: string; subject: string; evidence: string[]; weight: number }[];
  /** the position of this piece in the part it belongs to, so the writer knows how much of the part is left */
  note: string;
  readPages: [number, number][];
}
export interface FillPlan { fills: Fill[]; partsFound: { ordinal: number; title: string; page: number }[]; missingParts: number[]; extended: { tension: number[] }; styleSamples: { page: number; why: string }[] }

const ORD: Record<string, number> = { primer: 1, primera: 1, primero: 1, first: 1, segunda: 2, segundo: 2, second: 2, tercera: 3, tercero: 3, tercer: 3, third: 3, cuarta: 4, cuarto: 4, fourth: 4, quinta: 5, quinto: 5, fifth: 5, sexta: 6, sexto: 6, sixth: 6, septima: 7, séptima: 7, septimo: 7, seventh: 7, octava: 8, octavo: 8, eighth: 8 };
const ORD_ES = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava'];
const targetAt = (p: number) => p <= 0.85 ? 22 + 78 * Math.pow(p / 0.85, 1.35) : 100 - 62 * Math.pow((p - 0.85) / 0.15, 1.1);

/** the numbered parts the book declares, wherever its headings are, and the ones it skips */
export function findParts(r: NodesResult) {
  const parts: FillPlan['partsFound'] = [];
  for (const h of r.structure.headings) { const m = h.text.toLowerCase().normalize('NFC').match(/^\s*(\p{L}+)\s+parte\b|^\s*parte\s+(\p{L}+)\b|^\s*(\p{L}+)\s+part\b|^\s*part\s+(\p{L}+)\b/u); const w = m && (m[1] ?? m[2] ?? m[3] ?? m[4]); const o = w ? ORD[w] : undefined; if (o && !parts.some(p => p.ordinal === o)) parts.push({ ordinal: o, title: h.text, page: h.page }); }
  parts.sort((a, b) => a.ordinal - b.ordinal);
  const missing: number[] = []; if (parts.length >= 2) for (let o = parts[0].ordinal; o < parts[parts.length - 1].ordinal; o++) if (!parts.some(p => p.ordinal === o)) missing.push(o);
  return { parts, missing };
}

export function planFills(r: NodesResult, opts: { chaptersPerMissingPart?: number; endingChapters?: number } = {}): FillPlan {
  const cb = r.completion, { parts, missing } = findParts(r), n = r.chapters.length;
  const major = cb.openThreads.filter(t => t.weight >= 0.3 && t.kind !== 'missing chapter');
  const ending = opts.endingChapters ?? Math.max(3, Math.min(5, Math.ceil(major.length / 3) + 1)), perPart = opts.chaptersPerMissingPart ?? 3;
  const total = n + missing.length * perPart + ending;
  const fills: Fill[] = []; const cast = cb.alive.filter(a => a.kind === 'character').map(a => a.name);
  const chapterBefore = (page: number) => { let k = 0; r.chapters.forEach((c, i) => { if (c.pages[0] < page) k = i + 1; }); return k; };
  // a part the book skips goes right before the part that follows it
  let pos = 0;
  for (const o of missing) {
    const next = parts.find(p => p.ordinal > o)!, afterCh = Math.max(1, chapterBefore(next.page)), afterC = r.chapters[afterCh - 1];
    for (let i = 0; i < perPart; i++) { const p = (afterCh + i) / Math.max(1, total - 1); fills.push({ id: `part${o}-${i + 1}`, kind: 'missing part', after: afterCh, afterTitle: afterC?.title ?? null, label: `${T(o)} parte — capítulo ${i + 1} de ${perPart}`, order: ++pos, of: 0, tensionTarget: Math.round(targetAt(p)), cast: cast.slice(0, 4), place: afterC?.events[afterC.events.length - 1]?.place ?? cb.endsAt.place,
      threads: major.filter((_, k) => k % perPart === i).slice(0, 2), note: `El libro numera sus partes y salta de la ${ORD_ES[o - 1] ?? ''} a la ${ORD_ES[o + 1] ?? ''}: falta la ${ORD_ES[o]} parte, entre «${afterC?.title ?? ''}» y «${next.title}».`, readPages: [...(afterC ? [afterC.pages] : []), [next.page, next.page + 1] as [number, number], ...(major[i]?.readPages ?? [])] }); }
  }
  // the ending: the text stops before its climax, so the closing chapters carry it: the tension climbs from where the text stops to the peak, then resolves
  const base0 = Math.max(cb.endsAt.tension, 45), peakAt = Math.max(1, Math.floor(ending * 0.4));
  const endTarget = (i: number) => i < peakAt ? Math.round(base0 + (100 - base0) * (i + 1) / (peakAt + 1)) : i === peakAt ? 100 : Math.round(100 - 65 * (i - peakAt) / Math.max(1, ending - 1 - peakAt));
  for (let i = 0; i < ending; i++) { const last = r.chapters[n - 1];
    fills.push({ id: `end-${i + 1}`, kind: 'ending', after: null, afterTitle: last?.title ?? null, label: i < peakAt ? 'Hacia el clímax' : i === peakAt ? 'Clímax' : i === ending - 1 ? 'Epílogo' : 'Resolución', order: ++pos, of: 0, tensionTarget: endTarget(i), cast: cast.slice(0, 5), place: cb.endsAt.place,
      threads: major.filter((_, k) => k % ending === i).slice(0, 3).concat(i === ending - 1 ? cb.openThreads.filter(t => t.kind === 'tension left high').slice(0, 1) : []), note: `El texto se interrumpe en «${last?.title ?? ''}» (página ${cb.endsAt.page}) con ${cb.openThreads.length} hilos abiertos; este es el ${i + 1}º de ${ending} capítulos de cierre.`, readPages: [cb.endsAt.page > 1 ? [Math.max(1, cb.endsAt.page - 3), cb.endsAt.page] as [number, number] : [1, 1], ...(major[i]?.readPages ?? [])] }); }
  fills.forEach(f => f.of = fills.length);
  // two excerpts of the author as the only style reference: the page of greatest tension and a calm page from the first half
  const pk = r.tension.peaks.length ? r.tension.peaks[Math.floor(r.tension.peaks.length / 2)] : Math.round(r.layers * 0.6);
  const calm = r.tension.curve.filter(c => c.page > (r.structure.body?.[0] ?? 1) + 3 && c.page < r.layers * 0.5).sort((a, b) => a.tension - b.tension)[0]?.page ?? Math.round(r.layers * 0.3);
  const base = r.restructure.target; const ext = [...r.chapters.map(c => c.tension), ...fills.map(f => f.tensionTarget)];
  return { fills, partsFound: parts, missingParts: missing, extended: { tension: ext.length ? ext : base }, styleSamples: [{ page: pk, why: 'su momento de mayor tensión' }, { page: calm, why: 'un tramo tranquilo' }] };
}
function T(o: number) { return ORD_ES[o] ?? String(o); }

const SYSTEM = `Eres un novelista y editor que continúa una novela inacabada respetando por completo su voz, su mundo y sus reglas. Escribes en español.
Reglas:
- Te apoyas SOLO en lo que se te da: el estado de la historia, los hilos abiertos, los personajes vivos y las páginas indicadas. No contradigas hechos establecidos en esas páginas ni inventes personajes principales nuevos.
- Imita el ritmo, el vocabulario y la longitud de frase de los FRAGMENTOS DE ESTILO. Sin florituras que el autor no use.
- Cada pieza debe empujar la tensión hacia el nivel pedido y dejar al lector una pregunta o una consecuencia, no un resumen.`;

export interface FillJobs { id: string; plan: string; draft: (planJson: string) => string }
export interface FillExtras { direction?: string; targetPages?: number; authorBlend?: number }
export function fillPrompts(r: NodesResult, plan: FillPlan, f: Fill, title: string, x: FillExtras = {}): { plan: string; draft: (p: string) => string } {
  const pg = (ranges: [number, number][], cap = 7500) => { const seen = new Set<number>(), out: string[] = []; let used = 0; for (const [a, b] of ranges) for (let p = a; p <= b; p++) { if (seen.has(p) || !r.pageText?.[p - 1]) continue; seen.add(p); const t = r.pageText[p - 1]; if (used + t.length > cap) return out.join('\n\n'); out.push(`[página ${p}]\n${t}`); used += t.length; } return out.join('\n\n'); };
  const style = plan.styleSamples.map(s => `FRAGMENTO DE ESTILO (${s.why}, página ${s.page}):\n${(r.pageText?.[s.page - 1] ?? '').slice(0, 1500)}`).join('\n\n');
  const cb = r.completion;
  const state = { obra: title, palabras: r.words, capitulos: r.chapters.length, dondeSeInterrumpe: cb.endsAt, vivosAlFinal: cb.alive.slice(0, 6), tension: { alFinal: cb.endsAt.tension, pico: cb.endsAt.peak }, mundoVuelveAlOrigen: cb.returnsToStart };
  const per = x.targetPages ? Math.max(1, Math.round(x.targetPages / Math.max(1, plan.fills.length))) : 0;
  const blend = x.authorBlend ?? 0.2, voice = blend <= 0.35 ? 'Imita la voz del autor con la máxima fidelidad: su ritmo, su léxico y sus manías.' : blend >= 0.65 ? 'Mantén la voz del autor pero puedes elevarla: más precisión, más imagen, mejor oído, sin traicionar su estilo.' : 'Mantén la voz del autor y cuida el oficio: pule sin cambiar su manera de contar.';
  const head = `OBRA INACABADA: «${title}» (${r.words.toLocaleString('es')} palabras).\n${x.direction?.trim() ? `\nDIRECCIÓN DEL AUTOR (obligatoria, manda sobre cualquier otra preferencia): ${x.direction.trim().slice(0, 1500)}\n` : ''}\nPIEZA A ESCRIBIR: ${f.label} (${f.order} de ${f.of}). ${f.note}${per ? ` Extensión prevista de esta pieza: unas ${per} páginas (${x.targetPages} en total para terminar la obra); ajusta el número de momentos del plan a esa extensión.` : ''}\nVOZ: ${voice}\nNIVEL DE TENSIÓN QUE DEBE ALCANZAR: ${f.tensionTarget} sobre 100 (la obra termina hoy con ${cb.endsAt.tension}).\nPERSONAJES VIVOS: ${f.cast.join(', ')}. LUGAR: ${f.place ?? 'el último en que estuvo la acción'}.\nHILOS ABIERTOS QUE DEBE CERRAR O AVANZAR:\n${f.threads.map(t => `- ${plainThread(t)}`).join('\n') || '- (ninguno asignado: avanza la trama principal)'}\n\nESTADO DE LA HISTORIA (medido):\n${JSON.stringify(state).slice(0, 2500)}\n\n${style}\n\nPÁGINAS DEL TEXTO QUE DEBES LEER (solo estas):\n${pg(f.readPages)}`;
  return {
    plan: `${head}\n\nTAREA: diseña esta pieza y escribe su comienzo. Responde SOLO con un objeto JSON válido con estas claves, todo en español:\n{"titulo": "título breve en la línea de los títulos de la obra", "funcion": "2-3 frases: qué papel cumple en la estructura y por qué ahora", "beats": ["6 a 8 momentos en orden, cada uno una frase concreta"], "hilos": [{"hilo": "...", "como": "cómo se cierra o avanza"}], "cierre": "con qué pregunta o consecuencia termina la pieza", "continuidad": ["3 a 5 cosas que hay que respetar de lo ya escrito"], "borrador": "el comienzo de esta pieza escrito en la voz del autor, de unas 480 palabras, siguiendo el plan y el estilo de los fragmentos; solo prosa de la novela, sin título ni comentarios, con los saltos de párrafo como \\n\\n"}`,
    draft: (p: string) => `${head}\n\nPLAN APROBADO PARA ESTA PIEZA:\n${p}\n\nTAREA: escribe el comienzo de esta pieza, de unas 480 palabras, siguiendo el plan y el estilo del autor. Solo la prosa de la novela: sin título, sin comentarios ni notas.`,
  };
}

export interface FillText { plan: { titulo: string; funcion: string; beats: string[]; hilos: { hilo: string; como: string }[]; cierre: string; continuidad: string[] } | null; planRaw: string; draft: string }
export function parsePlan(raw: string): (NonNullable<FillText['plan']> & { borrador: string }) | null { const m = raw.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').match(/\{[\s\S]*\}/); if (!m) return null; try { const o = JSON.parse(m[0]); return { borrador: String(o.borrador ?? ''), titulo: String(o.titulo ?? ''), funcion: String(o.funcion ?? ''), beats: (o.beats ?? []).map(String), hilos: (o.hilos ?? []).map((h: any) => ({ hilo: String(h.hilo ?? ''), como: String(h.como ?? '') })), cierre: String(o.cierre ?? ''), continuidad: (o.continuidad ?? []).map(String) }; } catch { return null; } }

/** the plan first, then the draft that follows it; fills run a few at a time */
export async function writeFills(r: NodesResult, plan: FillPlan, call: CallFn, title: string, run: (jobs: (() => Promise<void>)[]) => Promise<void>, extras: FillExtras = {}): Promise<Map<string, FillText>> {
  const out = new Map<string, FillText>();
  await run(plan.fills.map(f => async () => {
    const pr = fillPrompts(r, plan, f, title, extras);
    // a writer that answers with broken JSON or nothing gets a second chance: one retry is cheaper than a hole in the report
    let planRaw = await call({ system: SYSTEM, prompt: pr.plan, max_tokens: 3200 }), parsed = parsePlan(planRaw);
    if (!parsed) { const again = await call({ system: SYSTEM, prompt: pr.plan, max_tokens: 3200 }).catch(() => ''), p2 = parsePlan(again); if (p2 || again.length > planRaw.length) { planRaw = again; parsed = p2; } }
    // a cut answer still holds the draft: take it from the raw text when the JSON did not close
    const draft = parsed?.borrador || (planRaw.match(/"borrador"\s*:\s*"((?:[^"\\]|\\.)*)/)?.[1] ?? '').replace(/\\n/g, '\n').replace(/\\"/g, '"');
    if (parsed) parsed.hilos = (parsed.hilos ?? []).filter(h => h && !hasJargon(`${h.hilo} ${h.como}`));
    out.set(f.id, { plan: parsed ? { titulo: parsed.titulo, funcion: parsed.funcion, beats: parsed.beats, hilos: parsed.hilos, cierre: parsed.cierre, continuidad: parsed.continuidad } : null, planRaw, draft: draft.trim() });
  }));
  return out;
}


/** the page of the completion report that says where the story stops: one call, the model reads the brief and the last pages and writes it */
export function stateJob(r: NodesResult, plan: FillPlan, title: string, x: { direction?: string } = {}): { key: string; system: string; prompt: string; maxTokens: number } {
  const cb = r.completion, pages: [number, number][] = [[Math.max(1, cb.endsAt.page - 4), cb.endsAt.page], ...cb.openThreads.slice(0, 4).flatMap(t => t.readPages)];
  const pg = pagesBlock(r, pages, 9000);
  const dossier = { dondeSeInterrumpe: cb.endsAt, vivosAlFinal: cb.alive.slice(0, 7).map(a => ({ personaje: a.name, lugar: a.place, con: a.with, tono: a.valence, tension: a.tension })), hilosAbiertos: cb.openThreads.slice(0, 10).map(t => plainThread(t)), hilosCerrados: cb.closedThreads.slice(0, 6), mundoVuelveAlOrigen: cb.returnsToStart,
    partesDelLibro: { declaradas: plan.partsFound.map(p => ({ orden: p.ordinal, titulo: p.title, pagina: p.page })), quefalta: plan.missingParts }, propuestasDeMovimiento: r.restructure.proposals.map(p => ({ capitulo: p.title, de: p.from, a: p.to, tras: p.afterTitle, hechos: p.facts })),
    piezasPorEscribir: plan.fills.map(f => ({ n: f.order, tipo: f.kind, etiqueta: f.label, tras: f.afterTitle, tensionPedida: f.tensionTarget, hilos: f.threads.map(t => plainThread(t)) })), tensionEscrita: r.chapters.map(c => c.tension) };
  const spec = `- id "estado", título "Cómo se queda la historia", unas 230 palabras: dónde y cómo se detiene lo escrito (qué está pasando, quién está en escena, con qué tono y qué tensión deja).\n- id "hilos", título "Hilos abiertos", unas 260 palabras: lo que la historia empezó y no cerró, ordenado por lo que más pesa en la obra, explicado como lo haría un lector (no enumeres tipos ni cifras).\n- id "ritmo", título "Ajustes de ritmo antes de seguir", unas 200 palabras: qué capítulos tendrían más fuerza en otro punto y por qué (descarta las propuestas que no tengan sentido narrativo).\n- id "mapa", título "Qué falta", unas 200 palabras: qué partes o capítulos faltan por escribir y qué función cumple cada tramo (el final tiene que llevar la historia a su clímax y resolverla).`;
  return { key: 'completion//state', system: REPORT_SYSTEM('es'), maxTokens: 2300, prompt: `${x.direction?.trim() ? `DIRECCIÓN DEL AUTOR (tenla presente al valorar cómo debe cerrarse la historia): ${x.direction.trim().slice(0, 1500)}\n\n` : ''}OBRA INACABADA: «${title}» (${r.words.toLocaleString('es')} palabras, ${r.chapters.length} capítulos).\n\nPÁGINAS DEL INFORME A ESCRIBIR (en este orden y con estos ids):\n${spec}\n\nDOSSIER (medido sobre la obra):\n${JSON.stringify(dossier).slice(0, 9000)}\n\nPÁGINAS DEL TEXTO QUE DEBES LEER (solo estas):\n${pg.text}` };
}
