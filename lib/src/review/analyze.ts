/**
 * analyze.ts — the free first reading shown before paying: the document cut into blocks, its structure
 * (scenes or chapters, each with its text blocks) and a few measured figures. No model, no network, no cost.
 */
import { analyzeNodes } from '@/lib/nodes/engine';
import { analyzeScreenplay } from '@/lib/nodes/screenplay';
import { toBlocks, looksLikeScript, structure, bySentence, type Block, type Section } from './blocks';
import type { PdfReading } from './pdf';

export type ReviewTool = 'complete' | 'diagnosis' | 'screenplay' | 'finishscript';
export const REVIEW_TOOLS: ReviewTool[] = ['complete', 'diagnosis', 'screenplay', 'finishscript'];
export interface Review { tool: ReviewTool; /** the clean text of the document, page breaks as \f */ text: string; words: number; pages: number; summary: { label: string; value: string }[]; sections: Section[]; blocks: Block[]; truncated: boolean; /** the sizes of the original pages, when the document is a PDF shown as it is */ sheets?: { width: number; height: number }[] }

const MAX_CHARS = 1_200_000;
const MAX_BLOCKS = 5000;
type Lang = 'es' | 'en';

export function review(text: string, tool: ReviewTool, lang: Lang, pdf?: PdfReading): Review {
  const truncated = !pdf && text.length > MAX_CHARS, body = truncated ? text.slice(0, MAX_CHARS) : text;
  const script = tool === 'screenplay' || tool === 'finishscript', es = lang === 'es';
  const blocks: Block[] = pdf
    ? pdf.blocks.map((b, id) => ({ ...b, id, line: 0 }))
    : script || looksLikeScript(body) ? toBlocks(body, true).slice(0, MAX_BLOCKS) : bySentence(toBlocks(body, false)).slice(0, MAX_BLOCKS * 3);
  const words = body.split(/\s+/).filter(Boolean).length;
  let pages = pdf?.pages.length ?? blocks.at(-1)?.page ?? 1;
  let figures: [string, string | number][];
  if (script) {
    const s = analyzeScreenplay(body, { language: lang });
    if (!body.includes('\f')) pages = s.stats.pages || pages;
    figures = [[es ? 'Páginas' : 'Pages', pages], [es ? 'Minutos' : 'Minutes', body.includes('\f') ? pages : s.stats.minutes], [es ? 'Escenas' : 'Scenes', s.stats.scenes], [es ? 'Personajes' : 'Speakers', s.stats.speakers], [es ? 'Diálogo' : 'Dialogue', `${Math.round(s.stats.dialogueShare * (s.stats.dialogueShare > 1 ? 1 : 100))} %`]];
  } else {
    const r = analyzeNodes(body, { keepPages: false });
    figures = [[es ? 'Palabras' : 'Words', words.toLocaleString(es ? 'es-ES' : 'en-US')], [es ? 'Páginas' : 'Pages', pages], [es ? 'Capítulos' : 'Chapters', r.chapters.length], [es ? 'Personajes' : 'Characters', r.dossiers.filter((d) => d.kind === 'character').length]];
  }
  return { tool, text: body, words, pages, summary: figures.map(([label, value]) => ({ label, value: String(value) })), sections: structure(blocks, lang), blocks, truncated, sheets: pdf?.pages };
}
