/**
 * extract-text.ts — Shared file-to-text extractor
 *
 * Used by every analysis/generation endpoint (analyze, analyze-screenplay,
 * adapt-to-screenplay, analyze-poems, illustrate-poems, proofread,
 * complete-screenplay, illustrate-article).
 *
 * Handles .txt, .pdf (pdf-parse), and .docx (mammoth). Critically, it FAILS
 * LOUDLY with a human-readable message when a file cannot be read or yields no
 * usable text (e.g. a scanned/image-only PDF, a corrupt or password-protected
 * file). Without this, an unreadable upload silently became an empty string and
 * the whole pipeline produced an empty or nonsensical document.
 */

/** Counts letters/digits — whitespace and punctuation don't count as "content". */
function contentCharCount(text: string): number {
  const m = text.match(/[\p{L}\p{N}]/gu);
  return m ? m.length : 0;
}

/** Minimum real characters for a file to be considered to contain text at all. */
const MIN_CONTENT_CHARS = 10;

/**
 * Maximum upload size (25 MB). Guards against runaway memory use and AI-cost
 * blow-ups from absurdly large files. A 25 MB manuscript is already far beyond
 * any realistic novel/screenplay/article.
 */
const MAX_FILE_BYTES = 25 * 1024 * 1024;

export async function extractTextFromFile(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(
      `El archivo "${file.name}" pesa ${mb} MB y supera el límite de 25 MB. ` +
      `Sube un documento más ligero (un manuscrito de texto rara vez pasa de unos pocos MB).`,
    );
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  let text: string;

  // ── PDF ────────────────────────────────────────────────────────────────────
  if (ext === 'pdf' || file.type === 'application/pdf') {
    try {
      const { PDFParse } = await import('pdf-parse');
      const arrayBuffer = await file.arrayBuffer();
      const parser = new PDFParse({ data: new Uint8Array(arrayBuffer) });
      const result = await parser.getText();
      text = result.text ?? '';
    } catch (err) {
      throw new Error(
        `No se pudo leer el PDF "${file.name}". Puede estar dañado o protegido con ` +
        `contraseña. Detalle: ${(err as Error).message}`,
      );
    }

    if (contentCharCount(text) < MIN_CONTENT_CHARS) {
      throw new Error(
        `El PDF "${file.name}" no contiene texto seleccionable. Suele pasar con PDFs ` +
        `escaneados (imágenes de páginas). Sube un PDF con texto real, un .docx o un ` +
        `.txt para poder analizarlo.`,
      );
    }
    return text;
  }

  // ── DOCX ──────────────────────────────────────────────────────────────────
  if (
    ext === 'docx' ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    try {
      const mammoth = await import('mammoth');
      const buffer  = Buffer.from(await file.arrayBuffer());
      const result  = await mammoth.extractRawText({ buffer });
      text = result.value ?? '';
    } catch (err) {
      throw new Error(
        `No se pudo leer el documento Word "${file.name}". Puede estar dañado. ` +
        `Detalle: ${(err as Error).message}`,
      );
    }

    if (contentCharCount(text) < MIN_CONTENT_CHARS) {
      throw new Error(
        `El documento "${file.name}" parece estar vacío o no contiene texto legible.`,
      );
    }
    return text;
  }

  // ── Plain text (.txt, .md, etc.) ──────────────────────────────────────────
  try {
    text = await file.text();
  } catch (err) {
    throw new Error(
      `No se pudo leer el archivo "${file.name}". Detalle: ${(err as Error).message}`,
    );
  }

  if (contentCharCount(text) < MIN_CONTENT_CHARS) {
    throw new Error(`El archivo "${file.name}" está vacío o no contiene texto legible.`);
  }
  return text;
}
