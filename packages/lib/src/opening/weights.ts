/**
 * opening/weights.ts — the weighted-scoring engine for the four agents.
 *
 * Each agent doesn't just "think" — it MEASURES its own output against a weight
 * profile (dimensions sum to 1.0), producing a 0–100 score with a traceable
 * breakdown. Weights are adjustable at runtime (by style or by the user's
 * comments), so "prioritise emotional tension over beauty" is a real dial.
 *
 * TypeScript port of the design in the spec; no external deps.
 */

export type AgentType = 'director' | 'cinematographer' | 'music_supervisor' | 'editor';

export interface WeightProfile {
  name: string;
  description: string;
  weights: Record<string, number>;
}

/** Normalize weights so they sum to 1.0 (returns a new profile). */
export function normalize(p: WeightProfile): WeightProfile {
  const total = Object.values(p.weights).reduce((a, b) => a + b, 0);
  if (total <= 0) return p;
  return { ...p, weights: Object.fromEntries(Object.entries(p.weights).map(([k, v]) => [k, v / total])) };
}

/** Weighted score in 0..100 from per-dimension metrics in 0..1. */
export function score(p: WeightProfile, metrics: Record<string, number>): number {
  let total = 0;
  for (const [k, w] of Object.entries(p.weights)) total += (metrics[k] ?? 0) * w;
  return Math.round(total * 100 * 100) / 100;
}

export interface ScoreExplanation {
  total: number;
  breakdown: Record<string, { raw: number; weight: number; contribution: number }>;
}

export function explain(p: WeightProfile, metrics: Record<string, number>): ScoreExplanation {
  const breakdown: ScoreExplanation['breakdown'] = {};
  for (const [k, w] of Object.entries(p.weights)) {
    const raw = metrics[k] ?? 0;
    breakdown[k] = { raw, weight: w, contribution: Math.round(raw * w * 100 * 100) / 100 };
  }
  return { total: score(p, metrics), breakdown };
}

/** Apply overrides (e.g. from user comments) and re-normalize. */
export function adjust(p: WeightProfile, overrides: Record<string, number>): WeightProfile {
  return normalize({ ...p, weights: { ...p.weights, ...overrides } });
}

// ── The four profiles ─────────────────────────────────────────────────────────

export const DIRECTOR_WEIGHTS = normalize({
  name: 'Director Creative Weights',
  description: 'Narrative + emotional coherence of the opening',
  weights: {
    trama_coherencia: 0.22, tension_emocional: 0.20, fidelidad_usuario: 0.18,
    ritmo_narrativo: 0.15, impacto_apertura: 0.12, cierre_emocional: 0.08,
    originalidad_dentro_estilo: 0.05,
  },
});

export const CINEMATOGRAPHER_WEIGHTS = normalize({
  name: 'Cinematographer Technical Weights',
  description: 'Technical quality + visual expressiveness per shot',
  weights: {
    movimientos_camara: 0.18, composicion: 0.16, lighting: 0.15, angulo_y_lente: 0.14,
    sincronia_beat: 0.13, continuidad_visual: 0.12, expresividad_emocional: 0.12,
  },
});

export const MUSIC_SUPERVISOR_WEIGHTS = normalize({
  name: 'Music Supervisor Analysis Weights',
  description: 'Quality + usefulness of the music map for production',
  weights: {
    precision_estructura: 0.25, deteccion_beats_fuertes: 0.20, curva_energia: 0.18,
    microdinamicas: 0.15, alineacion_emocional: 0.12, utilidad_para_edicion: 0.10,
  },
});

export const EDITOR_WEIGHTS = normalize({
  name: 'Editor Assembly Weights',
  description: 'Final assembly + viewer experience',
  weights: {
    duracion_escenas: 0.18, tempo_y_ritmo: 0.17, transiciones: 0.15, tipografia_cinetica: 0.14,
    integracion_logo: 0.12, coherencia_global: 0.12, impacto_final: 0.12,
  },
});

export const AGENT_WEIGHTS: Record<AgentType, WeightProfile> = {
  director: DIRECTOR_WEIGHTS,
  cinematographer: CINEMATOGRAPHER_WEIGHTS,
  music_supervisor: MUSIC_SUPERVISOR_WEIGHTS,
  editor: EDITOR_WEIGHTS,
};

/** A compact instruction block that forces the LLM to self-score against the
 *  profile — appended to each agent's prompt. */
export function weightSystemBlock(agent: AgentType, profile: WeightProfile): string {
  return `You are the ${agent.toUpperCase()} agent. Your decisions are graded on these WEIGHTS (they sum to 1.0):
${JSON.stringify(profile.weights, null, 2)}

Rules:
1. Score EACH weighted dimension from 0.0 to 1.0 for your output — return them as a "metrics" object with exactly these keys: ${Object.keys(profile.weights).join(', ')}.
2. The user's own escaleta and comments are the SUPREME authority: when they conflict with your taste, follow them and reflect that in "fidelidad_usuario"/"utilidad_para_edicion".
3. Be honest — do not inflate. If a dimension is weak, score it low.`;
}
