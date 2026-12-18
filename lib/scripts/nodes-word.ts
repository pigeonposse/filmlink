/**
 * nodes-word.ts — the chain of any word of a book: how many times, where, what stands before and after it, its solar system.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/nodes-word.ts <file.pdf|txt> <word> [word…]
 */
import { readFileSync } from 'fs';
import { analyzeNodes } from '@/lib/nodes/engine';
import { pdfLayoutText } from '@/lib/nodes/pdf-layout';

const strip = (d: number[]) => { const mx = Math.max(...d, 1); return d.map(x => x ? '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(x / mx * 7.99))] : '·').join(''); };
(async () => {
  const [, , file, ...words] = process.argv;
  if (!file || !words.length) { console.error('usage: nodes-word.ts <file.pdf|txt> <word> [word…]'); process.exit(1); }
  const text = file.toLowerCase().endsWith('.pdf') ? await pdfLayoutText(new Uint8Array(readFileSync(file))) : readFileSync(file, 'utf8');
  const r = analyzeNodes(text);
  console.log(`${Object.keys(r.wordIndex).length.toLocaleString()} distinct words indexed in ${r.elapsedMs} ms\n`);
  for (const w of words) {
    const e = r.wordIndex[w.toLowerCase()];
    if (!e) { console.log(`«${w}»: not in the work`); continue; }
    console.log(`«${w}» [${e.class}] ${e.n}× on ${e.pages} pages (${e.first}–${e.last}) ${strip(e.density)}`);
    console.log(`   before: ${e.before.map(([x, c]) => `${x}×${c}`).join(', ')}   after: ${e.after.map(([x, c]) => `${x}×${c}`).join(', ')}`);
    console.log(`   solar system: ${e.orbit.join(', ') || '—'}   keeps company with: ${e.near.join(', ') || '—'}`);
    if (e.at) console.log(`   pages: ${e.at.join(', ')}`);
  }
})().catch(e => { console.error(e); process.exit(1); });
