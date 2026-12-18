/**
 * emotion-band.ts — the emotional register of a passage, measured, and the band the edit may not leave.
 *
 * The engine reads each passage and gets percentages (valence, arousal, dread, tension). The correction may change HOW the register is carried (the mechanics below) but not HOW MUCH of it there is:
 * the audit measures the edit again and rejects one that drifts outside the band. The measuring is a provider, so a richer one (the Totemheart kernel: appraisal, PAD state, attractors) can replace the lexical default.
 */

export interface Affect { valence: number; arousal: number; dread: number; tension: number }
export type AffectProvider = (text: string, lang: string) => Affect;

const POS = { es: /(?<![\p{L}])(?:alegr|sonri|ternur|calid|cari[ñn]|amor|esperanz|paz\b|serena|dulce|luz\b|abraz|risa|reír|rieron|consuel|gratitud|orgullo|belleza|hermos)/giu, en: /(?<![\p{L}])(?:joy|smil|tender|warm|love|hope|peace|calm|sweet|light\b|embrac|laugh|comfort|grateful|proud|beaut)/giu };
const NEG = { es: /(?<![\p{L}])(?:muert|sangr|sangre|cadáver|cuchill|golpe|gritó|grito|herid|dolor|terror|miedo|pavor|horror|oscur|negr[oa]\b|frío|helad|llor|rabia|odio|traici|crimen|asesin|despedaz|desmembr|angusti|desespera|amenaz|huy[óe]|temblor|tembl|angustia|ominos|funest|presagi)/giu, en: /(?<![\p{L}])(?:death|dead|blood|bleed|corpse|knife|blow|scream|wound|pain|terror|fear|dread|horror|dark|black\b|cold|weep|rage|hatred|betray|crime|murder|dismember|anguish|despair|threat|flee|tremb|ominous)/giu };
const MOTION = { es: /(?<![\p{L}])(?:corri|corr[ií]a|gritó|golpe|arrebat|saltó|lanz|huy|persegu|empuj|arranc|estall|rug|atac|disparo|cuchill|forceje|temblor|tembl|latid|jade)/giu, en: /(?<![\p{L}])(?:ran\b|run|scream|struck|hit|snatch|jump|hurl|flee|chase|push|tore|burst|roar|attack|shot|knife|struggl|tremb|pulse|gasp)/giu };
const FEAR = { es: /(?<![\p{L}])(?:miedo|terror|pavor|horror|espanto|temor|angusti|ominos|presagi|siniestr|escalofr|pánico|aterr|sobrecog|funest)/giu, en: /(?<![\p{L}])(?:fear|terror|dread|horror|fright|panic|sinister|ominous|chill|terrif|horrif|foreboding)/giu };
// French and German have lists of their own; Portuguese and Italian share the Spanish ones (same roots); every other language falls back to English
const FR = { pos: /(?<![\p{L}])(?:joie|sourir|tendress|chaleur|amour|espoir|paix\b|serein|doux|douce|lumière|embrass|rire|réconfort|gratitude|fierté|beauté)/giu, neg: /(?<![\p{L}])(?:mort|saign|sang\b|cadavre|couteau|coup\b|cri[aé]|blessé|douleur|terreur|peur|effroi|horreur|noir|froid|glac|pleur|rage|haine|trahi|crime|assassin|angoisse|désespoir|menace|fuy|tremblement|trembl|sinistre|funeste|présage)/giu, motion: /(?<![\p{L}])(?:court|courut|cri[aé]|frapp|arrach|saut|lanç|fuy|poursuiv|poussa|éclat|rugi|attaqu|coup de feu|couteau|lutt|trembl|pouls|haleta)/giu, fear: /(?<![\p{L}])(?:peur|terreur|effroi|horreur|épouvante|crainte|angoisse|panique|sinistre|frisson|terrifi|funeste|présage)/giu };
const DE = { pos: /(?<![\p{L}])(?:freude|lächel|zärtlich|wärme|liebe|hoffnung|frieden|ruhig|sanft|licht\b|umarm|lach|trost|dankbar|stolz|schönheit)/giu, neg: /(?<![\p{L}])(?:tod\b|tot\b|blut|leiche|messer|schlag|schrie|verletzt|schmerz|schrecken|angst|entsetzen|grauen|dunkel|schwarz|kalt|weint|wut|hass|verrat|verbrechen|mord|verzweifl|bedroh|floh|zitter|unheil|düster)/giu, motion: /(?<![\p{L}])(?:rannte|lief\b|schrie|schlug|riss|sprang|schleuder|floh|verfolg|stieß|brach aus|brüllte|angriff|schuss|messer|kämpf|zitter|puls|keuchte)/giu, fear: /(?<![\p{L}])(?:angst|furcht|schrecken|entsetzen|grauen|panik|unheimlich|schauder|erschrock|unheil|düster)/giu };
const L = (lang: string): 'es' | 'en' | 'fr' | 'de' => { const c = (lang || 'en').slice(0, 2).toLowerCase(); return (c === 'fr' ? 'fr' : c === 'de' ? 'de' : ['es', 'pt', 'it', 'ca', 'gl'].includes(c) ? 'es' : 'en'); };
const LEX = (l: 'es' | 'en' | 'fr' | 'de') => l === 'fr' ? FR : l === 'de' ? DE : { pos: POS[l], neg: NEG[l], motion: MOTION[l], fear: FEAR[l] };
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

let provider: AffectProvider | null = null;
/** a richer measuring (the Totemheart kernel, for instance) replaces the lexical one */
export const setAffectProvider = (p: AffectProvider | null) => { provider = p; };

export function lexicalAffect(text: string, lang: string): Affect {
  const l = L(lang), words = Math.max(1, (text.match(/\p{L}+/gu) ?? []).length), per = (re: RegExp) => ((text.match(re) ?? []).length) / words * 1000;
  const lx = LEX(l), pos = per(lx.pos), neg = per(lx.neg), mo = per(lx.motion), fe = per(lx.fear), ex = ((text.match(/[!¡]/g) ?? []).length) / words * 1000;
  const sents = text.split(/(?<=[.!?…])\s+/).map(s => (s.match(/\p{L}+/gu) ?? []).length).filter(Boolean), short = sents.length ? sents.filter(n => n <= 8).length / sents.length : 0;
  const valence = Math.round((pos - neg) / (pos + neg + 8) * 100) / 100, arousal = Math.round(clamp(0.4 * clamp(mo / 14) + 0.3 * clamp(ex / 12) + 0.3 * clamp(short / 0.5)) * 100) / 100, dread = Math.round(clamp(fe / 10) * 100) / 100;
  return { valence, arousal, dread, tension: Math.round(clamp(0.4 * arousal + 0.35 * dread + 0.25 * clamp(-valence * 1.5)) * 100) / 100 };
}
export const affectOf = (text: string, lang: string): Affect => (provider ?? lexicalAffect)(text, lang);

/** the edit may move each axis by this much (a tenth to a sixth of its scale) and no more */
export const BAND = { valence: 0.25, arousal: 0.18, dread: 0.15, tension: 0.15 } as const;
export function affectDrift(original: string, edited: string, lang: string): { drift: string[]; before: Affect; after: Affect } {
  const before = affectOf(original, lang), after = affectOf(edited, lang), drift: string[] = [];
  for (const k of ['valence', 'arousal', 'dread', 'tension'] as const) { const d = after[k] - before[k]; if (Math.abs(d) > BAND[k]) drift.push(`${k} ${d > 0 ? 'rose' : 'fell'} from ${before[k]} to ${after[k]} (allowed ±${BAND[k]})`); }
  return { drift, before, after };
}

/** how a register is carried (craft mechanics): chosen by what the passage actually measures, never added to a passage that does not have it */
export function emotionBrief(a: Affect): string {
  const m: string[] = [];
  if (a.dread >= 0.25) m.push('Dread: carry it by delay and withholding (the thing seen late or not fully), narrowing of the senses to one detail, a sound that stops, a gesture that comes too late — never by naming the feeling or the omen.');
  if (a.arousal >= 0.4) m.push('Arousal: short clauses and hard verbs at the moments of action; the long sentence only where the body is still.');
  if (a.tension >= 0.35) m.push('Tension: keep the information the reader is waiting for one beat away; let dialogue answer a different question than the one asked.');
  if (a.valence >= 0.15) m.push('Warmth: concrete small gestures and objects of care; no abstract praise.');
  if (a.arousal < 0.25 && a.dread < 0.2) m.push('Calm register: long, even sentences; no spikes.');
  return ['=== EMOTIONAL REGISTER (measured on this passage; the edit may not leave this band) ===', `valence ${a.valence} (±${BAND.valence}) · arousal ${a.arousal} (±${BAND.arousal}) · dread ${a.dread} (±${BAND.dread}) · tension ${a.tension} (±${BAND.tension})`, 'You may change HOW the register is carried, never HOW MUCH of it there is: do not make the passage darker, calmer, more violent or more tender than it is.', ...m.map(x => '- ' + x)].join('\n');
}
