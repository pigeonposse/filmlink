/**
 * lenses/cinema/layer.ts — the CINEMATIC cross-lens.
 *
 * Runs the cinema domain over ANY DocumentFacts (typically a novel's), so an
 * author can see their manuscript through a filmmaker's eye: which moments are
 * the most cinematic, how to stage/heighten them, recurring visual motifs.
 *
 * One AI call over the already-extracted facts — no re-extraction.
 */

import { callClaude }      from '@/lib/services/ai-client';
import { parseJSON }       from '@/lib/utils/parse-json';
import { qualityPreamble } from '@/lib/services/prompt-quality';
import type { DocumentFacts, ChunkFacts } from '@/lib/extraction/document-facts';

export interface CinematicScene {
  title: string;
  page_range: string;
  why_cinematic: string;  // what makes it filmable
  staging: string;        // how to stage / shoot / heighten it
  tension: number;        // 0-100
}

export interface CinematicLayer {
  overview: string;            // a paragraph on the manuscript's cinematic potential
  top_scenes: CinematicScene[];
  visual_motifs: string[];     // recurring visual motifs to exploit
  recommendations: string[];   // how to heighten weaker scenes cinematically
}

function compressForCinema(chunks: ChunkFacts[]): string {
  return chunks.map((c, i) => {
    const scenes = (c.pivotalScenes ?? []).slice(0, 2).map(s => `"${s.title}"[${s.tension}]:${(s.description ?? '').slice(0, 80)}`).join(' | ');
    const events = (c.events ?? []).slice(0, 3).map(e => `p${e.estimatedPage}[${e.tension}]:${(e.event ?? '').slice(0, 70)}`).join(' | ');
    const settings = (c.settings ?? []).slice(0, 3).join(' | ');
    return `S${i + 1}(p${c.startPage}-${c.endPage},T:${c.avgTension}): scenes=[${scenes}] events=[${events}] settings=[${settings}] dialogue=[${(c.dialogueNotes ?? '').slice(0, 60)}]`;
  }).join('\n');
}

export async function cinematicLayer(
  facts: DocumentFacts,
  filename: string,
  language: string,
): Promise<CinematicLayer | null> {
  if (!facts.chunks?.length) return null;

  const prompt = `${qualityPreamble(language)}

You are a film director and adaptation consultant. Reading the manuscript "${filename}" (${facts.pageCount} pages) through a CINEMATIC lens, identify how it would play on screen and how to heighten its most filmable moments. Use the section summaries below.
Return ONLY valid JSON — no markdown, no text outside the JSON object.

SECTION SUMMARIES:
${compressForCinema(facts.chunks)}

JSON to return (use specific scenes, page references and settings from above):
{
  "overview": "a full paragraph (4-6 sentences) on the manuscript's cinematic potential — genre on screen, visual register, what a camera would love",
  "top_scenes": [
    {
      "title": "the scene",
      "page_range": "pp-pp",
      "why_cinematic": "2 sentences: what makes this moment powerful on screen",
      "staging": "3 sentences: concrete direction — shot ideas, blocking, sound, how to heighten it",
      "tension": 0-100
    }
    ... the 6-8 most cinematic moments, in story order
  ],
  "visual_motifs": ["a recurring visual motif/image to exploit on screen", "another", "another"],
  "recommendations": ["how to make a flat/expository passage more cinematic, with specifics", "another", "another", "another"]
}`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const raw    = await callClaude({ prompt, max_tokens: 9000 });
      const parsed = parseJSON<CinematicLayer>(raw);
      if (parsed && (parsed.top_scenes || parsed.overview)) {
        parsed.top_scenes      = parsed.top_scenes      ?? [];
        parsed.visual_motifs   = parsed.visual_motifs   ?? [];
        parsed.recommendations = parsed.recommendations ?? [];
        parsed.overview        = parsed.overview        ?? '';
        return parsed;
      }
      console.error(`[cinema-layer] attempt ${attempt}: parse failed. Raw (first 600):`, raw.slice(0, 600));
    } catch (err) {
      console.error(`[cinema-layer] attempt ${attempt} failed:`, (err as Error).message);
      if (attempt === 2) return null;
      await new Promise(r => setTimeout(r, 3000));
    }
  }
  return null;
}
