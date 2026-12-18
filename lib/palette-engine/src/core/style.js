/** style.js — qué clase de película pide el texto, y cómo se traduce en luz, color y cámara. */
import { norm } from './lexicon.js';

export const GENRES = {
  thriller: { es: 'Suspense', en: 'Thriller', words: 'armas?|pistolas?|disparos?|sangre|asesin\\w*|amenaz\\w*|persig\\w+|policia|secuestr\\w*|gun|blood|gunshot|murder|threat|police', look: 'Neo-noir psychological thriller, low-key lighting, hard side light, deep shadows, shallow depth of field', palette: 'Desaturated teal shadows with warm practical highlights', light: { fill: 0.55, key: 1.35, rim: 1.25 } },
  horror: { es: 'Terror', en: 'Horror', words: 'terror|monstruo|fantasma|cadaver|grito\\w*|pesadilla|oscuridad|sombras?|demonio|ghost|scream|nightmare|corpse', look: 'Slow-burn horror, underexposed, single practical sources, long shadows', palette: 'Cold desaturated greens and blacks', light: { fill: 0.45, key: 1.1, rim: 1.5 } },
  romance: { es: 'Romance', en: 'Romance', words: 'amor|besos?|abraz\\w+|carino|enamor\\w+|boda|pareja|velada|love|kiss\\w*|wedding|couple', look: 'Intimate romantic drama, soft wrapped light, gentle bloom, very shallow depth of field', palette: 'Warm amber and soft rose', light: { fill: 0.95, key: 1.05, rim: 1.0 } },
  scifi: { es: 'Ciencia ficción', en: 'Science fiction', words: 'tiempo|espacio|abismo|futuro|nave|bucle|paradoja|galaxia|robot|time|space|future|loop|paradox', look: 'Cerebral science fiction, precise symmetrical compositions, controlled contrast, subtle surreal touches', palette: 'Cool blues against warm skin', light: { fill: 0.7, key: 1.1, rim: 1.35 } },
  comedy: { es: 'Comedia', en: 'Comedy', words: 'risas?|rie\\w*|broma\\w*|gracios\\w*|divertid\\w*|laugh\\w*|joke|funny', look: 'Bright character comedy, high-key lighting, clean readable compositions', palette: 'Fresh saturated colours', light: { fill: 1.2, key: 1.0, rim: 0.7 } },
  drama: { es: 'Drama', en: 'Drama', words: 'llor\\w+|familia|recuerd\\w+|perdon\\w*|muerte|adios|cry|family|goodbye|death', look: 'Grounded cinematic drama, naturalistic motivated light, 35mm film grain', palette: 'Muted natural colours', light: { fill: 0.85, key: 1.0, rim: 0.9 } },
};

/** Los géneros presentes en el texto, de más a menos. */
export function readGenre(text) {
  const n = norm(text);
  const score = Object.entries(GENRES).map(([id, g]) => [id, (n.match(new RegExp(`\\b(?:${g.words})\\b`, 'g')) ?? []).length * (id === 'thriller' || id === 'horror' ? 1.6 : 1)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);
  return score.length ? score.slice(0, 2).map(([id]) => id) : ['drama'];
}
export const styleFor = (genres) => ({
  style: `${GENRES[genres[0]].look}${genres[1] ? `, with ${GENRES[genres[1]].en.toLowerCase()} undertones` : ''}, photorealistic, natural skin`,
  palette: GENRES[genres[0]].palette,
});
