/**
 * lenses/poetry/layer.ts — the POETIC cross-lens.
 *
 * Runs the poetry domain over ANY DocumentFacts (typically a novel's), so an
 * author can find the symbolism and lyric intensity hiding in their prose:
 * which fragments reach poetic power, what the recurring images mean, and how
 * to amplify them.
 *
 * One AI call over the already-extracted facts — no re-extraction.
 */

import { callClaude }      from '@/lib/services/ai-client';
import { parseJSON }       from '@/lib/utils/parse-json';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import type { DocumentFacts, ChunkFacts } from '@/lib/extraction/document-facts';

export interface LuminousFragment {
  location: string;   // page/scene reference
  fragment: string;   // what's there (paraphrase or quote)
  why: string;        // the poetic quality it holds
}

export interface PoeticLayer {
  overview: string;                 // a paragraph on where the prose reaches lyric intensity
  luminous_fragments: LuminousFragment[];
  symbolism: { symbol: string; meaning: string }[];
  imagery: string[];                // strongest images in the manuscript
  recommendations: string[];        // how to amplify symbolism / lyricism
}

function compressForPoetry(chunks: ChunkFacts[]): string {
  return chunks.map((c, i) => {
    const images  = (c.images ?? []).slice(0, 4).join(' | ');
    const symbols = (c.symbols ?? []).slice(0, 3).join(' | ');
    const themes  = (c.themeHints ?? []).slice(0, 3).join(', ');
    return `S${i + 1}(p${c.startPage}-${c.endPage}): images=[${images}] symbols=[${symbols}] themes=[${themes}] prose=[${(c.proseObservations ?? '').slice(0, 90)}]`;
  }).join('\n');
}

export async function poeticLayer(
  facts: DocumentFacts,
  filename: string,
  language: string,
): Promise<PoeticLayer | null> {
  if (!facts.chunks?.length) return null;

  const prompt = `${qualityPreamble(language)}

You are a poet and literary critic. Reading the manuscript "${filename}" (${facts.pageCount} pages) through a POETIC lens, find where the prose reaches lyric intensity, what its images and symbols mean, and how to amplify that poetry. Use the section summaries below.
Return ONLY valid JSON — no markdown, no text outside the JSON object.

SECTION SUMMARIES:
${compressForPoetry(facts.chunks)}

JSON to return (use specific images, symbols and page references from above; never generic filler):
{
  "overview": "a full paragraph (4-6 sentences) on the manuscript's lyric/poetic dimension — where and how the prose sings",
  "luminous_fragments": [
    {
      "location": "page/section reference",
      "fragment": "the image or passage that holds poetic charge",
      "why": "2 sentences: the poetic quality — sound, image, rhythm, resonance"
    }
    ... 5-8 fragments with the strongest poetic potential
  ],
  "symbolism": [
    {"symbol": "a recurring symbol/motif", "meaning": "2 sentences: what it represents and how it deepens the book"}
    ... 3-5 symbols
  ],
  "imagery": ["a striking image worth foregrounding", "another", "another", "another"],
  "recommendations": ["how to amplify a symbol or lyric thread, with specifics", "another", "another"]
}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw    = await callClaude({ prompt, max_tokens: 9000 });
      const parsed = parseJSON<PoeticLayer>(raw);
      if (parsed && (parsed.luminous_fragments || parsed.overview)) {
        parsed.luminous_fragments = parsed.luminous_fragments ?? [];
        parsed.symbolism          = parsed.symbolism          ?? [];
        parsed.imagery            = parsed.imagery            ?? [];
        parsed.recommendations    = parsed.recommendations    ?? [];
        parsed.overview           = parsed.overview           ?? '';
        return parsed;
      }
      console.error(`[poetry-layer] attempt ${attempt}: parse failed. Raw (first 600):`, raw.slice(0, 600));
    } catch (err) {
      console.error(`[poetry-layer] attempt ${attempt} failed:`, (err as Error).message);
      if (attempt === 2) return null;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return null;
}
