/**
 * screenplay-adapter.ts — Full Document Adaptation Service
 *
 * Adapts a complete work between novel ↔ screenplay format.
 *
 * Mode A (novel → screenplay):
 *   - Analyse novel structure, characters, scenes
 *   - Generate complete screenplay in industry-standard format
 *   - INT./EXT. sluglines, action lines, dialogue blocks, transitions
 *
 * Mode B (screenplay → novel):
 *   - Analyse screenplay structure, subtext, scene economy
 *   - Generate complete prose novel with full chapters
 *
 * Uses multiple callClaude passes to handle long documents:
 *   Pass 1: Structural analysis + scene/chapter breakdown
 *   Pass 2…N: Generate each act as formatted screenplay or prose
 *   Final: Assemble + clean
 */

import { callClaude }  from '@/lib/services/ai-client';
import { parseScenes, rhythmBriefForBlock, targetWordsForScenes, pageBudget } from './screenplay-rhythm';
import { parseJSON as parseJSONUtil } from '@/lib/utils/parse-json';
import { qualityPreamble, richnessPreamble } from '@/lib/services/prompt-quality';
import { detectLanguage } from '@/lib/utils/detect-language';
import { tagForPrompt } from '@/lib/utils/tagged-input';
import { updateJob }   from '@/lib/pipeline/job-store';
import { adaptationFrame } from '@/lib/nodes/tool-data';

// ── Types ─────────────────────────────────────────────────────────────────────

export type AdaptationMode = 'novel-to-screenplay' | 'screenplay-to-novel';

export interface AdaptationAnalysis {
  title:              string;
  detected_format:    string;       // "novel" | "screenplay"
  language:           string;
  genre:              string;
  total_scenes:       number;       // for novel→screenplay
  total_chapters:     number;       // for screenplay→novel
  protagonist:        string;
  synopsis:           string;       // 2-paragraph
  tone_notes:         string;
  world_notes:        string;
  key_characters:     { name: string; role: string; description: string }[];
  act_breakdown:      { act: string; summary: string; key_beats: string[] }[];
}

export interface AdaptationResult {
  analysis:        AdaptationAnalysis;
  adapted_text:    string;          // the full generated document
  mode:            AdaptationMode;
  word_count:      number;
  scene_count:     number;
  chapter_count:   number;
  summary:         string;
}

/** a generated novel with its chapter headings in one shape («CAPÍTULO 3 — Título»), without the English «A Novel» line the model puts under the title and without a repeated title */
const NUMBERS: Record<string, number> = { uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };
const fromRoman = (r: string) => { const v: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 }; let t = 0; for (let i = 0; i < r.length; i++) { const a = v[r[i]] ?? 0, b = v[r[i + 1]] ?? 0; t += a < b ? -a : a; } return t; };
function tidyNovel(text: string): string {
  const lines = text.split('\n'), title = lines.find(l => l.trim())?.replace(/^#+\s*/, '').trim() ?? '';
  return lines.map((l, i) => {
    const t = l.trim();
    if (/^a novel$/i.test(t) || /^una novela$/i.test(t)) return '';
    if (i > 2 && title && t.toLowerCase() === title.toLowerCase()) return '';
    const m = t.replace(/^#+\s*/, '').match(/^(?:CAP[ÍI]TULO|CHAPTER)\s+(\d+|[IVXLC]+|[A-Za-zñ]+)\b\s*[—–:.-]?\s*(.*)$/i);
    if (!m) return l;
    const raw = m[1].toLowerCase(), n = /^\d+$/.test(raw) ? Number(raw) : NUMBERS[raw] ?? (/^[ivxlc]+$/i.test(raw) ? fromRoman(raw.toUpperCase()) : 0);
    const ttl = m[2].trim(), nice = ttl && ttl === ttl.toUpperCase() ? ttl.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_x, a, b) => a + b.toUpperCase()) : ttl;   // a title in capitals goes to title case, like its neighbours
    return n ? `CAPÍTULO ${n}${nice ? ' — ' + nice : ''}` : l;
  }).join('\n').replace(/\n{3,}/g, '\n\n');
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function getExcerpt(text: string, words: number): string {
  const w = text.trim().split(/\s+/);
  if (w.length <= words) return text;
  return w.slice(0, words).join(' ') + '\n\n[…]\n\n' + w.slice(-Math.floor(words * 0.1)).join(' ');
}

/**
 * Splits the full source text into `parts` consecutive word-balanced segments.
 * Used to ground each generation pass in the ACTUAL source content for that act,
 * instead of inventing the act from a one-paragraph summary.
 */
function splitIntoSegments(text: string, parts: number): string[] {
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

/**
 * Bounds a single source segment so a very long book doesn't blow up input
 * cost. Keeps head + tail so the opening and resolution of the segment survive.
 */
function capWords(text: string, max: number): string {
  const w = text.trim().split(/\s+/);
  if (w.length <= max) return text;
  const head = Math.floor(max * 0.7);
  const tail = max - head;
  return w.slice(0, head).join(' ') + '\n\n[…segment continues…]\n\n' + w.slice(-tail).join(' ');
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function adaptDocument(
  jobId:     string,
  text:      string,
  mode:      AdaptationMode,
  direction?: string,
  targetPages?: number,   // user-chosen output length (see budget block below)
  style: 'faithful' | 'expanded' = 'faithful',
): Promise<AdaptationResult> {

  const isNovelToScript = mode === 'novel-to-screenplay';
  // FAITHFUL: adapt the source as-is; the target length is a ceiling.
  // EXPANDED ("libre"): stay true to the story's essence but intelligently
  // develop dialogue subtext, subplots and atmosphere to reach the full target
  // length and deliver a richer product (measured + iteratively expanded below).
  const expanded = style === 'expanded';

  // ── Step 1: Analyse source document ───────────────────────────────────────
  updateJob(jobId, {
    statusMessage: `Analysing ${isNovelToScript ? 'novel' : 'screenplay'} structure…`,
    progress: 8,
  });

  // Tagged and measured. Adaptation is a translation BETWEEN forms, so the
  // analysis has to know what the source form actually is: how much of a novel
  // is dialogue decides how much screen dialogue it can yield, and how much of
  // a script is action decides how much prose it has to become. Those are
  // counted here rather than sensed from nine thousand characters.
  const excerpt   = tagForPrompt(getExcerpt(text, 9000), 9000).block;
  const sourceFmt = isNovelToScript ? 'novel/prose manuscript' : 'screenplay';
  const targetFmt = isNovelToScript ? 'feature film screenplay' : 'prose novel';
  const language  = detectLanguage(text);   // adapt in the source's language

  const analysisPrompt = `${qualityPreamble(language)}

You are a professional literary adapter and screenplay consultant.
Read this ${sourceFmt} excerpt to prepare a complete adaptation into ${targetFmt} format. The structure (characters, acts, beats, number of scenes) has ALREADY been measured by code over the whole text and is handled for you: write only the title, genre, protagonist's confirmation, synopsis, tone and world notes.

SOURCE DOCUMENT EXCERPT:
"""
${excerpt}
"""

${direction ? `AUTHOR'S DIRECTION FOR ADAPTATION:\n${direction}\n` : ''}

Return ONLY a valid JSON object (no markdown fences):
{
  "title": "The work's title (detected or inferred)",
  "detected_format": "${isNovelToScript ? 'novel' : 'screenplay'}",
  "language": "Language of the source text",
  "genre": "Genre: e.g. thriller, drama, romance, sci-fi, literary",
  "total_scenes": ${isNovelToScript ? 'estimated number of screenplay scenes to generate (typically 40-80 for a feature)' : 0},
  "total_chapters": ${!isNovelToScript ? 'estimated number of novel chapters to generate (typically 20-35)' : 0},
  "protagonist": "The protagonist's full name",
  "synopsis": "2-paragraph synopsis of the FULL story — including the ending",
  "tone_notes": "Tone, pacing and visual/prose style guidance for the adaptation",
  "world_notes": "Setting, period, atmosphere notes essential for adaptation"
}`;

  let analysis: AdaptationAnalysis;
  try {
    const raw = await callClaude({ prompt: analysisPrompt, max_tokens: 6000 });
    const parsed = parseJSONUtil<AdaptationAnalysis>(raw);
    if (!parsed) throw new Error('Could not parse structural analysis from AI response.');
    analysis = parsed;
    // The structure comes from the node engine (measured over the WHOLE text), not from a model's reading of a 9,000-word excerpt.
    const frame = adaptationFrame(text, isNovelToScript, language);
    if (frame) { analysis.protagonist = frame.protagonist || analysis.protagonist; analysis.key_characters = frame.key_characters; analysis.act_breakdown = frame.act_breakdown; analysis.total_scenes = frame.total_scenes || analysis.total_scenes; analysis.total_chapters = frame.total_chapters || analysis.total_chapters; }
    // Ensure required arrays are present
    analysis.key_characters = analysis.key_characters ?? [];
    analysis.act_breakdown  = analysis.act_breakdown  ?? [];
    if (analysis.act_breakdown.length === 0) {
      // Fallback 4-act structure so generation loop always runs
      analysis.act_breakdown = [
        { act: 'Act I',    summary: analysis.synopsis || 'Setup and inciting incident',           key_beats: ['Opening image', 'Inciting incident', 'Break into two'] },
        { act: 'Act II-A', summary: 'Rising action and midpoint',                                  key_beats: ['Fun and games', 'Midpoint', 'Bad guys close in'] },
        { act: 'Act II-B', summary: 'Complications and all-is-lost moment',                        key_beats: ['All is lost', 'Dark night of the soul', 'Break into three'] },
        { act: 'Act III',  summary: 'Climax and resolution',                                       key_beats: ['Finale', 'Final image'] },
      ];
    }
  } catch (err) {
    throw new Error(`Structural analysis failed: ${(err as Error).message}`);
  }

  updateJob(jobId, {
    statusMessage: `Structure detected: "${analysis.title}" · ${isNovelToScript ? `~${analysis.total_scenes} scenes` : `~${analysis.total_chapters} chapters`} to generate`,
    progress: 16,
  });

  // ── Context block used in all generation passes ────────────────────────────
  const charBlock = (analysis.key_characters ?? [])
    .map(c => `${c.name} (${c.role}): ${c.description}`)
    .join('\n');

  const actSummaries = (analysis.act_breakdown ?? [])
    .map(a => `${a.act}: ${a.summary}\nKey beats: ${(a.key_beats ?? []).join(' → ')}`)
    .join('\n\n');

  const ctxBlock = `
TITLE: ${analysis.title}
GENRE: ${analysis.genre}
LANGUAGE: ${analysis.language}
TONE: ${analysis.tone_notes}
WORLD: ${analysis.world_notes}
PROTAGONIST: ${analysis.protagonist}

SYNOPSIS:
${analysis.synopsis}

KEY CHARACTERS:
${charBlock}

FULL STORY STRUCTURE:
${actSummaries}

${direction ? `ADAPTATION DIRECTION:\n${direction}` : ''}
`.trim();

  // Style contract injected into every generation pass.
  const styleDirective = expanded
    ? `ADAPTATION STYLE — FREE / EXPANDED: stay faithful to the story's ESSENCE (events, character arcs, themes and ending must not be contradicted), but you MAY enrich it to reach the full target length and make it a better product: deepen dialogue with subtext and conflict, develop the secondary subplots, add atmospheric and character-building beats, and expand the strongest moments. Never invent a different plot, never betray the ending — expand, don't rewrite.`
    : `ADAPTATION STYLE — FAITHFUL: adapt the source as it is. Do NOT invent new subplots, scenes or characters and do NOT pad to hit a length. If the source cannot sustain the target length, deliver a shorter but faithful result — fidelity beats duration.`;

  // ── Step 2-5: Generate each act ────────────────────────────────────────────
  // CRITICAL: each act is adapted from its OWN slice of the REAL source text,
  // not invented from the one-paragraph act summary. We split the full source
  // into one segment per act so the entire document is covered and the output
  // stays faithful to the actual scenes/prose the author wrote.
  const actCount = Math.max(1, (analysis.act_breakdown ?? []).length);

  // ── User-chosen target length drives the whole page budget and density ──────
  //   novel→screenplay: targetPages == film minutes (1 page ≈ 1 min): 90 / 120 / 150
  //   screenplay→novel: targetPages == novel pages (≈250 words/page): 90 / 150 / 250
  const chosenPages       = targetPages ?? (isNovelToScript ? 120 : 150);
  const budget            = isNovelToScript ? pageBudget(text, chosenPages) : null;
  // FAITHFUL respects the source-derived ceiling; EXPANDED targets the full
  // chosen length (it is allowed to develop new material to get there).
  const targetScriptPages = expanded ? chosenPages : (budget?.maxPages ?? chosenPages);
  const novelPages        = isNovelToScript ? 0 : chosenPages;   // novel length in pages
  const novelWords        = novelPages * 250;                    // ≈250 words per novel page

  // CRITICAL FOR LENGTH: segment the source into MANY chunks (not just the 4
  // acts) so each chunk is generated IN FULL. The segment count scales with the
  // chosen target, so 90 pp and 250 pp genuinely differ in output length.
  // A MICRO target (a short story of a few pages) is respected: the four-act minimum and the 1,200-word floor per part belong to a full novel, not to six pages.
  const micro = !isNovelToScript && novelPages > 0 && novelPages < 40;
  const segCount = micro ? Math.max(1, Math.min(actCount, Math.ceil(novelPages / 2)))
    : isNovelToScript
    ? Math.max(actCount, Math.min(16, Math.ceil(targetScriptPages / 9)))   // ~9 screenplay pp per segment
    : Math.max(actCount, Math.min(18, Math.ceil(novelPages / 15)));        // ~15 novel pp per segment
  const sourceSegments  = splitIntoSegments(text, segCount);
  const actDocs: string[] = [];
  const pagesPerSeg   = Math.max(7, Math.round(targetScriptPages / segCount));           // screenplay pp per part
  const wordsPerSeg   = novelPages ? (micro ? Math.round(novelWords / segCount) : Math.max(1200, Math.round(novelWords / segCount))) : 0; // novel words per part
  const totalChapters = isNovelToScript ? 0 : micro ? Math.max(1, Math.round(novelPages / 3)) : Math.max(analysis.total_chapters || 0, Math.round(novelPages / 9));

  for (let segIdx = 0; segIdx < segCount; segIdx++) {
    const actIdx = Math.min(actCount - 1, Math.floor((segIdx / segCount) * actCount));
    const act = analysis.act_breakdown[actIdx] ?? { act: `Parte ${segIdx + 1}`, summary: '', key_beats: [] };
    const pct = 22 + Math.round(((segIdx + 1) / segCount) * 58);

    updateJob(jobId, {
      statusMessage: `${isNovelToScript ? 'Escribiendo guion' : 'Escribiendo novela'} — parte ${segIdx + 1} de ${segCount}…`,
      progress: pct,
    });

    // The actual source passage this segment must adapt (capped for cost).
    const sourcePassage = capWords(sourceSegments[segIdx] ?? sourceSegments[sourceSegments.length - 1] ?? '', 12000);

    if (isNovelToScript) {
      // ── Novel → Screenplay: generate industry-format screenplay segment ──────
      const scenesInSeg = Math.max(4, Math.round((analysis.total_scenes || 60) / segCount));

      const scriptPrompt = `${richnessPreamble(language)}

You are a professional screenwriter adapting a novel into a FEATURE FILM screenplay of ~${targetScriptPages} pages total (≈${targetScriptPages} minutes of film, 1 page ≈ 1 minute). You are writing PART ${segIdx + 1} of ${segCount}.

${ctxBlock}

${styleDirective}

THIS PART belongs to: ${act.act} — ${act.summary}
KEY BEATS OF THIS STRETCH: ${(act.key_beats ?? []).join(' → ')}
SCENES TO COVER HERE: ~${scenesInSeg}

LENGTH IS MANDATORY: this part must run ~${pagesPerSeg} FULL screenplay pages (the finished film targets ${targetScriptPages} pages / ${targetScriptPages} minutes — never deliver a thin summary). Dramatise EVERY beat of the source into complete scenes: full sluglines, full action, full dialogue exchanges with subtext. Do NOT compress, do NOT skip, do NOT summarise. If the source prose is dense, expand it into multiple scenes. Interior monologue becomes visible action, behaviour and dialogue. ${budget?.guidance ?? ''}

SOURCE PASSAGE TO ADAPT (the ACTUAL prose for this stretch — adapt THESE events, characters, dialogue and settings faithfully; do not invent a different story):
"""
${sourcePassage}
"""

Industry-standard format:
- INT./EXT. LOCATION — DAY/NIGHT  (sluglines in ALL CAPS)
- Action lines: present tense, visual (2-4 lines per block)
- Character names in ALL CAPS before their dialogue; full dialogue exchanges
- Parentheticals only when essential; transitions only at major breaks
- Adapt EVERY scene in the passage fully and at length — show, don't tell

Write the actual screenplay text only — no meta-commentary, no section headers, no markdown.`;

      try {
        const actText = await callClaude({ prompt: scriptPrompt, max_tokens: 16000 });
        if (!actText.trim()) throw new Error('empty response');
        actDocs.push(actText.trim());
      } catch (err) {
        console.error(`[adapter] Script act ${actIdx + 1} failed:`, (err as Error).message);
        throw new Error(
          `Adaptation failed while generating ${act.act}: ${(err as Error).message}. ` +
          `No partial document is produced — please retry.`,
        );
      }

    } else {
      // ── Screenplay → Novel: rhythm + genre-aware prose generation ──────────
      const chaptersInSeg = Math.max(1, Math.round(totalChapters / segCount));
      const scenes      = parseScenes(sourcePassage);
      const rhythmBrief = scenes.length ? rhythmBriefForBlock(scenes, language) : '';
      // Honour the user's chosen novel length: at least the even split per part,
      // but never below the rhythm-derived minimum for the scenes in this stretch.
      const targetWords = micro ? Math.round(wordsPerSeg * 0.88) : Math.max(wordsPerSeg, scenes.length ? targetWordsForScenes(scenes) : 0);   // a micro-novel keeps a margin: the model writes a little over what it is given

      const novelPrompt = `${richnessPreamble(language)}

You are an acclaimed literary novelist writing a COMPLETE, full-length novel from a screenplay. You are writing PART ${segIdx + 1} of ${segCount}.

${ctxBlock}

${styleDirective}

WRITE FULLY IN THE WORK'S GENRE AND TONE. Genre: ${analysis.genre}. Tone/voice: ${analysis.tone_notes}. Use the prose techniques that genre lives on — its register, atmosphere, pacing and imagery — so the novel reads as a professional ${analysis.genre} novel, not a flat transcript of a script.

THIS PART belongs to: ${act.act} — ${act.summary}
KEY BEATS OF THIS STRETCH: ${(act.key_beats ?? []).join(' → ')}
CHAPTERS TO WRITE HERE: ~${chaptersInSeg}

RHYTHM MATHS — adapt time & density, NOT word-for-word. Action scenes EXPAND massively into sensory prose; dialogue scenes stay ~1:1 but gain interiority and subtext; very short scenes become quick transitions. Per-scene directives:
${rhythmBrief || '(escena continua; expande con criterio literario)'}
The complete novel targets ~${novelPages} pages (~${novelWords.toLocaleString()} words). ${targetWords ? `${micro ? `HARD LIMIT for THIS part: at most ${targetWords} words, never more — this is a micro-novel of ${novelPages} pages in total, so be selective: keep the essential beats and the best lines, no padding.` : `Approximate prose target for THIS part: ~${targetWords} words — write it in FULL, never a summary.`}` : 'Write this part in FULL, never a summary.'}

SOURCE PASSAGE TO ADAPT (the ACTUAL screenplay — novelise THESE scenes/dialogue faithfully; do not invent a different story):
"""
${sourcePassage}
"""

Novelise into COMPLETE prose:
- Chapters with headings (CAPÍTULO X — [TÍTULO]); start a chapter where a real novel would
- Open each scene establishing its place, time and atmosphere
- Action → long sensory prose; dialogue → interiority, body language, subtext
- Give characters inner life the screenplay could only imply — thoughts, memory, sensation
- Preserve every event, line and character beat; NEVER summarise or skip a scene
- Match the language (${analysis.language}) and the genre's tone throughout

Write the novel text only — chapter headings and prose, no meta-commentary, no markdown symbols.`;

      try {
        const actText = await callClaude({ prompt: novelPrompt, max_tokens: 16000 });
        if (!actText.trim()) throw new Error('empty response');
        actDocs.push(actText.trim());
      } catch (err) {
        console.error(`[adapter] Novel act ${actIdx + 1} failed:`, (err as Error).message);
        throw new Error(
          `Adaptation failed while generating ${act.act}: ${(err as Error).message}. ` +
          `No partial document is produced — please retry.`,
        );
      }
    }
  }

  updateJob(jobId, { statusMessage: 'Assembling full document…', progress: 84 });

  // ── Assemble final document ────────────────────────────────────────────────
  let header: string;
  if (isNovelToScript) {
    header = `${(analysis.title ?? 'Untitled').toUpperCase()}

Written by
${analysis.protagonist ? `Based on a work featuring ${analysis.protagonist}` : 'Adaptation'}


`;
  } else {
    header = `${analysis.title}

A Novel

`;
  }

  let fullText = header + actDocs.join('\n\n\n');

  // ── EXPANDED mode: measure vs target, then iteratively add material ─────────
  // The realistic equivalent of the multi-pass "expander": estimate the pages
  // produced, and while we're short of the target, generate ADDITIONAL new
  // scenes/chapters (subplot / atmosphere / dialogue depth) faithful to the
  // story so far and append them. Bounded to a few passes so cost stays sane.
  if (expanded) {
    const wordsPerPage = isNovelToScript ? 200 : 250;
    const finalTarget  = isNovelToScript ? targetScriptPages : novelPages;
    const estPages     = (t: string) => Math.max(1, Math.round(countWords(t) / wordsPerPage));
    const subplotHint  = (analysis.key_characters ?? []).slice(1, 4).map(c => c.name).join(', ');

    let pages = estPages(fullText);
    for (let pass = 0; pass < 3 && pages < Math.round(finalTarget * 0.9); pass++) {
      const deficitPages = Math.max(4, finalTarget - pages);
      updateJob(jobId, {
        statusMessage: `Enriqueciendo la adaptación (expansión ${pass + 1})… ${pages}/${finalTarget} ${isNovelToScript ? 'pág guion' : 'pág novela'}`,
        progress: Math.min(89, 85 + pass),
      });

      const tail = getExcerpt(fullText, 3500);
      const addPrompt = `${richnessPreamble(language)}

You are ${isNovelToScript ? 'a professional screenwriter' : 'an acclaimed novelist'} expanding an in-progress ${isNovelToScript ? 'feature screenplay' : 'novel'} in EXPANDED mode. Add ~${deficitPages} ${isNovelToScript ? 'screenplay pages' : `pages (~${deficitPages * wordsPerPage} words)`} of NEW material that makes the piece richer WITHOUT contradicting anything already written.

${ctxBlock}

WHAT TO ADD (choose what best serves this story): develop the secondary subplots${subplotHint ? ` (e.g. around ${subplotHint})` : ''}; deepen key relationships with new dialogue-driven ${isNovelToScript ? 'scenes' : 'chapters'} full of subtext; add atmospheric / character-building beats and connective tissue that improve rhythm. Stay 100% faithful to the plot, character arcs, themes and ENDING. Do NOT restate or rewrite existing material — write only NEW ${isNovelToScript ? 'scenes' : 'chapters'} that slot naturally into the work.

THE WORK SO FAR ENDS LIKE THIS (continue in the same voice, format and continuity — do NOT repeat it):
"""
${tail}
"""

${isNovelToScript
  ? 'Write the NEW scenes only, in industry-standard screenplay format (INT./EXT. sluglines in ALL CAPS, action, character names in caps before dialogue). No commentary, no markdown.'
  : 'Write the NEW chapters only (CAPÍTULO X — [TÍTULO] headings), full literary prose. No commentary, no markdown.'}`;

      let add = '';
      try { add = (await callClaude({ prompt: addPrompt, max_tokens: 16000 })).trim(); }
      catch (e) { console.error('[adapter] expansion pass failed:', (e as Error).message); break; }
      if (!add) break;
      fullText += '\n\n\n' + add;
      const next = estPages(fullText);
      if (next <= pages) break;   // no progress → stop
      pages = next;
    }
  }

  if (!isNovelToScript) fullText = tidyNovel(fullText);
  const wordCount   = countWords(fullText);
  const sceneCount  = isNovelToScript ? (fullText.match(/^(INT\.|EXT\.)/gm) ?? []).length : 0;
  const chapterCount = !isNovelToScript ? (fullText.match(/^(CHAPTER\s+\d+|CAP[IÍ]TULO\s+)/gim) ?? []).length : 0;

  const styleLabel = expanded ? 'expanded' : 'faithful';
  const summary = isNovelToScript
    ? `${sceneCount} scenes · ~${wordCount.toLocaleString()} words · Screenplay (~${targetScriptPages} min target, ${styleLabel})`
    : `${chapterCount} chapters · ~${wordCount.toLocaleString()} words · Novel (~${novelPages}-page target, ${styleLabel})`;

  return {
    analysis,
    adapted_text:  fullText,
    mode,
    word_count:    wordCount,
    scene_count:   sceneCount,
    chapter_count: chapterCount,
    summary,
  };
}
