/**
 * tts-text.ts — turn written prose into text a narrator can actually SAY.
 *
 * THE PROBLEM THIS SOLVES
 * A TTS engine reads glyphs, not meaning. Handed raw manuscript prose it says
 * "Capítulo X V I I" instead of "capítulo diecisiete", spells "1808" as digits,
 * reads "Sr." as "ser", and stumbles on "pp. 45-72". None of that is audible in
 * a text preview — it only shows up once you have paid for two hours of audio.
 * Everything here runs BEFORE synthesis, deterministically, with no AI cost.
 *
 * Scope is deliberately conservative: only patterns whose spoken form is
 * unambiguous are expanded. Anything uncertain is left exactly as written,
 * because a wrong expansion is worse than a mispronounced token — the engine
 * usually recovers from the latter.
 */

type Lang = 'es' | 'en';

// ── Number → words ────────────────────────────────────────────────────────────

const ES_UNITS = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve',
  'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve',
  'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const ES_TENS = ['', '', 'veinte', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const ES_HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos',
  'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function esNumber(n: number): string {
  if (n < 0) return 'menos ' + esNumber(-n);
  if (n < 30) return ES_UNITS[n];
  if (n < 100) {
    const t = Math.floor(n / 10), u = n % 10;
    return u ? `${ES_TENS[t]} y ${ES_UNITS[u]}` : ES_TENS[t];
  }
  if (n === 100) return 'cien';
  if (n < 1000) {
    const h = Math.floor(n / 100), r = n % 100;
    return r ? `${ES_HUNDREDS[h]} ${esNumber(r)}` : ES_HUNDREDS[h];
  }
  if (n < 1000000) {
    const th = Math.floor(n / 1000), r = n % 1000;
    const head = th === 1 ? 'mil' : `${esNumber(th)} mil`;
    return r ? `${head} ${esNumber(r)}` : head;
  }
  const mi = Math.floor(n / 1000000), r = n % 1000000;
  const head = mi === 1 ? 'un millón' : `${esNumber(mi)} millones`;
  return r ? `${head} ${esNumber(r)}` : head;
}

const EN_UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function enNumber(n: number): string {
  if (n < 0) return 'minus ' + enNumber(-n);
  if (n < 20) return EN_UNITS[n];
  if (n < 100) {
    const t = Math.floor(n / 10), u = n % 10;
    return u ? `${EN_TENS[t]}-${EN_UNITS[u]}` : EN_TENS[t];
  }
  if (n < 1000) {
    const h = Math.floor(n / 100), r = n % 100;
    return r ? `${EN_UNITS[h]} hundred ${enNumber(r)}` : `${EN_UNITS[h]} hundred`;
  }
  if (n < 1000000) {
    const th = Math.floor(n / 1000), r = n % 1000;
    return r ? `${enNumber(th)} thousand ${enNumber(r)}` : `${enNumber(th)} thousand`;
  }
  const mi = Math.floor(n / 1000000), r = n % 1000000;
  return r ? `${enNumber(mi)} million ${enNumber(r)}` : `${enNumber(mi)} million`;
}

const numberToWords = (n: number, lang: Lang) => (lang === 'es' ? esNumber(n) : enNumber(n));

const ES_ORDINALS: Record<number, string> = {
  1: 'primer', 2: 'segundo', 3: 'tercer', 4: 'cuarto', 5: 'quinto', 6: 'sexto',
  7: 'séptimo', 8: 'octavo', 9: 'noveno', 10: 'décimo',
};
/** Spanish ordinals are irregular and apocopate before a noun; past tenth,
 *  prose overwhelmingly reverts to cardinals, so we do too. */
const esOrdinal = (n: number) => ES_ORDINALS[n] ?? esNumber(n);

/** Full (non-apocopated) forms, used after a name: "Carlos tercero", not "tercer". */
const ES_ORDINALS_FULL: Record<number, string> = {
  1: 'primero', 2: 'segundo', 3: 'tercero', 4: 'cuarto', 5: 'quinto', 6: 'sexto',
  7: 'séptimo', 8: 'octavo', 9: 'noveno', 10: 'décimo',
};
const EN_ORDINALS_FULL: Record<number, string> = {
  1: 'first', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh',
  8: 'eighth', 9: 'ninth', 10: 'tenth', 11: 'eleventh', 12: 'twelfth', 13: 'thirteenth',
  14: 'fourteenth', 15: 'fifteenth', 16: 'sixteenth', 17: 'seventeenth', 18: 'eighteenth',
  19: 'nineteenth', 20: 'twentieth',
};

/**
 * Regnal numbers: "Carlos III" is spoken "Carlos tercero", "Louis XVI" is
 * "Louis the sixteenth". Spanish convention switches from ordinal to cardinal
 * above ten ("Alfonso trece"), which is exactly what the lookup falling through
 * to a cardinal produces.
 */
function regnal(n: number, lang: Lang): string {
  if (lang === 'es') return ES_ORDINALS_FULL[n] ?? esNumber(n);
  return 'the ' + (EN_ORDINALS_FULL[n] ?? enOrdinal(n));
}

/**
 * Years are not read like quantities: English says "eighteen oh eight" for 1808,
 * not "one thousand eight hundred and eight". Spanish does read them as plain
 * cardinals, so it just falls through.
 */
function yearToWords(y: number, lang: Lang): string {
  if (lang === 'es') return esNumber(y);
  if (y >= 2000 && y < 2010) return `two thousand ${y % 2000 ? enNumber(y % 2000) : ''}`.trim();
  if (y >= 1100 && y < 2000) {
    const hi = Math.floor(y / 100), lo = y % 100;
    if (lo === 0) return `${enNumber(hi)} hundred`;
    if (lo < 10) return `${enNumber(hi)} oh ${enNumber(lo)}`;
    return `${enNumber(hi)} ${enNumber(lo)}`;
  }
  return enNumber(y);
}

// ── Roman numerals ────────────────────────────────────────────────────────────

const ROMAN_VALUES: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
const ROMAN_RE = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;

export function romanToInt(s: string): number | null {
  const t = s.toUpperCase();
  if (!t || !ROMAN_RE.test(t)) return null;
  let total = 0;
  for (let i = 0; i < t.length; i++) {
    const v = ROMAN_VALUES[t[i]], next = ROMAN_VALUES[t[i + 1]];
    total += next && v < next ? -v : v;
  }
  return total || null;
}

// ── Abbreviations ─────────────────────────────────────────────────────────────
// Only unambiguous ones. "St." (Saint/Street) and "Dr." in an address sense are
// deliberately absent: guessing wrong is worse than leaving them.

const ABBREV: Record<Lang, [RegExp, string][]> = {
  es: [
    [/\bSr\./gi, 'señor'], [/\bSra\./gi, 'señora'], [/\bSrta\./gi, 'señorita'],
    [/\bDr\./gi, 'doctor'], [/\bDra\./gi, 'doctora'],
    [/\bD\.ª/g, 'doña'], [/\bDña\./gi, 'doña'],
    [/\betc\./gi, 'etcétera'], [/\bpág(s)?\./gi, 'página$1'],
    [/\bp\.\s?ej\./gi, 'por ejemplo'], [/\bnúm\./gi, 'número'],
    [/\bEE\.\s?UU\./g, 'Estados Unidos'], [/\bs\.\s?XVIII\b/gi, 'siglo dieciocho'],
  ],
  en: [
    [/\bMr\./g, 'Mister'], [/\bMrs\./g, 'Missus'], [/\bMs\./g, 'Miss'],
    [/\bDr\./g, 'Doctor'], [/\bProf\./g, 'Professor'],
    [/\betc\./gi, 'et cetera'], [/\be\.g\./gi, 'for example'], [/\bi\.e\./gi, 'that is'],
    [/\bpp\./gi, 'pages'], [/\bvs\./gi, 'versus'], [/\bU\.S\.A?\./g, 'United States'],
  ],
};

const CHAPTER_WORD: Record<Lang, RegExp> = {
  es: /\b(cap[íi]tulo|parte|libro|acto|tomo)\s+([IVXLCDM]+)\b/gi,
  en: /\b(chapter|part|book|act|volume)\s+([IVXLCDM]+)\b/gi,
};

const SYMBOLS: Record<Lang, [RegExp, string][]> = {
  es: [[/\s*%/g, ' por ciento'], [/\s*&\s*/g, ' y '], [/\s*§\s*/g, ' sección '], [/\s*°C\b/g, ' grados']],
  en: [[/\s*%/g, ' percent'], [/\s*&\s*/g, ' and '], [/\s*§\s*/g, ' section '], [/\s*°F\b/g, ' degrees']],
};

// ── Main entry point ──────────────────────────────────────────────────────────

/**
 * Rewrite one passage of prose into speakable text.
 *
 * Order matters: roman chapter headings resolve before abbreviations (so the
 * numeral is not mangled), and bare numbers resolve last so that years, ordinals
 * and ranges have already claimed their digits.
 */
export function normalizeForSpeech(input: string, langHint = 'en'): string {
  const lang: Lang = langHint.slice(0, 2).toLowerCase() === 'es' ? 'es' : 'en';
  let t = input;

  // Typography the engine reads literally or stumbles on.
  t = t.replace(/ /g, ' ')                    // non-breaking space
       .replace(/[‘’]/g, "'")            // curly single quotes
       .replace(/[“”]/g, '"')            // curly double quotes
       .replace(/…/g, '…')                    // keep a single ellipsis glyph
       .replace(/\*+/g, '')                        // stray markdown emphasis
       .replace(/_{2,}/g, ' ')
       .replace(/-{3,}/g, ' — ');                  // scene-break rules → a pause

  // "Capítulo XVII" → "Capítulo diecisiete" (before abbreviations touch periods).
  t = t.replace(CHAPTER_WORD[lang], (m, word: string, roman: string) => {
    const n = romanToInt(roman);
    return n ? `${word} ${numberToWords(n, lang)}` : m;
  });

  for (const [re, rep] of ABBREV[lang]) t = t.replace(re, rep);
  for (const [re, rep] of SYMBOLS[lang]) t = t.replace(re, rep);

  // Clock times: 10:21 → "ten twenty-one" / "diez veintiuno".
  t = t.replace(/\b(\d{1,2}):(\d{2})\b/g, (_m, h: string, mi: string) =>
    `${numberToWords(+h, lang)} ${+mi === 0 ? (lang === 'es' ? 'en punto' : "o'clock") : numberToWords(+mi, lang)}`);

  // Numeric ranges: "1808-1814", "pages 45–72".
  t = t.replace(/\b(\d{1,4})\s*[–—-]\s*(\d{1,4})\b/g, (_m, a: string, b: string) => {
    const conn = lang === 'es' ? ' a ' : ' to ';
    const f = (v: string) => (v.length === 4 ? yearToWords(+v, lang) : numberToWords(+v, lang));
    return f(a) + conn + f(b);
  });

  // Ordinals: 1º 2ª 3rd 4th.
  t = t.replace(/\b(\d+)\s*[ºª°]/g, (_m, d: string) =>
    lang === 'es' ? esOrdinal(+d) : enOrdinal(+d));
  if (lang === 'en') t = t.replace(/\b(\d+)(st|nd|rd|th)\b/gi, (_m, d: string) => enOrdinal(+d));

  // A thousands separator is proof the token is a quantity, not a year, so it
  // is expanded here rather than stripped to bare digits the year branch below
  // would then misread ("1,234" → 1234 → "twelve thirty-four").
  t = t.replace(/\b\d{1,3}(?:[.,]\d{3})+\b/g, (m) => {
    const n = Number(m.replace(/[.,]/g, ''));
    return isFinite(n) ? numberToWords(n, lang) : m;
  });

  // Bare numbers. Four digits in a plausible year range are read as a year.
  t = t.replace(/\b\d{1,9}\b/g, (m) => {
    const n = +m;
    if (!isFinite(n)) return m;
    if (m.length === 4 && n >= 1000 && n <= 2200) return yearToWords(n, lang);
    if (n > 999999999) return m;
    return numberToWords(n, lang);
  });

  // Leftover roman numerals standing alone on a heading line.
  t = t.replace(/^\s*([IVXLCDM]{1,7})\s*$/gm, (m, r: string) => {
    const n = romanToInt(r);
    return n ? numberToWords(n, lang) : m;
  });

  // Regnal numbers after a proper name: "Carlos III", "Louis XVI".
  t = t.replace(/\b([A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,})\s+([IVXLCDM]{1,7})\b/g, (m, name: string, roman: string) => {
    const n = romanToInt(roman);
    return n && n <= 40 ? `${name} ${regnal(n, lang)}` : m;
  });

  // Anything still in roman numerals would be spelled out letter by letter
  // ("equis i i i"), which is always worse than reading it as a number — even
  // when the surrounding grammar wants an ordinal. Two characters minimum, so
  // the English pronoun "I" is never touched.
  t = t.replace(/(?<![A-ZÁÉÍÓÚÑ])\b([IVXLCDM]{2,7})\b(?![A-ZÁÉÍÓÚÑ])/g, (m, r: string) => {
    const n = romanToInt(r);
    return n ? numberToWords(n, lang) : m;
  });

  return t.replace(/[ \t]{2,}/g, ' ').trim();
}

function enOrdinal(n: number): string {
  const SPECIAL: Record<number, string> = {
    1: 'first', 2: 'second', 3: 'third', 5: 'fifth', 8: 'eighth', 9: 'ninth', 12: 'twelfth',
  };
  if (SPECIAL[n]) return SPECIAL[n];
  const base = enNumber(n);
  if (base.endsWith('y')) return base.slice(0, -1) + 'ieth';
  return base + 'th';
}

/**
 * Words a narrator will actually voice — the basis for the expected-duration
 * check that verifies every chapter really got narrated.
 */
export function speakableWordCount(text: string): number {
  return text.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).length;
}
