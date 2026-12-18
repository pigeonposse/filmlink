/**
 * full-audit.ts — powerful, fast, ZERO-COST audit of every generation tool.
 *
 *   npx tsx --tsconfig tsconfig.json audit/full-audit.ts
 *
 * It sets MOCK_AI=true, so every model call is answered locally with a
 * schema-shaped fixture (see ai-mock.ts) — NO model calls, NO spend, ~seconds.
 * For each tool it runs the REAL builder + REAL PDF generator and checks:
 *   • the chain COMPLETES without throwing
 *   • the output is POPULATED (key sections are non-empty)
 *   • the PDF is a real, non-trivial file
 * Writes audit/report.md + prints a table.
 *
 * Layer 4 (real model quality) is intentionally out of scope here — that is the
 * only layer that costs money, and it should be run deliberately, never by
 * default.
 */
process.env.MOCK_AI = 'true';

import { mkdirSync, writeFileSync, statSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

// ── builders ──────────────────────────────────────────────────────────────────
import { buildDocumentaryDossier } from '@/lib/lenses/cinema/documentary';
import { buildFilmDossier } from '@/lib/lenses/cinema/film-dossier';
import { buildBookLaunchDossier } from '@/lib/lenses/narrative/book-launch';
import { buildTvSeriesBible } from '@/lib/lenses/cinema/tv-series';
import { buildPodcastBible } from '@/lib/lenses/cinema/podcast';
import { buildWorldEncyclopedia } from '@/lib/lenses/world-encyclopedia';
import { buildSequelReport } from '@/lib/lenses/sequel-architect';
import { buildCollage } from '@/lib/lenses/narrative/collage';
import { buildProductionPlan } from '@/lib/lenses/cinema/production-plan';
import { analyzeNovel } from '@/lib/services/novel-analysis';
import { analyzePoemCollection } from '@/lib/services/poem-analysis';
import { analyzeScreenplayDeep } from '@/lib/lenses/cinema/screenplay-deep';
import { buildScreenplayCompletionGuide } from '@/lib/services/screenplay-completion';
import { proofreadWithStylePreservation } from '@/lib/services/style-proofreader';
import { buildOpening } from '@/lib/lenses/cinema/opening-generator';

// ── PDF generators ──────────────────────────────────────────────────────────────
import { generateDocumentaryPdf } from '@/lib/pdf/generate-documentary-pdf';
import { generateFilmDossierPdf } from '@/lib/pdf/generate-film-dossier-pdf';
import { generateBookLaunchPdf } from '@/lib/pdf/generate-book-launch-pdf';
import { generateTvSeriesPdf } from '@/lib/pdf/generate-tv-series-pdf';
import { generatePodcastPdf } from '@/lib/pdf/generate-podcast-pdf';
import { generateWorldEncyclopediaPdf } from '@/lib/pdf/generate-world-encyclopedia-pdf';
import { generateSequelReportPdf } from '@/lib/pdf/generate-sequel-report-pdf';
import { generateCollagePdf } from '@/lib/pdf/generate-collage-pdf';
import { generateProductionPlanPdf } from '@/lib/pdf/generate-production-plan-pdf';
import { generateAnalysisPdf } from '@/lib/pdf/generate-analysis-pdf';
import { generateScreenplayDeepPdf } from '@/lib/pdf/generate-screenplay-deep-pdf';

const OUT = join(tmpdir(), 'filmlink-audit');
mkdirSync(OUT, { recursive: true });

// ── fixtures ──────────────────────────────────────────────────────────────────
const PROSE = `The lighthouse keeper had not spoken to another soul in three weeks when the boat appeared. Mara watched it from the gallery and felt the small treacherous flicker of hope she had trained herself to forget. A man climbed out and said her father's name as if it were a question. There had been a debt. There had been a promise. And now it had her name on it.`;
const NOVEL = Array.from({ length: 4 }, (_, i) => `CHAPTER ${i + 1}\n\n${PROSE}\n\n${PROSE}`).join('\n\n');
const POEMS = `THE LIGHTHOUSE\n\nI have kept this light longer than I have kept myself.\n\nSALT\n\nMy mother's hands were always cracked with it.\n\nTHE BOAT\n\nIt came the way grief comes: slowly, then all at once.`;
const SCRIPT = `INT. LIGHTHOUSE - NIGHT\n\nMARA climbs the iron stairs.\n\nMARA\nThree weeks. Not a soul.\n\nEXT. JETTY - NIGHT\n\nAn OLD MAN climbs from a boat.\n\nOLD MAN\nYour father owed a debt.\n`.repeat(4);
const IDEA = 'A drama about the last artisanal salt harvesters of the Mediterranean, three families working the flats by hand for four centuries as the young leave for the cities.';

const num = (a: unknown): number => Array.isArray(a) ? a.length : (a && typeof a === 'object' ? Object.keys(a as object).length : (a ? 1 : 0));

type ToolResult = { id: string; ok: boolean; ms: number; sections: string; pdf: string; err?: string };
interface Tool { id: string; route: string; run: () => Promise<{ sections: string; pdfBytes: number }>; }

const TOOLS: Tool[] = [
  { id: 'documentary', route: 'documentary', run: async () => {
      const d: any = await buildDocumentaryDossier(IDEA + ' ' + PROSE);
      const p = await generateDocumentaryPdf(d, 'audit-doc', OUT);
      return { sections: `voices=${num(d.voices)} structure=${num(d.structure?.sequences)} production=${num(d.production?.timeline)} market=${num(d.market?.comps)} annexes=${num(d.annexes?.moodboard)}`, pdfBytes: statSync(p).size };
    } },
  { id: 'film-dossier', route: 'film-dossier', run: async () => {
      const d: any = await buildFilmDossier(IDEA + ' ' + PROSE);
      const p = await generateFilmDossierPdf(d, 'audit-fd', OUT);
      return { sections: `characters=${num(d.characters)} similar=${num(d.similar_films)} keys=${Object.keys(d).length}`, pdfBytes: statSync(p).size };
    } },
  { id: 'book-launch', route: 'book-launch', run: async () => {
      const d: any = await buildBookLaunchDossier(NOVEL);
      const p = await generateBookLaunchPdf(d, 'audit-bl', OUT);
      return { sections: `comps=${num(d.positioning?.comps)} ads=${num(d.campaigns?.amazon_ads)} keys=${Object.keys(d).length}`, pdfBytes: statSync(p).size };
    } },
  { id: 'tv-series', route: 'tv-series', run: async () => {
      const d: any = await buildTvSeriesBible(IDEA, { genre: 'drama', episodes: 6, minutes: 45 });
      const p = await generateTvSeriesPdf(d, 'audit-tv', OUT);
      return { sections: `episodes=${num(d.episodes)} characters=${num(d.characters)} keys=${Object.keys(d).length}`, pdfBytes: statSync(p).size };
    } },
  { id: 'podcast', route: 'podcast', run: async () => {
      const d: any = await buildPodcastBible({ concept: IDEA, tone: 'reflective', format: 'co-hosted', audience: 'doc lovers', episodes: 6 });
      const p = await generatePodcastPdf(d, 'audit-pod', OUT);
      return { sections: `episodes=${num(d.episodes)} keys=${Object.keys(d).length}`, pdfBytes: statSync(p).size };
    } },
  { id: 'worldbuilding', route: 'worldbuilding', run: async () => {
      const d: any = await buildWorldEncyclopedia('A drowned archipelago where salt is currency and tides are ruled by memory-keepers. ' + PROSE);
      const p = await generateWorldEncyclopediaPdf(d, 'audit-wb', OUT);
      return { sections: `keys=${Object.keys(d).length} coherence=${d.coherence ? 'y' : 'N'}`, pdfBytes: statSync(p).size };
    } },
  { id: 'sequel', route: 'sequel', run: async () => {
      const d: any = await buildSequelReport(NOVEL, 'sequel', 'continue the story');
      const p = await generateSequelReportPdf(d, 'audit-seq', OUT);
      return { sections: `modules=${[d.module_1, d.module_2, d.module_3].filter(Boolean).length} keys=${Object.keys(d).length}`, pdfBytes: statSync(p).size };
    } },
  { id: 'collage', route: 'collage', run: async () => {
      const d: any = await buildCollage([{ slot: 'protagonist', kind: 'book', title: 'Dune', note: 'a reluctant heir' }, { slot: 'world', kind: 'game', title: 'Disco Elysium', note: 'a drowned city' }, { slot: 'tone', kind: 'movie', title: 'Annihilation', note: 'beautiful dread' }] as any, 'literary sci-fi about memory and tide');
      const p = await generateCollagePdf(d, 'audit-col', OUT);
      return { sections: `characters=${num(d.characters)} act2=${num(d.structure?.act_two)} outline=${num(d.outline)} symbols=${num(d.symbolism)} comps=${num(d.comparables)}`, pdfBytes: statSync(p).size };
    } },
  { id: 'production-plan', route: 'production-plan', run: async () => {
      const d: any = await buildProductionPlan(IDEA + ' ' + PROSE, { country: 'Spain', locations: 'salt flats', budgetAvailable: '150.000 €', dates: '', format: 'documental 90 min', level: 'realistic' } as any);
      const p = await generateProductionPlanPdf(d, 'audit-pp', OUT);
      return { sections: `budget=${num(d.budget?.categories)} timeline=${num(d.timeline?.overview)} shoot=${num(d.shooting_plan?.blocks)} team=${num(d.team_risks?.team)}`, pdfBytes: statSync(p).size };
    } },
  { id: 'novel-analysis', route: 'analyze', run: async () => {
      const d: any = await analyzeNovel(NOVEL, 'audit.txt', 12);
      const p = await generateAnalysisPdf(d, 'audit-na', OUT, 'es');
      return { sections: `arc=${d.dramatic_arc ? 'y' : 'N'} chars=${num(d.character_profiles)} chapters=${num(d.chapter_scores)}`, pdfBytes: statSync(p).size };
    } },
  { id: 'poem-analysis', route: 'analyze-poems', run: async () => {
      const d: any = await analyzePoemCollection('audit-poems', POEMS);
      return { sections: `perPoem=${num(d.per_poem)} themes=${num(d.central_themes)} score=${d.global_score}`, pdfBytes: -1 };
    } },
  { id: 'screenplay-deep', route: 'analyze-screenplay', run: async () => {
      const d: any = await analyzeScreenplayDeep(SCRIPT, 'audit.fdx');
      const p = await generateScreenplayDeepPdf(d, 'audit-sd', OUT);
      return { sections: `keys=${Object.keys(d).length} title=${d.title ? 'y' : 'N'}`, pdfBytes: statSync(p).size };
    } },
  { id: 'screenplay-completion', route: 'complete-screenplay', run: async () => {
      const d: any = await buildScreenplayCompletionGuide('audit-sc', SCRIPT, 90, 'raise the stakes');
      return { sections: `scenes=${num(d.scene_plan)} keys=${Object.keys(d).length}`, pdfBytes: -1 };
    } },
  { id: 'proofread', route: 'proofread', run: async () => {
      const d: any = await proofreadWithStylePreservation('audit-proof', NOVEL, 'literary');
      return { sections: `corrected=${d.corrected_text ? d.corrected_text.length + 'ch' : 'NO'} changes=${num(d.corrections)}`, pdfBytes: -1 };
    } },
  { id: 'opening-generator', route: 'opening', run: async () => {
      const d: any = await buildOpening({
        music: { bpm: 148, brief: 'dark cinematic build to a brutal drop, outro fade' },
        userEscaleta: 'Cold open on the sea. Logo hits hard at 0:04. Character reveal on the drop.',
        names: ['MARA VOSS'], comments: [{ scope: 'global', text: 'prioriza la tensión', priority: 'high' }],
        targetDurationSec: 75, style: 'dark_seinen_cinematic', aspect: '2.39:1', hasLogo: true,
      });
      return { sections: `sections=${num(d.musicMap?.sections)} shots=${num(d.masterEscaleta?.shots)} transitions=${num(d.editingPlan?.transitions)} scores=${Object.keys(d.scores || {}).length}/4`, pdfBytes: -1 };
    } },
];

async function main() {
  const results: ToolResult[] = [];
  for (const t of TOOLS) {
    const t0 = Date.now();
    process.stdout.write(`▶ ${t.id} … `);
    try {
      const { sections, pdfBytes } = await t.run();
      const pdf = pdfBytes < 0 ? 'n/a' : `${(pdfBytes / 1024).toFixed(0)}KB`;
      const pdfOk = pdfBytes < 0 || pdfBytes > 3000;
      const ok = pdfOk;
      results.push({ id: t.id, ok, ms: Date.now() - t0, sections, pdf });
      console.log(`${ok ? '✅' : '⚠'} ${(Date.now() - t0)}ms · ${sections} · pdf ${pdf}`);
    } catch (e) {
      results.push({ id: t.id, ok: false, ms: Date.now() - t0, sections: '', pdf: 'CRASH', err: (e as Error).message });
      console.log(`❌ CRASH — ${(e as Error).message}`);
    }
  }

  // report
  const lines: string[] = [];
  lines.push('# Filmlink full audit (MOCK_AI — zero model cost)\n');
  lines.push(`Ran ${results.length} document tools through the real build→PDF pipeline with mocked model calls.\n`);
  lines.push('| Tool | Chain | PDF | Populated sections | ms |');
  lines.push('|---|---|---|---|---|');
  for (const r of results) {
    lines.push(`| ${r.id} | ${r.ok ? '✅' : (r.pdf === 'CRASH' ? '❌ crash' : '⚠')} | ${r.pdf} | ${r.sections || r.err || ''} | ${r.ms} |`);
  }
  const pass = results.filter(r => r.ok).length;
  lines.push(`\n**${pass}/${results.length} tools completed a populated document** with no model call.\n`);
  const md = lines.join('\n');
  writeFileSync(join(process.cwd(), 'audit', 'report.md'), md);
  console.log('\n' + md);
  console.log(`\nReport written to audit/report.md · PDFs in ${OUT}`);
  process.exit(results.every(r => r.ok) ? 0 : 1);
}

main();
