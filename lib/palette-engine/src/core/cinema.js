/**
 * cinema.js — vocabulario y proporciones de la fotografía de cine, tomados de fuentes publicadas.
 *
 *  · Tamaños de plano: CineScale (ECU, CU, MCU, MS, MLS, LS, ELS, insert).
 *  · Altura y ángulo de cámara: CineScale2 (Savardi et al., Data in Brief 51, 2023, 109627):
 *    ángulo cenital / picado / neutro / contrapicado / holandés; altura ojos / hombro / cadera /
 *    rodilla / suelo / aérea.
 *  · Movimientos: magcil/movie_shot_classification_dataset (MIT): de 1803 planos etiquetados la gran
 *    mayoría son fijos; aquí la cámara solo se mueve si el guion o un desplazamiento lo piden.
 *
 *  · Cine de animación: CineScale anime (cinescale.github.io/anime) usa los mismos ángulos y alturas,
 *    con la escala en general / medio / primer plano. Sus fotogramas exigen un acuerdo de uso solo
 *    para investigación, y publica recuentos por película, no por clase.
 *
 * De esas fuentes se usan las categorías y los recuentos publicados; ninguna imagen ni modelo.
 */
export const LEVELS = ['eye', 'shoulder', 'hip', 'knee', 'ground', 'aerial'];
/** Altura de la cámara respecto a los ojos del protagonista (m). El suelo es absoluto. */
export const LEVEL_DROP = { eye: 0, shoulder: 0.2, hip: 0.62, knee: 1.0 };

