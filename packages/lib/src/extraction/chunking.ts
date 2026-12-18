/**
 * chunking.ts — unified text-splitting strategies for the extraction core.
 *
 * Consolidates the three divergent chunkers that used to live one-per-tool:
 *   • chunkByWords      ← novel-analysis.ts `splitIntoChunks` (fixed word window)
 *   • chunkByParagraphs ← style-proofreader.ts `chunkText` (paragraph-aware)
 *   • chunkIntoParts    ← screenplay-adapter.ts `splitIntoSegments` (N equal parts)
 *   • segmentVerse      ← poem-analysis.ts `detectPoems` (title-aware poem split)
 *
 * Pure, deterministic, no AI.
 */

export interface VerseUnit {
  title: string;
  text: string;
}

export interface ChapterMark {
  title: string;
  startPage: number;
}

/**
 * Best-effort chapter detection from raw text (deterministic, no AI).
 * Matches "Capítulo N", "Chapter N", roman-numeral headings, PRÓLOGO/EPÍLOGO.
 * Returns [] when no clear chapter markers exist (the lens then infers sections).
 */
export function detectChapters(text: string, pageCount: number): ChapterMark[] {
  const re = /^\s*(?:(?:cap[íi]tulo|chapter|cap[íi]tol|chapitre|kapitel)\s+[\dlivxc]+|[IVXLC]{1,6}\s*[.\-–—]|pr[óo]logo|ep[íi]logo|prologue|epilogue)\b/i;
  const lines = text.split('\n');
  const totalWords = text.split(/\s+/).filter(Boolean).length || 1;
  let wordsSoFar = 0;
  const marks: ChapterMark[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    const w = trimmed.split(/\s+/).filter(Boolean).length;
    if (trimmed.length > 0 && trimmed.length <= 70 && re.test(trimmed)) {
      const page = Math.max(1, Math.round((wordsSoFar / totalWords) * pageCount));
      // avoid duplicate consecutive headings on the same page
      if (!marks.length || marks[marks.length - 1].title !== trimmed) {
        marks.push({ title: trimmed.slice(0, 80), startPage: page });
      }
    }
    wordsSoFar += w;
  }
  return marks.slice(0, 60);
}

/** Fixed word-window chunks (default ~2 750 words, matching novel-analysis). */
export function chunkByWords(text: string, size = 2750): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += size) {
    chunks.push(words.slice(i, i + size).join(' '));
  }
  return chunks.length > 0 ? chunks : [text];
}

/** Paragraph-aware chunks that stay under ~targetWords each (keeps prose intact). */
export function chunkByParagraphs(text: string, targetWords = 3000): string[] {
  const paragraphs = text.split(/\n\n+/);
  const chunks: string[] = [];
  let current: string[] = [];
  let wordCount = 0;

  for (const para of paragraphs) {
    const wc = para.trim().split(/\s+/).filter(Boolean).length;
    if (wordCount + wc > targetWords && current.length > 0) {
      chunks.push(current.join('\n\n'));
      current = [];
      wordCount = 0;
    }
    current.push(para);
    wordCount += wc;
  }
  if (current.length > 0) chunks.push(current.join('\n\n'));
  return chunks.length > 0 ? chunks : [text];
}

/** Split into exactly N roughly-equal parts (by word count). */
export function chunkIntoParts(text: string, parts: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (parts <= 1 || words.length === 0) return [text];
  const per = Math.ceil(words.length / parts);
  const out: string[] = [];
  for (let i = 0; i < parts; i++) {
    const slice = words.slice(i * per, (i + 1) * per);
    if (slice.length > 0) out.push(slice.join(' '));
  }
  return out.length > 0 ? out : [text];
}

/** Cap a segment to `max` words, keeping head + tail (bounds input cost). */
export function capWords(text: string, max: number): string {
  const w = text.trim().split(/\s+/).filter(Boolean);
  if (w.length <= max) return text;
  const head = Math.floor(max * 0.7);
  const tail = max - head;
  return w.slice(0, head).join(' ') + '\n\n[…segment continues…]\n\n' + w.slice(-tail).join(' ');
}

/**
 * Title-aware poem segmentation (regex / deterministic). The AI-based segmenter
 * in the poetry lens is preferred when available; this is the reliable fallback.
 */
export function segmentVerse(fullText: string): VerseUnit[] {
  const poems: VerseUnit[] = [];
  const lines = fullText.split('\n');

  let currentTitle = '';
  let currentLines: string[] = [];
  let inPoem = false;

  const isTitleLine = (line: string): boolean => {
    const trimmed = line.trim();
    if (!trimmed) return false;

    if (trimmed === trimmed.toUpperCase() && trimmed.replace(/[\s\-'',.:!?]/g, '').length >= 3) {
      const words = trimmed.trim().split(/\s+/);
      if (words.length >= 2 && words.length <= 8) {
        if (!/^\d+\.?\s*$/.test(trimmed)) return true;
      }
    }
    if (/^(Title|TITLE|Título|POEMA|Poem|POEM)\s*[:—]\s*.+/i.test(trimmed)) return true;
    if (/^(Poem|Poema|#)\s*\d+\.?\s*[-—:]?\s*/i.test(trimmed)) return true;
    if (/^[IVX]+\.\s+[A-Z].+$/.test(trimmed)) return true;
    return false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isTitleLine(line)) {
      if (inPoem && currentTitle && currentLines.length >= 2) {
        poems.push({ title: currentTitle, text: currentLines.join('\n').trim() });
      }
      currentTitle = line.trim().replace(/^(Title|TITLE|Título|POEMA|Poem|POEM)\s*[:—]\s*/i, '').trim();
      currentLines = [];
      inPoem = true;
    } else if (inPoem) {
      currentLines.push(line);
    }
  }
  if (inPoem && currentTitle && currentLines.length >= 2) {
    poems.push({ title: currentTitle, text: currentLines.join('\n').trim() });
  }

  if (poems.length === 0) {
    const trimmed = fullText.trim();
    if (trimmed.length > 10) {
      const firstLine = trimmed.split('\n')[0].trim() || 'Untitled Poem';
      poems.push({ title: firstLine, text: trimmed });
    }
  }
  return poems.slice(0, 30);
}
