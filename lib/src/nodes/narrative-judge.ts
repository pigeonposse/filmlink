/**
 * narrative-judge.ts — an evaluator that is not the editor.
 *
 * The edit is produced by one model under the engine's rules; the verdict on whether the scene got better must not come from the same rules or the same model. This judge:
 *   · runs on the OTHER model tier (the editor writes with the smart tier; the judge reads with the cheap one, a different family),
 *   · never sees the editor's prompt, scores or explanations: only the original passage, the edited one and the narrative context,
 *   · reads the pair twice with the order swapped, and reports a verdict only when both readings agree (a disagreement is position bias and is reported as «undetermined»),
 *   · scores five observable dimensions 0–4 (not one number), quoting the text that justifies each,
 *   · is meant to be CALIBRATED against blind human readings (see calibrate) before anything is accepted on its word.
 */
import { parseJSON } from '@/lib/utils/parse-json';

export const DIMENSIONS = ['goal_conflict', 'escalation', 'uncertainty', 'state_change', 'structural_function'] as const;
export type Dim = (typeof DIMENSIONS)[number];
export type Scores = Record<Dim, number>;
export interface Reading { A: Scores; B: Scores; better: 'A' | 'B' | 'same' | 'unclear'; evidence: string }
export interface Judgement { verdict: 'edited better' | 'no relevant difference' | 'edited worse' | 'undetermined'; original: Scores | null; edited: Scores | null; evidence: string[]; consistent: boolean }

const RUBRIC = `Score each text 0–4 on five observable dimensions of the SCENE (not of the prose):
1 goal_conflict — is there a concrete goal, and a concrete resistance to it? 0 none · 2 one of them, vague · 4 both, concrete.
2 escalation — does the situation get harder, riskier or costlier as it goes? 0 flat · 2 a little · 4 clearly.
3 uncertainty — is there something important the reader does not yet know, a narrative question that pulls on? 0 nothing · 4 a strong open question.
4 state_change — do the character's options, relations, information or consequences change? 0 nothing changes · 4 something irreversible.
5 structural_function — does the scene prepare, complicate, transform or resolve something the story needs? 0 it could be cut · 4 indispensable.
Judge only what the text does. Do not reward intensity of vocabulary, length, or style. Quote a short fragment of the text for your verdict.`;

const prompt = (a: string, b: string, context: string) => `You are a fiction editor reading two versions of the same passage of a novel, blind. You do not know which is the original.\n\n${RUBRIC}\n\nNARRATIVE CONTEXT (read-only):\n${context.slice(0, 1500)}\n\nTEXT A:\n"""\n${a.slice(0, 6500)}\n"""\n\nTEXT B:\n"""\n${b.slice(0, 6500)}\n"""\n\nReturn ONLY a JSON object: {"A":{"goal_conflict":<0-4>,"escalation":<0-4>,"uncertainty":<0-4>,"state_change":<0-4>,"structural_function":<0-4>},"B":{...same keys...},"better":"A"|"B"|"same"|"unclear","evidence":"one or two short quotations from the texts that justify the verdict"}`;

const clean = (x: unknown): Scores | null => { if (!x || typeof x !== 'object') return null; const o = {} as Scores; for (const d of DIMENSIONS) { const v = Number((x as Record<string, unknown>)[d]); if (!Number.isFinite(v)) return null; o[d] = Math.max(0, Math.min(4, v)); } return o; };
async function read(a: string, b: string, context: string, ask: (p: string) => Promise<string>): Promise<Reading | null> {
  try { const r = parseJSON<{ A: unknown; B: unknown; better: string; evidence: string }>(await ask(prompt(a, b, context))); if (!r) return null; const A = clean(r.A), B = clean(r.B); if (!A || !B) return null; return { A, B, better: (['A', 'B', 'same'].includes(r.better) ? r.better : 'unclear') as Reading['better'], evidence: String(r.evidence ?? '').slice(0, 400) }; } catch { return null; }
}
/** the pair is read twice, once with the original first and once second; `ask` must call a model other than the editor's (tier cheap) */
export async function judgePair(original: string, edited: string, context: string, ask: (p: string) => Promise<string>): Promise<Judgement> {
  const [r1, r2] = await Promise.all([read(original, edited, context, ask), read(edited, original, context, ask)]);   // r1: A = original; r2: A = edited
  if (!r1 || !r2) return { verdict: 'undetermined', original: null, edited: null, evidence: [], consistent: false };
  const v1 = r1.better === 'A' ? 'original' : r1.better === 'B' ? 'edited' : r1.better, v2 = r2.better === 'A' ? 'edited' : r2.better === 'B' ? 'original' : r2.better;
  const consistent = v1 === v2 && v1 !== 'unclear', mean = (x: Scores, y: Scores): Scores => Object.fromEntries(DIMENSIONS.map(d => [d, (x[d] + y[d]) / 2])) as Scores;
  return { verdict: !consistent ? 'undetermined' : v1 === 'edited' ? 'edited better' : v1 === 'original' ? 'edited worse' : 'no relevant difference', original: mean(r1.A, r2.B), edited: mean(r1.B, r2.A), evidence: [r1.evidence, r2.evidence].filter(Boolean), consistent };
}

/** agreement between the judge and blind human verdicts on the same pairs: only the pairs both decided count; also how often the judge refused (undetermined) */
export function calibrate(pairs: { human: 'edited better' | 'no relevant difference' | 'edited worse'; judge: Judgement['verdict']; kind?: string }[]) {
  const decided = pairs.filter(p => p.judge !== 'undetermined'), agree = decided.filter(p => p.judge === p.human).length;
  const worse = pairs.filter(p => p.kind === 'deliberately worse'), caught = worse.filter(p => p.judge === 'edited worse').length;
  return { pairs: pairs.length, decided: decided.length, undeterminedRate: pairs.length ? 1 - decided.length / pairs.length : 0, agreement: decided.length ? agree / decided.length : null, deliberatelyWorse: { n: worse.length, caught, rewardedAsBetter: worse.filter(p => p.judge === 'edited better').length } };
}

// ── one text, absolute: does this passage work as a scene? (used to decide WHERE scene work is needed) ─────────────────────────────────────
export interface SceneRead { scores: Scores; total: number; needsWork: boolean; weak: Dim[]; evidence: string }
const SINGLE = (text: string, context: string) => `You are a fiction editor. Read this passage of a novel and judge it AS A SCENE.\n\n${RUBRIC}\n\nNARRATIVE CONTEXT (read-only):\n${context.slice(0, 1200)}\n\nPASSAGE:\n"""\n${text.slice(0, 7000)}\n"""\n\nReturn ONLY a JSON object: {"scores":{"goal_conflict":<0-4>,"escalation":<0-4>,"uncertainty":<0-4>,"state_change":<0-4>,"structural_function":<0-4>},"evidence":"one short quotation that justifies the lowest score"}`;
/** a passage needs scene work when it totals 10 or less out of 20, or two dimensions are at 1 or below; a passage that is not a scene (exposition) is decided before this call, by code */
const degenerate = (s: Scores) => DIMENSIONS.every(d => s[d] === s[DIMENSIONS[0]]) && (s[DIMENSIONS[0]] === 0 || s[DIMENSIONS[0]] === 4);   // five identical extremes is how a model echoes a template or answers without reading: it is not a reading
export async function sceneScore(text: string, context: string, ask: (p: string) => Promise<string>): Promise<SceneRead | null> {
  for (let attempt = 0; attempt < 2; attempt++) { const r = await sceneOnce(text, context, ask, attempt); if (r) return r; }
  return null;   // unreadable twice: no decision is taken on its account
}
async function sceneOnce(text: string, context: string, ask: (p: string) => Promise<string>, attempt: number): Promise<SceneRead | null> {
  try { const r = parseJSON<{ scores: unknown; evidence: string }>(await ask(SINGLE(text, context) + (attempt ? '\n\nYour previous answer gave the same number to all five dimensions. Read the passage again and score each dimension on its own, with different values where the passage differs.' : ''))); if (!r) return null; const sc = clean(r.scores); if (!sc || degenerate(sc)) return null;
    const total = DIMENSIONS.reduce((a, d) => a + sc[d], 0), weak = DIMENSIONS.filter(d => sc[d] <= 1);
    return { scores: sc, total, needsWork: total <= 10 || weak.length >= 2, weak, evidence: String(r.evidence ?? '').slice(0, 300) };
  } catch { return null; }
}
