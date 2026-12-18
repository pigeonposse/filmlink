/**
 * totemheart-bridge.ts — Totemheart as the emotional engine of the correction.
 *
 * Totemheart (the author's own library) keeps an emotional state that evolves through interacting mechanisms (appraisal, decay, homeostasis, attractors) and returns a point in valence/arousal/dominance
 * space and a BLEND of named emotions. Its built-in heuristic provider reads conversation, not narrative, so we plug our own multilingual appraisal into it (its `FunctionProvider`) and feed it the
 * passage as a stream of windows. The result is the passage's emotional blend in percentages: those proportions are what the edit may not change.
 *
 * Optional: it loads only when TOTEMHEART_PATH points to the library's folder; without it everything else works with the lexical measure.
 */
import path from 'path';
import { pathToFileURL } from 'url';
import { lexicalAffect } from './emotion-band';

export interface Blend { dominant: string; blend: { emotion: string; share: number }[]; valence: number; arousal: number; dominance: number }
let lib: { Totemheart: any; FunctionProvider: any } | null = null;

export async function loadTotemheart(): Promise<boolean> {
  if (lib) return true; const dir = process.env.TOTEMHEART_PATH; if (!dir) return false;
  try { const m = await import(/* webpackIgnore: true */ pathToFileURL(path.join(dir, 'src/index.js')).href); lib = { Totemheart: m.Totemheart, FunctionProvider: m.FunctionProvider }; return true; } catch (e) { console.error('[totemheart] could not load:', (e as Error).message); return false; }
}

/** our appraisal, in the shape the kernel asks for: polarity, desirability, expectedness, moral weight, inferred emotion */
const provider = (lang: string) => async (task: string, payload: { text?: string } = {}) => {
  const a = lexicalAffect(payload.text ?? '', lang);
  switch (task) {
    case 'sentiment': return { score: Math.max(-1, Math.min(1, a.valence * 1.6)) };
    case 'appraisal': return { desirability: Math.max(-1, Math.min(1, a.valence * 1.6)), agency: 'other', expectedness: Math.max(0, 1 - a.arousal * 1.2), moralWeight: Math.min(1, a.dread * 2) };
    case 'mentalState': return { inferredEmotion: a.dread >= 0.25 ? 'fear' : a.valence < -0.3 ? 'sadness' : a.valence > 0.3 ? 'joy' : 'neutral', inferredIntent: 'statement', valence: a.valence };
    default: return { score: 0 };
  }
};

/** the blend of a passage: the text is fed to a fresh kernel in ~16 windows of sentences, so the state builds up the way it does in a reader; the shares are those of the end state, the vector is the mean */
export async function readBlend(text: string, lang: string): Promise<Blend | null> {
  if (!lib) return null;
  try {
    const th = new lib.Totemheart({ provider: new lib.FunctionProvider(provider(lang)), language: lang.slice(0, 2) }), sents = text.split(/(?<=[.!?…])\s+/).filter(s => s.trim()), size = Math.max(2, Math.ceil(sents.length / 16));
    let v = 0, a = 0, d = 0, n = 0, last: any = null;
    for (let i = 0; i < sents.length; i += size) { await th.processInput(sents.slice(i, i + size).join(' '), { userId: 'passage' }); last = th.getEmotionalState(); v += last.vector.valence; a += last.vector.arousal; d += last.vector.dominance; n++; }
    if (!last || !n) return null;
    const top = Object.entries(last.blend as Record<string, number>).sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((s, [, x]) => s + x, 0) || 1;
    return { dominant: last.dominantEmotion, blend: top.map(([emotion, x]) => ({ emotion, share: Math.round(x / sum * 100) })), valence: Math.round(v / n * 100) / 100, arousal: Math.round(a / n * 100) / 100, dominance: Math.round(d / n * 100) / 100 };
  } catch (e) { console.error('[totemheart] read failed:', (e as Error).message); return null; }
}
export const blendLine = (b: Blend) => `- Emotional state (Totemheart kernel): ${b.blend.map(x => `${x.emotion} ${x.share}%`).join(' · ')} (dominant ${b.dominant}; valence ${b.valence}, arousal ${b.arousal}, dominance ${b.dominance}). Hold these proportions: the edit may change how they are carried, never how much of each.`;
/** a shift worth flagging: another dominant emotion, or a share that moved by more than 20 points */
export function blendShift(a: Blend, b: Blend): string[] {
  const out: string[] = []; if (a.dominant !== b.dominant) out.push(`dominant ${a.dominant} → ${b.dominant}`);
  for (const x of a.blend) { const y = b.blend.find(z => z.emotion === x.emotion); if (Math.abs((y?.share ?? 0) - x.share) > 20) out.push(`${x.emotion} ${x.share}% → ${y?.share ?? 0}%`); }
  return out;
}
