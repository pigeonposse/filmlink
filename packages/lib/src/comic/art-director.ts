/**
 * art-director.ts — Automatic comic "art director".
 *
 * Turns a page's narrative WEIGHTS (the NCA scores already produced per segment)
 * into a concrete page DIRECTION: which composition archetype, how many panels,
 * the per-panel weights, the gutter tilt, and a focal point — plus a plain-text
 * rationale so every decision is transparent and tunable.
 *
 * Craft rules encoded here:
 *   • Peak visual + high tension/emotion → SPLASH (one overwhelming image).
 *   • High kinetic action               → FAN (radial motion / sunburst).
 *   • Strong establishing image, low talk→ OVERLAY (full-bleed hero + beat strip).
 *   • Otherwise                          → FLOW (weighted irregular grid).
 *   • High tension/emotion DECOMPRESSES  → fewer, bigger panels.
 *   • Dense dialogue COMPRESSES          → more, smaller panels.
 *   • The "accent" panel moves by phase  → setup=first, mid=centre, climax=last
 *     (so the heaviest beat lands on the page turn).
 */

import type { LayoutArchetype } from './creative-layout';

export type StoryPhase = 'setup' | 'rising' | 'climax' | 'falling' | 'resolution';

export interface SceneWeights {
  tension:         number;  // 0-1 dramatic tension
  action:          number;  // 0-1 kinetic / movement
  dialogueDensity: number;  // 0-1 amount of speech
  emotionalImpact: number;  // 0-1 emotional weight
  visualPotential: number;  // 0-1 how "drawable" / spectacular
  characterCount?: number;
  phase?:          StoryPhase;
}

export interface PageDirection {
  archetype:  LayoutArchetype;
  panelCount: number;
  weights:    number[];
  tension:    number;
  focal?:     'center' | 'bottom' | 'top-left';
  /** For compound pages: the bottom band style and how many floating insets. */
  band?:      'fan' | 'flow' | 'none';
  floatCount?: number;
  rationale:  string;
}

const c01 = (v: number) => Math.max(0, Math.min(1, v ?? 0));
const pc  = (v: number) => `${Math.round(v * 100)}%`;

/** Builds a non-uniform weight profile for a FLOW page, accenting the key beat. */
function flowWeights(count: number, s: SceneWeights): number[] {
  const w = new Array(count).fill(0.42);
  const accentPos =
    s.phase === 'setup'                          ? 0 :
    s.phase === 'climax' || s.phase === 'falling' ? count - 1 :   // page-turn payoff
                                                    Math.floor(count / 2);
  const accent = 0.6 + 0.4 * Math.max(c01(s.emotionalImpact), c01(s.visualPotential));
  w[accentPos] = c01(accent);

  // Dialogue back-and-forth → a second face panel gets weight.
  if (c01(s.dialogueDensity) > 0.6 && count >= 4) {
    const sec = (accentPos + 2) % count;
    w[sec] = Math.max(w[sec], 0.55);
  }
  return w;
}

/**
 * Decide the full page composition from the scene's weights.
 */
export function directPage(scene: SceneWeights): PageDirection {
  const s = {
    ...scene,
    tension:         c01(scene.tension),
    action:          c01(scene.action),
    dialogueDensity: c01(scene.dialogueDensity),
    emotionalImpact: c01(scene.emotionalImpact),
    visualPotential: c01(scene.visualPotential),
  };

  // 1) SPLASH — a single overwhelming image.
  const splashByPeak   = s.visualPotential >= 0.8 && (s.tension >= 0.8 || s.emotionalImpact >= 0.85);
  const splashByClimax = s.phase === 'climax' && s.visualPotential >= 0.7 && s.tension >= 0.75;
  if (splashByPeak || splashByClimax) {
    const driver = s.tension >= s.emotionalImpact ? `tensión ${pc(s.tension)}` : `emoción ${pc(s.emotionalImpact)}`;
    return {
      archetype: 'flow', panelCount: 1, weights: [1], tension: s.tension,
      rationale: `SPLASH — visual ${pc(s.visualPotential)} + ${driver}: una sola imagen a toda página.`,
    };
  }

  // 2) COMPOUND — a rich, multi-signal "auteur" page: full-bleed background +
  //    floating insets + a bottom band (motion fan or beat row). Triggered when
  //    several signals fire at once (spectacle + movement + people/emotion).
  if (s.visualPotential >= 0.7 && s.action >= 0.45 &&
      (s.emotionalImpact >= 0.5 || (scene.characterCount ?? 0) >= 2)) {
    const floatCount = Math.min(3, Math.max(1, (scene.characterCount ?? 2) - 1 + (s.emotionalImpact >= 0.6 ? 1 : 0)));
    const band: 'fan' | 'flow' = s.action >= 0.5 ? 'fan' : 'flow';
    const bandCount = band === 'fan' ? Math.round(4 + s.action * 2) : 3;   // 4..6 / 3
    const panelCount = 1 + floatCount + bandCount;
    const weights = [1, ...new Array(floatCount).fill(0.45), ...new Array(bandCount).fill(0.55)];
    return {
      archetype: 'compound', panelCount, weights,
      tension: Math.max(s.tension, s.action * 0.7), band, floatCount,
      rationale: `COMPOUND — visual ${pc(s.visualPotential)} + acción ${pc(s.action)}: plano-fondo a toda página + ${floatCount} flotantes + banda ${band === 'fan' ? 'de movimiento (abanico)' : 'de beats'} de ${bandCount}.`,
    };
  }

  // 3) FAN — kinetic action / motion.
  if (s.action >= 0.68) {
    const panelCount = Math.round(5 + s.action * 3);          // 5..8
    const focal: PageDirection['focal'] = s.action >= 0.85 ? 'center' : 'bottom';
    return {
      archetype: 'fan', panelCount, weights: new Array(panelCount).fill(0.6),
      tension: Math.max(s.tension, s.action), focal,
      rationale: `FAN — acción ${pc(s.action)}: abanico radial (${focal === 'center' ? 'caos central' : 'impulso ascendente'}), ${panelCount} cuñas de movimiento.`,
    };
  }

  // 3) OVERLAY — strong establishing image + beats underneath.
  if (s.visualPotential >= 0.62 && s.dialogueDensity <= 0.6) {
    const extra = scene.characterCount ? Math.min(2, Math.max(0, scene.characterCount - 1)) : 0;
    const stripCount = Math.min(5, Math.max(3, 3 + Math.round(s.dialogueDensity * 2 + extra)));
    return {
      archetype: 'overlay', panelCount: stripCount + 1,
      weights: [1, ...new Array(stripCount).fill(0.4)],
      tension: Math.min(0.5, s.tension),
      rationale: `OVERLAY — visual ${pc(s.visualPotential)} con poco diálogo: plano-fondo a toda página + ${stripCount} viñetas de momentos debajo.`,
    };
  }

  // 4) FLOW — default weighted grid, panel count from talk vs. tension.
  let count =
    s.dialogueDensity >= 0.66 ? 6 :
    s.dialogueDensity >= 0.40 ? 5 :
    s.dialogueDensity <  0.25 ? 3 : 4;
  if (s.tension >= 0.7 || s.emotionalImpact >= 0.75) count -= 2;   // decompress
  count = Math.max(2, Math.min(6, count));

  return {
    archetype: 'flow', panelCount: count, weights: flowWeights(count, s), tension: s.tension,
    rationale: `FLOW — diálogo ${pc(s.dialogueDensity)}, tensión ${pc(s.tension)}: rejilla de ${count} viñetas con acento en el beat clave.`,
  };
}

const isSplash = (d: PageDirection) => d.panelCount === 1;

/**
 * Directs a whole SEQUENCE of pages with rhythm:
 *   • Splash budget — at most one splash per ~6 pages (the rest get demoted),
 *     so the big moments stay rare and powerful.
 *   • Anti-repetition — avoids three identical non-flow archetypes in a row.
 */
export function directSequence(scenes: SceneWeights[]): PageDirection[] {
  const out: PageDirection[] = [];
  let lastSplash = -99;

  scenes.forEach((sc, i) => {
    let d = directPage(sc);

    // Splash budget.
    if (isSplash(d)) {
      if (i - lastSplash < 6) {
        d = directPage({ ...sc, visualPotential: Math.min(0.68, sc.visualPotential) }); // demote
      } else {
        lastSplash = i;
      }
    }

    // Anti-repetition for showy archetypes.
    const prev = out.slice(-2).map(p => p.archetype);
    if (d.archetype !== 'flow' && prev.length === 2 && prev[0] === d.archetype && prev[1] === d.archetype) {
      d = directPage({ ...sc, action: Math.min(sc.action, 0.3), visualPotential: Math.min(sc.visualPotential, 0.6) });
    }

    out.push(d);
  });

  return out;
}

// ── NCA bridge ──────────────────────────────────────────────────────────────────

/** Maps an NCA SegmentScores into the art director's SceneWeights. */
export function sceneFromSegment(
  s: { dramaticTension: number; characterWeight: number; dialogueDensity: number; narrativeVelocity: number; sceneImpact: number },
  ctx: { phase?: StoryPhase; characterCount?: number } = {},
): SceneWeights {
  return {
    tension:         s.dramaticTension,
    action:          s.narrativeVelocity,
    dialogueDensity: s.dialogueDensity,
    emotionalImpact: s.characterWeight,
    visualPotential: s.sceneImpact,
    characterCount:  ctx.characterCount,
    phase:           ctx.phase,
  };
}
