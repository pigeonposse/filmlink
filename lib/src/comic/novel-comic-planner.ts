/**
 * novel-comic-planner.ts — bring the rhythm-maths to NOVEL → COMIC.
 *
 * Extracts a novel's data with a VISUAL intent: each key scene is weighed
 * (tension, action vs dialogue, emotion, drawability) the same way the
 * screenplay rhythm engine weighs scenes, and that maths is fed to the art
 * director so the page layout matches the beat — action beats become big/splash
 * panels, dialogue beats become tighter grids, quiet beats become transitions.
 *
 * Output: a ComicPlan (ordered pages with their layout direction + what each
 * page must depict), ready for the comic generator / art director.
 */

import { extractFacts }      from '@/lib/extraction/extract';
import type { DocumentFacts } from '@/lib/extraction/document-facts';
import { directSequence }    from './art-director';
import type { SceneWeights, PageDirection } from './art-director';

export interface ComicPageBrief {
  index: number;
  page_range: string;
  title: string;
  depicts: string;            // what the page must show
  characters: string[];
  setting: string;
  weights: SceneWeights;
  direction: PageDirection;   // archetype + panelCount + layout (from the art director)
}

export interface ComicPlan {
  pageCount: number;
  pages: ComicPageBrief[];
  language: string;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

interface RawScene {
  title: string; description: string; tension: number;
  chunkIdx: number; startPage: number; endPage: number;
  characters: string[]; setting: string; dialogueNotes: string; images: string[]; themes: string[];
}

function collectScenes(facts: DocumentFacts): RawScene[] {
  const out: RawScene[] = [];
  facts.chunks.forEach((c, ci) => {
    const chars = (c.characters ?? []).map(ch => ch.name);
    const setting = (c.settings ?? [])[0] ?? '';
    (c.pivotalScenes ?? []).forEach(s => {
      out.push({
        title: s.title, description: s.description, tension: s.tension ?? c.avgTension ?? 50,
        chunkIdx: ci, startPage: c.startPage, endPage: c.endPage,
        characters: chars, setting, dialogueNotes: c.dialogueNotes ?? '', images: c.images ?? [], themes: c.themeHints ?? [],
      });
    });
  });
  return out;
}

/** Convert one scene's facts into the art director's SceneWeights (rhythm maths). */
function weightsFor(s: RawScene): SceneWeights {
  const tension = clamp01(s.tension / 100);
  // dialogue density: how much the chunk leans on speech (proxy from dialogue notes).
  const dialogueDensity = clamp01((s.dialogueNotes && s.dialogueNotes.length > 8 ? 0.55 : 0.2) + (s.dialogueNotes.length > 120 ? 0.25 : 0));
  // action: inverse of dialogue, lifted by tension (action beats race).
  const action = clamp01(tension * 0.7 + (1 - dialogueDensity) * 0.5);
  const emotionalImpact = clamp01(0.3 + (s.themes.length ? 0.25 : 0) + tension * 0.4);
  // drawability: vivid images + a concrete setting + spectacle (tension/action).
  const visualPotential = clamp01(0.3 + Math.min(0.3, s.images.length * 0.1) + (s.setting ? 0.15 : 0) + action * 0.3);
  return {
    tension, action, dialogueDensity, emotionalImpact, visualPotential,
    characterCount: s.characters.length,
  };
}

export async function planNovelComic(
  text: string,
  filename: string,
  maxPages = 24,
  onProgress?: (msg: string, pct: number) => void,
): Promise<ComicPlan> {
  onProgress?.('Extrayendo la novela para planteamiento visual…', 10);
  const facts = await extractFacts(text, { format: 'prose', filename, onProgress });

  // Select the most visual / dramatic scenes, in reading order, up to the budget.
  const scenes = collectScenes(facts)
    .sort((a, b) => b.tension - a.tension)
    .slice(0, maxPages)
    .sort((a, b) => a.chunkIdx - b.chunkIdx); // back to story order

  const weights = scenes.map(weightsFor);
  // The art director decides each page's layout from the weights (splash, fan, grid…).
  const directions = directSequence(weights);

  const pages: ComicPageBrief[] = scenes.map((s, i) => ({
    index: i,
    page_range: `p.${s.startPage}-${s.endPage}`,
    title: s.title,
    depicts: s.description,
    characters: s.characters,
    setting: s.setting,
    weights: weights[i],
    direction: directions[i] ?? directions[directions.length - 1],
  }));

  onProgress?.('Planteamiento visual del cómic listo.', 100);
  return { pageCount: pages.length, pages, language: facts.language };
}
