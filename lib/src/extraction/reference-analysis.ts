/**
 * reference-analysis.ts — RICH per-image visual analysis.
 *
 * Stage 1 of the illustration pipeline. Each reference the user uploads is
 * analysed on its own (one vision call) into a deep, multi-dimensional visual
 * DNA — six dimensions, each with sub-attributes and numeric weights:
 *   1. Style (line, anatomy, finish/texture)
 *   2. Palette (harmony, saturation, temperature)
 *   3. Character (body language, micro-expression, passive design)
 *   4. Atmosphere (air density, weather, emotional tone)
 *   5. Lighting (quality, direction, secondary)
 *   6. Era / Technology (development level, materials, anachronisms)
 *
 * NO image generation here — pure analysis.
 */

import { callClaude, callGpt5Vision } from '@/lib/services/ai-client';
import { parseJSON }  from '@/lib/utils/parse-json';

// ── Element types ─────────────────────────────────────────────────────────────

export interface PaletteColor {
  hex: string;     // "#RRGGBB"
  name: string;    // short colour name
  weight: number;  // 0-100 — how much of the frame this colour occupies
}

export interface VisualElement {
  element: string; // concrete notable element
  weight: number;  // 0-100 — visual prominence in THIS image
}

// ── Six visual dimensions ─────────────────────────────────────────────────────

export interface StyleDimension {
  medium: string;           // "photograph" | "painting" | "anime/cel" | "comic ink" | "3D render" | "digital concept art"
  is_photo: boolean;        // true if the reference is a real photograph → use as CONCEPT only, never reproduce as photo
  line_treatment: string;   // "thick visible lineart" | "clean thin line" | "no line / painterly" …
  line_weight: number;      // 0 = pure painterly (no line) … 100 = hard graphic lineart
  anatomy: string;          // realistic vs exaggerated (which features are pushed)
  anatomy_realism: number;  // 0 = heavily stylised … 100 = photoreal anatomy
  finish: string;           // "traditional" | "digital" | "mixed"
  texture: string;          // "thick oil brushwork" | "watercolour bleed" | "smooth airbrush/vector" …
}

export interface PaletteDimension {
  colors: PaletteColor[];
  harmony: string;          // "complementary" | "analogous" | "monochromatic" | "triadic" | "split"
  saturation: string;       // "vibrant/pure" | "muted/desaturated" | "mixed"
  saturation_level: number; // 0 = grey/desaturated … 100 = pure vivid
  temperature: string;      // "warm" | "cool" | "neutral"
  temperature_value: number;// 0 = very cool … 100 = very warm
  contrast: string;         // overall tonal contrast description
}

export interface CharacterDimension {
  present: boolean;
  body_language: string;    // line of action: rigid / hunched / dynamic / asymmetric …
  micro_expression: string; // jaw tension, gaze direction, brows
  passive_design: string;   // props, costume wear, scars → what they say about past/role
  design_summary: string;   // overall character design language
}

export interface AtmosphereDimension {
  air_density: string;      // fog / smoke / dust / haze / clean → atmospheric perspective
  weather: string;          // rain / wind / snow / heat distortion / none
  emotional_tone: string;   // claustrophobia / immensity / imminent danger / peace …
}

export interface LightingDimension {
  quality: string;          // "hard" | "soft"
  hardness: number;         // 0 = very soft … 100 = very hard
  direction: string;        // top / under / back (rim) / side / front
  secondary: string;        // coloured fill / bounce light / none
}

export interface EraTechDimension {
  setting_type: string;     // "medieval fantasy" | "cyberpunk" | "victorian" | "prehistoric" | "hard sci-fi" …
  development_level: string;// the level of technological/social development shown
  materials: string;        // "rough wood + wrought iron" | "neon plastic + carbon fibre + holograms" …
  anachronisms: string;     // deliberate temporal mixes, or "none"
}

/** The full multi-dimensional visual DNA of a single reference image. */
export interface ReferenceVisualDNA {
  index: number;
  filename?: string;

  style: StyleDimension;
  palette: PaletteDimension;
  character: CharacterDimension;
  atmosphere: AtmosphereDimension;
  lighting: LightingDimension;
  era_tech: EraTechDimension;

  standout_elements: VisualElement[];
  overall_summary: string;
  raw_ok: boolean;          // false if the vision response could not be parsed
}

export interface ReferenceImageInput {
  dataUri: string;          // "data:image/jpeg;base64,…" or an https URL
  filename?: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

export function toDataUri(bytes: Buffer | Uint8Array, mime = 'image/jpeg'): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
}

const VISION_PROMPT = `You are a master art director and visual analyst. Analyse THIS SINGLE reference image with extreme rigour across SIX dimensions, so its visual identity can be reused to illustrate a book. Describe what is ACTUALLY in the image — concrete and specific, never generic. Give honest numeric weights.

Return ONLY a valid JSON object (no markdown, no text outside it):
{
  "style": {
    "medium": "photograph | painting | anime/cel | comic ink | 3D render | digital concept art | mixed",
    "is_photo": true/false,            // true ONLY if this is a real photograph (camera), not an artwork
    "line_treatment": "is there visible linework? thick/thin, clean/dirty — or none (painterly)? Be specific.",
    "line_weight": 0-100,            // 0 = no line / pure painterly, 100 = hard graphic lineart
    "anatomy": "realistic anatomy, or which features are exaggerated for personality (big hands, huge eyes…)",
    "anatomy_realism": 0-100,        // 0 = heavily stylised, 100 = photoreal anatomy
    "finish": "traditional | digital | mixed",
    "texture": "imitated medium (thick oil brushwork, watercolour bleed, paper grain) or polished digital (vector, soft airbrush)"
  },
  "palette": {
    "colors": [ { "hex": "#RRGGBB", "name": "short name", "weight": 0-100 } ... 4-6 dominant colours; weight = frame coverage ],
    "harmony": "complementary | analogous | monochromatic | triadic | split-complementary",
    "saturation": "vibrant/pure | muted/desaturated | mixed",
    "saturation_level": 0-100,
    "temperature": "warm | cool | neutral",
    "temperature_value": 0-100,      // 0 = very cool, 100 = very warm
    "contrast": "overall tonal contrast (low/medium/high) and how it is used"
  },
  "character": {
    "present": true/false,
    "body_language": "line of action: rigid / hunched / dynamic / asymmetric — and the attitude it conveys",
    "micro_expression": "jaw tension, exact gaze direction, brow position (or 'n/a')",
    "passive_design": "what props, costume wear, scars or accessories say about the character's past/role (or 'n/a')",
    "design_summary": "the overall character design language (or 'no characters')"
  },
  "atmosphere": {
    "air_density": "fog / smoke / dust / haze / clean air — and any atmospheric perspective (planes separated by depth)",
    "weather": "rain / wind (visible in cloth or trees) / snow / heat distortion / none",
    "emotional_tone": "claustrophobia / immensity / imminent danger / peace / etc."
  },
  "lighting": {
    "quality": "hard (sharp-edged shadows) | soft (diffuse shadows)",
    "hardness": 0-100,
    "direction": "top (zenithal) | under (sinister) | back (rim/contre-jour) | side | front",
    "secondary": "is there a second light of a different colour filling the shadows? describe it, or 'none'"
  },
  "era_tech": {
    "setting_type": "medieval fantasy | cyberpunk | victorian | prehistoric | hard sci-fi | contemporary | …",
    "development_level": "the technological/social development the world shows",
    "materials": "predominant materials (rough wood + iron, or neon plastic + carbon fibre + holograms…)",
    "anachronisms": "deliberate temporal mixes, or 'none'"
  },
  "standout_elements": [ { "element": "concrete element", "weight": 0-100 } ... 3-6, ranked by prominence ],
  "overall_summary": "2-3 sentences capturing this image's visual identity for art direction"
}`;

function emptyDna(index: number, filename?: string): ReferenceVisualDNA {
  return {
    index, filename, raw_ok: false,
    style:     { medium: '', is_photo: false, line_treatment: '', line_weight: 0, anatomy: '', anatomy_realism: 0, finish: '', texture: '' },
    palette:   { colors: [], harmony: '', saturation: '', saturation_level: 0, temperature: '', temperature_value: 50, contrast: '' },
    character: { present: false, body_language: '', micro_expression: '', passive_design: '', design_summary: '' },
    atmosphere:{ air_density: '', weather: '', emotional_tone: '' },
    lighting:  { quality: '', hardness: 0, direction: '', secondary: '' },
    era_tech:  { setting_type: '', development_level: '', materials: '', anachronisms: '' },
    standout_elements: [], overall_summary: '',
  };
}

function num(v: unknown, d = 0): number { return typeof v === 'number' && isFinite(v) ? v : d; }

async function analyzeOne(img: ReferenceImageInput, index: number): Promise<ReferenceVisualDNA> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      // GPT-5 vision (model runtime) is the primary analyst — deeper, more literal
      // visual reading. Claude vision remains the fallback path.
      let raw: string;
      try {
        // 100% visual reading: high reasoning_effort + verbosity (the defaults)
        // and a generous token budget so every one of the six dimensions is
        // captured off the pixels without truncation.
        raw = await callGpt5Vision({ prompt: VISION_PROMPT, images: [img.dataUri], max_tokens: 6000, reasoningEffort: 'high', verbosity: 'high' });
      } catch (e) {
        console.warn(`[reference-analysis] GPT-5 vision failed for ref ${index + 1}, falling back to Claude:`, (e as Error).message);
        raw = await callClaude({ prompt: VISION_PROMPT, imageBase64: img.dataUri, tier: 'smart', max_tokens: 2600 });
      }
      const p = parseJSON<Partial<ReferenceVisualDNA>>(raw);
      if (p && p.style && p.palette) {
        return {
          index,
          filename: img.filename,
          raw_ok: true,
          style: {
            medium:         p.style.medium ?? '',
            is_photo:       !!p.style.is_photo,
            line_treatment: p.style.line_treatment ?? '',
            line_weight:    num(p.style.line_weight),
            anatomy:        p.style.anatomy ?? '',
            anatomy_realism:num(p.style.anatomy_realism),
            finish:         p.style.finish ?? '',
            texture:        p.style.texture ?? '',
          },
          palette: {
            colors:           p.palette.colors ?? [],
            harmony:          p.palette.harmony ?? '',
            saturation:       p.palette.saturation ?? '',
            saturation_level: num(p.palette.saturation_level),
            temperature:      p.palette.temperature ?? '',
            temperature_value:num(p.palette.temperature_value, 50),
            contrast:         p.palette.contrast ?? '',
          },
          character: {
            present:          !!(p.character?.present),
            body_language:    p.character?.body_language ?? '',
            micro_expression: p.character?.micro_expression ?? '',
            passive_design:   p.character?.passive_design ?? '',
            design_summary:   p.character?.design_summary ?? '',
          },
          atmosphere: {
            air_density:    p.atmosphere?.air_density ?? '',
            weather:        p.atmosphere?.weather ?? '',
            emotional_tone: p.atmosphere?.emotional_tone ?? '',
          },
          lighting: {
            quality:   p.lighting?.quality ?? '',
            hardness:  num(p.lighting?.hardness),
            direction: p.lighting?.direction ?? '',
            secondary: p.lighting?.secondary ?? '',
          },
          era_tech: {
            setting_type:      p.era_tech?.setting_type ?? '',
            development_level: p.era_tech?.development_level ?? '',
            materials:         p.era_tech?.materials ?? '',
            anachronisms:      p.era_tech?.anachronisms ?? '',
          },
          standout_elements: p.standout_elements ?? [],
          overall_summary:   p.overall_summary ?? '',
        };
      }
      console.error(`[reference-analysis] image ${index + 1} parse failed (attempt ${attempt}/2). First 500:`, raw.slice(0, 500));
    } catch (err) {
      console.error(`[reference-analysis] image ${index + 1} vision failed (attempt ${attempt}/2):`, (err as Error).message);
    }
    if (attempt < 2) await new Promise(r => setTimeout(r, 1500));
  }
  return emptyDna(index, img.filename);
}

/** Analyse every reference image (bounded concurrency), in input order. */
export async function analyzeReferences(
  images: ReferenceImageInput[],
  onProgress?: (msg: string, pct: number) => void,
): Promise<ReferenceVisualDNA[]> {
  const total = images.length;
  if (total === 0) return [];
  const results: ReferenceVisualDNA[] = new Array(total);
  // The provider throttles hard (6 req/min, burst 1) on accounts under $5 credit,
  // so keep reference vision calls sequential to avoid 429 storms.
  const CONCURRENCY = Number(process.env.REF_VISION_CONCURRENCY ?? 1);
  let next = 0, done = 0;

  async function worker() {
    while (next < total) {
      const i = next++;
      results[i] = await analyzeOne(images[i], i);
      done++;
      onProgress?.(`Referencia ${done} de ${total} analizada`, Math.round((done / total) * 100));
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()));
  return results;
}
