/**
 * world-builder.ts — Stage 3: the WORLD CONSTRUCTOR (semantic-constraint engine).
 *
 * Pipeline:  [Inputs de la obra] → Vector [G,E,B,T] → Matriz de ponderación →
 *            Filtro de exclusión (zero-gating) → Grafo de propagación → Biblia Visual
 *
 * Core principles:
 *  • Does NOT copy references — makes a CONGLOMERATE → one OWN concept per block.
 *  • "Regla de tres" per block: reference-coverage × novel-importance.
 *  • PHOTOS are concept sources only; OUTPUT is ALWAYS illustration, never photo.
 *  • Weighting matrix deactivates irrelevant blocks (saves tokens / avoids noise).
 *  • Zero-gating blocks anachronistic materials/energy/light (reference-aware).
 *  • Dependency graph: foundational blocks constrain subordinate ones (cascade).
 */

import { callClaude }      from '@/lib/services/ai-client';
import { parseJSON }       from '@/lib/utils/parse-json';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import type { ReferenceVisualDNA } from './reference-analysis';
import type { ReferenceConsensus } from './reference-similarity';
import { normalizeGenre, conditionTaxonomy, weightedTaxonomyToPrompt } from './world-taxonomy';
import { inferEraTier, buildGate } from './world-gating';
import type { EraTier } from './world-gating';
import type { ProductionPalette } from './palette-engine';
import { synthesizeSignature } from '@/lib/illustration/style-synthesis';
import type { StyleSignature } from '@/lib/illustration/style-synthesis';

export interface WorkProfile {
  title: string;
  genre: string;
  tone: string;
  summary: string;
  settings: { name: string; description: string }[];
  characters: { name: string; description: string }[];
}

export interface NamedVisual { name: string; visual: string }

/** [G, E, B, T] — the contextual initialization vector. */
export interface ContextVector {
  G: string;   // narrative genre
  E: EraTier;  // technological era / time-line
  B: string;   // biome / environment
  T: string;   // emotional tone
}

export interface WorldCategoryCoverage {
  id: string;
  title: string;
  prior_weight: number;        // genre matrix prior (0-100)
  novel_importance: number;    // AI-refined importance in THIS work (0-100)
  reference_coverage: number;  // how much the references conceptually define it (0-100)
  status: 'defined' | 'partial' | 'missing';
  priority: 'alta' | 'media' | 'baja';
  unified_concept: string;     // the system's OWN unified concept (conglomerate / invented)
}

export interface GateInfo {
  tier: string;
  allowed_materials: string;
  allowed_energy: string;
  allowed_lighting: string;
  forbidden: string[];
  unlocked: string[];
  note: string;
}

export interface WorldBible {
  output_mandate: string;            // always illustration
  context_vector: ContextVector;
  gate: GateInfo;
  deactivated_blocks: string[];      // blocks omitted (below the weight threshold)

  unified_style: string;
  unified_palette: { hex: string; name: string; role: string }[];
  production_palette?: ProductionPalette;  // exact master palette (60-30-10 + shadows/lights/complementary + neutrals)
  lighting_rules: string;
  atmosphere_rules: string;
  era_tech_rules: string;
  character_design_language: string;
  photo_handling: string;

  coverage_map: WorldCategoryCoverage[];
  overall_reference_coverage: number;
  drawn_from_references: string[];
  invented_to_complete: string[];

  settings_design: NamedVisual[];
  character_designs: NamedVisual[];
  consistency_rules: string[];
  summary: string;
  style_signature?: StyleSignature;   // synthetic, non-copyable style fingerprint
  raw_ok: boolean;
}

function compressRefs(refs: ReferenceVisualDNA[]): string {
  return refs.filter(r => r.raw_ok).map(r =>
    `REF ${r.index + 1} (${r.filename ?? ''}) medio=[${r.style.medium}${r.style.is_photo ? ' ⚠FOTO→solo concepto' : ''}] ` +
    `estilo=[línea ${r.style.line_weight}/100; anat ${r.style.anatomy_realism}/100; ${r.style.finish}; ${r.style.texture}] ` +
    `paleta=[${r.palette.colors.map(c => `${c.name} ${c.hex} ${c.weight}%`).join(', ')}; ${r.palette.harmony}; temp ${r.palette.temperature_value}] ` +
    `personaje=[${r.character.present ? `${r.character.body_language}; ${r.character.passive_design}` : 'ninguno'}] ` +
    `ambiente=[${r.atmosphere.air_density}; ${r.atmosphere.emotional_tone}] luz=[${r.lighting.quality}; ${r.lighting.direction}] ` +
    `era=[${r.era_tech.setting_type}; ${r.era_tech.materials}] destacado=[${r.standout_elements.map(e => `${e.element} ${e.weight}%`).join(', ')}]`,
  ).join('\n');
}

export async function buildWorld(
  refs: ReferenceVisualDNA[],
  consensus: ReferenceConsensus,
  work: WorkProfile,
  language: string,
  masterPalette?: ProductionPalette,
): Promise<WorldBible> {
  // ── Vector de inicialización contextual [G, E, B, T] ──────────────────────────
  const G = normalizeGenre(`${work.genre} ${work.summary} ${work.tone}`);
  const E = inferEraTier(`${work.summary} ${work.settings.map(s => s.name + ' ' + s.description).join(' ')} ${work.genre}`);
  const B = work.settings.map(s => s.name).slice(0, 6).join(', ') || 'no especificado';
  const vector: ContextVector = { G, E, B, T: work.tone || 'no especificado' };

  // ── Matriz de ponderación → activos (ordenados por grafo) + inactivos ─────────
  const { active, inactive } = conditionTaxonomy(G);
  const taxonomyBlock = weightedTaxonomyToPrompt(active);
  const deactivated_blocks = inactive.map(w => w.block.title);

  // ── Zero-gating por época, reference-aware ─────────────────────────────────────
  const refMaterials = refs.filter(r => r.raw_ok).flatMap(r => [r.era_tech.materials, r.era_tech.setting_type, ...r.standout_elements.map(e => e.element)]);
  const gate = buildGate(E, refMaterials);

  const anyPhoto = refs.some(r => r.raw_ok && r.style.is_photo);
  const refsBlock = compressRefs(refs);
  const consensusBlock =
    `cohesión ${consensus.cohesion}/100; temperatura ${consensus.dominant_temperature}; línea media ${consensus.avg_line_weight}/100; ` +
    `realismo anatómico ${consensus.avg_anatomy_realism}/100; mundo común "${consensus.common_setting_type}"; armonía "${consensus.common_harmony}"; ` +
    `paleta compartida [${consensus.shared_palette.map(c => `${c.name} ${c.hex}`).join(', ')}]; divergencias [${consensus.divergences.join(' | ') || 'ninguna'}]`;

  const settingsBlock   = work.settings.map(s => `- ${s.name}: ${s.description}`).join('\n') || '(ninguno)';
  const charactersBlock = work.characters.map(c => `- ${c.name}: ${c.description}`).join('\n') || '(ninguno)';
  const orderList = active.map(w => w.block.id).join(' → ');

  const paletteBlock = masterPalette ? `
MASTER PALETTE (deterministic — extracted from the references by pixel K-Means and weighted by the novel). USE THESE EXACT COLOURS as the authoritative palette; do NOT invent new colours, only assign their roles and use tints/shades of them. Temperature: ${masterPalette.temperature}.
- DOMINANT (60% — atmosphere/background): ${masterPalette.roles.dominant.hex}
- SECONDARY (30% — characters/architecture): ${masterPalette.roles.secondary.hex}
- ACCENT (10% — focal spark): ${masterPalette.roles.accent.hex}
- Editorial neutrals: ink (rich black) ${masterPalette.neutrals.ink.hex}, paper ${masterPalette.neutrals.paper.hex}
- Production per base [base → Shadow/Light/Complementary]: ${masterPalette.bases.map(b => `${b.base.hex} → S:${b.shadow.hex} L:${b.light.hex} C:${b.complementary.hex}`).join('  |  ')}
` : '';

  const prompt = `${qualityPreamble(language)}

You are the most advanced world-building art director for ILLUSTRATED books. Build ONE unified illustrated world for "${work.title}" by resolving a constraint engine.

ABSOLUTE RULES:
1. OUTPUT IS ALWAYS ILLUSTRATION — never photography. If a reference is a PHOTO, use it ONLY as a concept source (wardrobe, location, props, materials); translate it into the illustrated style. Never reproduce a photo.
2. DO NOT COPY the references. From ALL reference instances make a CONGLOMERATE → a single OWN unified concept per block, in the unified style. (Several reference ships → ONE original ship fusing their best traits.)
3. REGLA DE TRES per block: weigh reference_coverage (how much the references conceptually define it) against novel_importance (how much THIS work needs it). Where coverage is low but importance high → INVENT it, coherent with the references.

CONTEXT VECTOR [G,E,B,T]:
- G (género): ${vector.G}
- E (época/tecnología): ${vector.E}
- B (bioma/entorno): ${vector.B}
- T (tono): ${vector.T}

ZERO-GATING (era ${gate.tier}) — HARD COHERENCE FILTER:
- ALLOWED materials: ${gate.allowed_materials}
- ALLOWED energy: ${gate.allowed_energy}
- ALLOWED lighting: ${gate.allowed_lighting}
- FORBIDDEN (anachronistic — never introduce): ${gate.forbidden.join(', ') || 'none'}
- UNLOCKED by references (deliberate hybrid — allowed): ${gate.unlocked.join(', ') || 'none'}
- ${gate.note}
${paletteBlock}
DEPENDENCY GRAPH — resolve blocks IN THIS ORDER, and propagate decisions forward (materials, palette and shape language chosen in an earlier block become MANDATORY parameters for the later blocks, so clothing, buildings and tools share one logic of origin):
${orderList}

GENRE-WEIGHTED WORLD BLOCKS (already filtered; the prior weight guides depth — refine it with the novel):
${taxonomyBlock}

(A) REFERENCE VISUAL DNA${anyPhoto ? ' (⚠ contains photos → concept only)' : ''}:
${refsBlock}

(B) REFERENCE CONSENSUS:
${consensusBlock}

(C) THE WORK — "${work.title}" (${work.genre}); tone: ${work.tone}
Summary: ${work.summary}
Settings:
${settingsBlock}
Characters:
${charactersBlock}

Return ONLY valid JSON (no markdown), specific to THIS work + THESE references, RESPECTING the gate and resolving in dependency order:
{
  "output_mandate": "illustration",
  "unified_style": "the single coherent ILLUSTRATION style for everything — concrete; never photographic",
  "unified_palette": [ { "hex": "#RRGGBB", "name": "name", "role": "use in the world" } ... 5-7 ],
  "lighting_rules": "lighting approach (must respect allowed lighting)",
  "atmosphere_rules": "atmospheric language consistent with the work",
  "era_tech_rules": "the world's tech/era and materials, respecting the gate (and any reference-unlocked hybrids)",
  "character_design_language": "shared rules for how characters are designed",
  "photo_handling": "${anyPhoto ? 'how photo reference(s) were used as concept only and translated to illustration' : 'no photo references'}",
  "coverage_map": [
    { "id": "block id", "title": "block title", "novel_importance": 0-100, "reference_coverage": 0-100, "status": "defined|partial|missing", "priority": "alta|media|baja", "unified_concept": "the OWN unified concept for this block, consistent with earlier blocks in the dependency order and the gate" }
    ... one per block listed above, IN THE DEPENDENCY ORDER
  ],
  "overall_reference_coverage": 0-100,
  "drawn_from_references": ["what was taken (as concept) from the references", "..."],
  "invented_to_complete": ["what was invented to complete the world and why it stays coherent", "..."],
  "settings_design": [ { "name": "a work setting", "visual": "concrete illustrated spec" } ... per major setting ],
  "character_designs": [ { "name": "a work character", "visual": "build, face, costume, palette accents — illustrated" } ... main cast ],
  "consistency_rules": ["a hard rule every illustration must obey", "..."],
  "summary": "2-3 sentences describing the resulting unified illustrated world"
}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw = await callClaude({ prompt, max_tokens: 20000 });
      const p = parseJSON<Partial<WorldBible>>(raw);
      if (p && (p.unified_style || p.coverage_map)) {
        // attach prior weights to coverage entries
        const priorById = new Map(active.map(w => [w.block.id, w.weight]));
        const coverage = (p.coverage_map ?? []).map(m => ({
          id: m.id ?? '', title: m.title ?? '',
          prior_weight: priorById.get(m.id ?? '') ?? 0,
          novel_importance: typeof m.novel_importance === 'number' ? m.novel_importance : 0,
          reference_coverage: typeof m.reference_coverage === 'number' ? m.reference_coverage : 0,
          status: (m.status as WorldCategoryCoverage['status']) ?? 'missing',
          priority: (m.priority as WorldCategoryCoverage['priority']) ?? 'media',
          unified_concept: m.unified_concept ?? '',
        }));
        return {
          output_mandate: 'illustration',
          context_vector: vector,
          gate,
          deactivated_blocks,
          unified_style:              p.unified_style ?? '',
          // If a deterministic master palette exists, it is authoritative (exact hex).
          unified_palette: masterPalette ? [
            { hex: masterPalette.roles.dominant.hex,  name: 'Dominante', role: '60% — atmósfera / fondo' },
            { hex: masterPalette.roles.secondary.hex, name: 'Secundario', role: '30% — personajes / arquitectura' },
            { hex: masterPalette.roles.accent.hex,    name: 'Acento',     role: '10% — punto focal' },
            { hex: masterPalette.neutrals.ink.hex,    name: 'Tinta',      role: 'línea / entintado (rich black)' },
            { hex: masterPalette.neutrals.paper.hex,  name: 'Papel',      role: 'fondo / brillos (blanco hueso)' },
          ] : (p.unified_palette ?? []),
          production_palette:         masterPalette,
          lighting_rules:             p.lighting_rules ?? '',
          atmosphere_rules:           p.atmosphere_rules ?? '',
          era_tech_rules:             p.era_tech_rules ?? '',
          character_design_language:  p.character_design_language ?? '',
          photo_handling:             p.photo_handling ?? '',
          coverage_map:               coverage,
          overall_reference_coverage: typeof p.overall_reference_coverage === 'number' ? p.overall_reference_coverage : 0,
          drawn_from_references:      p.drawn_from_references ?? [],
          invented_to_complete:       p.invented_to_complete ?? [],
          settings_design:            p.settings_design ?? [],
          character_designs:          p.character_designs ?? [],
          consistency_rules:          p.consistency_rules ?? [],
          summary:                    p.summary ?? '',
          style_signature:            synthesizeSignature(refs),
          raw_ok:                     true,
        };
      }
      console.error(`[world-builder] attempt ${attempt}: parse failed. First 600:`, raw.slice(0, 600));
    } catch (err) {
      console.error(`[world-builder] attempt ${attempt} failed:`, (err as Error).message);
      if (attempt === 2) break;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return {
    output_mandate: 'illustration', context_vector: vector, gate, deactivated_blocks,
    unified_style: '', unified_palette: [], lighting_rules: '', atmosphere_rules: '',
    era_tech_rules: '', character_design_language: '', photo_handling: '',
    coverage_map: [], overall_reference_coverage: 0, drawn_from_references: [], invented_to_complete: [],
    settings_design: [], character_designs: [], consistency_rules: [], summary: '',
    style_signature: synthesizeSignature(refs), raw_ok: false,
  };
}
