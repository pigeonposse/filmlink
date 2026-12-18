/**
 * opening-generator.ts — the agentic BRAIN of the Opening Generator (Phase 1).
 *
 * Four specialist agents run as a hardened multi-pass chain through the project's
 * central callClaudeJSON (so it inherits truncation-retry, safeShape, and the
 * 429/network resilience). It is Music-First and comment-driven, and the user's
 * own escaleta is the supreme authority:
 *
 *   Music Supervisor → Director → Cinematographer → Editor
 *
 * Output is an editable Master Escaleta + Editing Plan (pure text, NO video), so
 * the user refines the shot list before any costly render. Each agent self-scores
 * against its weight profile for full traceability.
 */
import { callClaudeJSON } from '@/lib/services/ai-client';
import {
  AGENT_WEIGHTS, adjust, explain, weightSystemBlock, type WeightProfile,
} from '@/lib/opening/weights';
import type {
  OpeningInputs, OpeningProject, MusicMap, MasterEscaleta, EditingPlan,
} from '@/lib/opening/types';

const PRIORITY_LAW = `INPUT PRIORITY (never violate): user escaleta > user comments > script > reference images > your own inference. When two conflict, the higher one wins and you say so. Comments are the DIRECTOR'S ORDERS, not suggestions — obey them literally, including exact timings ("at 0:32 …").`;

function block(label: string, text?: string): string {
  const t = (text ?? '').trim();
  return t ? `\n${label}:\n"""${t.slice(0, 6000)}"""\n` : '';
}

function commentsBlock(inputs: OpeningInputs, scopes: string[]): string {
  const cs = (inputs.comments ?? []).filter(c => scopes.includes(c.scope));
  if (!cs.length) return '';
  const lines = cs.map(c => `- [${c.priority.toUpperCase()}${c.target ? ' · ' + c.target : ''}] ${c.text}`);
  return `\nDIRECTOR'S COMMENTS (high weight — obey):\n${lines.join('\n')}\n`;
}

/** Comments can re-weight an agent: a high-priority note about tension bumps it. */
function dynamicWeights(inputs: OpeningInputs, base: WeightProfile, keyword: RegExp, dim: string): WeightProfile {
  const hit = (inputs.comments ?? []).some(c => c.priority === 'high' && keyword.test(c.text));
  return hit ? adjust(base, { [dim]: (base.weights[dim] ?? 0) + 0.12 }) : base;
}

const scoreOf = (p: WeightProfile, metrics: unknown) =>
  explain(p, (metrics && typeof metrics === 'object' ? metrics : {}) as Record<string, number>);

export async function buildOpening(
  inputs: OpeningInputs,
  onProgress?: (msg: string, pct: number) => void,
): Promise<OpeningProject> {
  const dur = inputs.targetDurationSec ?? 75;
  const style = inputs.style || 'cinematic';
  const aspect = inputs.aspect ?? '16:9';
  const scores: OpeningProject['scores'] = {};

  // ── Agent 1: Music Supervisor → the spine ───────────────────────────────────
  onProgress?.('Music Supervisor — mapping the track…', 15);
  const musicProfile = AGENT_WEIGHTS.music_supervisor;
  const music = await callClaudeJSON<{ music_map: MusicMap; metrics: Record<string, number> }>({
    label: 'opening/music',
    max_tokens: 6000,
    prompt: `${weightSystemBlock('music_supervisor', musicProfile)}
${PRIORITY_LAW}

You are the Music Supervisor. Build the MUSIC MAP that the whole opening is built around (Music-First). Target duration ~${dur}s.
${inputs.music?.bpm ? `Known BPM: ${inputs.music.bpm}. ` : ''}${inputs.music?.key ? `Key: ${inputs.music.key}. ` : ''}${inputs.music?.durationSec ? `Track length: ${inputs.music.durationSec}s.` : ''}
${block('MUSIC BRIEF / FEATURES', inputs.music?.brief || JSON.stringify(inputs.music?.sections ?? []))}
${commentsBlock(inputs, ['global', 'asset'])}

Return ONLY valid JSON:
{ "music_map": { "bpm": ${inputs.music?.bpm ?? 140}, "key": "e.g. A minor", "durationSec": ${dur}, "sections": [ { "label": "intro|build|drop|verse|chorus|bridge|outro", "start": 0.0, "end": 8.0, "energy": 0.4, "pacing": "visual pacing recommendation for this section" } ], "strongBeats": [0.0, 1.6, 3.2], "energyCurve": [ { "t": 0.0, "energy": 0.3 } ], "emotionalArc": "the emotional journey the music takes" },
  "metrics": { ${Object.keys(musicProfile.weights).map(k => `"${k}": 0.85`).join(', ')} } }`,
  });
  scores.music_supervisor = scoreOf(musicProfile, music.metrics);
  const musicMap = music.music_map as MusicMap;
  const musicBrief = JSON.stringify({ bpm: musicMap.bpm, sections: musicMap.sections, arc: musicMap.emotionalArc }).slice(0, 2500);

  // ── Agent 2: Director → creative vision ─────────────────────────────────────
  onProgress?.('Director — shaping the creative vision…', 40);
  const dirProfile = dynamicWeights(inputs, AGENT_WEIGHTS.director, /tensi[oó]n|tension|impact|brutal|dol[ae]r/i, 'tension_emocional');
  const vision = await callClaudeJSON<{ creative_vision: string; sacred_elements: string[]; metrics: Record<string, number> }>({
    label: 'opening/vision',
    max_tokens: 5000,
    prompt: `${weightSystemBlock('director', dirProfile)}
${PRIORITY_LAW}

You are the Director of this ${dur}s opening (style: ${style}, aspect: ${aspect}, intensity: ${inputs.intensity ?? 'balanced'}). Using the music map as the spine, define the CREATIVE VISION: the emotional arc, the central message, the visual signature, and the priority ledger (which user elements are SACRED).
MUSIC MAP: """${musicBrief}"""
${block('USER ESCALETA (SUPREME AUTHORITY — enrich, never ignore)', inputs.userEscaleta)}
${block('SCRIPT / SYNOPSIS', inputs.script)}
${block('IDEA DOCUMENT', inputs.ideaDocument)}
${inputs.names?.length ? `\nNAMES/CREDITS: ${inputs.names.join(', ')}\n` : ''}${inputs.hasLogo ? '\nA LOGO must be integrated coherently.\n' : ''}
${commentsBlock(inputs, ['global', 'section'])}

Return ONLY valid JSON:
{ "creative_vision": "several paragraphs: emotional arc, message, visual signature, how the opening opens and closes",
  "sacred_elements": ["the user elements you will treat as untouchable"],
  "metrics": { ${Object.keys(dirProfile.weights).map(k => `"${k}": 0.85`).join(', ')} } }`,
  });
  scores.director = scoreOf(dirProfile, vision.metrics);

  // ── Agent 3: Cinematographer → the Master Escaleta (shot list) ──────────────
  onProgress?.('Cinematographer — building the master escaleta…', 68);
  const dpProfile = AGENT_WEIGHTS.cinematographer;
  const esc = await callClaudeJSON<{ shots: MasterEscaleta['shots']; title: string; metrics: Record<string, number> }>({
    label: 'opening/escaleta',
    max_tokens: 9000,
    prompt: `${weightSystemBlock('cinematographer', dpProfile)}
${PRIORITY_LAW}

You are the Cinematographer. Turn the vision into the MASTER ESCALETA: a beat-aligned shot list for a ${dur}s opening. Every shot's start/end must fall on the music's beats/sections. Use the 5-aspect taxonomy (subject, subject motion, scene, spatial framing, camera). Pin every relevant user comment to the shot it targets.
VISION: """${vision.creative_vision.slice(0, 3000)}"""
MUSIC SECTIONS: """${JSON.stringify(musicMap.sections).slice(0, 1800)}"""
STRONG BEATS (land cuts here): ${JSON.stringify(musicMap.strongBeats).slice(0, 600)}
${block('USER ESCALETA (base — build ON it, keep its beats)', inputs.userEscaleta)}
${inputs.names?.length ? `\nNAMES to place as kinetic typography: ${inputs.names.join(', ')}\n` : ''}
${commentsBlock(inputs, ['section', 'shot'])}

Return ONLY valid JSON:
{ "title": "opening title",
  "shots": [ { "id": "shot_01", "start": 0.0, "end": 3.8, "musicSection": "intro", "beatAligned": true, "description": "full cinematic description", "camera": { "angle": "low", "movement": "slow push-in", "lens": "35mm anamorphic" }, "lighting": "", "elements": ["logo_appear", "name_01", "character_A"], "mood": "mysterious_build", "userComments": ["the comment pinned here, if any"], "priority": "high" } ],
  "metrics": { ${Object.keys(dpProfile.weights).map(k => `"${k}": 0.85`).join(', ')} } }`,
  });
  scores.cinematographer = scoreOf(dpProfile, esc.metrics);

  const masterEscaleta: MasterEscaleta = {
    title: esc.title || 'Opening',
    durationSec: dur,
    style,
    aspect,
    musicSync: { bpm: musicMap.bpm, sections: musicMap.sections },
    shots: esc.shots ?? [],
    sacredElements: vision.sacred_elements ?? [],
  };

  // ── Agent 4: Editor → the Editing Plan ──────────────────────────────────────
  onProgress?.('Editor — planning the final cut…', 88);
  const edProfile = AGENT_WEIGHTS.editor;
  const shotBrief = JSON.stringify((masterEscaleta.shots ?? []).map(s => ({ id: s.id, start: s.start, end: s.end, elements: s.elements }))).slice(0, 3500);
  const edit = await callClaudeJSON<{ editing_plan: EditingPlan; metrics: Record<string, number> }>({
    label: 'opening/edit',
    max_tokens: 6000,
    prompt: `${weightSystemBlock('editor', edProfile)}
${PRIORITY_LAW}

You are the Editor. From the shot list + music map, produce the EDITING PLAN: transitions (each justified + whether it lands on a beat), kinetic typography timing for each name, logo behaviour (appear/track/exit), a global color grade, a final quality checklist, and how SELECTIVE regeneration should work (regenerate only flagged shots, re-inject their comments).
SHOTS: """${shotBrief}"""
STRONG BEATS: ${JSON.stringify(musicMap.strongBeats).slice(0, 600)}
${inputs.names?.length ? `\nNAMES: ${inputs.names.join(', ')}\n` : ''}${inputs.hasLogo ? '\nLOGO present — plan its tracking/animation.\n' : ''}
${commentsBlock(inputs, ['global', 'shot', 'asset'])}

Return ONLY valid JSON:
{ "editing_plan": { "transitions": [ { "fromShot": "shot_01", "toShot": "shot_02", "type": "match cut|whip pan|morph|hard cut", "onBeat": true } ], "typography": [ { "name": "", "shotId": "", "animation": "", "onBeat": true } ], "logo": ${inputs.hasLogo ? '{ "appearShot": "", "behaviour": "", "exitShot": "" }' : 'null'}, "colorGrade": "", "qualityChecklist": ["beats aligned", "logo consistent", "names legible"], "regenerationNotes": "how to regenerate only flagged shots" },
  "metrics": { ${Object.keys(edProfile.weights).map(k => `"${k}": 0.85`).join(', ')} } }`,
  });
  scores.editor = scoreOf(edProfile, edit.metrics);

  onProgress?.('Assembling the opening plan…', 96);
  return {
    musicMap,
    creativeVision: vision.creative_vision,
    masterEscaleta,
    editingPlan: edit.editing_plan as EditingPlan,
    scores,
  };
}
