/**
 * tagged-input.ts — hand a lens a document whose structure is already resolved.
 *
 * A screenplay and a novel both arrive as a wall of characters, and a model
 * reading one spends part of its attention re-deriving structure the format
 * already encoded: which lines are sluglines, which paragraphs are speech.
 * That work is deterministic, so we do it first, for free, and let the model
 * spend itself on meaning instead.
 *
 * The format is detected rather than declared, because the same lens can be
 * handed a screenplay by one customer and a treatment in prose by the next.
 */

import { splitScenes, isSlugline } from '@/lib/storyboard/scene-splitter';
import { parseScript, taggedText, statsFor } from '@/lib/storyboard/script-parser';
import { parseProse, taggedProse, weighProse } from './prose-parser';
import { buildDocumentMap, mapSummary } from './document-map';
import { readability } from './text-metrics';
import { detectLanguage } from './detect-language';

export type DocumentForm = 'screenplay' | 'prose';

/** A document is a screenplay when it actually declares scenes. */
export function detectForm(text: string): DocumentForm {
  const scenes = splitScenes(text);
  // One "scene" means the splitter found no sluglines and fell back to the
  // whole text; two or more means the document really is scene-structured.
  return scenes.length >= 2 ? 'screenplay' : 'prose';
}

export interface TaggedInput {
  form: DocumentForm;
  /** The document with every line or paragraph labelled by what it is. */
  text: string;
  /** Counted facts about the document's shape and composition. */
  measured: string;
  /**
   * Everything the prompt needs, assembled: the measurements, then the tagged
   * document.
   *
   * This is the two-system part. A lens used to get ONE thing — a slice of flat
   * text — and had to derive structure, composition and proportion from it by
   * impression. It now gets structure it does not have to infer AND figures it
   * does not have to estimate, so its judgement goes on what those mean. Where
   * its reading contradicts the counts, it is told to say so rather than
   * quietly split the difference.
   */
  block: string;
}

/**
 * Tag a document for a prompt, capped at `maxChars`.
 *
 * The cap is applied to the TAGGED text, so the caller gets the same budget it
 * asked for. Tags cost roughly 12% in length and buy back far more than that in
 * the model not having to guess.
 */
export function tagForPrompt(text: string, maxChars: number): TaggedInput {
  const form = detectForm(text);

  if (form === 'screenplay') {
    const els = parseScript(text, isSlugline);
    const st = statsFor(els);
    const scenes = splitScenes(text).length;
    const measured = [
      `MEASURED FORM (counted, not estimated): ${scenes} scenes, ${st.actionBlocks} action blocks, ` +
      `${st.dialogueLines} dialogue lines across ${st.speakers.length} speaking characters ` +
      `(${Math.round(st.dialogueRatio * 100)}% of the substantive lines are dialogue).` +
      (st.transitions ? ` ${st.transitions} explicit transitions.` : ''),
      safeMap(text),
    ].filter(Boolean).join('\n');

    const tagged = taggedText(els).slice(0, maxChars);
    return { form, text: tagged, measured, block: assemble(measured, tagged) };
  }

  const els = parseProse(text);
  const w = weighProse(els);
  // The language MUST be passed: readability() defaults to the English
  // constants, which score Spanish as far harder than it reads. Left to the
  // default, the test novel came back "very demanding" at 20/100 when the
  // Spanish formula puts it at 68 — a figure that would have gone into every
  // prompt as a counted fact and been wrong.
  const rd = readability(text, detectLanguage(text));
  const measured = [
    `MEASURED FORM (counted, not estimated): ${w.dialoguePercent}% of the words are spoken dialogue, ` +
    `${100 - w.dialoguePercent}% narration, across ${w.paragraphs} paragraphs averaging ` +
    `${w.avgParagraphWords} words. Sentences average ${w.avgSentenceWords} words; rhythm reads ` +
    `${w.pace >= 66 ? 'fast' : w.pace >= 33 ? 'measured' : 'slow and dense'} (${w.pace}/100). ` +
    `Readability ${rd.ease}/100 (${rd.level}), ${rd.complexWordPercent}% long words.`,
    safeMap(text),
  ].filter(Boolean).join('\n');

  const tagged = taggedProse(els, maxChars);
  return { form, text: tagged, measured, block: assemble(measured, tagged) };
}

/** Per-section composition, when it can be built. Never fatal to the caller. */
function safeMap(text: string): string {
  try { return mapSummary(buildDocumentMap(text)); }
  catch (e) {
    console.warn('[tagged-input] document map unavailable:', (e as Error).message);
    return '';
  }
}

function assemble(measured: string, tagged: string): string {
  return [
    measured,
    '',
    'The document below is TAGGED by element, so you do not have to infer its',
    'structure. Reason about what the parts MEAN; the figures above are already',
    'counted, so do not re-estimate them — and if your reading of the text',
    'contradicts them, say so rather than quietly splitting the difference.',
    '',
    '"""',
    tagged,
    '"""',
  ].join('\n');
}
