/**
 * panel-composition-analyzer.ts — Análisis de Composición Visual Post-Render
 *
 * Una vez Flux renderiza un panel, este módulo usa Claude Vision para detectar:
 *  - Posiciones de caras/personajes (bounding boxes normalizados 0-1)
 *  - Zona libre más grande disponible (donde poner bocadillos sin tapar caras)
 *  - Confianza de la detección (0-1)
 *
 * El resultado se usa para recalibrar la posición de los bocadillos DESPUÉS
 * de que la imagen fue generada, asegurando que el texto no tape caras.
 *
 * Uso:
 *   const analysis = await analyzePanelComposition(imageUrl, ['Valentina', 'Marcos']);
 *   // → { faces: [{x, y, w, h, character}], freestZone: 'top-right', confidence: 0.85 }
 */

import { callClaude } from '@/lib/services/ai-client';
import { parseJSON }  from '@/lib/utils/parse-json';
import type { BubblePosition } from './speech-bubble-engine';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FaceRegion {
  /** Normalized 0-1 coordinates relative to panel size */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Character name if identifiable from context, or 'unknown' */
  character: string;
  /** Center of the face (for tail direction calculation) */
  cx: number;
  cy: number;
}

export interface PanelCompositionAnalysis {
  /** Detected faces/character regions */
  faces:          FaceRegion[];
  /** 3×3 grid zone with most empty space (for bubble placement) */
  freestZone:     BubblePosition;
  /** Claude's confidence in the analysis (0-1) */
  confidence:     number;
  /** Whether the panel is primarily dark (for overlay color selection) */
  isDark:         boolean;
  /** Zones that are safe for bubble placement (no characters present) */
  safeZones:      BubblePosition[];
}

// ── Image fetcher (URL → base64) ─────────────────────────────────────────────

async function fetchImageAsDataUri(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`);

  const buf       = Buffer.from(await res.arrayBuffer());
  const data      = buf.toString('base64');
  const ct        = res.headers.get('content-type') ?? 'image/webp';
  const mediaType = ct.startsWith('image/') ? ct : 'image/webp';

  return `data:${mediaType};base64,${data}`;
}

// ── Claude Vision call ────────────────────────────────────────────────────────

const ANALYSIS_SYSTEM = `You are a comic book composition analyst.
Analyze panel images to detect character/face positions and identify safe zones for speech bubble placement.
Always respond with valid JSON only — no explanation, no markdown.`;

const ANALYSIS_PROMPT = (characters: string[]) =>
  `Analyze this comic panel image. Detect the position of every visible face or character.
Character names that might be present: ${characters.length > 0 ? characters.join(', ') : 'unknown'}.

Return ONLY valid JSON in this exact format:
{
  "faces": [
    {
      "x": 0.0,
      "y": 0.0,
      "w": 0.3,
      "h": 0.4,
      "character": "name or unknown",
      "cx": 0.15,
      "cy": 0.2
    }
  ],
  "freestZone": "top-left",
  "safeZones": ["top-left", "top-right", "bottom-center"],
  "isDark": false,
  "confidence": 0.85
}

Rules:
- All coordinates are normalized 0.0-1.0 (0,0 = top-left corner)
- freestZone MUST be one of: "top-left", "top-right", "top-center", "bottom-left", "bottom-right", "bottom-center"
- safeZones: list of the above zones NOT occupied by faces
- isDark: true if the overall image is predominantly dark (night scene, horror, etc.)
- confidence: how confident you are in the face detection (0.0-1.0)
- If no faces detected, return empty faces array and all zones as safeZones`;

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Analyzes a rendered panel image to detect character positions and safe bubble zones.
 *
 * @param imageUrl   provider CDN URL of the rendered panel
 * @param characters Expected character names (for better face attribution)
 * @returns          Composition analysis with face positions and safe zones
 */
export async function analyzePanelComposition(
  imageUrl:   string,
  characters: string[] = [],
): Promise<PanelCompositionAnalysis> {
  const FALLBACK: PanelCompositionAnalysis = {
    faces:       [],
    freestZone:  'top-left',
    confidence:  0,
    isDark:      false,
    safeZones:   ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
  };

  try {
    const imageBase64 = await fetchImageAsDataUri(imageUrl);

    const raw = await callClaude({
      system:      ANALYSIS_SYSTEM,
      prompt:      ANALYSIS_PROMPT(characters),
      max_tokens:  1024,
      imageBase64,
    });

    const parsed = parseJSON<Partial<PanelCompositionAnalysis>>(raw) ?? {};

    return {
      faces:      (parsed.faces ?? []).map(f => ({
        x:         Number(f.x   ?? 0),
        y:         Number(f.y   ?? 0),
        w:         Number(f.w   ?? 0),
        h:         Number(f.h   ?? 0),
        character: String(f.character ?? 'unknown'),
        cx:        Number(f.cx  ?? (Number(f.x ?? 0) + Number(f.w ?? 0) / 2)),
        cy:        Number(f.cy  ?? (Number(f.y ?? 0) + Number(f.h ?? 0) / 2)),
      })),
      freestZone:  (parsed.freestZone  as BubblePosition) ?? 'top-left',
      confidence:  Number(parsed.confidence ?? 0),
      isDark:      Boolean(parsed.isDark ?? false),
      safeZones:   (parsed.safeZones as BubblePosition[]) ?? FALLBACK.safeZones,
    };

  } catch (err) {
    console.warn('[panel-composition] Analysis failed (non-fatal):', (err as Error).message);
    return FALLBACK;
  }
}

/**
 * Batch composition analysis for multiple panels.
 * Returns a map: panelIndex → PanelCompositionAnalysis
 * Non-fatal: failed panels get the fallback analysis.
 *
 * @param panelUrlsWithChars  Array of { url, characters, index }
 * @param maxConcurrent       Max simultaneous Claude Vision calls (default 3)
 */
export async function analyzeAllPanels(
  panelUrlsWithChars: Array<{ url: string; characters: string[]; index: number }>,
  maxConcurrent = 3,
): Promise<Map<number, PanelCompositionAnalysis>> {
  const resultMap = new Map<number, PanelCompositionAnalysis>();

  // Process in batches to respect rate limits
  for (let i = 0; i < panelUrlsWithChars.length; i += maxConcurrent) {
    const batch = panelUrlsWithChars.slice(i, i + maxConcurrent);
    const results = await Promise.allSettled(
      batch.map(item => analyzePanelComposition(item.url, item.characters))
    );

    for (let j = 0; j < batch.length; j++) {
      const result = results[j];
      const item   = batch[j];
      if (result.status === 'fulfilled') {
        resultMap.set(item.index, result.value);
      } else {
        resultMap.set(item.index, {
          faces: [], freestZone: 'top-left', confidence: 0,
          isDark: false, safeZones: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
        });
      }
    }
  }

  return resultMap;
}

/**
 * Recalibrates bubble positions based on detected face regions.
 * Returns updated safe zones for bubble placement.
 *
 * If a planned bubble zone overlaps with a detected face,
 * this returns the next-best zone that doesn't overlap.
 */
export function recalibrateZones(
  analysis:      PanelCompositionAnalysis,
  plannedZones:  BubblePosition[],
): BubblePosition[] {
  if (analysis.confidence < 0.4 || analysis.faces.length === 0) {
    return plannedZones;   // Not confident enough to override
  }

  return plannedZones.map(zone => {
    const isBlocked = !analysis.safeZones.includes(zone);
    if (!isBlocked) return zone;

    // Find best alternative from safe zones
    const alternative = analysis.safeZones.find(sz => !plannedZones.includes(sz))
      ?? analysis.freestZone;
    return alternative;
  });
}
