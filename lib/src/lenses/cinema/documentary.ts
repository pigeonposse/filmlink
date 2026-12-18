/**
 * documentary.ts — "Documentary project generator" (Production Bible).
 *
 * From an idea, notes or an uploaded document, builds a complete ~30-35 page
 * documentary production dossier ready for pitching, funds and crew:
 *
 *   cover · synopsis & angle ("why now" thesis) · research dossier (context,
 *   key questions, sources, archive) · voices map (5-8 profiles) · locations &
 *   logistics · detailed act-by-act escaleta with times and emotional arc ·
 *   cinematographic & audio style with comps · production plan (team,
 *   timeline, high-level budget, risks) · market & distribution strategy ·
 *   annexes (director's statement, moodboard, archive list, bibliography).
 *
 * Strict sequential agent chaining — each pass receives the previous passes'
 * essence, so the dossier reads as ONE coherent project, not ten reports.
 */

import { callClaudeJSON }   from '@/lib/services/ai-client';
import { qualityPreamble }  from '@/lib/services/prompt-quality';
import { detectLanguage }   from '@/lib/utils/detect-language';
import { readFully }        from '@/lib/extraction/deep-digest';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DocuVoice {
  name_or_profile: string;       // real name if inferable, else the profile
  kind: string;                  // expert | witness | protagonist | living archive
  suggested_bio: string;
  narrative_role: string;
  unique_value: string;          // why they bring authority/emotion
  access_how: string;            // how to reach/approach them
}

export interface DocuLocation {
  name: string;
  tier: 'primary' | 'secondary';
  visual_narrative_value: string;
  logistics: string;             // permits, challenges
  alternative: string;
}

export interface DocuSequence {
  act: string;                   // Acto 1..3-5 / capítulo
  title: string;
  minutes: string;               // approximate time span
  what_happens: string;          // visual + audio + testimonies
  emotional_beat: string;
  broll: string;                 // possible B-roll / transitions
}

export interface DocuComp { title: string; why: string }

export interface DocumentaryDossier {
  title: string;
  logline: string;
  tagline: string;
  format: string;                       // largometraje / miniserie…
  cover_image_hint: string;             // evocative main-image suggestion

  synopsis: string;                     // 3-4 paragraphs, cinematic present
  angle: { thesis: string; why_now: string; rigor_angles: string[] };
  audience_tone: { audience: string; tone: string; moodboard: string[] };

  research: {
    context: string;                    // historical + current, detailed
    central_conflict: string;
    stakes: string;
    key_questions: string[];            // 5-7
    findings_sources: { finding: string; source: string }[];
    archive_material: string[];
  };

  voices: DocuVoice[];                  // 5-8
  locations: DocuLocation[];            // 4-8

  structure: {
    overview: string;                   // the narrative thread + total runtime
    sequences: DocuSequence[];
    visual_arc: string;
  };

  style: {
    documentary_mode: string;           // observacional / participativo / híbrido…
    cinematography: string;
    color_palette: string;
    camera_movement: string;
    editing: string;
    sound_music: string;
    narration: string;                  // VO or not, whose voice
    visual_comps: DocuComp[];           // 3-5
  };

  production: {
    timeline: { phase: string; duration: string; what: string }[];
    team: { role: string; responsibility: string }[];
    budget: { category: string; range: string; note: string }[];
    risks: { risk: string; mitigation: string }[];
  };

  market: {
    comps: DocuComp[];                  // 3-5 with performance notes
    platforms: string[];
    festivals: string[];
    target_strategy: string;
    impact_engagement: string;
  };

  annexes: {
    directors_statement: string;
    moodboard: string[];                // image descriptions per section
    archive_list: string[];
    bibliography: string[];
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

type P1 = Pick<DocumentaryDossier, 'title' | 'logline' | 'tagline' | 'format' | 'cover_image_hint' | 'synopsis' | 'angle' | 'audience_tone'>;
type P2 = Pick<DocumentaryDossier, 'research'>;
type P3 = Pick<DocumentaryDossier, 'voices' | 'locations'>;
type P4 = Pick<DocumentaryDossier, 'structure'>;
type P5 = Pick<DocumentaryDossier, 'style'>;
type P6 = Pick<DocumentaryDossier, 'production' | 'market'>;
type P7 = Pick<DocumentaryDossier, 'annexes'>;

export async function buildDocumentaryDossier(
  inputText: string,
  onProgress?: (msg: string, pct: number) => void,
  langHint?: string,
): Promise<DocumentaryDossier> {
  const lang     = langHint || detectLanguage(inputText);
  const preamble = qualityPreamble(lang);
  // Read the whole submission: a long treatment's ending is where the film's
  // real payoff lives, and truncation used to drop it.
  const input    = await readFully(inputText, 20000, { onProgress });

  // ── Pass 1: essence + solidification (thesis, why-now, audience/tone) ────────
  onProgress?.('Extracting the essence and solidifying the angle…', 10);
  const p1 = await callClaudeJSON<P1>({
    label: 'documentary/essence',
    max_tokens: 7000,
    prompt: `${preamble}

You are a documentary development executive. From the author's material below,
extract the ESSENCE and apply INDUSTRY RIGOR: convert the idea into a serious
angle (scientific, historical, psychological or social), with a strong thesis
and a "why now" justification. Then define audience and tone.

AUTHOR'S MATERIAL (idea, notes or document):
"""
${input}
"""

Return ONLY valid JSON:
{
  "title": "project title", "logline": "1-2 potent lines", "tagline": "sharp subtitle",
  "format": "feature documentary | documentary miniseries (with runtime, e.g. 90 min)",
  "cover_image_hint": "one evocative main-image suggestion for the cover",
  "synopsis": "3-4 cinematic paragraphs in present tense: beginning, middle, end",
  "angle": { "thesis": "the rigorous claim this film argues", "why_now": "why this documentary must exist NOW", "rigor_angles": ["2-4 serious angles: scientific/historical/psychological/social"] },
  "audience_tone": { "audience": "demographics + platforms where they live", "tone": "the tonal signature with comparables", "moodboard": ["4-6 image descriptions that set the look & feel"] }
}`,
  });

  const essence = JSON.stringify({ title: p1.title, thesis: p1.angle.thesis, synopsis: p1.synopsis, format: p1.format }).slice(0, 6000);

  // Passes are grouped into 4 stages by dependency and each stage's independent
  // passes run in PARALLEL. Running the 7 passes strictly in series took ~13-15
  // min — past the serverless time budget, so the final sections (production,
  // market, annexes) were truncated and the paid dossier came out half-empty.
  // Critical path: p1 → {p2,p5} → {p3,p7} → {p4,p6}.

  // ── Stage 2 (parallel): research dossier  +  visual & audio style ────────────
  onProgress?.('Researching context and defining the visual style…', 22);
  const [p2, p5] = await Promise.all([
    callClaudeJSON<P2>({
    label: 'documentary/research',
    max_tokens: 7000,
    prompt: `${preamble}

You are the research director of this documentary. Produce a deep research
dossier: historical AND current context, the central conflict and its stakes,
5-7 key unresolved questions the film will explore, concrete findings with
REAL sources (studies, events, data — name them; if uncertain, say "to verify"),
and possible archive material.

PROJECT: """${essence}"""
AUTHOR'S MATERIAL: """${input.slice(0, 8000)}"""

Return ONLY valid JSON:
{ "research": { "context": "detailed historical + current context, several paragraphs", "central_conflict": "", "stakes": "emotional + sociological stakes", "key_questions": ["5-7 questions"], "findings_sources": [ { "finding": "", "source": "study/event/dataset — real, or 'to verify'" } ], "archive_material": ["possible archive footage/photos/documents"] } }`,
    }),
    // p5 (style) needs only p1, so it runs alongside research instead of waiting.
    callClaudeJSON<P5>({
      label: 'documentary/style',
      max_tokens: 6000,
      prompt: `${preamble}

You are the director of photography + sound designer defining this
documentary's look & feel. Be concrete and filmable.

PROJECT: """${essence}"""
TONE: ${JSON.stringify(p1.audience_tone.tone).slice(0, 500)}

Return ONLY valid JSON:
{ "style": { "documentary_mode": "observational|participatory|hybrid|essay — and why", "cinematography": "", "color_palette": "", "camera_movement": "", "editing": "", "sound_music": "", "narration": "voice-over or not, whose voice, why", "visual_comps": [ { "title": "3-5 aesthetic comps (films/docs)", "why": "" } ] } }`,
    }),
  ]);

  // ── Stage 3 (parallel): voices + locations  +  annexes ──────────────────────
  // Both depend only on p2 (research), so they run together.
  onProgress?.('Mapping voices and locations, writing annexes…', 48);
  const [p3, p7] = await Promise.all([
    callClaudeJSON<P3>({
      label: 'documentary/voices-locations',
      max_tokens: 8000,
      prompt: `${preamble}

You are casting the VOICES and scouting the LOCATIONS of this documentary.
Voices: 5-8 detailed profiles (experts, witnesses, protagonists — include
non-experts if the story needs them). Locations: 4-8 (primary/secondary) with
visual/narrative justification, permits/logistics and an alternative each.

PROJECT: """${essence}"""
KEY QUESTIONS: ${JSON.stringify(p2.research.key_questions).slice(0, 1500)}

Return ONLY valid JSON:
{
  "voices": [ { "name_or_profile": "", "kind": "expert|witness|protagonist", "suggested_bio": "", "narrative_role": "", "unique_value": "why they bring authority or emotion", "access_how": "how to reach them" } ],
  "locations": [ { "name": "", "tier": "primary|secondary", "visual_narrative_value": "", "logistics": "permits + challenges", "alternative": "" } ]
}`,
    }),
    callClaudeJSON<P7>({
      label: 'documentary/annexes',
      max_tokens: 6000,
      prompt: `${preamble}

Write the dossier's ANNEXES: a personal, honest director's statement (first person: why THIS film matters to its maker), a moodboard
(image descriptions section by section), the archive wish-list, and a
bibliography drawn from the research.

PROJECT: """${essence}"""
RESEARCH SOURCES: ${JSON.stringify(p2.research.findings_sources).slice(0, 2000)}

Return ONLY valid JSON:
{ "annexes": { "directors_statement": "3-4 first-person paragraphs", "moodboard": ["6-10 image descriptions"], "archive_list": ["archive materials wish-list"], "bibliography": ["sources"] } }`,
    }),
  ]);

  // ── Stage 4 (parallel): structure  +  production & market ───────────────────
  // Both depend on p3 (voices/locations), so they run together.
  onProgress?.('Building structure, production plan and market…', 74);
  const [p4, p6] = await Promise.all([
    callClaudeJSON<P4>({
      label: 'documentary/structure',
      max_tokens: 8000,
      prompt: `${preamble}

You are structuring this documentary in 3-5 acts with approximate times
(matching the format's total runtime). For each sequence: what happens (visual
+ audio + which testimonies enter), the emotional beat, and possible B-roll.
The whole must draw ONE narrative thread and a visual arc.

PROJECT: """${essence}"""
VOICES: ${JSON.stringify(p3.voices.map(v => v.name_or_profile)).slice(0, 800)}
LOCATIONS: ${JSON.stringify(p3.locations.map(l => l.name)).slice(0, 600)}

Return ONLY valid JSON:
{ "structure": { "overview": "the narrative thread + how the runtime is distributed", "sequences": [ { "act": "Act 1", "title": "", "minutes": "0-12 min", "what_happens": "visual + audio + testimonies", "emotional_beat": "", "broll": "" } ], "visual_arc": "how the image evolves from opening to close" } }`,
    }),
    callClaudeJSON<P6>({
      label: 'documentary/production-market',
      max_tokens: 8000,
      prompt: `${preamble}

You are the executive producer. Produce (a) the production plan and (b) the
market strategy for this documentary. Realistic, Europe-aware (ICAA, ARTE,
Eurimages exist), high-level budget in RANGES (never fake precision).

PROJECT: """${essence}"""
LOCATIONS: ${JSON.stringify(p3.locations.map(l => l.name)).slice(0, 600)}

Return ONLY valid JSON:
{
  "production": {
    "timeline": [ { "phase": "Development|Pre-production|Shoot|Post-production|Distribution", "duration": "e.g. 3-4 months", "what": "" } ],
    "team": [ { "role": "director|DP|editor|producer|sound…", "responsibility": "" } ],
    "budget": [ { "category": "shoot|crew|post|rights|archive|contingency…", "range": "range in the project's currency", "note": "justification + saving tips" } ],
    "risks": [ { "risk": "", "mitigation": "" } ]
  },
  "market": {
    "comps": [ { "title": "3-5 similar documentaries", "why": "their angle + performance if known" } ],
    "platforms": ["Netflix|HBO|PBS|ARTE|BBC|regional streamers…"],
    "festivals": ["IDFA|Sundance|Hot Docs|Sheffield DocFest|CPH:DOX…"],
    "target_strategy": "",
    "impact_engagement": "social/educational impact + engagement plan"
  }
}`,
    }),
  ]);

  onProgress?.('Assembling the dossier…', 94);
  return { ...p1, ...p2, ...p3, ...p4, ...p5, ...p6, ...p7 };
}
