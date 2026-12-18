/**
 * Smoke test — exercises the public API offline (MOCK_AI=1, zero cost, no network).
 * Run: pnpm -F filmlink test
 */
import assert from 'node:assert/strict';
import * as fl from '../src/index';

const NOVEL = `CHAPTER ONE

Marta opened the door of the lighthouse and the wind came in like an animal. "You're late," said her brother Tomás, without looking up from the radio.
She did not answer. The sea below was black and full of noise, and somewhere in it the boat that had left at dawn was still missing.

CHAPTER TWO

At midnight the radio spoke. Tomás stood up so fast the chair fell. Marta held the lamp while he wrote the numbers on the wall: a position, a name, a hope.
They ran down to the harbour together, and for the first time in years she took his hand.`;

const SCRIPT = `INT. LIGHTHOUSE - NIGHT

Wind howls. MARTA (30s) shoulders the door shut.

TOMÁS
You're late.

EXT. HARBOUR - CONTINUOUS

Marta and Tomás run along the wet stones, the lamp swinging.`;

const results: [string, () => unknown | Promise<unknown>][] = [
  ['runtime: mock runner via MOCK_AI', () => assert.equal(fl.isRuntimeConfigured(), true)],
  ['runtime: http runner speaks { model, input } → { output }', async () => {
    const runner = fl.createHttpRunner({ endpoint: 'https://gateway.example/run', fetch: (async (_u: string, init: RequestInit) => new Response(JSON.stringify({ output: ['hi ', JSON.parse(String(init.body)).model] }))) as unknown as typeof fetch });
    assert.deepEqual(await runner.run('acme/model', { input: { prompt: 'x' } }), ['hi ', 'acme/model']);
  }],
  ['runtime: configure() routes every call + onCall metering', async () => {
    const seen: string[] = [];
    fl.configure({ runner: { name: 'test', run: async (m) => [`ok:${m}`] }, onCall: (e) => seen.push(e.model) });
    const out = await fl.createRuntime().run('any/model', { input: {} });
    assert.deepEqual(out, ['ok:any/model']); assert.deepEqual(seen, ['any/model']);
    fl.resetRuntime();
  }],
  ['detectLanguage', () => assert.equal(fl.detectLanguage(NOVEL), 'en')],
  ['xrayDocument', () => assert.ok(fl.xrayDocument(NOVEL))],
  ['measureProse', () => { const m = fl.measureProse(NOVEL, 'en'); assert.ok(m.sentences > 3); }],
  ['readability', () => assert.ok(fl.readability(NOVEL, 'en'))],
  ['analyzeNodes (narrative node engine)', () => { const r = fl.analyzeNodes(NOVEL); assert.ok(r.words > 50); assert.ok(Array.isArray(r.nodes)); }],
  ['structureBookOffline → buildEpub', () => {
    const book = { title: 'The Lighthouse', author: 'Filmlink', ...fl.structureBookOffline(NOVEL) };
    const epub = fl.buildEpub(book as Parameters<typeof fl.buildEpub>[0]);
    assert.equal(epub.subarray(0, 2).toString(), 'PK');
  }],
  ['splitScenes (screenplay)', () => assert.ok(fl.splitScenes(SCRIPT).length >= 2)],
  ['generateText via mock runner', async () => { const t = await fl.generateText({ prompt: 'Say hi' }); assert.equal(typeof t, 'string'); }],
  ['namespaces exposed', () => { for (const ns of ['storyboard', 'palette', 'nodes', 'lenses', 'pdf', 'audio', 'video', 'comic']) assert.equal(typeof (fl as Record<string, unknown>)[ns], 'object'); }],
];

let failed = 0;
for (const [name, fn] of results) {
  try { await fn(); console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}\n    ${(e as Error).message}`); }
}
console.log(`\n${results.length - failed}/${results.length} passing`);
process.exit(failed ? 1 : 0);
