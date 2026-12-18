/**
 * emotion.js — qué siente cada personaje en cada momento y cuánta tensión tiene la escena.
 *
 * Dos motores del autor, reutilizados sin modelos ni red:
 *  · Totemheart · EmotionSpace: vector valencia/activación/dominancia con inercia e histéresis,
 *    y la mezcla de emociones nombradas.
 *  · Filmlink · emotion-band: registro léxico del pasaje (valencia, activación, pavor, tensión).
 * El núcleo conversacional completo de Totemheart no se usa: lee diálogos con un agente, no narrativa.
 */
import { EmotionSpace, EMOTION_COORDS } from '../../vendor/totemheart/EmotionSpace.js';
import { lexicalAffect } from '../../vendor/filmlink/emotion-band.js';
import { norm } from './lexicon.js';

/** pista en el texto → emoción y fuerza (comparado en minúsculas y sin tildes) */
const CUES = [
  ['fear', 1.0, 'miedo|asusta\\w*|aterr\\w+|terror|pavor|panico|tembl\\w+|escalofr\\w+|afraid|scared|terrified|fear\\w*|trembl\\w+|panic'],
  ['fear', 1.0, 'dispar\\w+|un arma|el arma|pistola|sangre|sangrando|gunshot|shoots?|a gun|the gun|blood\\w*'],
  ['anger', 0.6, 'conteniendose|no se puede contener|exaspera\\w+'],
  ['sadness', 0.5, 'silencio incomodo|evitar hablar|escalofrio|awkward silence'],
  ['fear', 0.55, 'sombras?|figura|extran\\w+|desconocid\\w+|oscur\\w+|alguien me (?:llam|sigu)\\w*|llamo por mi nombre|huye\\w*|shadows?|stranger|darkness|called my name|flees?'],
  ['surprise', 0.9, 'de repente|de pronto|sorpr\\w+|sobresalt\\w+|suddenly|surpris\\w+|startl\\w+|gasps?'],
  ['sadness', 1.0, 'llor\\w+|triste\\w*|lagrimas?|solloz\\w+|pena\\b|cr(?:y|ies|ied|ying)|sad\\w*|tears?|sobs?|weep\\w*'],
  ['despair', 0.9, 'desesper\\w+|derrumb\\w+|se desploma\\w*|sin salida|despair\\w*|hopeless|collapses?'],
  ['anger', 1.0, 'furios\\w+|enfad\\w+|enoj\\w+|rabia|odi[ao]\\w*|golpe\\w+|grita con rabia|angry|furious|rage|hates?|punch\\w*|slams?'],
  ['frustration', 0.7, 'frustr\\w+|hart[oa]\\b|molest\\w+|irritad\\w+|frustrat\\w+|annoyed|fed up'],
  ['joy', 1.0, 'alegr\\w+|feliz|felices|sonri\\w+|r[ií]en?\\b|risa|celebra\\w*|baila\\w*|happy|joy\\w*|smil\\w+|laugh\\w*|danc\\w+|cheer\\w*'],
  ['love', 0.9, 'amor|ama\\b|abraz\\w+|besa\\w*|beso|carino|ternura|love[sd]?\\b|hugs?|kiss\\w*|tender\\w*'],
  ['hope', 0.8, 'esperanz\\w+|ilusion\\w*|confia en que|hope\\w*'],
  ['relief', 0.8, 'alivi\\w+|suspira\\w*|por fin|relie\\w+|sighs?|at last'],
  ['pride', 0.8, 'orgull\\w+|triunf\\w+|victoria|gana\\b|proud|triumph\\w*|wins?\\b'],
  ['shame', 0.8, 'verguenza|avergonz\\w+|humill\\w+|ashamed|shame|humiliat\\w+'],
  ['guilt', 0.8, 'culpa|culpable|arrepient\\w+|perdon\\w*|guilt\\w*|regret\\w*|sorry'],
  ['disgust', 0.8, 'asco|repugn\\w+|disgust\\w*|revolt\\w+'],
  ['nostalgia', 0.7, 'recuerd\\w+|nostalg\\w+|infancia|remember\\w*|nostalg\\w+|childhood'],
  ['compassion', 0.7, 'consuel\\w+|ayuda\\w*|compasion|comfort\\w*|helps?'],
  ['trust', 0.6, 'confia\\w*|calma\\w*|tranquil\\w+|seren\\w+|trusts?|calm\\w*|peaceful'],
].map(([emotion, weight, src]) => ({ emotion, weight, re: new RegExp(`\\b(?:${src})`, 'g') }));

export const EMOTIONS = Object.keys(EMOTION_COORDS);
export const EMOTION_ES = { joy: 'Alegría', sadness: 'Tristeza', fear: 'Miedo', anger: 'Ira', surprise: 'Sorpresa', disgust: 'Asco', love: 'Cariño', shame: 'Vergüenza', pride: 'Orgullo', guilt: 'Culpa', hope: 'Esperanza', frustration: 'Frustración', despair: 'Desesperación', compassion: 'Compasión', gratitude: 'Gratitud', trust: 'Calma', remorse: 'Remordimiento', envy: 'Envidia', jealousy: 'Celos', nostalgia: 'Nostalgia', amusement: 'Diversión', embarrassment: 'Apuro', relief: 'Alivio', neutral: 'Neutro' };

/** Estímulos que trae una frase. «no tiene miedo» no cuenta. */
export function appraise(text) {
  const n = norm(text), hits = [];
  // gritar: mayúsculas entre exclamaciones
  if (/¡{1,}[^a-zñáéíóú]{6,}!{1,}|\b[A-ZÁÉÍÓÚÑ ]{8,}!{1,}/.test(text) || /!{3,}/.test(text)) hits.push({ emotion: 'anger', weight: 1 });
  for (const cue of CUES) {
    for (const m of n.matchAll(cue.re)) {
      if (/\b(?:no|sin|nunca|not|never|without)\s+(?:\w+\s+)?$/.test(n.slice(0, m.index))) continue;
      hits.push({ emotion: cue.emotion, weight: cue.weight });
      break;
    }
  }
  return hits;
}

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const r2 = (v) => Math.round(v * 100) / 100;

/** Memoria emocional de un reparto a lo largo del guion. */
export function emotionTracker(language = 'es') {
  const minds = new Map();
  let tension = 0;
  const mind = (id) => minds.get(id) ?? minds.set(id, { space: new EmotionSpace(), name: 'neutral', intensity: 0 }).get(id);

  return {
    newScene() { for (const m of minds.values()) { const v = m.space.vector; m.space.setVector(v.valence * 0.5, v.arousal * 0.5, v.dominance * 0.5); m.intensity *= 0.5; } tension *= 0.5; },
    /** una frase: `subject` la vive de lleno; `others` se contagian en parte */
    step(text, subject, others = []) {
      const hits = appraise(text), register = lexicalAffect(text, language);
      for (const [id, share] of [[subject, 1], ...others.map((o) => [o, 0.4])]) {
        const m = mind(id), v = m.space.vector;
        m.space.setVector(v.valence * 0.62, v.arousal * 0.62, (v.dominance ?? 0) * 0.62);     // lo anterior se va apagando
        m.intensity *= 0.6;
        for (const h of hits) {
          const c = EMOTION_COORDS[h.emotion];
          m.space.applySpike({ ...c, weight: h.weight * share * 0.9 });
          if (h.weight * share >= m.intensity) { m.name = h.emotion; m.intensity = h.weight * share; }
        }
        if (!hits.length && register.tension > 0.2) m.space.applySpike({ valence: register.valence, arousal: register.arousal, dominance: 0, weight: register.tension * share });
        if (m.intensity < 0.22) m.name = 'neutral';
      }
      const peak = Math.max(0, ...hits.map((h) => h.weight * Math.max(0, EMOTION_COORDS[h.emotion].arousal) * (EMOTION_COORDS[h.emotion].valence < 0.3 ? 1 : 0.45)));
      tension = clamp(tension * 0.65 + peak * 0.6 + register.tension * 0.35);
      const state = (id) => {
        const m = mind(id), v = m.space.vector;
        return { name: m.name, intensity: r2(clamp(m.intensity)), valence: r2(v.valence), arousal: r2(v.arousal), dominance: r2(v.dominance ?? 0), blend: Object.entries(m.space.getBlend(3)).map(([e, s]) => [e, Math.round(s * 100)]) };
      };
      return { tension: Math.round(tension * 100), cast: Object.fromEntries([subject, ...others].map((id) => [id, state(id)])) };
    },
  };
}

/** Emoción elegida a mano en la interfaz, con la misma forma que la calculada. */
export function manualEmotion(name, intensity) {
  const c = EMOTION_COORDS[name], k = clamp(intensity);
  return { name, intensity: r2(k), valence: r2(c.valence * k), arousal: r2(c.arousal * k), dominance: r2(c.dominance * k), blend: [[name, 100]] };
}
export const NEUTRAL = manualEmotion('neutral', 0);
