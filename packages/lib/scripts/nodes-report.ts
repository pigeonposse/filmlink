/**
 * nodes-report.ts — runs the node engine on a text/PDF-text file and prints the breakdown.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/nodes-report.ts <file.txt> [es|en]
 *
 * Pure code: no model, no network, no cost.
 */
import { readFileSync } from 'fs';
import { analyzeNodes } from '@/lib/nodes/engine';
import { pdfLayoutText } from '@/lib/nodes/pdf-layout';

const [, , file, lang] = process.argv;
if (!file) { console.error('usage: nodes-report.ts <file.txt> [es|en]'); process.exit(1); }
(async () => {
const text = file.toLowerCase().endsWith('.pdf') ? await pdfLayoutText(new Uint8Array(readFileSync(file))) : readFileSync(file, 'utf8');
const r = analyzeNodes(text, lang === 'es' || lang === 'en' || lang === 'auto' ? { language: lang } : {});
const strip = (d: number[]) => { const mx = Math.max(...d); return d.map(x => x ? '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(x / mx * 7.99))] : '·').join(''); };

console.log(`${file.split('/').pop()} | ${r.language} | ${r.words.toLocaleString()} words | ${r.layers} layers (${r.pageMode}) | ${r.catalogued.toLocaleString()} distinct words catalogued | ${r.elapsedMs} ms`);
if (r.locations.length) console.log('\nLOCATIONS:', [...new Set(r.locations.map(l => `${l.heading} (${l.time})`))].join(' · '));
for (const p of r.paratext) console.log('\nPARATEXT LIST:', p.items.map(i => `${i}×${p.appearancesInWork[i]}`).join(' · '));
const st = r.structure;
console.log(`\nSTRUCTURE: body ${st.body ? `pp ${st.body[0]}–${st.body[1]} of ${r.layers}` : 'whole text'}${st.frontMatter.length ? ` | front matter ${st.frontMatter.length} layers` : ''}${st.backMatter.length ? ` | back matter ${st.backMatter.length} layers (from ${st.backMatter[0]})` : ''}`);
const hs = st.headings.filter(h => h.numbered); if (hs.length) console.log(`  numbered headings: ${hs.length} (e.g. ${hs.slice(0, 4).map(h => `p${h.page} «${h.text}»`).join(', ')})`);
const hf = st.headings.filter(h => !h.numbered); if (hf.length) console.log(`  isolated headings outside the body: ${hf.slice(0, 8).map(h => `p${h.page} «${h.text}»`).join(', ')}`);
console.log('\nNODES  (voice = dialogue/action/narration share)');
for (const n of r.nodes.slice(0, 30)) console.log(`  ${n.name.padEnd(24)} ${n.kind.padEnd(9)} n=${String(n.mentions).padStart(4)} ${String(n.first).padStart(3)}–${String(n.last).padEnd(3)} ${strip(n.density)} voice ${Math.round(n.voice.dialogue * 100)}/${Math.round(n.voice.action * 100)}/${Math.round(n.voice.narration * 100)}${n.aliases.length ? '  = ' + n.aliases.join(', ') : ''}`);
console.log('\nWORD NODES (top weight)');
for (const w of r.wordNodes.slice(0, 12)) console.log(`  ${w.word.padEnd(16)} n=${String(w.mentions).padStart(4)} ${String(w.first).padStart(3)}–${String(w.last).padEnd(3)} ${strip(w.density)}`);
if (r.places.length) { console.log('\nPLACES'); for (const p of r.places) console.log(`  ${p.name.padEnd(16)} pp ${p.core[0]}–${p.core[1]}  →  ${p.inhabitants.map(i => `${i.name}×${i.scenes}`).join(', ') || '—'}`); }
if (r.fusions.length) console.log('\nFUSIONS\n  ' + r.fusions.join('\n  '));
if (r.links.length) { console.log('\nLINKS (strongest)'); for (const l of r.links.slice(0, 10)) console.log(`  ${l.a} — ${l.b}  ${l.strength} (${l.sharedPages} shared pages)`); }
if (r.address.length) { console.log(`\nADDRESS FORMS (${r.address.length})`); for (const a of r.address.slice(0, 10)) console.log(`  p${a.page} «${a.form}» → ${a.to.map(t => `${t.node}[${t.evidence.join(',')}]${t.present ? '*' : ''}`).join('  |  ')}`); }
const sn = r.sentences;
console.log(`\nSENTENCES: ${sn.total.toLocaleString()} solar systems | exoticity classes 1→5: ${sn.classes.join(' / ')}`);
for (const t of sn.top.slice(0, 5)) console.log(`  p${t.page} [${t.exotic.join(', ')}] score ${t.score}${t.gap !== null ? ` gap ${t.gap}` : ''}: ${t.text}`);
if (r.forest.length) {
  console.log('\nFOREST (every important node is a tree)');
  for (const t of r.forest) console.log(`  ${t.root} [${t.kind}] pp ${t.core[0]}–${t.core[1]}, ${t.mentions} mentions → ${t.branches.slice(0, 7).map(b => `${b.name}${b.born ? '↑' : ''}(${Math.round(b.inside * 100)}%)`).join(', ') || '—'}`);
  console.log('  relations: ' + r.treeRelations.slice(0, 8).map(x => `${x.a} / ${x.b}: ${x.relation}${x.sharedBranches.length ? `, shared ${x.sharedBranches.slice(0, 3).join('+')}` : ''}`).join('  |  '));
}
if (r.themeForest.length) {
  console.log('\nTHEME FOREST (elements: objects, materials, places, actions — apart from the characters)');
  for (const t of r.themeForest) console.log(`  ${t.root.padEnd(14)} [${t.class}] ch ${t.chapters[0]}–${t.chapters[t.chapters.length - 1]} (${Math.round(t.share * 100)}% of chapters, ${t.flow}) ← ${t.branches.map(b => `${b.word}${b.born ? '↑' : ''}`).join(', ') || '—'} | orbit: ${t.orbit.slice(0, 5).join(', ')} | with ${t.carriers.join(', ') || '—'}`);
  console.log('  flow relations: ' + r.themeRelations.slice(0, 8).map(x => `${x.a}~${x.b} ${x.coFlow} (${x.relation})`).join('  |  '));
}
if (r.chapters.length) {
  console.log(`\nCHAPTERS (${r.structure.chapterSource}): ${r.chapters.length}`);
  for (const c of r.chapters.slice(0, 10)) console.log(`  ${String(c.index).padStart(2)}. «${c.title}» pp ${c.pages[0]}–${c.pages[1]} | ${c.signature.join(', ')} | nodes: ${c.nodes.join(', ')}${c.island ? `\n      island: ${c.island.slice(0, 120)}` : ''}`);
}
if (r.knots.windows.length) { console.log('\nKNOTS (trajectories crossing)'); for (const w of r.knots.windows) console.log(`  pp ${w.pages[0]}–${w.pages[1]}: ${w.crossings} crossings among ${w.nodes.slice(0, 6).join(', ')}`); console.log('  closest strands: ' + r.knots.closest.slice(0, 4).map(c => `${c.a}~${c.b} ${c.distance}`).join(' | ')); }
if (r.timeAxis.months.length) console.log(`\nCALENDAR EVENTS: ${r.timeAxis.months.length}  years: ${Object.keys(r.timeAxis.yearFirstPage).length}`);
})().catch(e => { console.error(e); process.exit(1); });
