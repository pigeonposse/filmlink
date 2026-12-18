/**
 * canonical-style.ts — the user's FIRST reference is the VISUAL CANON.
 *
 * The old pipeline treated the references as three equal peers and flattened
 * them into a consensus ("warm + dramatic + cool = neutral gray") — averaging
 * KILLED the style, and every collection came out looking the same.
 *
 * New model:
 *   • Reference 1 = CANON (weight 1.0). It defines the immutable core: era,
 *     anatomy treatment, line weight, base lighting, dominant palette, unique
 *     signature markers. It is INVIOLABLE across every illustration.
 *   • References 2..N = SATELLITES (weight 0.6). Each is validated AGAINST the
 *     canon: what reinforces it, what complements it (and when to use it), and
 *     what conflicts (→ discarded). Never averaged.
 *   • The result is a blending plan with EXPLICIT provenance ("anatomy from
 *     ref 1, dramatic lighting from ref 2") plus mood→orbit variation rules
 *     (strict / flexible / accentuated) so scenes vary WITHIN the canon.
 *
 * One Claude call does the satellite validation + blending plan; the canon core
 * is distilled from the already-extracted reference DNA (no extra vision cost).
 */

import { callClaudeJSON }   from '@/lib/services/ai-client';
import { langInstruction }  from '@/lib/services/prompt-quality';
import type { ReferenceVisualDNA } from './reference-analysis';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SatelliteInsight {
  filename: string;
  weight: number;                       // 0.6 — inspiration, never canon
  reinforces: string[];                 // aspects that STRENGTHEN the canon
  complementary: { aspect: string; use_when: string }[];  // new but compatible
  conflicts: string[];                  // aspects that clash → discarded
}

export type OrbitLevel = 'strict' | 'flexible' | 'accentuated';

export interface CanonStyle {
  /** INVIOLABLE core, from the user's reference (weight 1.0). */
  immutable: {
    medium: string;                     // "óleo pictórico sin línea visible"
    era: string;
    anatomy: string;                    // how bodies are drawn
    line: string;                       // line treatment
    base_lighting: string;
    palette_dominant: string[];         // 3-5 colours always present (names, not hex)
    finish: string;                     // texture / brushwork / surface
  };
  /** FLEXIBLE latitude the canon tolerates when a scene demands it. */
  flexible: {
    secondary_lighting: string[];       // allowed alternative lighting moods
    mood_intensity: string;
    detail_level: string;
  };
  /** NEVER in any illustration of this collection. */
  forbidden: string[];
  /** Unmistakable markers that make this collection recognisably ITSELF. */
  signature: string[];
  /** Blending plan with explicit provenance — what is taken from where. */
  blend_plan: { component: string; taken_from: string; directive: string }[];
  satellites: SatelliteInsight[];
  /** Scene-mood → how much variation is allowed. */
  orbit_rules: { mood_pattern: string; orbit: OrbitLevel; allowed_shifts: string }[];
  /** WHAT each reference depicts (subject/composition) — used as a CONTENT
   *  FIREWALL: references feed style only; their subjects must not leak into
   *  the generated scene. Order matches the uploaded references (canon first). */
  reference_subjects: string[];
}

// ── Orbit selection (deterministic, used at prompt-build time) ────────────────

const ORBIT_BY_MOOD: { rx: RegExp; orbit: OrbitLevel }[] = [
  { rx: /terror|horror|miedo|p[aá]nico|amenaz|violen|lucha|batalla|ca[oó]s|persecu|tensi[oó]n|fear|tension|action|chaos|dread/i, orbit: 'accentuated' },
  { rx: /asombro|maravilla|descubr|belleza|melanc|triste|amor|wonder|awe|beauty|sorrow|grief|love|intim/i,                        orbit: 'flexible' },
];

export function orbitForMood(mood: string | undefined, tension = 0): OrbitLevel {
  if (tension >= 75) return 'accentuated';
  for (const r of ORBIT_BY_MOOD) if (mood && r.rx.test(mood)) return r.orbit;
  return 'strict';
}

// ── Canon construction ────────────────────────────────────────────────────────

function dnaBrief(d: ReferenceVisualDNA): string {
  return JSON.stringify(d).slice(0, 3500);
}

/**
 * Build the CanonStyle: ref 0 is the canon; the rest are validated against it.
 * `lang` drives the language of the human-readable directives.
 */
export async function buildCanonStyle(
  dna: ReferenceVisualDNA[],
  lang = 'es',
): Promise<CanonStyle> {
  const canonDna = dna[0];
  const sats     = dna.slice(1);

  const result = await callClaudeJSON<CanonStyle>({
    label: 'canonical-style/build',
    max_tokens: 5000,
    prompt: `${langInstruction(lang)}

You are an art director. The USER'S PRIMARY REFERENCE below is the VISUAL CANON
of an illustration collection — it rules, the others orbit it. Do NOT average
styles: averaging kills style.

ABSOLUTE RULE — STYLE, NEVER SUBJECT: the canon describes HOW the reference is
painted, NEVER what it depicts. The collection will illustrate MANY different
scenes (interiors, night, crowds, close-ups) in this style. Therefore:
- No objects, figures, garments or settings in any style field ("crimson as
  accent colour" is style; "a red cape" is subject — FORBIDDEN).
- Palette entries are COLOUR names only, never the objects carrying them.
- Signature markers are technique/light/palette traits, never motifs like
  birds, horses, capes or fields.
- NEVER forbid or require scene types (interior/exterior, day/night, number of
  figures) — that is the story's decision, not the style's.

Instead:

1. Distill the canon's IMMUTABLE core (medium, era, anatomy, line, base
   lighting, dominant palette as colour NAMES, finish) — faithful to the canon
   reference, specific enough that an illustrator could not confuse it with a
   generic style.
2. Validate each SATELLITE against the canon: which of its aspects REINFORCE
   the canon, which are COMPLEMENTARY (new but compatible — say WHEN to use
   them: e.g. "dramatic single-source lighting: use in high-tension scenes"),
   and which CONFLICT (→ discarded, never used).
3. Produce a BLEND PLAN with explicit provenance: for each visual component
   (anatomy, line, lighting, palette, texture, composition), say exactly which
   reference it is taken from and the concrete directive. Components may come
   from satellites ONLY when they reinforce or complement the canon.
4. FORBIDDEN list: styles/finishes ONLY that must never appear (include
   everything conflicting from the satellites, plus obvious enemies of the
   canon medium — e.g. if the canon is painterly oil, forbid flat vector, anime
   cel shading, 3D render look). NEVER forbid subjects or scene types.
5. SIGNATURE: 2-4 unmistakable markers that make this collection recognisable.
6. ORBIT RULES: how much a scene may deviate — 'strict' (calm/expository
   scenes: canon pure), 'flexible' (emotional scenes: secondary lighting +
   intensity), 'accentuated' (high-tension scenes: satellite reinforcements
   allowed, but anatomy/line/medium stay canon).
7. REFERENCE SUBJECTS: for EACH reference (canon first, then satellites), one
   short line describing WHAT it depicts (subject + composition, e.g. "a lone
   armored knight on horseback with a red cape in a stormy field"). This is
   used as a content firewall so the generator copies technique, never subject.

CANON REFERENCE (weight 1.0 — INVIOLABLE):
"""
${dnaBrief(canonDna)}
"""

${sats.map((s, i) => `SATELLITE ${i + 1} (weight 0.6 — inspiration only):\n"""\n${dnaBrief(s)}\n"""`).join('\n\n')}

Return ONLY valid JSON with this exact shape:
{
  "immutable": { "medium": "", "era": "", "anatomy": "", "line": "", "base_lighting": "", "palette_dominant": ["colour names"], "finish": "" },
  "flexible": { "secondary_lighting": [""], "mood_intensity": "", "detail_level": "" },
  "forbidden": [""],
  "signature": [""],
  "blend_plan": [ { "component": "anatomía|línea|iluminación|paleta|textura|composición", "taken_from": "referencia canon | satélite 1 | satélite 2", "directive": "the concrete, paintable instruction" } ],
  "satellites": [ { "filename": "", "weight": 0.6, "reinforces": [""], "complementary": [ { "aspect": "", "use_when": "" } ], "conflicts": [""] } ],
  "orbit_rules": [ { "mood_pattern": "calma/exposición", "orbit": "strict", "allowed_shifts": "" }, { "mood_pattern": "emoción/asombro", "orbit": "flexible", "allowed_shifts": "" }, { "mood_pattern": "tensión/terror/acción", "orbit": "accentuated", "allowed_shifts": "" } ],
  "reference_subjects": ["what the canon reference depicts", "what satellite 1 depicts", "what satellite 2 depicts"]
}`,
  });

  // Fill satellite filenames/weights if the model dropped them.
  result.satellites = (result.satellites ?? []).map((s, i) => ({
    ...s,
    filename: s.filename || (sats[i] as { filename?: string } | undefined)?.filename || `satélite ${i + 1}`,
    weight: 0.6,
  }));
  return result;
}
