/**
 * nodes-md.ts — turns a NodesResult into a complete, readable Markdown report.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/nodes-md.ts <file.pdf|txt> <out.md> [title]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { analyzeNodes, type NodesResult } from '@/lib/nodes/engine';
import { pdfLayoutText } from '@/lib/nodes/pdf-layout';
import { dossierToText, reportPlanToText } from './nodes-dossier';

const strip = (d: number[]) => { const mx = Math.max(...d, 1); return d.map(x => x ? '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(x / mx * 7.99))] : '·').join(''); };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const esc = (s: string) => s.replace(/\|/g, '\\|');

export function toMarkdown(r: NodesResult, title: string): string {
  const L: string[] = [];
  const st = r.structure;
  L.push(`# ${title} — node analysis`, '', `${r.words.toLocaleString()} words · ${r.layers} layers (${r.pageMode}) · ${r.catalogued.toLocaleString()} distinct words catalogued (none discarded) · language: ${r.language} · **${r.elapsedMs} ms, 0 model calls**`, '');
  L.push('## 1. Structure', '', `- Body: ${st.body ? `pages ${st.body[0]}–${st.body[1]} of ${r.layers}` : 'the whole text'}${st.frontMatter.length ? ` · front matter: ${st.frontMatter.length} layer(s)` : ''}${st.backMatter.length ? ` · back matter: ${st.backMatter.length} layer(s)` : ''}`);
  L.push(`- Chapters: ${r.chapters.length} (source: ${st.chapterSource}${r.chapters.some(c => c.inferred) ? `; ${r.chapters.filter(c => c.inferred).length} deduced from the rhythm` : ''})`);
  for (const p of r.paratext) L.push(`- Paratext list before the story: ${p.items.map(i => `${i} (×${p.appearancesInWork[i]} in the whole work)`).join(' · ')}`);
  if (st.frontSections.length) L.push(`- Before the story (not analysed as story): ${st.frontSections.map(f => `${f.title} (pp ${f.pages[0]}–${f.pages[1]})`).join(' · ')}`);
  if (st.backSections.length) L.push(`- After the story: ${st.backSections.map(f => `${f.title} (pp ${f.pages[0]}–${f.pages[1]})`).join(' · ')}`);
  if (r.notNames.length) L.push(`- Capitalised words that behave as common words (lower-case twin as frequent), so not names: ${r.notNames.slice(0, 16).join(', ')}${r.notNames.length > 16 ? ` … (${r.notNames.length})` : ''}`);
  if (r.structuralWords.length) L.push(`- Scaffolding words kept out of the nodes: ${r.structuralWords.join(', ')}`);
  if (r.locations.length) L.push(`- Locations (headings): ${[...new Set(r.locations.map(l => `${l.heading} (${l.time})`))].join(' · ')}`);
  L.push('');
  L.push('## 2. Nodes (characters and places)', '', '| Node | Kind | Mentions | Pages | Trajectory | Voice (dialogue/action/narration) | Solar system |', '|---|---|---|---|---|---|---|');
  for (const n of r.nodes.slice(0, 25)) L.push(`| **${esc(n.name)}**${n.aliases.length ? ` = ${esc(n.aliases.join(', '))}` : ''} | ${n.kind} | ${n.mentions} | ${n.first}–${n.last} (core ${n.core[0]}–${n.core[1]}) | \`${strip(n.density)}\` | ${pct(n.voice.dialogue)}/${pct(n.voice.action)}/${pct(n.voice.narration)} | ${esc(n.orbit.slice(0, 5).join(', '))} |`);
  if (r.places.length) { L.push('', '**Places and who acts in them**', ''); for (const p of r.places) L.push(`- ${p.name} (pp ${p.core[0]}–${p.core[1]}): ${p.inhabitants.map(i => `${i.name} ×${i.scenes}`).join(', ') || '—'}`); }
  if (r.equivalenceClasses.length) { L.push('', '**Equivalence classes** (names the engine treats as one thing; reflexive, symmetric, transitive)', ''); for (const c of r.equivalenceClasses.slice(0, 12)) L.push(`- {${c.members.join(' = ')}} — ${c.reasons.join('; ')}`); }
  L.push('', '## 3. Character forest (every important node is a tree)', '');
  for (const t of r.forest) L.push(`- **${t.root}** [${t.kind}, ${t.rank}] pp ${t.core[0]}–${t.core[1]}, ${t.mentions} mentions${t.generates.length ? ` · generates: ${t.generates.join(', ')}` : ''} → ${t.branches.slice(0, 8).map(b => `${b.name}${b.born ? '↑' : ''} (${pct(b.inside)})`).join(', ') || '—'} · solar system: ${t.orbit.join(', ')}`);
  if (r.treeRelations.length) { L.push('', '**How the trees relate**', ''); for (const x of r.treeRelations.slice(0, 10)) L.push(`- ${x.a} / ${x.b}: ${x.relation}${x.sharedBranches.length ? ` · shared branches: ${x.sharedBranches.slice(0, 4).join(', ')}` : ''}`); }
  L.push('', '## 4. Theme forest (objects, materials, places, actions — apart from the characters)', '');
  for (const t of r.themeForest) L.push(`- **${t.root}** [${t.class}, ${t.rank}] chapters ${t.chapters[0]}–${t.chapters[t.chapters.length - 1]} (${pct(t.share)} of the book, *${t.flow}*, peak ch. ${t.peaks.join('/')}) → branches: ${t.branches.map(b => `${b.word}${b.born ? '↑' : ''}`).join(', ') || '—'} · solar system: ${t.orbit.join(', ') || '—'} · moves with: ${t.carriers.join(', ') || '—'}`);
  if (r.themeRelations.length) { L.push('', '**How the themes flow against each other**', ''); for (const x of r.themeRelations.slice(0, 10)) L.push(`- ${x.a} ~ ${x.b}: ${x.coFlow} (${x.relation})${x.sharedBranches.length ? ` · shared: ${x.sharedBranches.slice(0, 3).join(', ')}` : ''}`); }
  L.push('', '## 5. Chapters', '', '| # | Title | Pages | Tone | Signature (rare at chapter level) | Carried by | Themes active | Made of (action/place/object/speech) | Island (most exotic sentence) |', '|---|---|---|---|---|---|---|---|---|');
  for (const c of r.chapters) L.push(`| ${c.index} | ${esc(c.title)}${c.inferred ? ' *(deduced)*' : ''} | ${c.pages[0]}–${c.pages[1]} | ${c.tone.label} (v${c.tone.valence}, a${c.tone.arousal}) | ${esc(c.signature.slice(0, 5).join(', '))} | ${esc(c.nodes.join(', '))} | ${esc(c.themes.join(', '))} | ${pct(c.mix.action)}/${pct(c.mix.place)}/${pct(c.mix.object)}/${pct(c.mix.dialogue)} | ${esc((c.island ?? '').slice(0, 110))} |`);
  L.push('', '## 5b. Event chains — every chapter, same mechanism', '', 'Each chapter read as scenes: who is on stage, where, and the words that happen, in order. `(n)` is the scene\'s net charge; `symbols` are the semantic fields the chapter\'s event words live in.', '');
  for (const c of r.chapters) {
    L.push(`**${c.index}. ${c.title}** — ${c.tone.label}${c.tone.eventBalance !== null ? ` (event-field balance ${c.tone.eventBalance})` : ''}`);
    for (const e of c.events) L.push(`- pp ${e.pages[0]}–${e.pages[1]} [${e.actors.join(' + ') || '—'}${e.place ? ' @ ' + e.place : ''}] ${e.words.join(' → ')} (${e.charge})`);
    if (c.symbols.length) L.push(`- symbols: ${c.symbols.map(sy => `${sy.label.slice(0, 4).join('/')} ${pct(sy.share)} (${sy.valence >= 0 ? '+' : ''}${sy.valence})`).join(' · ')}`);
    L.push('');
  }
  if (r.fields.length) { L.push('**Semantic fields of the work** (regions of the embedding, named by their central words)', ''); for (const f of r.fields) L.push(`- ${f.label.join(', ')} — ${f.size} words, charge ${f.valence >= 0 ? '+' : ''}${f.valence}`); L.push(''); }
  L.push('', '## 6. Knots (where trajectories cross)', '');
  for (const w of r.knots.windows) L.push(`- pages ${w.pages[0]}–${w.pages[1]}: ${w.crossings} crossings among ${w.nodes.slice(0, 7).join(', ')}`);
  L.push(`- Closest strands: ${r.knots.closest.slice(0, 5).map(c => `${c.a}~${c.b} (${c.distance})`).join(' · ')}`);
  const sn = r.sentences;
  L.push('', '## 7. Sentences as solar systems', '', `${sn.total.toLocaleString()} sentences · exoticity classes 1→5: ${sn.classes.join(' / ')}`, '');
  for (const t of sn.top.slice(0, 8)) L.push(`- p.${t.page} [${t.exotic.join(', ')}] score ${t.score}${t.gap !== null ? `, gap ${t.gap}` : ''}${t.scales ? ` · most exotic word at page/chapter/book scale: ${t.scales.page} / ${t.scales.chapter} / ${t.scales.book}` : ''}: ${t.text}`);
  L.push('', '## 8. Links between nodes', '');
  for (const l of r.links.slice(0, 12)) L.push(`- ${l.a} — ${l.b}: ${l.strength} (${l.sharedPages} shared pages)`);
  if (r.address.length) { L.push('', `## 9. Forms of address (${r.address.length}) — who they refer to, read from the whole scene`, ''); for (const a of r.address.slice(0, 15)) L.push(`- p.${a.page} «${a.form}» → ${a.to.map(t => `${t.node} [${t.evidence.join(', ')}]${t.present ? '*' : ''}`).join(' | ')}`); }
  const inj = r.injectivity;
  L.push('', '## 10b. Identity, routes and proximity', '', `**Injectivity** — each of the ${inj.mentions} mentions belongs to exactly one of ${inj.entities} entities (collisions: ${inj.collisions}). Two distinct names never merge, however close they stand.`);
  if (inj.keptApart.length) L.push('', 'Names that came close enough to tempt a merge and were kept apart: ' + inj.keptApart.map(k => `${k.a} ~ ${k.b} (solar systems ${k.similarity}, ${k.sharedPages} shared pages)`).join(' · '));
  if (inj.refused.length) L.push('', 'Merges refused: ' + inj.refused.join(' · '));
  L.push('', '**Routes** (where each character is, stretch by stretch)', '');
  for (const x of r.routes) L.push(`- **${x.name}** (${x.mentions}): ${x.legs.map(l => `${l.place} pp ${l.pages[0]}–${l.pages[1]}`).join(' → ') || '—'}`);
  for (const [kind, label] of [['node-node', 'Node ↔ node'], ['tree-tree', 'Tree ↔ tree (compared by what is not common to both)'], ['node-tree', 'Node ↔ tree']] as const) {
    const ps = r.routePairs.filter(p => p.kind === kind).slice(0, 10);
    if (!ps.length) continue;
    L.push('', `**${label}**`, '');
    for (const p of ps) L.push(`- ${p.a} / ${p.b}: *${p.relation}*, together in ${p.together} slices, ${p.encounters.length} encounter(s)${p.encounters.length ? ' (' + p.encounters.slice(0, 3).map(e => `pp ${e[0]}–${e[1]}`).join(', ') + ')' : ''}${p.closest ? `, closest pp ${p.closest.pages[0]}–${p.closest.pages[1]} (${p.closest.words} words apart; solar-system distance ${p.closest.solar})` : ''}, ${p.trend}${p.sharedPlaces.length ? ', shared place: ' + p.sharedPlaces.join(', ') : ''}`);
  }
  if (r.placeCasts.length) {
    L.push('', '**Who lives where** — the weight of each character in each place, who is native (most of its presence is here), regular or a visitor, and the meetings that happen there, with their tension (charge < 0 = tense).', '');
    for (const pc of r.placeCasts.slice(0, 8)) {
      L.push(`- **${pc.place}** (pp ${pc.pages[0]}–${pc.pages[1]}): ${pc.cast.slice(0, 7).map(c => `${c.name} ${pct(c.weight)} [${c.role}]`).join(', ')}`);
      for (const m of pc.meetings.slice(0, 4)) L.push(`    - ${m.a} ↔ ${m.b}: *${m.kind}*, ${m.times} times together (${m.dialogue} spoken), charge ${m.charge}`);
    }
  }
  L.push('', '**What is proper to whom** (elements and actions that stand around one node more than around the others; ×lift over the whole work, share of the word\'s company that is this node\'s)', '');
  for (const a of r.affinity) L.push(`- **${a.node}** — elements: ${a.elements.slice(0, 7).map(e => `${e.word} (×${e.lift}, ${pct(e.exclusivity)})`).join(', ') || '—'}${a.actions.length ? ' · actions: ' + a.actions.slice(0, 3).map(e => e.word).join(', ') : ''}`);
  L.push('', '## 10c. Circles (canonical injection) and identity (what stays unchanged)', '', 'Each node has a circle **A** — what stands around it in its own sentences, far more than around anything else — placed inside the universe of its scenes; **B** is what lies outside the circle and can belong to other nodes too.', '');
  for (const c of r.circles.slice(0, 40)) L.push(`- **${c.node}** — A: ${c.inner.slice(0, 8).join(', ') || '—'} · B: ${c.outer.slice(0, 8).join(', ') || '—'} · shared: ${c.shared.slice(0, 5).map(x => `${x.word} (${x.with.join(' + ')})`).join(', ') || '—'} · proper: ${c.proper.slice(0, 6).join(', ') || '—'}`);
  L.push('', '**Arc of each node** — identity function F(x)=x: how much of what surrounds a node is the same at the start and at the end (measured against random splits of its own mentions: 1 = as stable as if time did not matter). The charge of what surrounds it says which way it goes.', '', '| Node | Verdict | Identity | Holds more than | Confidence | Early → late is | Charge early → late | Kept | Lost | Gained |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const a of r.arcs.slice(0, 40)) L.push(`| **${esc(a.node)}** (${a.mentions}) | ${a.verdict} | ${a.identity} | ${pct(a.relative)} of nodes | ${a.confidence} | ${esc(a.basis)} | ${a.chargeEarly} → ${a.chargeLate} (${a.direction}) | ${esc(a.kept.slice(0, 4).join(', ') || '—')} | ${esc(a.lost.slice(0, 4).join(', ') || '—')} | ${esc(a.gained.slice(0, 4).join(', ') || '—')} |`);
  const wid = r.worldIdentity;
  L.push('', `**The world** — unchanged from the first third to the last: ${wid.invariant.slice(0, 8).map(x => `${x.word} (${x.stability})`).join(', ') || '—'}. Changed most: ${wid.drift.slice(0, 8).map(x => `${x.word} (${x.stability})`).join(', ') || '—'}. The ending against the beginning: similarity ${wid.circularity.similarity}${wid.circularity.samePlace ? ', same place' : ''} → *${wid.circularity.verdict}*.`);
  const mo = r.morphisms;
  L.push('', '## 10d. Morphisms — structure carried from one part of the work to another without breaking it', '');
  L.push('**Chapters with the same skeleton of relations** (a map of one chapter\'s cast onto the other\'s that keeps every relation; characters go to characters, places to places). *Hidden parallels* have a different cast; *echoes* repeat it.', '');
  for (const p of mo.parallels.slice(0, 10)) L.push(`- ch. ${p.a.chapter} «${p.a.title}» ≅ ch. ${p.b.chapter} «${p.b.title}» — ${p.kind}, similarity ${p.similarity}, same cast ${pct(p.castOverlap)} — map: ${p.mapping.map(([a, b]) => `${a} ↦ ${b}`).join(', ')}`);
  if (!mo.parallels.length) L.push('- none above the bar');
  const hi = mo.hierarchy;
  L.push('', '**Hierarchy among characters** — A stands above B when B defers to A (forms of address, read with who speaks) more than A defers to B; precedence in shared sentences adds a little.', '');
  for (const c of hi.characters.filter(x => x.level < 2).slice(0, 10)) L.push(`- L${c.level} **${c.node}** (${c.score}): ${c.evidence.join('; ') || '—'}`);
  if (hi.deference.length) L.push('', 'Deference: ' + hi.deference.slice(0, 10).map(d => `${d.from} → ${d.to} ×${d.times}`).join(' · '));
  L.push('', `**Places** — by the weight of the characters in them: ${hi.places.slice(0, 8).map(p => `L${p.level} ${p.node}`).join(', ') || '—'}${hi.containment.length ? ` · containment: ${hi.containment.map(c => `${c.inner} ⊂ ${c.outer}`).join(', ')}` : ''}`);
  L.push('', `**Ownership of elements** (an element that belongs to one node far more than to any other): ${hi.ownership.slice(0, 14).map(o => `${o.element} → ${o.owner} (${pct(o.exclusivity)})`).join(', ') || '—'}`);
  L.push('', '**Consistency of the themes** — do the relations among a theme\'s words survive from the first half of its life to the second?', '');
  for (const t of mo.thematic.slice(0, 10)) L.push(`- ${t.root}: ${t.preservation} → *${t.verdict}* (kept ${t.kept.slice(0, 3).join(', ') || '—'}; broken ${t.broken.slice(0, 3).join(', ') || '—'})`);
  const wi = r.wordIndex, all = Object.entries(wi);
  if (all.length) {
    const line = (w: string, e: (typeof all)[number][1]) => `| **${esc(w)}** | ${e.class} | ${e.n} | ${e.pages} (${e.first}–${e.last}) | \`${strip(e.density)}\` | ${esc(e.before.slice(0, 3).map(x => x[0]).join(', '))} ← → ${esc(e.after.slice(0, 3).map(x => x[0]).join(', '))} | ${esc(e.orbit.slice(0, 6).join(', '))} | ${esc(e.near.join(', '))} |`;
    L.push('', `## 11. Word chains — every word has one (${all.length.toLocaleString()} distinct words)`, '', 'Count, positions, what stands before and after, the solar system (neighbours, the rare ones weighing more) and the nodes it keeps company with. Function words get the same treatment as the exotic ones.', '');
    L.push('**The most frequent words of the work**', '', '| Word | Class | Mentions | Pages | Trajectory | Before ← → After | Solar system | Keeps company with |', '|---|---|---|---|---|---|---|---|');
    for (const [w, e] of all.sort((a, b) => b[1].n - a[1].n).slice(0, 12)) L.push(line(w, e));
    L.push('', '**Content words with the strongest presence**', '', '| Word | Class | Mentions | Pages | Trajectory | Before ← → After | Solar system | Keeps company with |', '|---|---|---|---|---|---|---|---|');
    for (const [w, e] of all.filter(([, e]) => !e.function).sort((a, b) => b[1].n - a[1].n).slice(0, 15)) L.push(line(w, e));
    L.push('', 'Any other word: `npx tsx --tsconfig tsconfig.json scripts/nodes-word.ts <file> <word>`.');
  }
  if (r.dossiers.length) { L.push('', `## 12. Dossiers — everything the engine knows about each important character and place (${r.dossiers.length})`, '', 'Each one is the raw material of a full page: presence, voice, route, circle, relations, arc, key moments and climax, all measured. Writing it as prose is what a model would add.', ''); for (const d of r.dossiers) L.push('```', dossierToText(d), '```', ''); if (r.map4d.layers.length) L.push('', `## 12c. The layer map (4D, no projection) — ${r.map4d.layers.length} page-layers with nodes, ${r.map4d.trajectories.length} trajectories, ${r.map4d.interactions.length} node–element interactions`, '', 'Each page is a layer of time. On each layer: which nodes are present, where, with whom, around which words and touching which elements. Chaining the layers gives each trajectory. Nothing is reduced to fewer dimensions.', '', '| Node | Layers | Pages | Runs | Elasticity | Most with |', '|---|---:|---|---:|---:|---|', ...r.map4d.trajectories.slice(0, 15).map(t => `| ${t.node} | ${t.layers} | ${t.first}–${t.last} | ${t.runs.length} | ${t.elasticity} | ${t.mostWith.slice(0, 3).map(w => `${w.name} (${w.layers})`).join(', ') || '—'} |`), '', '| Node | Element | Class | Sentences | Pages |', '|---|---|---|---:|---|', ...r.map4d.interactions.slice(0, 20).map(x => `| ${x.node} | ${x.element} | ${x.class} | ${x.sentences} | ${x.pages.slice(0, 8).join(', ')} |`), '');
if (r.tension.nodes.length) L.push('', `## 12d. Tone and tension — of the characters and between them`, '', `Tension peaks at pages ${r.tension.peaks.join(', ') || '—'}. Chapter levels (0–100): ${r.tension.chapters.map(c => c.tension).join(', ')}.`, '', '| Character | Valence | Arousal | Tension | Trend | Peak page |', '|---|---:|---:|---:|---|---:|', ...r.tension.nodes.slice(0, 12).map(n => `| ${n.node} | ${n.valence} | ${n.arousal} | ${n.tension} | ${n.trend} | ${n.peak ?? '—'} |`), '', '| Bond | Sentences | Valence | Tension | Bond | Trend | Peak page |', '|---|---:|---:|---:|---|---|---:|', ...r.tension.pairs.slice(0, 15).map(p => `| ${p.a} + ${p.b} | ${p.sentences} | ${p.valence} | ${p.tension} | ${p.bond} | ${p.trend} | ${p.peak ?? '—'} |`), '');
  L.push('### 12b. The report: blocks, sheets and what feeds each section', '', '```', reportPlanToText(r.reportPlan), '```', '');}
  if (r.timeAxis.months.length) L.push('', `## 10. Calendar`, '', `${r.timeAxis.months.length} dated events · ${Object.keys(r.timeAxis.yearFirstPage).length} distinct years`);
  return L.join('\n') + '\n';
}

(async () => {
  const [, , file, out, title] = process.argv;
  if (!file || !out) { console.error('usage: nodes-md.ts <file.pdf|txt> <out.md> [title]'); process.exit(1); }
  const text = file.toLowerCase().endsWith('.pdf') ? await pdfLayoutText(new Uint8Array(readFileSync(file))) : readFileSync(file, 'utf8');
  const r = analyzeNodes(text);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, toMarkdown(r, title ?? file.split('/').pop() ?? 'Document'));
  console.log(`written ${out}: ${r.nodes.length} nodes, ${r.chapters.length} chapters, ${r.themeForest.length} theme trees, ${r.elapsedMs} ms`);
})();
