/**
 * make-examples.ts — renders the EXAMPLE documents shown on /examples.
 *
 * The content is hand-written (scripts/examples-data) and rendered by the REAL PDF
 * generators, so the samples have exactly the layout customers get — with no AI call.
 *
 *   npx tsx --tsconfig tsconfig.json scripts/make-examples.ts
 */
import { mkdirSync, renameSync, existsSync } from 'fs';
import { join } from 'path';
import { generatePoemAnalysisPdf } from '../src/pdf/generate-poem-analysis-pdf';
import { generateBlueprintPdf }    from '../src/pdf/generate-blueprint-pdf';
import { POEMS_EXAMPLE }     from './examples-data/poems-example';
import { BLUEPRINT_EXAMPLE } from './examples-data/blueprint-example';

const OUT = join(process.cwd(), 'public', 'examples');

async function main() {
  mkdirSync(OUT, { recursive: true });

  const poems = await generatePoemAnalysisPdf(POEMS_EXAMPLE, OUT, 'example-poem-collection-analysis');
  console.log('poems     →', poems);

  const bp = await generateBlueprintPdf(BLUEPRINT_EXAMPLE, 'example-three-acts-blueprint', OUT);
  const bpFinal = join(OUT, 'example-three-acts-blueprint.pdf');
  if (existsSync(bp) && bp !== bpFinal) renameSync(bp, bpFinal);
  console.log('blueprint →', bpFinal);
}

main().catch(err => { console.error(err); process.exit(1); });
