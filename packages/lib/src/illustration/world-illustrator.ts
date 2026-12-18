/**
 * world-illustrator.ts — the unified ILLUSTRATION GENERATOR.
 *
 * Consumes the WorldBible (+ its master ProductionPalette) and produces the final
 * illustrations. It is PROMPT-DRIVEN from the distilled world (never a blind dump
 * of the references): the references were already turned into ONE coherent concept
 * + exact palette, so each illustration is generated from that concept, staying
 * on-model and ALWAYS as an illustration (never a photograph).
 *
 * Works for any work (novel, poetry, …): the caller supplies the briefs (what to
 * illustrate); the look comes entirely from the WorldBible.
 */

import sharp from 'sharp';
import {
  renderWithKrea, renderWithFlux2, renderWithRecraftV4, renderWithAnimagineXL,
  renderWithIdeogram, renderWithFlux2Flex, renderWithFluxKontext,
  renderWithProteus, renderWithAnythingV4, renderWithMirageGhibli,
  briaIncreaseResolution, hdUpscaleFactorFor,
} from '@/lib/pipeline/image-client';
import { callClaudeJSON, callGpt5VisionJSON } from '@/lib/services/ai-client';
import { referencesForScene, registerIllustration, createIndex, type CarriedReferences, type VisualReferenceIndex } from './visual-reference-index';
import type { WorldBible } from '@/lib/extraction/world-builder';
import type { SceneBible } from './scene-bible';
import { orbitForMood } from '@/lib/extraction/canonical-style';
import type { CanonStyle } from '@/lib/extraction/canonical-style';
import type { SceneFacts } from './scene-extraction';
import type { VisualConcept } from './concept-generator';
import type { SegmentWeight } from './segment-weights';

export type AspectRatio = '1:1' | '16:9' | '9:16' | '3:4' | '4:3' | '2:3' | '3:2';

// A3 at 300 DPI — print-ready dimensions (px).
const A3_PORTRAIT  = { w: 3508, h: 4961 };
const A3_LANDSCAPE = { w: 4961, h: 3508 };
const A3_SQUARE    = { w: 4500, h: 4500 };

function a3For(aspect: AspectRatio): { w: number; h: number } {
  if (aspect === '1:1') return A3_SQUARE;
  const [a, b] = aspect.split(':').map(Number);
  return a < b ? A3_PORTRAIT : A3_LANDSCAPE; // portrait if width:height < 1
}

/**
 * Bring a generated image to TRUE A3 @300 DPI print quality:
 *   generation → Bria Increase-Resolution ×2/×4 (real HD super-resolution that
 *   adds genuine pixels, never a stretch) → Lanczos resize to the EXACT A3 pixel
 *   dimensions → print optimisation (slight contrast up, saturation down to
 *   counter printer over-saturation, capture-sharpen) → JPEG q95 with the 300 DPI
 *   density flag embedded. Returns a print-ready JPEG buffer.
 */
async function finalizeForPrint(url: string, aspect: AspectRatio): Promise<{ buffer: Buffer; width: number; height: number }> {
  const { w, h } = a3For(aspect);

  let src = url;
  const headBuf = Buffer.from(await (await fetch(url)).arrayBuffer());
  const meta = await sharp(headBuf).metadata();
  const srcW = meta.width ?? 0, srcH = meta.height ?? 0;
  const need = Math.max(w / (srcW || w), h / (srcH || h));

  // Real HD upscale via Bria: pick the largest factor (4→2→1) that reaches the
  // A3 target without exceeding Bria's 8192×8192 output ceiling. Factor 1 means
  // the render is already dense enough — Lanczos alone closes the small gap.
  const factor = hdUpscaleFactorFor(srcW, srcH, need);
  if (factor === 1) {
    console.log(`[world-illustrator] source ${srcW}×${srcH} ≈ A3 target ${w}×${h} — no AI upscale needed`);
  } else {
    try {
      src = await briaIncreaseResolution(url, factor);
      console.log(`[world-illustrator] Bria HD ×${factor}: ${srcW}×${srcH} → real HD before A3 ${w}×${h}`);
    } catch (e) {
      // NEVER silent: a failed upscale means the client gets a Lanczos stretch,
      // which is NOT real HD. Surface it loudly so it can't pass as premium.
      console.error(`[world-illustrator] Bria HD ×${factor} FAILED — falling back to Lanczos stretch (${srcW}×${srcH} → ${w}×${h}); this is NOT HD:`, (e as Error).message);
    }
  }
  const inBuf = src === url ? headBuf : Buffer.from(await (await fetch(src)).arrayBuffer());

  const buffer = await sharp(inBuf)
    // Lanczos3 resize to exact A3; 'attention' crop keeps the salient region
    // when the generation ratio (3:4) doesn't exactly match A3 (1:√2).
    .resize(w, h, { fit: 'cover', position: 'attention', kernel: 'lanczos3' })
    // Print optimisation: +5% contrast (printers lose it), -3% saturation
    // (printers over-saturate), then a light capture sharpen.
    .linear(1.05, -(128 * 0.05))
    .modulate({ saturation: 0.97 })
    .sharpen({ sigma: 0.8 })
    .withMetadata({ density: 300 })          // embed 300 DPI in the metadata
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .toBuffer();

  return { buffer, width: w, height: h };
}

export interface IllustrationBrief {
  title: string;
  description: string;   // what to depict (a scene, a poem's image…)
  focus?: string;        // optional character/setting name to foreground
  reference?: string;    // optional page/location tag for labelling
  /** WHERE this moment falls in the work, 0 (start) … 1 (end) — the real,
   *  weight-selected text position. Drives the chapter/page in the filename. */
  position?: number;
  mood?: string;         // emotional tone of the moment (drives expressions/body language)
  tension?: number;      // 0-100 dramatic tension of the moment
  bible?: SceneBible;    // PER-POINT bible — when present, it is the PRIMARY reference
  /** Literal facts extracted from the novel's EXACT passage (ground truth). */
  sceneFacts?: SceneFacts;
  /** The visual concept to communicate — create, never copy. */
  concept?: VisualConcept;
  /** How action, description and dialogue interact in this passage. */
  segmentWeight?: SegmentWeight;
}

export interface IllustrationResult {
  brief: IllustrationBrief;
  prompt: string;
  url?: string;            // raw generated image URL (pre-print)
  printBuffer?: Buffer;    // print-ready A3 @300 DPI JPEG
  width?: number;
  height?: number;
  validation?: { pass: boolean; palette_divergence: number; luminance_divergence: number; entropy: number; reasons: string[] };
  error?: string;
}

export interface IllustrateOptions {
  aspectRatio?: AspectRatio; // default '3:4' (close to A3 portrait)
  size?: '1K' | '2K' | '4K'; // generation size (default '2K' → upscaled to A3)
  concurrency?: number;      // default 2
  print?: boolean;           // default true — upscale + resize to A3 @300 DPI
  /** Reference images (data URIs), CANON FIRST. Used by the ANALYSIS side
   *  (GPT-5 vision DNA, audits). Only attached to the generator when
   *  `attachRefsToGenerator` is true — v5/v6 tests proved Seedream traces the
   *  references' SUBJECT (a knight reference produced knights in every scene),
   *  so by default the generator receives style via the canon TEXT only. */
  referenceImages?: string[];
  /** Explicitly attach reference images to the generator (risk: tracing). */
  attachRefsToGenerator?: boolean;
  /** The user's visual canon (ref 1 inviolable + validated satellites). When
   *  present it OWNS the style: layered canon prompt, model routing by canon
   *  medium, image refs attached, and post-render canon validation. */
  canon?: CanonStyle;
  /** Visual-feature-sheet conditioning distilled from the references (palette,
   *  light, medium, element vocabulary) — INSPIRE-not-copy. Appended, budgeted,
   *  to every scene prompt so the generator shares the references' qualities
   *  without reproducing their subject. Built by the extraction pipeline. */
  inspirationBrief?: string;
}

/**
 * Strip technical metadata that image models tend to paint as literal text in the
 * picture: hex colour codes, px values, x/100 scores, ratios, "Concept …",
 * "Temperature …". Keeps the visual description, removes the gibberish source.
 */
function cleanForImage(s: string): string {
  return s
    .replace(/#[0-9a-fA-F]{3,8}\b/g, '')
    .replace(/\b\d+(?:\.\d+)?\s*px\b/gi, '')
    .replace(/\b\d+\s*\/\s*100\b/g, '')
    .replace(/\bproporci[oó]n\s+\d+\s*:\s*\d+\b/gi, '')
    // NOTE: 'Concept' removed from this jargon-stripper — it was eating the
    // visual-concept block ("VISUAL CONCEPT…", "concept as compass…") whole.
    .replace(/\b(Temperature|novel_importance|reference_coverage)\b[^.;\n]*/gi, '')
    .replace(/\(\s*[→≈~]\s*/g, '(')          // "(#hex → halo)" loses the hex → "( → halo)"
    .replace(/\(\s*[≈~]?\s*\)/g, '')
    .replace(/\s+\)/g, ')')                   // "tono #hex)" loses the hex → "tono )"
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;])/g, '$1')
    .trim();
}

const NO_TEXT = 'ABSOLUTELY NO text, letters, numbers, captions, labels, colour codes, watermarks or UI of any kind anywhere in the image — a pure painted illustration only.';

// ── Canon layering: the user's reference rules; scenes vary WITHIN it ──────────

export type IllustrationModel =
  | 'ideogram-quality' | 'ideogram-balanced'
  | 'flux-2-pro' | 'flux-2-flex' | 'flux-kontext'
  | 'animagine' | 'proteus' | 'anything-v4' | 'mirage-ghibli'
  | 'krea' | 'recraft';

/**
 * Style → model catalog. Each canon routes to the image model tuned for
 * its style family (Seedream is OUT of the rotation — it ignored painterly
 * canons and traced reference content):
 *   anime / manga / cel            → Animagine XL 4.0 (the anime standard)
 *   vector / flat / clean design   → Recraft V4 (professional design output)
 *   photoreal + illustration       → FLUX 2 Pro (max quality & detail)
 *   concept art / digital painting → FLUX 2 Dev (complex prompts, dramatic light)
 *   painterly / expressive / kids  → Krea 2 Medium (illustration-tuned,
 *                                    NATIVE style-reference support)
 *   default all-rounder            → Krea 2 Medium
 */
export function pickModelForCanon(canon?: CanonStyle, hasCharacterHistory = false): IllustrationModel {
  // CONTINUITY OVERRIDES STYLE. Once this collection has already drawn a
  // character in this scene, Kontext is the only engine that takes that
  // finished illustration as real input rather than as a style hint — it is
  // what keeps a face the same face across the set. A slightly different
  // rendering feel costs less than a protagonist who changes appearance.
  if (hasCharacterHistory) return 'flux-kontext';

  if (!canon) return 'ideogram-quality';
  const s = `${canon.immutable.medium} ${canon.immutable.line} ${canon.immutable.finish}`.toLowerCase();

  // Ghibli is checked before the general anime family: it is a specific look
  // that the generic anime models flatten into ordinary cel shading.
  if (/ghibli|miyazaki|infantil suave|soft children|cuento ilustrado/.test(s)) return 'mirage-ghibli';
  if (/anime|manga|cel[ -]?shad|celuloide/.test(s)) return 'animagine';

  if (/\bvector(ial)?\b|flat[ -]design|dise[ñn]o plano estilo vector|flat illustration|iconograf|minimalista gr[aá]fico|pixel art/.test(s)) return 'recraft';

  // Painterly BEFORE concept-art: "arte conceptual que imita óleo" must go to
  // the painterly specialist, and Spanish prose must not false-match.
  if (/[oó]leo|\boil\b|impasto|gouache|acuarela|watercolou?r|pincelada|brushwork|gestural|pict[oó]ric|painterly|pastel|infantil|children/.test(s)) return 'krea';

  if (/fotorreal|photoreal|hiperreal|hyperreal|semi[- ]?realista|semi[- ]?realistic|realismo estilizado/.test(s)) return 'flux-2-pro';
  if (/tipograf|lettering|texto integrado|cartel|poster|dise[ñn]o gr[aá]fico/.test(s)) return 'flux-2-flex';
  if (/concept art|arte conceptual|digital painting|pintura digital|fantasy|fantas[ií]a [eé]pica|matte painting/.test(s)) return 'flux-2-pro';

  // Detailed, editorial, general artistic illustration — the default and the
  // strongest all-rounder in the catalogue.
  return 'ideogram-quality';
}

/** The layered canon block: INVIOLABLE core + blend plan with provenance +
 *  per-scene variation license (orbit). Replaces the old averaged "sensation". */
/** Clip a text to n chars at a word boundary (per-block prompt budgeting). */
function clip(s: string | undefined, n: number): string {
  if (!s) return '';
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), n - 30)) + '…';
}

function canonPromptBlock(canon: CanonStyle, mood: string | undefined, tension: number | undefined, hasImageRefs: boolean): string {
  const im = canon.immutable;
  const orbit = orbitForMood(mood, tension ?? 0);
  const orbitRule = (canon.orbit_rules ?? []).find(r => r.orbit === orbit);
  const blend = (canon.blend_plan ?? []).slice(0, 4)
    .map(b => `• ${b.component} — from ${b.taken_from}: ${clip(b.directive, 140)}`).join('\n');

  return [
    `VISUAL CANON (INVIOLABLE — this is THE style of this collection; every illustration obeys it):`,
    `• Medium & finish: ${clip(im.medium, 200)}. ${clip(im.finish, 160)}`,
    `• Era of the world (no anachronisms — clothing, objects, architecture): ${clip(im.era, 120)}`,
    `• Anatomy: ${clip(im.anatomy, 160)}`,
    `• Line treatment: ${clip(im.line, 140)}`,
    `• Base lighting: ${clip(im.base_lighting, 160)}`,
    im.palette_dominant?.length ? `• Dominant palette (always present): ${im.palette_dominant.slice(0, 5).join(', ')}` : '',
    canon.signature?.length ? `• Signature markers of this collection: ${clip(canon.signature.slice(0, 3).join('; '), 260)}` : '',
    blend ? `STYLE BLEND PLAN (explicit provenance — take EXACTLY this from each reference, never an average):\n${blend}` : '',
    `VARIATION LICENSE for THIS scene (orbit: ${orbit.toUpperCase()}): ${clip(orbitRule?.allowed_shifts, 180) || (orbit === 'strict' ? 'canon pure — only light intensity may vary' : orbit === 'flexible' ? 'secondary lighting and mood intensity may vary' : 'satellite reinforcements allowed (dramatic lighting, texture) — anatomy, line and medium stay canon')}. Everything not licensed here stays EXACTLY canon.`,
    canon.forbidden?.length ? `FORBIDDEN in this collection (never render as/with): ${clip(canon.forbidden.slice(0, 8).join(', '), 420)}.` : '',
    hasImageRefs ? `ATTACHED REFERENCE IMAGES: the FIRST is the canon — copy its TECHNIQUE, palette, light and finish. The others are satellites — draw from them ONLY what the blend plan licenses. NEVER copy composition, characters, faces or content from any reference: they define HOW it is painted, not WHAT is painted.` : '',
    hasImageRefs && canon.reference_subjects?.length
      ? `CONTENT FIREWALL (critical): the attached references depict: ${canon.reference_subjects.map((s, i) => `[ref ${i + 1}] ${s}`).join('; ')}. Those subjects, poses and compositions are STYLE SOURCES ONLY — they MUST NOT appear in this image unless the scene described below explicitly contains them. Paint ONLY the scene described below, in the references' technique.`
      : '',
  ].filter(Boolean).join('\n');
}

/** Post-render audit (vision): STYLE compliance + CONTENT fidelity to the
 *  moment + reference-tracing detection (the two failure modes are opposite:
 *  ignoring the references, or copying their subject instead of the scene). */
async function validateRenderFidelity(
  imageUrl: string, canon: CanonStyle, moment: string,
): Promise<{ score: number; violations: string[]; depicts_moment: boolean; copies_reference: boolean }> {
  type AuditRes = { score: number; violations: string[]; depicts_moment: boolean; copies_reference: boolean };
  const prompt = `You are auditing a generated book illustration on TWO axes.

1. STYLE COMPLIANCE with the collection's visual canon (medium, anatomy
   treatment, line, lighting character, palette family, finish):
CANON (immutable): ${JSON.stringify(canon.immutable)}
FORBIDDEN: ${JSON.stringify(canon.forbidden ?? [])}

2. CONTENT FIDELITY — the image must depict THIS story moment:
"""${moment.slice(0, 700)}"""
The style references used for generation depict: ${JSON.stringify(canon.reference_subjects ?? [])}.
If the image shows a reference's subject/composition INSTEAD of the story
moment (style-reference content leakage), that is a critical failure.

Look at the attached image. Return ONLY valid JSON:
{
  "score": 0.0-1.0,
  "violations": ["each concrete STYLE violation; empty if compliant"],
  "depicts_moment": true|false,
  "copies_reference": true|false
}`;
  try {
    // GPT-5 vision is the primary auditor; Claude vision is the fallback.
    let res: AuditRes;
    try {
      res = await callGpt5VisionJSON<AuditRes>({ label: 'render-fidelity', prompt, images: [imageUrl], max_tokens: 1500 });
    } catch {
      res = await callClaudeJSON<AuditRes>({ label: 'render-fidelity-claude', max_tokens: 1500, imageBase64: imageUrl, prompt });
    }
    return {
      score: res.score ?? 0,
      violations: res.violations ?? [],
      depicts_moment: res.depicts_moment ?? true,
      copies_reference: res.copies_reference ?? false,
    };
  } catch (e) {
    console.warn('[world-illustrator] render audit failed (non-fatal):', (e as Error).message);
    return { score: 1, violations: [], depicts_moment: true, copies_reference: false };
  }
}

/** Build the generation prompt from the distilled world + the specific brief.
 *  With a canon present, the canon OWNS the style layers. */
export function buildIllustrationPrompt(brief: IllustrationBrief, world: WorldBible, canon?: CanonStyle, hasImageRefs = false, inspirationBrief?: string): string {
  // Budgeted inspire-not-copy block from the reference feature sheets. Clipped so
  // it reinforces palette/light/medium without ever crowding out the canon.
  const inspoBlock = inspirationBrief ? `REFERENCE INSPIRATION (share these qualities — palette, light, mood, medium — but create an ORIGINAL image; never copy the references' subject, faces, poses or framing):\n${inspirationBrief.slice(0, 650)}` : '';
  const pal = world.production_palette;
  const palLine = pal
    ? `Colour palette (use strictly, 60-30-10): dominant ${pal.roles.dominant.hex} (≈60%, atmosphere/background), secondary ${pal.roles.secondary.hex} (≈30%, characters/architecture), accent ${pal.roles.accent.hex} (≈10%, focal spark). Ink/linework ${pal.neutrals.ink.hex}, paper/highlights ${pal.neutrals.paper.hex}.`
    : world.unified_palette.length
      ? `Colour palette: ${world.unified_palette.map(c => `${c.hex} (${c.role})`).join(', ')}.`
      : '';

  // ── PER-POINT BIBLE PRESENT → it is the PRIMARY reference; world = background ──
  if (brief.bible) {
    const b = brief.bible;
    const charLines = (b.characters ?? []).slice(0, 4).map(c =>
      `${c.name} (${c.role}) — appearance: ${c.appearance}; expression/emotion HERE: ${c.emotion}`);
    // The visual concept: the idea this image communicates (create, never copy).
    const f = brief.sceneFacts;
    const vc = brief.concept;
    // Per-block budgets: no block may devour the generator's ~4000-char cap
    // (v7 lesson: an unbudgeted concept block truncated away the entire canon
    // → modern clothes and a flat poster finish in a medieval painterly canon).
    const conceptBlock = vc ? [
      `VISUAL CONCEPT (the idea this image exists to communicate — your compass):`,
      `"${clip(vc.concept_statement, 180)}"`,
      `• Composition serving the idea: ${clip(vc.visual_translation.composition, 160)}`,
      `• Colour strategy: ${clip(vc.visual_translation.color_strategy, 140)}`,
      `• Form treatment: ${clip(vc.visual_translation.form_treatment, 140)}`,
      `• Movement/flow: ${clip(vc.visual_translation.movement_flow, 140)}`,
      vc.mandatory.elements?.length ? `• Non-negotiable elements: ${clip(vc.mandatory.elements.slice(0, 4).join('; '), 300)}` : '',
      vc.inspiration_patterns?.length ? `INSPIRATION (take the how, never the what): ${clip(vc.inspiration_patterns.slice(0, 2).map(p => `take ${p.take}; avoid ${p.avoid}`).join(' | '), 300)}` : '',
    ].filter(Boolean).join('\n') : '';
    // Literal ground truth from the novel's exact passage.
    // How action, description and dialogue interact decides what the frame has
    // to carry: a body mid-motion AND a face mid-sentence is a different image
    // from either one alone.
    const sw = brief.segmentWeight;
    const relationBlock = sw ? (() => {
      const c = sw.components, r = sw.relationship;
      const dominant =
        r.type === 'action_during_dialogue'
          ? 'The action and the speech happen AT THE SAME TIME: the frame must hold a body in motion and a face mid-sentence together.'
        : r.type === 'description_dominant'
          ? 'This is atmosphere rather than event: let the place carry the image, with the figures subordinate to it.'
        : r.type === 'dialogue_dominant'
          ? 'The charge is in what is said: stage it on faces and the space between them, not on movement.'
        : r.type.endsWith('_then_action') || r.type.endsWith('_then_dialogue')
          ? 'The beats are SEQUENTIAL: pick the single instant with the most visible charge, not a blend of both.'
        : '';
      return [
        `HOW THIS MOMENT IS BUILT (measured): action ${c.action.score}/10, description ${c.description.score}/10, dialogue ${c.dialogue.score}/10 — ${clip(r.balance, 120)}`,
        dominant,
        c.action.key_verbs?.length ? `• The verbs carrying it: ${c.action.key_verbs.slice(0, 5).join(', ')}` : '',
        c.description.sensory?.length ? `• Senses the text engages: ${c.description.sensory.slice(0, 4).join(', ')}` : '',
        c.dialogue.charge ? `• Emotional charge of the speech: ${clip(c.dialogue.charge, 80)}` : '',
        r.rhythm ? `• Rhythm: ${clip(r.rhythm, 90)}` : '',
      ].filter(Boolean).join('\n');
    })() : '';

    const factsBlock = f ? [
      `LITERAL FACTS FROM THE NOVEL (ground truth — nothing outside this exists in the image):`,
      `• The frozen instant, restated: ${clip(f.frozen_moment.description, 280)}`,
      f.characters?.length ? `• Present (ONLY these): ${f.characters.slice(0, 5).map(c => clip(`${c.name} — ${c.action}; emotion: ${c.emotion}; ${c.position}`, 150)).join(' | ')}` : '• No characters present in this instant.',
      `• Setting per the text: ${clip(`${f.setting.location}${f.setting.time && f.setting.time !== 'no descrita' ? `, ${f.setting.time}` : ''}${f.setting.lighting && f.setting.lighting !== 'no descrita' ? `; lighting: ${f.setting.lighting}` : ''}${f.setting.materials?.length ? `; materials: ${f.setting.materials.join(', ')}` : ''}`, 280)}`,
      f.frozen_moment.before ? `• Happens BEFORE (do NOT paint): ${clip(f.frozen_moment.before, 120)}` : '',
      f.frozen_moment.after  ? `• Happens AFTER (do NOT paint): ${clip(f.frozen_moment.after, 120)}`  : '',
      f.exclusions?.length ? `• Also in the chapter but NOT in this instant (do NOT paint): ${clip(f.exclusions.slice(0, 6).join('; '), 320)}` : '',
    ].filter(Boolean).join('\n') : '';
    return [
      `A single ILLUSTRATION (an artwork, NEVER a photograph, never a real photo).`,
      `CREATE, do not copy: use the concept as compass, the canon as technique, the facts as ground truth. The result must communicate the idea, belong to the collection, and be a NEW image — not a reproduction of any reference.`,
      conceptBlock,
      relationBlock,
      factsBlock,
      // CANON present → the user's reference rules the style (layered block).
      // Without a canon, fall back to the distilled sensory signature.
      canon
        ? canonPromptBlock(canon, b.mood, b.tension, hasImageRefs)
        : world.style_signature?.sensory
          ? `STYLE (a created, non-copyable signature — render the WHOLE image in this sensation, not in any named technique): ${world.style_signature.sensory}`
          : `MANDATORY ART STYLE — render the WHOLE image strictly in this ONE unified style (a blend distilled from all the reference fiches; do NOT imitate or copy any single reference): ${world.unified_style}`,
      !canon && world.style_signature?.negations?.length
        ? `AVOID COMPLETELY (anti-reference): ${world.style_signature.negations.join('; ')}.`
        : '',
      inspoBlock,
      `DEPICT EXACTLY THIS MOMENT (not a generic scene): ${b.what_happens}`,
      // TEMPORAL LOCK: the image freezes ONE second — no before, no after, no merge.
      `TEMPORAL LOCK (critical): this image freezes EXACTLY ONE second of the story — the one described above. FORBIDDEN: anticipating actions that happen later, showing consequences that come after, or merging two different moments into one frame. Depict ONLY what is physically present and happening in this exact second — the characters' posture and expression belong to THIS second, not to what they are about to feel.`,
      // Scenario is authoritative for THIS point — and what it is NOT.
      `SETTING (authoritative — this is THE place of this illustration): ${b.scenario.primary}.`,
      b.scenario.excluded?.length ? `The setting is NOT any of these — they MUST NOT appear: ${b.scenario.excluded.join(', ')}.` : '',
      // Characters faithful to their role + emotion in this exact moment.
      charLines.length ? `CHARACTERS present (ONLY these may appear — anyone else is absent from this second; faithful to their role — do NOT dress an enemy like the heroes, do NOT swap roles):\n${charLines.map(l => `• ${l}`).join('\n')}` : '',
      `EMOTIONAL FIDELITY (critical): every face, body language and the whole mood MUST match this moment. Mood: ${b.mood}. If the moment is tense, violent, sinister, sad, grotesque or threatening, depict it that way — grave, cold or menacing faces and charged body language. NO cheerful smiles, friendly waves or generic heroic "cover star" poses unless the moment is genuinely happy.`,
      // The criba: only these world elements are allowed in; the rest must stay out.
      b.included_elements?.length ? `Include ONLY these elements (they belong to this moment): ${b.included_elements.join(', ')}.` : '',
      b.excluded_elements?.length ? `DO NOT include these (they belong to other moments and would contaminate this one): ${b.excluded_elements.join(', ')}.` : '',
      // World = background coherence only.
      world.lighting_rules   ? `Lighting: ${world.lighting_rules}` : '',
      world.era_tech_rules   ? `World & era: ${world.era_tech_rules}` : '',
      palLine,
      `Composition: purposeful and readable; shadows and light follow a single coherent source — no arbitrary, meaningless long shadows.`,
      `Cohesive, high-detail painted book illustration belonging to the same collection. It must read as an illustration/artwork, not a photograph.`,
      NO_TEXT,
    ].filter(Boolean).map(cleanForImage).filter(Boolean).join('\n').slice(0, 3900);
  }

  // ── No per-point bible → legacy behaviour (name-match against the world) ──────
  const needle = `${brief.description} ${brief.focus ?? ''}`.toLowerCase();
  const chars = world.character_designs.filter(c => needle.includes((c.name || '').toLowerCase())).slice(0, 3);
  const sets  = world.settings_design.filter(s => needle.includes((s.name || '').toLowerCase())).slice(0, 2);

  const moodLine = brief.mood
    ? `Emotional tone of THIS moment: ${brief.mood}.`
    : '';
  const moodOnly = moodLine;

  return [
    `A single ILLUSTRATION (an artwork, NEVER a photograph, never a real photo).`,
    canon ? canonPromptBlock(canon, brief.mood, brief.tension, hasImageRefs) : `Art style: ${world.unified_style}`,
    inspoBlock,
    `DEPICT EXACTLY THIS MOMENT (not a generic scene): ${brief.description}`,
    `EMOTIONAL FIDELITY (critical): the characters' facial expressions, body language and the whole mood MUST match what is actually happening in the moment above. ${moodOnly} If the moment is tense, violent, sinister, sad or threatening, depict it that way — cold, menacing or grave faces, charged body language. DO NOT use cheerful smiles, friendly waves or generic heroic "cover star" poses. No character smiles unless the moment is genuinely happy.`,
    chars.length ? `Characters (keep on-model): ${chars.map(c => `${c.name} — ${c.visual}`).join(' | ')}` : '',
    sets.length  ? `Setting: ${sets.map(s => `${s.name} — ${s.visual}`).join(' | ')}` : '',
    world.lighting_rules    ? `Lighting: ${world.lighting_rules}` : '',
    world.atmosphere_rules  ? `Atmosphere: ${world.atmosphere_rules}` : '',
    world.era_tech_rules    ? `World & era: ${world.era_tech_rules}` : '',
    palLine,
    `Composition: purposeful and readable; shadows and light must follow a single coherent source — no arbitrary, meaningless long shadows.`,
    `Cohesive, high-detail painted book illustration that belongs to the same world as the rest of the collection. It must read as an illustration/artwork, not a photograph or a stock photo.`,
    NO_TEXT,
  ].filter(Boolean).map(cleanForImage).filter(Boolean).join('\n').slice(0, 3500);
}

/** Generate one illustration from a brief + the world. */
export async function generateIllustration(
  brief: IllustrationBrief,
  world: WorldBible,
  opts: IllustrateOptions = {},
  /** Past illustrations of the subjects in THIS scene, for visual continuity. */
  carried: CarriedReferences = { images: [], continuityNote: '' },
): Promise<IllustrationResult> {
  const aspect = opts.aspectRatio ?? '3:4';
  // A carried reference means this collection has already drawn someone in
  // this scene, which changes which engine is right.
  const model  = pickModelForCanon(opts.canon, carried.images.length > 0);
  // Reference images reach the generator ONLY through Krea's NATIVE
  // style-reference channel (copies technique, not subject). Content-oriented
  // image inputs (Seedream) are gone — they traced the references (v5/v6).
  const userRefs = opts.canon ? (opts.referenceImages ?? []).slice(0, 3) : [];
  // The collection's own earlier illustrations ride the same native channel, so
  // a character keeps their face across the set. They go FIRST: continuity with
  // work we already produced matters more than one more sample of the style.
  const styleRefs = [...carried.images, ...userRefs].slice(0, 3);
  const basePrompt = buildIllustrationPrompt(brief, world, opts.canon, styleRefs.length > 0, opts.inspirationBrief);
  const prompt = carried.continuityNote ? `${basePrompt}\n${carried.continuityNote}` : basePrompt;

  async function renderOnce(p: string, refs: string[] = styleRefs): Promise<string> {
    if (model === 'recraft') {
      // Recraft caps prompts at ~1000 chars — a condensed prompt (moment first,
      // then style core) beats a blind slice that loses the subject entirely.
      const b = brief.bible;
      const condensed = cleanForImage([
        `Illustration of: ${b?.what_happens ?? brief.description}`,
        b?.scenario?.primary ? `Setting: ${b.scenario.primary}` : '',
        b?.mood ? `Mood: ${b.mood}` : '',
        opts.canon ? `Style: ${opts.canon.immutable.medium}; ${opts.canon.immutable.line}; palette: ${(opts.canon.immutable.palette_dominant ?? []).join(', ')}` : '',
      ].filter(Boolean).join('. '));
      return renderWithRecraftV4({ prompt: condensed, aspectRatio: aspect });
    }
    // Kontext continues FROM an already-drawn illustration, so the character
    // in it stays the same person. It needs that image as real input; without
    // one there is nothing to continue from, so fall through to Ideogram.
    if (model === 'flux-kontext') {
      const seed = carried.images[0] ?? refs[0];
      if (seed) return renderWithFluxKontext({ prompt: p, aspectRatio: aspect, inputImage: seed });
      return renderWithIdeogram({ prompt: p, aspectRatio: aspect, tier: 'quality', styleRef: refs[0] });
    }

    if (model === 'ideogram-quality')  return renderWithIdeogram({ prompt: p, aspectRatio: aspect, tier: 'quality',  styleRef: refs[0] });
    if (model === 'ideogram-balanced') return renderWithIdeogram({ prompt: p, aspectRatio: aspect, tier: 'balanced', styleRef: refs[0] });
    if (model === 'flux-2-pro')        return renderWithFlux2({ prompt: p, aspectRatio: aspect, tier: 'pro' });
    if (model === 'flux-2-flex')       return renderWithFlux2Flex({ prompt: p, aspectRatio: aspect });
    if (model === 'animagine')         return renderWithAnimagineXL({ prompt: p, aspectRatio: aspect });
    if (model === 'proteus')           return renderWithProteus({ prompt: p, aspectRatio: aspect });
    if (model === 'anything-v4')       return renderWithAnythingV4({ prompt: p, aspectRatio: aspect });
    if (model === 'mirage-ghibli')     return renderWithMirageGhibli({ prompt: p, aspectRatio: aspect });
    // Krea (painterly specialist): the canon reference enters through its
    // NATIVE style channel — technique transfer, never content.
    return renderWithKrea({ prompt: p, aspectRatio: aspect, styleRefs: refs, styleStrength: 0.75 });
  }

  /** If the content filter still trips, soften: violence shown indirectly. */
  function indirectViolence(p: string): string {
    const soft = p
      .replace(/decapita\w*|decapitaci[oó]n|cercenad\w+|degollad\w+|beheading|decapitat\w+|severed/gi, 'golpe fatal (fuera de cuadro)')
      .replace(/la cabeza se separa del cuerpo|head separates? from (the )?body/gi, 'el desenlace fatal sugerido en sombra');
    return `${soft}\nCENSOR-SAFE RENDERING: depict the violence INDIRECTLY — shadows, silhouettes and reactions only; the fatal act itself stays out of frame; no explicit gore, no wounds shown.`;
  }

  try {
    console.log(`[world-illustrator] model: ${model}${styleRefs.length ? ` + ${styleRefs.length} style refs` : ''}`);
    let url: string;
    try {
      url = await renderOnce(prompt);
    } catch (e) {
      if (!/sensitive|flagged|E005|nsfw/i.test((e as Error).message)) throw e;
      console.warn('[world-illustrator] content filter tripped — retrying with indirect-violence prompt');
      url = await renderOnce(indirectViolence(prompt).slice(0, 3900));
    }

    // Post-render audit: two opposite failure modes, two different retries.
    if (opts.canon) {
      const moment = brief.bible?.what_happens ?? brief.description;
      const audit = await validateRenderFidelity(url, opts.canon, moment);

      if (audit.copies_reference || !audit.depicts_moment) {
        // CONTENT failure: the render traced a reference's subject instead of
        // the scene. Retry WITHOUT image refs — the canon text keeps the style,
        // and the scene cannot be displaced by a reference again.
        console.warn(`[world-illustrator] 🚨 reference-content leakage (copies_reference=${audit.copies_reference}, depicts_moment=${audit.depicts_moment}) — re-rendering WITHOUT image refs, canon text only`);
        const textOnlyPrompt = buildIllustrationPrompt(brief, world, opts.canon, false, opts.inspirationBrief)
          + (carried.continuityNote ? `\n${carried.continuityNote}` : '');
        const retryUrl = await renderOnce(textOnlyPrompt, []);
        const retryAudit = await validateRenderFidelity(retryUrl, opts.canon, moment);
        if (retryAudit.depicts_moment || !audit.depicts_moment) url = retryUrl;
        console.log(`[world-illustrator] content retry: depicts_moment=${retryAudit.depicts_moment}, style ${retryAudit.score.toFixed(2)}`);
      } else if (audit.score < 0.6 || audit.violations.length > 1) {
        // STYLE failure: keep the refs, harden the canon language.
        console.warn(`[world-illustrator] canon violated (score ${audit.score.toFixed(2)}): ${audit.violations.join(' | ')} — re-rendering with hardened canon`);
        const hardened = `${prompt}\nCANON ENFORCEMENT (second attempt — the previous render violated the canon: ${audit.violations.join('; ')}). These are NON-NEGOTIABLE: medium ${opts.canon.immutable.medium}; anatomy ${opts.canon.immutable.anatomy}; line ${opts.canon.immutable.line}. Correct the violations.`;
        const retryUrl = await renderOnce(hardened.slice(0, 3900));
        const retryAudit = await validateRenderFidelity(retryUrl, opts.canon, moment);
        if (retryAudit.score >= audit.score && retryAudit.depicts_moment) url = retryUrl;
        console.log(`[world-illustrator] style retry: first ${audit.score.toFixed(2)} → retry ${retryAudit.score.toFixed(2)}`);
      } else {
        console.log(`[world-illustrator] render audit passed (style ${audit.score.toFixed(2)}, depicts_moment=${audit.depicts_moment})`);
      }
    }

    // Print pipeline: AI-upscale + resize to A3 @300 DPI (delivered large & sharp).
    if (opts.print !== false) {
      try {
        const fin = await finalizeForPrint(url, aspect);
        return { brief, prompt, url, printBuffer: fin.buffer, width: fin.width, height: fin.height };
      } catch (e) {
        console.error('[world-illustrator] print finalize failed, returning raw URL:', (e as Error).message);
      }
    }
    return { brief, prompt, url };
  } catch (err) {
    return { brief, prompt, error: (err as Error).message };
  }
}

/** Generate a set of illustrations (bounded concurrency, preserves order). */
/**
 * Generate the set IN SEQUENCE, feeding each finished illustration back as a
 * reference for the ones that follow.
 *
 * This is deliberately serial. Parallel rendering was faster, but every image
 * was drawn blind to the others, so a character's face drifted across the
 * collection. Continuity is the product here; throughput is not.
 */
export async function generateIllustrationSet(
  briefs: IllustrationBrief[],
  world: WorldBible,
  opts: IllustrateOptions = {},
  onProgress?: (msg: string, pct: number) => void,
): Promise<{ results: IllustrationResult[]; index: VisualReferenceIndex }> {
  const total = briefs.length;
  const index = createIndex();
  if (total === 0) return { results: [], index };

  const results: IllustrationResult[] = new Array(total);

  for (let i = 0; i < total; i++) {
    const facts = briefs[i].sceneFacts;
    const carried = referencesForScene(index, facts);
    if (carried.images.length) {
      console.log(`[world-illustrator] illustration ${i + 1}: carrying ${carried.images.length} continuity reference(s)`);
    }

    const result = await generateIllustration(briefs[i], world, opts, carried);
    results[i] = result;

    // Only a rendered image becomes a reference; a failed render must not
    // poison the continuity chain for the rest of the collection.
    if (result.url && !result.error) {
      try {
        registerIllustration(index, facts, await toReferenceUri(result));
      } catch (e) {
        console.warn(`[world-illustrator] could not index illustration ${i + 1}:`, (e as Error).message);
      }
    }

    onProgress?.(`Ilustración ${i + 1} de ${total}`, Math.round(((i + 1) / total) * 100));
  }

  return { results, index };
}

/**
 * A finished illustration as a data URI the generator can accept as a reference.
 * The print buffer is A3 at 300 DPI — far larger than a reference needs — so the
 * raw render URL is preferred and only fetched when it is not already usable.
 */
async function toReferenceUri(result: IllustrationResult): Promise<string> {
  if (result.url?.startsWith('data:')) return result.url;
  if (result.url) {
    const buf = Buffer.from(await (await fetch(result.url)).arrayBuffer());
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  }
  if (result.printBuffer) return `data:image/jpeg;base64,${result.printBuffer.toString('base64')}`;
  throw new Error('no image to index');
}
