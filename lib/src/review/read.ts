/**
 * read.ts — Word and text files turned into text for the review panel (PDFs are read by pdf.ts, which keeps
 * their pages). A text file is shown exactly as written.
 */
import { readDocx } from '../../palette-engine/src/core/import.js';
import { extractTextFromFile } from '@/lib/utils/extract-text';
import { looksLikeScript } from './blocks';

export async function readForReview(file: File): Promise<string> {
  const plain = (await extractTextFromFile(file)).replace(/\r/g, '');
  // a screenplay in Word keeps its columns through its indents; prose keeps one paragraph per Word paragraph
  if (file.name.toLowerCase().endsWith('.docx')) {
    try {
      const { text } = await (readDocx as (b: ArrayBuffer) => Promise<{ text: string }>)(await file.arrayBuffer());
      if (text.trim() && looksLikeScript(text)) return text;
    } catch (e) { console.warn('[review] docx layout reading failed:', (e as Error).message); }
  }
  return plain;
}
