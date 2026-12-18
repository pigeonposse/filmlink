/**
 * Writes src/lib/pdf/pdf-labels.json: every fixed Spanish label of the report PDF and Word in French, German, Portuguese and Italian (one call per language, one time; the file is part of the code).
 *   npx tsx scripts/gen-pdf-labels.ts
 */
import { readFileSync, writeFileSync } from 'fs';
try { process.loadEnvFile('.env.local'); } catch { /* optional */ }
const strings = new Set<string>();
for (const f of ['src/lib/pdf/generate-node-report-pdf.ts', 'src/lib/pdf/generate-node-report-docx.ts']) {
  const s = readFileSync(f, 'utf8');
  for (const m of s.matchAll(/T\(\s*('(?:[^'\\]|\\.)*')\s*,\s*('(?:[^'\\]|\\.)*')\s*,\s*lang\)/g)) { const es = m[1].slice(1, -1).replace(/\\'/g, "'"); if (!es.includes('${')) strings.add(es); }
}
const list = [...strings];
(async () => {
  const { callClaude } = await import('@/lib/services/ai-client');
  const out: Record<string, Record<string, string>> = {};
  await Promise.all([['fr', 'francés'], ['de', 'alemán'], ['pt', 'portugués'], ['it', 'italiano']].map(async ([code, name]) => {
    const answer = await callClaude({ system: 'Eres traductor profesional de rotulación editorial. Respondes solo con JSON válido.', prompt: `Traduce al ${name} estas ${list.length} etiquetas de un informe literario (títulos, leyendas de gráficos, cabeceras). Mantén la brevedad, las mayúsculas y la puntuación del original. Devuelve SOLO un array JSON con ${list.length} cadenas, en el mismo orden.\n\n${JSON.stringify(list)}`, max_tokens: 12000, model: 'google/gemini-2.5-flash', noBrief: true });
    const arr = JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g, '')) as string[];
    if (!Array.isArray(arr) || arr.length !== list.length) throw new Error(`${code}: ${arr?.length} translations for ${list.length} labels`);
    out[code] = Object.fromEntries(list.map((es, i) => [es, String(arr[i])]));
  }));
  writeFileSync('src/lib/pdf/pdf-labels.json', JSON.stringify(out, null, 1)); console.log('labels', list.length, 'languages', Object.keys(out).join(','));
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
