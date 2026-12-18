/**
 * Test script for novel-analysis and story-development services + PDF generation.
 * Run with: npx tsx scripts/test-services.ts
 */

import { mkdirSync, statSync, existsSync } from 'fs';
import { join } from 'path';

// Resolve @/ alias manually for tsx
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { analyzeNovel }           = require('../src/lib/services/novel-analysis');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { developStory }           = require('../src/lib/services/story-development');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { generateAnalysisPdf }    = require('../src/lib/pdf/generate-analysis-pdf');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { generateDevelopmentPdf } = require('../src/lib/pdf/generate-development-pdf');

const OUT_DIR = '/tmp/filmlink-tests';

const SAMPLE_NOVEL = `
The tower had stood for three hundred years before Maren noticed it was breathing.

She had come to the archive at dawn, as she always did, carrying a tin of black tea and the manuscript she'd been
cataloguing for six months — a collection of marginalia so dense it had become its own text. The tower rose above
the old city like a crooked finger, its stone darkened by centuries of soot and salt air. She had walked past it
ten thousand times.

But that morning, the stones along the upper third expanded and contracted. Slowly. Once every forty seconds,
she would later calculate. Like a sleeping chest.

She stopped on the bridge and watched for eleven minutes. She counted the breaths. She told herself it was a
visual artifact — heat differential, light refraction, the particular angle of October sun on porous limestone.
She was a historian of material culture. She believed in the explainability of things.

She walked to the archive. She did not look back.

For three weeks she said nothing. The tower breathed. She drank her tea and catalogued marginalia and told herself
the world was still the size it had been before October. That knowledge was a closed system. That the tower was stone.

The manuscript she was cataloguing was titled, in a hand so cramped it had taken her two months to decipher:
"A Record of Apertures: Being an Account of Those Who Looked and Were Changed." She had assumed it was a
medieval allegory. Symbolic. Metaphorical. The kind of text that meant something other than what it said.

On the twenty-second day, she found a diagram. It showed a tower. Above the tower, dotted lines suggested
something she could not name — a border, a threshold, a seam in the air. And below the diagram, in the same
cramped hand: "The structure does not house the aperture. The structure IS the aperture. Those who notice have
already been chosen. The noticing is the mechanism."

Maren set down her tea.

She looked out the archive window toward the tower.

The tower breathed.

She picked up her pen and began, for the first time in her professional life, to write in the margins.
`;

const STORY_IDEA =
  'Una arqueóloga descubre que los glifos mayas predicen el apocalipsis, pero en realidad son instrucciones para ascender a un plano superior de existencia';

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  console.log(`\nOutput directory: ${OUT_DIR}\n`);

  // ─── Test 1: Novel Analysis → PDF ─────────────────────────────────────────
  console.log('[1/2] Running analyzeNovel...');
  const analysisStart = Date.now();
  const report = await analyzeNovel(SAMPLE_NOVEL, 'sample-novel.txt', 12);
  const analysisMs = Date.now() - analysisStart;

  console.log(`      Done in ${analysisMs}ms. Overall score: ${report.overall_score}/100`);
  console.log(`      Summary: ${report.summary.slice(0, 120)}...`);
  console.log(`      Dramatic arc strengths: ${report.dramatic_arc.strengths.length}`);
  console.log(`      Characters: ${report.character_balance.protagonists.length} protagonists, ${report.character_balance.antagonists.length} antagonists`);
  console.log(`      Tension peaks at pages: ${report.tension_map.peaks.join(', ')}`);

  console.log('      Generating PDF...');
  const pdfStart = Date.now();
  const analysisPath: string = await generateAnalysisPdf(report, 'sample-novel', OUT_DIR);
  const pdfMs = Date.now() - pdfStart;

  if (!existsSync(analysisPath)) {
    throw new Error(`Analysis PDF was not created at: ${analysisPath}`);
  }
  const analysisStat = statSync(analysisPath);
  console.log(`      PDF saved to: ${analysisPath}`);
  console.log(`      PDF size: ${(analysisStat.size / 1024).toFixed(1)} KB  (generated in ${pdfMs}ms)`);

  // ─── Test 2: Story Development → PDF ─────────────────────────────────────
  console.log('\n[2/2] Running developStory...');
  const devStart = Date.now();
  const development = await developStory(STORY_IDEA, 'magical_realism', 200, 'es');
  const devMs = Date.now() - devStart;

  console.log(`      Done in ${devMs}ms.`);
  console.log(`      Theme: ${development.plot_map.theme.slice(0, 120)}...`);
  console.log(`      Characters: ${development.character_bible.length}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  development.character_bible.forEach((c: any) => console.log(`        — ${c.name} (${c.role})`));
  console.log(`      Locations: ${development.locations.length}`);
  console.log(`      Plot beats: ${development.plot_map.beats.length}`);
  console.log(`      Act I: ${development.three_act_structure.act1.pages}p | Act II: ${development.three_act_structure.act2.pages}p | Act III: ${development.three_act_structure.act3.pages}p`);

  console.log('      Generating PDF...');
  const devPdfStart = Date.now();
  const devPath: string = await generateDevelopmentPdf(development, STORY_IDEA, OUT_DIR);
  const devPdfMs = Date.now() - devPdfStart;

  if (!existsSync(devPath)) {
    throw new Error(`Development PDF was not created at: ${devPath}`);
  }
  const devStat = statSync(devPath);
  console.log(`      PDF saved to: ${devPath}`);
  console.log(`      PDF size: ${(devStat.size / 1024).toFixed(1)} KB  (generated in ${devPdfMs}ms)`);

  // ─── Summary ──────────────────────────────────────────────────────────────
  console.log('\n─────────────────────────────────────────────────────────');
  console.log('  ✓  Test run complete — both PDFs generated successfully');
  console.log(`  Analysis PDF:     ${analysisPath}  (${(analysisStat.size / 1024).toFixed(1)} KB)`);
  console.log(`  Development PDF:  ${devPath}  (${(devStat.size / 1024).toFixed(1)} KB)`);
  console.log(`  Total time:       ${analysisMs + devMs + pdfMs + devPdfMs}ms`);
  console.log('─────────────────────────────────────────────────────────\n');
}

main().catch(err => {
  console.error('\n✗  Test script failed:', err);
  process.exit(1);
});
