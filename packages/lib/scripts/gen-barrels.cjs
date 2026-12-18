// Regenerates src/modules/*.ts — one barrel per domain folder. Run: pnpm -F filmlink barrels
const ts = require(process.cwd() + '/node_modules/typescript');
const fs = require('fs'), path = require('path');
const SRC = path.resolve('src');
const NS = { audio:'audio', comic:'comic', 'concept-art':'conceptArt', consistency:'consistency', cover:'cover', ebook:'ebook', extraction:'extraction', illustration:'illustration', lenses:'lenses', nca:'nca', nodes:'nodes', novel:'novel', opening:'opening', palette:'palette', pdf:'pdf', pipeline:'pipeline', resources:'resources', review:'review', services:'services', storyboard:'storyboard', utils:'utils', video:'video' };

function exportsOf(file) {
  const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const vals = [], types = [];
  const isExp = n => (ts.getCombinedModifierFlags(n) & ts.ModifierFlags.Export) && !(ts.getCombinedModifierFlags(n) & ts.ModifierFlags.Default);
  for (const s of sf.statements) {
    if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isEnumDeclaration(s)) && s.name && isExp(s)) vals.push(s.name.text);
    else if (ts.isVariableStatement(s) && isExp(s)) s.declarationList.declarations.forEach(d => ts.isIdentifier(d.name) && vals.push(d.name.text));
    else if ((ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) && isExp(s)) types.push(s.name.text);
  }
  return { vals: [...new Set(vals)], types: [...new Set(types)] };
}
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : /\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name) ? [path.join(d, e.name)] : []);
fs.mkdirSync('src/modules', { recursive: true });
const index = {};
for (const [dir, ns] of Object.entries(NS)) {
  const files = walk(path.join(SRC, dir)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  const seen = new Set(); const lines = [`/** Filmlink · ${ns} — generated barrel, do not edit by hand. */`];
  for (const f of files) {
    const { vals, types } = exportsOf(f);
    const v = vals.filter(n => !seen.has(n)), t = types.filter(n => !seen.has(n));
    [...v, ...t].forEach(n => seen.add(n));
    const rel = '../' + path.relative(SRC, f).replace(/\.ts$/, '');
    if (v.length) lines.push(`export { ${v.join(', ')} } from '${rel}';`);
    if (t.length) lines.push(`export type { ${t.join(', ')} } from '${rel}';`);
    v.forEach(n => index[n] ??= rel);
  }
  fs.writeFileSync(`src/modules/${ns}.ts`, lines.join('\n') + '\n');
  console.log(ns, seen.size);
}

