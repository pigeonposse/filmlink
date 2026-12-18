/**
 * nodes-dossier.ts — everything the engine knows about one character or place, as a readable dossier.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/nodes-dossier.ts <file.pdf|txt> <name> [name…]
 */
import { readFileSync } from 'fs';
import { analyzeNodes, type Dossier } from '@/lib/nodes/engine';
import { sheetKind, type BuiltSection, type ReportPlan } from '@/lib/nodes/dossier-spec';
import { pdfLayoutText } from '@/lib/nodes/pdf-layout';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const strip = (d: number[]) => { const mx = Math.max(...d, 1); return d.map(x => x ? '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(x / mx * 7.99))] : '·').join(''); };

export function dossierToText(d: Dossier): string {
  const L: string[] = [];
  L.push(`${d.name.toUpperCase()}  (${d.kind}, ${d.rank}${d.aliases.length ? ` — also: ${d.aliases.join(', ')}` : ''})`);
  L.push(`  Presence: ${d.presence.mentions} mentions, pages ${d.presence.first}–${d.presence.last}, ${d.presence.chapters.length} chapters (${pct(d.presence.share)}). ${strip(d.presence.density)}`);
  L.push(`  Voice: ${pct(d.voice.dialogue)} dialogue · ${pct(d.voice.action)} action · ${pct(d.voice.narration)} narration`);
  L.push(`  Introduced (ch. ${d.introduced.chapter}, p.${d.introduced.page}): ${d.introduced.line}`);
  L.push(`  Last seen (ch. ${d.lastSeen.chapter}, p.${d.lastSeen.page}): ${d.lastSeen.line}`);
  if (d.places.length) L.push(`  Lives in: ${d.home ?? '—'} · ${d.places.map(p => `${p.place} (${p.role}, ${pct(p.home)} of its presence, ${pct(p.weight)} of the place)`).join('; ')}`);
  if (d.route.length) L.push(`  Route: ${d.route.map(r => `${r.place} pp ${r.pages[0]}–${r.pages[1]}`).join(' → ')}`);
  L.push(`  Its circle (A): ${d.circle.inner.slice(0, 10).join(', ') || '—'}`);
  L.push(`  Outside it (B): ${d.circle.outer.slice(0, 8).join(', ') || '—'}   proper: ${d.circle.proper.slice(0, 6).join(', ') || '—'}`);
  L.push(`  Distinctive traits: ${d.traits.elements.slice(0, 6).join(', ') || '—'}  |  actions: ${d.traits.actions.slice(0, 4).join(', ') || '—'}`);
  if (d.relations.length) { L.push('  Relations:'); for (const r of d.relations) L.push(`    - ${r.with}: ${r.relation}, ${r.together} slices together, ${r.encounters} encounters${r.closest ? `, closest pp ${r.closest[0]}–${r.closest[1]}` : ''}, ${r.trend}${r.sharedPlaces.length ? `, at ${r.sharedPlaces.join('/')}` : ''}`); }
  if (d.standing) L.push(`  Standing: level ${d.standing.level} (score ${d.standing.score}) — ${d.standing.evidence.join('; ') || 'no deference evidence'}`);
  if (d.owns.length) L.push(`  Owns: ${d.owns.join(', ')}`);
  if (d.generates.length) L.push(`  Generates (important nodes born around it): ${d.generates.join(', ')}`);
  if (d.arc) L.push(`  Arc (${d.arc.basis}): ${d.arc.verdict}, identity ${d.arc.identity}, holds more than ${pct(d.arc.relative)} of nodes, charge ${d.arc.chargeEarly} → ${d.arc.chargeLate} (${d.arc.direction}); kept ${d.arc.kept.slice(0, 4).join(', ') || '—'} · lost ${d.arc.lost.slice(0, 4).join(', ') || '—'} · gained ${d.arc.gained.slice(0, 4).join(', ') || '—'}`);
  if (d.keyMoments.length) { L.push('  Key moments:'); for (const m of d.keyMoments) L.push(`    - ch. ${m.chapter} «${m.title}» pp ${m.pages[0]}–${m.pages[1]}${m.place ? ` @ ${m.place}` : ''} [${m.actors.join(' + ') || '—'}]: ${m.words.slice(0, 7).join(' → ')} (${m.charge})`); }
  if (d.climax) L.push(`  Climax: ch. ${d.climax.chapter} «${d.climax.title}» pp ${d.climax.pages[0]}–${d.climax.pages[1]}: ${d.climax.words.slice(0, 8).join(' → ')} (${d.climax.charge})`);
  if (d.parallels.length) L.push(`  Echoes: ${d.parallels.map(p => `ch. ${p.chapters[0]}↔${p.chapters[1]} (${p.kind}, ${p.similarity}${p.becomes ? `, ↦ ${p.becomes}` : ''})`).join('; ')}`);
  if (d.themes.length) L.push(`  Themes: ${d.themes.map(t => `${t.root} (${t.flow}, ${pct(t.share)})`).join(', ')}`);
  return L.join('\n');
}

const MARK = { filled: '●', 'evidence-ready': '◉', thin: '◐', 'to-complete': '○' } as const;
const sectionLines = (secs: BuiltSection[], pad: string): string[] => secs.flatMap(s => [
  `${pad}p.${s.page} ${MARK[s.status]} ${s.title} [${s.writtenBy}] — ${s.purpose}${s.missing.length ? `  (missing: ${s.missing.join(', ')})` : ''}${s.limit ? `\n${pad}      limit: ${s.limit}` : ''}`,
  ...(s.finding ? [...s.finding.evidence.map(e => `${pad}      · ${e}`), ...s.finding.words.slice(0, 4).map(w => `${pad}      ⛓ «${w.word}» ×${w.n}, ${w.pages} pp, ${w.chapters} ch.; around it: ${w.orbit.join(', ') || '—'}${w.near.length ? `; with ${w.near.join(', ')}` : ''}`)] : []),
  `${pad}      📖 read: ${s.readPages.length ? s.readPages.map(x => x[0] === x[1] ? `p.${x[0]}` : `pp.${x[0]}–${x[1]}`).join(', ') : (s.writtenBy === 'model' ? '— (no pointer: evidence only)' : '— (code, no reading needed)')}`,
  ...s.feeds.map(f => `${pad}      ← #${f.ideas.join(',#')} ${f.source} · ${f.fn} → ${f.gives}`),
]);

/** One sheet (principal 3 pp · secondary 2 pp · location 1 p): each section, its status and the engine mechanisms that feed it. */
export function dossierStructure(d: Dossier): string {
  return [`${d.name} — ${sheetKind(d)} sheet (${d.sections.filter(s => s.status === 'filled' || s.status === 'evidence-ready').length}/${d.sections.length} sections with their data)`, ...sectionLines(d.sections, '  ')].join('\n');
}

/** The whole report: blocks, page spans, sheets and the feeds of every section. */
export function reportPlanToText(p: ReportPlan, withFeeds = true): string {
  const L = [`REPORT PLAN — ${p.allocated} pages from the work (+${p.annexPages} annex to reach ${p.target}) · AI would read ${p.ai.pointedPages} pointed pages of ${p.ai.bookPages} (${p.ai.sections} sections, ${Math.round(p.ai.inputTokens/1000)}k tokens in / ${Math.round(p.ai.outputTokens/1000)}k out) · detected: ${p.principals.length} principal, ${p.secondaries.length} secondary, ${p.locations.length} locations, ${p.themes} themes, ${p.strengths} strengths, ${p.weaknesses} weaknesses`, `  ● code filled · ◉ evidence ready, prose to write · ◐ partial · ○ to complete`, ''];
  for (const b of p.blocks) {
    L.push(`${b.title}  [pp ${b.span[0]}${b.pages > 1 ? `–${b.span[1]}` : ''}, ${b.pages} p]`);
    if (withFeeds) L.push(...sectionLines(b.sections, '    ')); else for (const s of b.sections) L.push(`    ${MARK[s.status]} ${s.title}`);
    for (const sh of b.sheets ?? []) { L.push(`  ▸ ${sh.name} (${sh.kind}, ${sh.pages} p)`); if (withFeeds) L.push(...sectionLines(sh.sections, '      ')); else for (const s of sh.sections) L.push(`      ${MARK[s.status]} ${s.title}`); }
    L.push('');
  }
  if (p.annexPages) L.push(`Annexes [pp ${p.allocated + 1}–${p.target}]: chapter outline tables, route and circle tables, word chains of the main nodes, timeline (code-made, ${p.annexPages} p)`);
  return L.join('\n');
}

if (process.argv[1]?.endsWith('nodes-dossier.ts')) (async () => {
  const [, , file, ...names] = process.argv;
  if (!file || !names.length) { console.error('usage: nodes-dossier.ts <file.pdf|txt> <name> [name…]'); process.exit(1); }
  const text = file.toLowerCase().endsWith('.pdf') ? await pdfLayoutText(new Uint8Array(readFileSync(file))) : readFileSync(file, 'utf8');
  const r = analyzeNodes(text);
  console.log(`${r.dossiers.length} dossiers in ${r.elapsedMs} ms\n`);
  if (names.includes('--plan')) { console.log(reportPlanToText(r.reportPlan)); process.exit(0); }
  for (const n of names) { const d = r.dossiers.find(x => x.name.toLowerCase() === n.toLowerCase()); console.log(d ? dossierToText(d) + '\n\n' + dossierStructure(d) : `«${n}»: no dossier (${r.dossiers.map(x => x.name).join(', ')})`); console.log(); }
})().catch(e => { console.error(e); process.exit(1); });
