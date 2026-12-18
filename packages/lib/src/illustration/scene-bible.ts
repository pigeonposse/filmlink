/**
 * scene-bible.ts — PER-POINT illustration bibles (the anti-agglutination engine).
 *
 * The old pipeline built ONE global world bible and applied it identically to
 * every illustration, so the AI mixed everything (a desert scene leaking a ship,
 * the enemy dressed like the heroes, a smile in a grotesque scene).
 *
 * This module fixes that. For a work the user wants illustrated N times:
 *   1. selectIllustrationPoints — pick the N strongest moments, BALANCED across
 *      the work so they are not clustered in one act.
 *   2. buildSceneBibles — build ONE bible PER point. Each bible decides, for that
 *      point only: what happens, its tension/mood, its OWN scenario (and what the
 *      scenario explicitly is NOT), which characters appear with role-faithful
 *      appearance and the emotion they must show HERE, and a CRIBA of which
 *      elements of the universal world bible are allowed in and which are not.
 *   3. tonal purity — if the work's dominant tone is serious/dark, every trace of
 *      humour/levity is excluded so it can't contaminate the image.
 *
 * The universal WorldBible stays only as BACKGROUND coherence (style + palette +
 * consistency). The PRIMARY reference for each illustration is its own SceneBible.
 */

import { callClaude } from '@/lib/services/ai-client';
import { parseJSON }  from '@/lib/utils/parse-json';
import type { WorldBible } from '@/lib/extraction/world-builder';

// ── Types ─────────────────────────────────────────────────────────────────────

/** A candidate moment to illustrate, with its position along the work (0..1). */
export interface RawPoint {
  title: string;
  description: string;
  tension: number;    // 0-100 dramatic intensity
  position: number;   // 0 (start) .. 1 (end) — where it falls in the work
  reference?: string; // page/section tag for labelling
  chunkIndex?: number; // which extraction chunk it came from (→ exact passage)
}

export interface SceneCharacter {
  name: string;
  role: string;        // protagonista / enemigo / aliado / secundario …
  appearance: string;  // role-faithful look (the enemy is NOT dressed like the heroes)
  emotion: string;     // the emotion THIS character shows in THIS moment
}

/** The bible of a single illustration point — its authoritative reference. */
export interface SceneBible {
  title: string;
  what_happens: string;          // exactly what is depicted in this moment
  tension: number;               // 0-100
  mood: string;                  // dominant emotion of the moment
  scenario: {
    primary: string;             // the ONE setting of this point (e.g. "arid desert at dusk")
    excluded: string[];          // settings that must NOT appear (e.g. ["space", "spaceship", "jungle"])
  };
  characters: SceneCharacter[];  // only the characters present in THIS point
  included_elements: string[];   // criba: which world elements ARE allowed here
  excluded_elements: string[];   // criba: which world elements are NOT allowed here
}

// ── 1. Balanced point selection ────────────────────────────────────────────────

/**
 * Pick `count` points, strongest first BUT spread across the work so the
 * illustrations are not bunched in one section. The work is divided into `count`
 * equal segments; the highest-tension point in each segment is chosen. Empty
 * segments are back-filled with the strongest remaining points.
 */
export function selectIllustrationPoints(points: RawPoint[], count: number): RawPoint[] {
  if (count <= 0 || points.length === 0) return [];
  if (points.length <= count) return [...points].sort((a, b) => a.position - b.position);

  const chosen = new Set<RawPoint>();
  const result: RawPoint[] = [];

  // One strongest point per evenly-spaced segment.
  for (let seg = 0; seg < count; seg++) {
    const lo = seg / count, hi = (seg + 1) / count;
    const inSeg = points.filter(p => !chosen.has(p) && p.position >= lo && (p.position < hi || (seg === count - 1 && p.position <= hi)));
    if (inSeg.length === 0) continue;
    const best = inSeg.reduce((a, b) => (b.tension > a.tension ? b : a));
    chosen.add(best); result.push(best);
  }

  // Back-fill any shortfall (segments that were empty) with the strongest leftovers.
  if (result.length < count) {
    const leftover = points.filter(p => !chosen.has(p)).sort((a, b) => b.tension - a.tension);
    for (const p of leftover) { if (result.length >= count) break; chosen.add(p); result.push(p); }
  }

  return result.sort((a, b) => a.position - b.position);
}

// ── 2. Per-point bibles (with criba + tonal purity) ────────────────────────────

/** Heuristic: is the work's dominant tone serious/dark (→ no humour allowed)?
 *  Checks the GENRE (context_vector.G) too — a work classified "horror" is
 *  serious even if its theme words don't match the tone regex. */
function isSeriousTone(world: WorldBible, workTone: string): boolean {
  const t = `${world.context_vector?.G ?? ''} ${world.context_vector?.T ?? ''} ${workTone}`.toLowerCase();
  return /serio|sombr|oscur|tr[aá]gic|grave|dram|tens|terror|horror|thriller|suspense|misterio|triste|melanc|grotesc|violent|b[eé]lic|noir|opres|claustro|angust|f[uú]nebr|ominos|siniestr|macabr|inquietant|amenaz|dark|grim|bleak|sombre|tragic|tense|violent|somber|creepy|eerie/.test(t);
}

/** Compact description of the universal world bible, used as the criba menu. */
function worldMenu(world: WorldBible): string {
  const sets  = world.settings_design.map(s => `${s.name}: ${s.visual}`).slice(0, 12);
  const chars = world.character_designs.map(c => `${c.name}: ${c.visual}`).slice(0, 12);
  const blocks = world.coverage_map.map(b => `${b.title} (${b.unified_concept})`).slice(0, 12);
  return [
    sets.length  ? `SETTINGS: ${sets.join(' | ')}`   : '',
    chars.length ? `CHARACTERS: ${chars.join(' | ')}` : '',
    blocks.length ? `CONCEPT BLOCKS: ${blocks.join(' | ')}` : '',
    world.gate?.forbidden?.length ? `ALREADY FORBIDDEN BY ERA GATE: ${world.gate.forbidden.join(', ')}` : '',
  ].filter(Boolean).join('\n');
}

/**
 * Build one SceneBible per selected point. Each call sees ONLY its point + the
 * universal world as a menu, and decides the criba for that point alone.
 * Runs sequentially (concurrency 1) to respect the provider rate limit.
 */
export async function buildSceneBibles(
  points: RawPoint[],
  world: WorldBible,
  workTone: string,
  lang = 'es',
  onProgress?: (msg: string, pct: number) => void,
): Promise<SceneBible[]> {
  const serious = isSeriousTone(world, workTone);
  const menu = worldMenu(world);
  const bibles: SceneBible[] = [];

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    onProgress?.(`Creando la biblia de la ilustración ${i + 1} de ${points.length}…`, Math.round((i / points.length) * 100));

    const prompt = `Eres un director de arte. Vas a definir la BIBLIA de UNA SOLA ilustración. Esta biblia es la referencia PRINCIPAL de esa imagen; el mundo global es solo coherencia de fondo. Responde en ${lang}.

MOMENTO A ILUSTRAR (lo único que se dibuja aquí):
Título: ${p.title}
Qué ocurre: ${p.description}
Tensión dramática: ${Math.round(p.tension)}/100

INSTANTE ATÓMICO: congela UN SOLO segundo de este momento (el de máxima fuerza visual). No dibujes lo que pasa antes ni después.
ESTOS OTROS MOMENTOS SE ILUSTRAN POR SEPARADO — sus elementos NO pueden aparecer aquí: ${points.filter((_, j) => j !== i).map(o => o.title).join('; ') || '(ninguno)'}.

MENÚ DEL MUNDO GLOBAL (de aquí haces una CRIBA: NO todo es válido para este momento):
${menu}

UN SOLO INSTANTE (lo más importante):
- Una ilustración es UN ÚNICO FOTOGRAMA CONGELADO. Identifica el INSTANTE de máxima potencia visual dentro de este momento y dibuja SOLO eso.
- Prohibido mezclar acciones que ocurren ANTES o DESPUÉS, aunque sean segundos más tarde. Si el instante es "una visión en el baño", la imagen es ÚNICAMENTE el personaje en el baño teniendo la visión — NADA de lo que hace después (mirar un mapa, reunir a sus soldados, salir). Eso pertenece a OTRO instante y va a excluded.
- Solo lo que está FÍSICAMENTE presente en ese segundo concreto: ese lugar, esos personajes, esos objetos. Si dudas si algo está en ese instante exacto → fuera.

REGLAS DE LA CRIBA:
- El ESCENARIO de este instante es UNO solo. Si aquí hay desierto, el escenario es el desierto — NO el espacio, NO una nave, NO una selva. Nombra el escenario y lista explícitamente los que NO deben aparecer.
- Los PERSONAJES: incluye solo los presentes en ESE instante exacto. Cada uno con la apariencia fiel a su ROL (el enemigo NO viste como los héroes) y con la EMOCIÓN real de esta escena. Personajes que aparecen antes/después pero no en este instante → excluded ("X no está presente en este instante").
- Coge del menú global solo los elementos que de verdad están en ese instante (included). Todo lo demás va a excluded para que no contamine.
${serious ? '- TONO SERIO/DURO: esta obra es grave. Excluye TODO rastro de humor, ternura, comicidad o ligereza. Nada de sonrisas ni gestos amables si la escena no es genuinamente feliz.' : ''}

Devuelve SOLO un objeto JSON válido (sin markdown). En los textos NO uses códigos de color (#hex), ni medidas (px), ni puntuaciones tipo 20/100 — describe en palabras, no en datos técnicos:
{
  "title": "${p.title.replace(/"/g, "'")}",
  "what_happens": "1-2 frases: EXACTAMENTE el único instante que se ve en la imagen",
  "tension": ${Math.round(p.tension)},
  "mood": "la emoción dominante del momento",
  "scenario": { "primary": "el ÚNICO escenario de este momento, concreto", "excluded": ["escenarios que NO deben aparecer"] },
  "characters": [ { "name": "", "role": "protagonista/enemigo/aliado/...", "appearance": "vestimenta y diseño fieles a su rol", "emotion": "su emoción aquí" } ],
  "included_elements": ["elementos del menú global válidos AQUÍ"],
  "excluded_elements": ["elementos del menú global que NO entran aquí"${serious ? ', "humor", "ternura", "comicidad", "ligereza"' : ''}]
}`;

    bibles.push(await generateValidatedBible(p, prompt, serious, i + 1));
  }

  return bibles;
}

// ── Validated generation: retry on truncation/mixture, NEVER fail silently ─────

/** Critical fields without which a bible cannot drive an illustration. */
function missingCriticalFields(b: SceneBible): string[] {
  const missing: string[] = [];
  if (!b.what_happens?.trim())       missing.push('what_happens');
  if (!b.scenario?.primary?.trim())  missing.push('scenario.primary');
  if (!b.mood?.trim())               missing.push('mood');
  return missing;
}

/**
 * Temporal-mixture detector: if the frozen moment narrates transitions
 * ("luego", "después", "se transforma en"...), the bible is merging several
 * moments into one frame — exactly the bug this module exists to prevent.
 */
function hasTemporalMixture(b: SceneBible): boolean {
  const t = `${b.what_happens ?? ''} ${b.scenario?.primary ?? ''}`;
  return [
    /\b(luego|despu[eé]s|m[aá]s tarde|a continuaci[oó]n|mientras tanto|al mismo tiempo|simult[aá]neamente|then|later|afterwards|meanwhile)\b/i,
    /\b(transformaci[oó]n de|se transforma en|pasa de .{3,40} a|momento anterior|momento posterior|de .{3,30} a lucha|giro de)\b/i,
  ].some(rx => rx.test(t));
}

async function generateValidatedBible(
  p: RawPoint, basePrompt: string, serious: boolean, n: number,
): Promise<SceneBible> {
  // Attempt 1 normal → attempt 2 with room to breathe → attempt 3 re-freeze.
  const attempts: { max_tokens: number; extra: string }[] = [
    { max_tokens: 3500, extra: '' },
    { max_tokens: 5000, extra: '\nIMPORTANTE: tu respuesta anterior llegó truncada o malformada. Sé más compacto en los textos, pero devuelve el JSON COMPLETO y válido.' },
    { max_tokens: 5000, extra: '\nCORRECCIÓN OBLIGATORIA: tu biblia anterior mezclaba varios momentos (usaba transiciones como "luego", "se transforma en"). RE-CONGELA: elige el único segundo de máxima fuerza visual y descríbelo en presente, sin narrar ningún cambio de estado ni lo que ocurre antes o después.' },
  ];

  let last: SceneBible | null = null;
  for (let a = 0; a < attempts.length; a++) {
    let parsed: SceneBible | null = null;
    try {
      const raw = await callClaude({ prompt: basePrompt + attempts[a].extra, max_tokens: attempts[a].max_tokens });
      parsed = parseJSON<SceneBible>(raw);
      if (!parsed || !parsed.scenario) {
        recordRejection(p, 'truncated_or_malformed', `attempt ${a + 1}: ${raw.length} chars, JSON inválido`);
        console.error(`[scene-bible] ⚠️ punto ${n} intento ${a + 1}: respuesta truncada/malformada (${raw.length} chars) — reintentando`);
        continue;
      }
    } catch (err) {
      recordRejection(p, 'api_error', (err as Error).message);
      console.error(`[scene-bible] ⚠️ punto ${n} intento ${a + 1} API falló:`, (err as Error).message);
      continue;
    }

    const missing = missingCriticalFields(parsed);
    if (missing.length) {
      recordRejection(p, 'missing_fields', missing.join(', '));
      console.error(`[scene-bible] ⚠️ punto ${n} intento ${a + 1}: faltan campos críticos [${missing.join(', ')}] — reintentando`);
      last = parsed;
      continue;
    }
    if ((parsed.characters ?? []).length === 0) {
      console.warn(`[scene-bible] punto ${n}: biblia sin personajes — la imagen no podrá anclar apariencias/roles`);
    }

    if (hasTemporalMixture(parsed)) {
      recordRejection(p, 'temporal_mixture', parsed.what_happens?.slice(0, 120) ?? '');
      console.error(`[scene-bible] 🚨 punto ${n} intento ${a + 1}: MEZCLA TEMPORAL detectada ("${parsed.what_happens?.slice(0, 90)}…") — pidiendo re-congelado`);
      last = parsed;
      // Jump straight to the re-freeze attempt if we are not there yet.
      if (a < 2) { a = 1; continue; }
      continue;
    }

    if (serious) {
      const humour = ['humor', 'ternura', 'comicidad', 'ligereza', 'whimsy', 'cute'];
      parsed.excluded_elements = [...new Set([...(parsed.excluded_elements ?? []), ...humour])];
    }
    return parsed;
  }

  // All attempts failed. Prefer the last parseable bible (even imperfect) over
  // the minimal fallback, and say so LOUDLY — this path degrades the image.
  if (last) {
    console.error(`[scene-bible] ❌ punto ${n}: agotados los reintentos — usando la última biblia imperfecta (la imagen puede mezclar momentos)`);
    if (serious) last.excluded_elements = [...new Set([...(last.excluded_elements ?? []), 'humor', 'ternura', 'comicidad', 'ligereza'])];
    return last;
  }
  recordRejection(p, 'fallback_minimal', 'sin ninguna respuesta parseable');
  console.error(`[scene-bible] ❌ punto ${n}: SIN biblia válida — usando fallback mínimo (imagen SIN instante congelado ni personajes)`);
  return fallbackBible(p, serious);
}

// ── Telemetry: rejection log for post-run analysis ──────────────────────────────

export interface SceneBibleRejection {
  pointTitle: string;
  reason: 'truncated_or_malformed' | 'missing_fields' | 'temporal_mixture' | 'api_error' | 'fallback_minimal';
  detail: string;
  timestamp: number;
}

const rejectionLog: SceneBibleRejection[] = [];

function recordRejection(p: RawPoint, reason: SceneBibleRejection['reason'], detail: string) {
  rejectionLog.push({ pointTitle: p.title, reason, detail, timestamp: Date.now() });
}

/** Post-run analysis: if most rejections are temporal_mixture, the extraction
 *  granularity is still too coarse (see getOptimalChunkWords in extract.ts). */
export function getSceneBibleTelemetry(): SceneBibleRejection[] {
  return [...rejectionLog];
}

/** A minimal bible if the AI call fails — still per-point, never global. */
function fallbackBible(p: RawPoint, serious: boolean): SceneBible {
  return {
    title: p.title,
    what_happens: p.description,
    tension: Math.round(p.tension),
    mood: serious ? 'grave, tenso' : 'neutro',
    scenario: { primary: p.description, excluded: [] },
    characters: [],
    included_elements: [],
    excluded_elements: serious ? ['humor', 'ternura', 'comicidad', 'ligereza'] : [],
  };
}
