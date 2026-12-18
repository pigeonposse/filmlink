/**
 * engine-hints.ts — what the node engine already knows about each scene of a script, handed to the storyboard.
 *
 * The storyboard used to ask a model to weigh every scene (tension, action, dialogue, richness, cast) and to decide which moments deserve a frame. The engine reads the script
 * without a model — scenes, cast, speech and action, camera terms, the tension of every page and its peaks — so the weights come from measurement and the moments from the text:
 * the opening of the scene, its last beat, the longest action and every action that carries a camera term. The model keeps only what needs a director's eye: how to frame each
 * moment, in one request per scene. Matching is by heading and then by order; a scene the reader cannot match simply gets no hint and is weighed by the model as before.
 */
import { analyzeScreenplay } from '@/lib/nodes/screenplay';
import { parseScript } from './script-parser';
import { isSlugline, type RawScene } from './scene-splitter';
import { frameBudget, type SceneWeights } from './scene-analyzer';

export interface SceneHint { weights: SceneWeights; budget: { min: number; max: number }; moments: string[]; cast: string[]; rationale: string }

const norm = (s: string) => s.toUpperCase().replace(/[^A-ZÁÉÍÓÚÑ0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const clamp10 = (x: number) => Math.max(0, Math.min(10, Math.round(x)));

export function engineHints(scriptText: string, raw: RawScene[], langName = 'Spanish'): Map<number, SceneHint> {
  const out = new Map<number, SceneHint>();
  try {
    const s = analyzeScreenplay(scriptText, {});
    if (!s.isScreenplay || !s.scenes.length) return out;
    const es = /spanish/i.test(langName), median = [...s.scenes.map(x => x.speechWords + x.actionWords)].sort((a, b) => a - b)[Math.floor(s.scenes.length / 2)] || 1;
    const peaks = new Set(s.acts.map(a => a.peakScene).filter((x): x is number => !!x));
    // scene matching: same heading first (in order), then the same position when both readers found the same number of scenes
    let cursor = 0; const match = new Map<number, number>();
    for (const r of raw) { const k = norm(r.heading); for (let j = cursor; j < s.scenes.length; j++) { const place = norm(s.scenes[j].heading.place); if (k && place && k.includes(place)) { match.set(r.index, j); cursor = j + 1; break; } } }
    if (match.size < raw.length * 0.7 && s.scenes.length === raw.length) raw.forEach((r, i) => match.set(r.index, i));
    for (const r of raw) {
      const j = match.get(r.index); if (j === undefined) continue; const sc = s.scenes[j];
      const words = sc.speechWords + sc.actionWords, rel = Math.min(2, words / median);
      const tension = sc.tension == null ? 5 : clamp10(sc.tension / 10);
      const weights: SceneWeights = {
        tension, action_density: clamp10((1 - sc.dialogueShare) * 8 + Math.min(2, sc.actionBlocks / 4)), dialogue_weight: clamp10(sc.dialogueShare * 10),
        visual_richness: clamp10(sc.camera.length * 2 + Math.min(5, sc.actionBlocks / 2) + (sc.cast.length > 3 ? 1 : 0)), character_count: Math.min(20, sc.cast.length),
        overall_importance: clamp10(tension * 0.45 + rel * 3.5 + (peaks.has(sc.index) ? 2 : 0)),
      };
      const budget = frameBudget(weights);
      // the moments: opening, last beat, the longest action and every action that carries a camera term
      const actions = parseScript(r.body, isSlugline).filter(e => e.type === 'action' && e.text.trim().length > 12).map(e => e.text.trim());
      const pick = new Set<number>(); if (actions.length) { pick.add(0); pick.add(actions.length - 1); let big = 0; actions.forEach((a, i) => { if (a.length > actions[big].length) big = i; }); pick.add(big); }
      const cam = sc.camera.map(c => c.toLowerCase()); actions.forEach((a, i) => { if (cam.some(c => a.toLowerCase().includes(c))) pick.add(i); });
      const moments = [...pick].sort((a, b) => a - b).slice(0, Math.max(3, budget.max)).map(i => actions[i].replace(/\s+/g, ' ').slice(0, 240));
      const level = tension >= 7 ? (es ? 'alta' : 'high') : tension >= 4 ? (es ? 'media' : 'medium') : (es ? 'baja' : 'low');
      out.set(r.index, { weights, budget, moments, cast: sc.cast, rationale: es
        ? `Escena de tensión ${level} (${tension}/10)${peaks.has(sc.index) && tension >= 5 ? ', la más intensa de su parte del guion' : ''}, con ${sc.cast.length} personaje${sc.cast.length === 1 ? '' : 's'} que hablan: merece entre ${budget.min} y ${budget.max} viñetas.`
        : `A ${level}-tension scene (${tension}/10)${peaks.has(sc.index) && tension >= 5 ? ', the most intense of its part of the script' : ''}, with ${sc.cast.length} speaking character${sc.cast.length === 1 ? '' : 's'}: it earns ${budget.min} to ${budget.max} frames.` });
    }
  } catch (e) { console.error('[storyboard] engine hints unavailable, the model weighs the scenes:', (e as Error).message); }
  return out;
}
