/**
 * space.js — lee en el guion cómo es cada lugar: tamaño, carácter, objetos nombrados, cuántos son,
 * de qué color y dónde están. Todo por reglas.
 */
import { OBJECTS, PLACES, TRAITS, COLORS } from './world.js';
import { norm } from './lexicon.js';

const compile = (src) => new RegExp(`\\b(?:${src})\\b`);
const OBJ = Object.entries(OBJECTS).map(([id, [words]]) => ({ id, re: new RegExp(`\\b(?:${words})\\b`, 'g') }));
const PLC = Object.entries(PLACES).map(([id, p]) => ({ id, re: compile(p.words) }));
const TRT = TRAITS.map(([src, effect, en]) => ({ re: compile(src), effect, en }));
const CLR = COLORS.map(([src, hex, en]) => ({ re: new RegExp(`^\\s*(?:de color |color )?(?:${src})\\b`), before: new RegExp(`\\b(?:${src})\\s+$`), hex, en }));
const NUM = { un: 1, una: 1, uno: 1, a: 1, an: 1, one: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5, seis: 6, six: 6, siete: 7, seven: 7, ocho: 8, eight: 8, nueve: 9, diez: 10, ten: 10, varios: 4, varias: 4, several: 4, muchos: 8, muchas: 8, many: 8, unos: 3, unas: 3, some: 3 };

/** El lugar nombrado en la frase: gana el que se menciona antes. */
export function findPlace(text) {
  const n = norm(text);
  let best = null;
  for (const p of PLC) { const m = p.re.exec(n); if (m && (!best || m.index < best.at || (m.index === best.at && m[0].length > best.length))) best = { id: p.id, at: m.index, length: m[0].length }; }
  return best?.id ?? null;
}

/** Los objetos que nombra una frase, en orden de lectura. */
export const objectsIn = (text) => {
  const n = norm(text);
  return OBJ.map((o) => { o.re.lastIndex = 0; const m = o.re.exec(n); return m && { id: o.id, at: m.index }; }).filter(Boolean).sort((a, b) => a.at - b.at).map((o) => o.id);
};

/** Añade al espacio lo que la frase cuenta de él. */
export function describeSpace(space, text) {
  const n = norm(text);
  for (const m of OBJ) {
    m.re.lastIndex = 0;
    for (const hit of n.matchAll(m.re)) {
      const before = n.slice(Math.max(0, hit.index - 24), hit.index), after = n.slice(hit.index + hit[0].length);
      const clause = after.split(/[.,;:]| y | and /)[0];
      const said = before.split(/[.,;:]| y | and /).at(-1).trim().split(/\s+/).slice(-2).reverse();
      const count = said.map((w) => NUM[w]).find(Boolean) ?? (/s$/.test(hit[0]) ? 3 : 1);
      const color = CLR.find((c) => c.re.test(after) || c.before.test(before));
      const at = /\b(?:al fondo|in the back|far end)\b/.test(clause) || /\bal fondo\b/.test(before.split(/[.,;:]| y | and /).at(-1)) ? 'back'
        : /\b(?:centro|medio|middle|cent(?:er|re))\b/.test(clause) ? 'center'
        : /\b(?:izquierda|left)\b/.test(clause) ? 'left' : /\b(?:derecha|right)\b/.test(clause) ? 'right'
        : /\b(?:esquina|rincon|corner)\b/.test(clause) ? 'corner' : null;
      const old = space.objects.find((o) => o.id === m.id);
      if (old) { old.count = Math.max(old.count, count); old.color ??= color?.hex ?? null; old.at ??= at; }
      else space.objects.push({ id: m.id, count: Math.min(count, 12), color: color?.hex ?? null, colorName: color?.en ?? null, at });
    }
  }
  // los rasgos solo cuentan si acompañan a la palabra del lugar («un pasillo largo y antiguo»)
  const place = PLC.find((p) => p.id === space.location)?.re.exec(n);
  if (place || space.heading === text) {
    const near = space.heading === text ? n : n.slice(Math.max(0, place.index - 30), place.index + place[0].length + 40);
    for (const t of TRT) if (t.re.test(near) && !space.traits.includes(t.en)) space.traits.push(t.en);
    const wall = /\bparedes?\s+(\w+)|(\w+)\s+walls?\b/.exec(n);
    if (wall) space.wallColor = CLR.find((c) => c.re.test(wall[1] ?? wall[2]))?.hex ?? space.wallColor;
  }
  return space;
}
