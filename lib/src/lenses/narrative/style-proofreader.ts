/**
 * style-proofreader.ts — Genre-Aware Literary Correction Service
 *
 * This is NOT a "report of mistakes". It returns the AUTHOR'S WHOLE NOVEL,
 * corrected and elevated. Pipeline:
 *
 *   Pass 0 (Editorial Brief): analyse the manuscript's GENRE, the author's
 *           STYLE (rhythm, register, voice) and the NARRATIVE WEIGHTS of the arc
 *           (where intensity must peak). Produces a brief that drives the edit.
 *   Pass 1 (Correction + Elevation): for every passage, fix all mechanical
 *           errors AND raise the prose so it truly belongs to its genre —
 *           sharpening imagery, tension and subtext per the brief — while
 *           preserving the author's voice, events and dialogue. No summarising.
 *
 * Output: the complete corrected manuscript (corrected_text) + the diff of what
 * changed (for the red highlighting in the PDF).
 */

import { callClaude }  from '@/lib/services/ai-client';
import { engineStyle, chunkIntensity, tensionTargets, stripPageMarkers, splitBook, editFidelity, fidelityPenalty } from '@/lib/nodes/tool-data';
import { cachedNodes } from '@/lib/nodes/engine-cache';
import { tellingScore, repetitionLedger, nodeProjection, reportedSpeech, sceneAnchors } from '@/lib/nodes/tool-data';
import { resolveRefs, mergeRefs, hasRefs, targetProfile, distanceReport, guidanceLines, mechanicsBrief, genreUniverse, novelMetrics, nearestGenres, type RefMode, type Distance } from '@/lib/nodes/genre-bank';
import { parseJSON as parseJSONUtil } from '@/lib/utils/parse-json';
import { langInstruction, qualityPreamble } from '@/lib/services/prompt-quality';
import { detectLanguage } from '@/lib/utils/detect-language';
import { tagForPrompt } from '@/lib/utils/tagged-input';
import { updateJob }   from '@/lib/pipeline/job-store';
import { normTitle, chapterBounds, numberedBounds, checkChapters, chunkByChapters, intensityByChunk, expectedAt, chapterView } from '@/lib/nodes/chapter-view';
import { loadTotemheart, readBlend, blendLine, blendShift, type Blend } from '@/lib/nodes/totemheart-bridge';
import { sceneScore, type SceneRead } from '@/lib/nodes/narrative-judge';
import { balance, isExpository, weakParagraphs, standardExcerpt, liftParagraphs, sceneDiagnosis, sceneBrief, type SceneTier, type Phase } from '@/lib/nodes/editorial-balance';
import { novelty, attributionItems, triage, surgicalTargeted, voiceOf, passageSheet, reviewDetail, type ReviewDetail, type CorrMode, neutralSystem, generateBrief, scan, refinePassage, normalizeDialogue, autoFix, defectReport, DEFECT_IDS, type DefectReport, neutralFamilies, buildWorld, worldBlock, universalMetrics, type UniversalMetrics, type Audit } from '@/lib/nodes/correction-universal';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface StyleDna {
  language:            string;          // detected language
  register:            string;          // formal / colloquial / literary / etc.
  sentence_rhythm:     string;          // short punchy / long flowing / varied / etc.
  punctuation_style:   string;          // uses of dashes, ellipses, semicolons, etc.
  pov_and_tense:       string;          // first-person past, close-third present, etc.
  idiosyncrasies:      string[];        // deliberate non-standard choices to PRESERVE
  dialogue_style:      string;          // how dialogue is punctuated and tagged
  paragraph_structure: string;          // single-sentence paras, long blocks, etc.
}

/**
 * The editorial brief that drives the whole correction: it fuses genre, the
 * author's style DNA, and a read of the narrative weights of the arc.
 */
export interface EditorialBrief {
  genre:             string;            // precise genre/subgenre detected
  style:             StyleDna;          // the author's voice (to preserve)
  genre_techniques:  string[];          // prose techniques the genre lives on
  elevation_targets: string[];          // what to strengthen (tuned to genre)
  preserve:          string[];          // sacred voice elements — never touch
  avoid:             string[];          // genre clichés / pitfalls to steer clear of
  weight_read:       string;            // where the arc's intensity should peak
}

export interface ProofreadCorrection {
  original:    string;   // the erroneous passage (up to ~40 chars context)
  corrected:   string;   // the corrected version
  type:        'spelling' | 'grammar' | 'punctuation' | 'agreement' | 'consistency';
  note:        string;   // brief explanation of why this is an error (not a style choice)
}

export interface ProofreadResult {
  style_dna:      StyleDna;
  corrections:    ProofreadCorrection[];
  corrected_text: string;
  /** each passage as it was and as it came back (a passage that could not be edited comes back as it was): what the Word file marks in red and comments */
  passages?:      { original: string; corrected: string }[];
  /** what stood before the first chapter, set aside untouched: the Word file lays each on its own page */
  front?:         { dedication?: string; epigraph?: string; credits?: string; other: string[] };
  /** the titles of the chapters and of the parts, read from the book's own index: the Word file finds them again in the body */
  chapterTitles?: string[]; partTitles?: string[];
  /** how far the work was from its references when the edit began (0–100), with what it was measured against */
  /** which mode ran, how the universal audit ended over all passages, and the universal metrics before and after */
  correction?: { sceneReads: { passage: number; expository: boolean; reason: string; total: number | null; weak: string[]; needsWork: boolean }[]; timing: { diagnoseSeconds: number; passagesSeconds: number; repetitionsSeconds: number; totalSeconds: number; calls: number; meanCallSeconds: number; byPhase: Record<string, { calls: number; meanSeconds: number; maxSeconds: number }> }; scenesTreated: number; emotionKernel: { used: boolean; passages: { passage: number; before: Blend | null; after: Blend | null; shifted: string[] }[] }; editorial: { genre: { id: string; name: string; closeness: number; confidence: string }[]; voice: { sentenceMean: number; dialogue: number; abstractPer1000: number; pronounShare: number }; phasesBefore: Record<string, number>; phasesAfter: Record<string, number>; best: string; reference: number; lift: Record<string, string[]>; plan: { passage: number; gap: number; level: string }[]; strengthBefore: number[]; strengthAfter: number[]; tensionBefore: number[]; tensionAfter: number[]; tensionExpected: number[]; paragraphsLifted: number; chapters: { check: { expected: number; found: number; missing: string[]; via: string; warnings: string[] }; found: number; before: any[]; after: any[]; notices: string[]; noticesAfter: string[] } | null }; diagnosis: { untouched: number; touchedSentences: number; weakSpots: { passage: number; weak: number; touched: number; reason: string }[]; tensionDips: { passage: number; measured: number; expected: number }[] }; weights: { id: string; before: number; after: number; held: boolean }[]; notices: { phrase: string; total: number; passages: number[] }[]; reverted: { passage: number; why: string[]; detail: ReviewDetail[] }[]; /** same list, under its honest name */ reports: { passage: number; found: DefectReport[]; remaining: string[] }[]; autoFixes: number; failedWorld: number; removedAdditions: number; mode: CorrMode; audited: number; clean: number; surgical: number; strictRetries: number; stillOver: Record<string, number>; before: UniversalMetrics; after: UniversalMetrics };
  genreDistance?: { closeness: number; mode: string; closest: string[]; farthest: string[]; from: string[]; confidence: string };
  summary:        string;   // e.g. "47 corrections in 12,340 words · voice preserved"
  word_count:     number;
  language:       string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Split text into chunks of ~1500 words for proofreading (keeps the full
 *  corrected passage well within the model's token budget → no truncation). */
function chunkText(text: string, targetWords = 1500): string[] {
  const paragraphs = text.split(/\n\n+/);
  const chunks: string[] = [];
  let current: string[] = [];
  let wordCount = 0;

  for (const para of paragraphs) {
    const wc = para.trim().split(/\s+/).length;
    if (wordCount + wc > targetWords && current.length > 0) {
      chunks.push(current.join('\n\n'));
      current = [];
      wordCount = 0;
    }
    current.push(para);
    wordCount += wc;
  }
  if (current.length > 0) chunks.push(current.join('\n\n'));
  return chunks;
}

/** Strip a leading/trailing markdown code fence if the model added one. */
function stripFences(s: string): string {
  return s.replace(/^\s*```(?:[a-zA-Z]*)\n?/, '').replace(/\n?```\s*$/, '');
}

const stripAccents = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Word-level diff between the original and corrected passage → a list of the
 * actual changes (never an empty/forged list). Used to highlight corrections in
 * red inside the corrected manuscript.
 */
function diffCorrections(orig: string, corr: string): ProofreadCorrection[] {
  const a = orig.match(/\S+/g) ?? [];
  const b = corr.match(/\S+/g) ?? [];
  const n = a.length, m = b.length;
  // LCS table
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);

  const out: ProofreadCorrection[] = [];
  let i = 0, j = 0;
  let delBuf: string[] = [], insBuf: string[] = [];
  const flush = () => {
    if (delBuf.length || insBuf.length) {
      const original = delBuf.join(' '), corrected = insBuf.join(' ');
      if (corrected) {
        const type: ProofreadCorrection['type'] =
          original && stripAccents(original.toLowerCase()) === stripAccents(corrected.toLowerCase())
            ? 'spelling' : 'grammar';
        out.push({ original, corrected, type, note: '' });
      }
      delBuf = []; insBuf = [];
    }
  };
  while (i < n && j < m) {
    if (a[i] === b[j]) { flush(); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { delBuf.push(a[i++]); }
    else { insBuf.push(b[j++]); }
  }
  while (i < n) delBuf.push(a[i++]);
  while (j < m) insBuf.push(b[j++]);
  flush();
  return out;
}

// ── Main export ───────────────────────────────────────────────────────────────

/** Label a chunk's position in the arc so elevation matches its dramatic weight. */
function arcPosition(index: number, total: number): string {
  if (total <= 1) return 'pieza única';
  const p = index / (total - 1);
  if (p < 0.12) return 'apertura (engancha, instala tono y voz)';
  if (p < 0.30) return 'planteamiento (siembra tensiones, profundiza mundo)';
  if (p < 0.55) return 'desarrollo (escala el conflicto, sube la apuesta)';
  if (p < 0.72) return 'giro / punto medio (revelación, cambio de rumbo)';
  if (p < 0.88) return 'clímax ascendente (máxima tensión, todo converge)';
  return 'desenlace (resolución, eco temático, cierre que resuena)';
}

/**
 * THE LEDGER OF REPETITIONS, applied. Words and phrases the edit introduced and then used again and again (found by comparing with the originals, see repetitionLedger) keep two uses, in the passages
 * where the engine measured the most tension; every other sentence that carries one is rewritten — rethought, not swapped — with the whole ledger forbidden. A rewrite that still carries a forbidden item is discarded.
 */
async function repairRepetitions(orig: string[], edited: string[], names: string[], intensity: number[], fams?: ReturnType<typeof neutralFamilies>, accept?: (t: string, passage: number) => boolean, protect?: (line: string) => boolean): Promise<{ rewritten: number; remaining: number; ledger: number; rounds: number }> {
  let ledger = repetitionLedger(orig, edited, names, intensity, fams), rewrittenAll = 0, rounds = 0; const first = ledger.length;
  // up to three rounds: a rewrite that brings in another overused word is caught by the next one
  while (ledger.length >= 3 && rounds < 3) { const n = await repairRound(orig, edited, names, intensity, ledger, accept, protect); rewrittenAll += n; rounds++; const next = repetitionLedger(orig, edited, names, intensity, fams); if (n === 0 || next.length >= ledger.length && rounds >= 2) { ledger = next; break; } ledger = next; }
  return { rewritten: rewrittenAll, remaining: ledger.length, ledger: first, rounds };
}
async function repairRound(orig: string[], edited: string[], names: string[], intensity: number[], ledger: ReturnType<typeof repetitionLedger>, accept?: (t: string, passage: number) => boolean, protect?: (line: string) => boolean): Promise<number> {
  const forbidden = ledger.map(r => r.phrase), reOf = (r: ReturnType<typeof repetitionLedger>[number]) => new RegExp(r.kind === 'phrase' ? `(?<![\\p{L}])${r.pattern}(?![\\p{L}])` : `(?<![\\p{L}])(?:${r.pattern})`, 'iu'), res = new Map(ledger.map(r => [r, reOf(r)] as const));
  const hasAny = (t: string, rs: ReturnType<typeof repetitionLedger>) => rs.some(r => res.get(r)!.test(t));
  const byPassage = new Map<number, ReturnType<typeof repetitionLedger>>(); for (const r of ledger) for (const p of r.hits) (byPassage.get(p) ?? byPassage.set(p, []).get(p)!).push(r);
  let rewritten = 0; const queue = [...byPassage];
  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const [p, items] = job, parts = edited[p].split(/((?<=[.!?…»”])\s+)/), idx: number[] = [];
      for (let i = 0; i < parts.length && idx.length < 40; i += 2) if (hasAny(parts[i], items)) idx.push(i);
      if (!idx.length) continue;
      try {
        const raw = await callClaude({ max_tokens: 4000, prompt: `You are a line editor removing repetition from an edited novel. The numbered sentences below come from ONE passage. Each uses wording that the whole book already uses too often.\n\nRewrite EACH sentence so that it contains NONE of the forbidden words or phrases, keeping exactly the same facts, names and order of events, and about the same length. Add nothing new to the story (closed world). Do not swap synonyms and do not reach for the usual dark-fiction vocabulary (shadow, dread, horror, abyss, silence, darkness): rethink how the thing is said — use only what this passage already contains (its people, their gestures, the things and sounds already mentioned); add no new person, object or event. Do not use any other forbidden item either.\n\nFORBIDDEN (the book's overused expressions): ${forbidden.join(', ')}\n\nSENTENCES:\n${idx.map((i, k) => `${k + 1}. ${parts[i].trim()}`).join('\n')}\n\nReturn ONLY a JSON array of strings, one rewritten sentence per input, same order, same language as the sentences. Do not put raw double-quote characters inside the strings.` });
        const arr = parseJSONUtil<string[]>(raw);
        if (!Array.isArray(arr) || arr.length !== idx.length) continue;
        idx.forEach((i, k) => { const t = typeof arr[k] === 'string' ? arr[k].trim() : ''; const was = parts[i].trim(), head = was.split('\n')[0].trim(), heading = !!protect && protect(head), speech = /^[—–]/.test(t) && !/^[—–]/.test(was); if (t.length > was.length * 0.5 && !hasAny(t, ledger) && !speech && !(heading && !t.startsWith(head)) && (!accept || accept(t, p))) { parts[i] = t; rewritten++; } });
        edited[p] = parts.join('');
      } catch (err) { console.error(`[proofreader] repetition repair failed on passage ${p + 1}:`, (err as Error).message); }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return rewritten;
}

export async function proofreadWithStylePreservation(
  jobId:       string,
  text:        string,
  genreHint?:  string,
  /** what the author asks of the edit, in their own words («I want it darker, in the style of Poe / Lovecraft») */
  direction?:  string,
  /** how hard the references pull: fidelity (push on every gap), balanced (only the extreme ones), originality (celebrate the differences, only warn of the genre's pitfalls) */
  options?:    { refMode?: RefMode; mode?: CorrMode; /** what the scene treatment may do: nothing, work with what the passage holds, or add one line of speech / object / threat the author authorises */ scene?: SceneTier; /** read each passage with the independent judge to decide where scene work is needed (default on; 1 call per passage on the cheap model) */ sceneJudge?: boolean; /** stop the edit when the chapters the book's index lists are not all found in the text (by default they are reported and the edit goes on) */ strictChapters?: boolean },
): Promise<ProofreadResult> {

  const phaseStart = Date.now(); let tDiagnosed = phaseStart, tPassages = phaseStart, tLedger = phaseStart;   // time marks of the phases
  text = stripPageMarkers(text);   // the markers of a PDF extraction («-- 11 of 132 --», page numbers) are not the author's text
  const parts = splitBook(text);   // title page, dedication, epigraph, credits and index are not edited: they are set aside and laid out as they were
  if (parts.hadFront) text = parts.body;
  const wordCount = countWords(text);

  // ── Pass 0: EDITORIAL BRIEF — genre + style + narrative weights ─────────────
  updateJob(jobId, { statusMessage: 'Analizando género, estilo y pesos de la obra…', progress: 8 });

  const language = detectLanguage(text);   // keep the author's language
  // The bank of genres and authors: what the author asked for («like Poe and Lovecraft») and the genre given resolve to references, whose mechanics, measured profile and universe steer the edit.
  const refMode: RefMode = options?.refMode ?? 'balanced';
  // neutral by default: the references steer only when the author chose them (their words) or asked for fidelity to the genre
  const corrMode: CorrMode = options?.mode ?? 'neutral', uni = corrMode !== 'fidelity';
  let refs = resolveRefs(direction, uni ? undefined : genreHint);
  const metrics = novelMetrics(text, language);
  const words    = text.trim().split(/\s+/);
  // Read head + tail so the model senses the whole arc, not just the opening.
  const head = words.slice(0, 1800).join(' ');
  const tail = words.length > 2600 ? words.slice(-900).join(' ') : '';

  // The MEASUREMENTS are attached, but the prose is left untagged on purpose.
  // Everywhere else tagging helps, because the model is reasoning ABOUT the
  // text. Here it is capturing a voice, and a voice has to be read as the
  // author wrote it — element labels interleaved through the sample would
  // become part of what the model hears.
  const measured = tagForPrompt(text, 1).measured;

  const briefPrompt = `${qualityPreamble(language)}

You are a senior commissioning editor and line editor at a literary house. You are about to CORRECT and ELEVATE an entire manuscript so it fully belongs to its genre — not just fix typos. First, read it and build the EDITORIAL BRIEF that will drive that edit.

You receive the OPENING of the manuscript${tail ? ' and its CLOSING' : ''}, so you can read the genre, the author's voice, and the shape of the arc.

${measured}
Those figures are counted from the WHOLE manuscript, not from the excerpts
below — use them so your read of the prose is not skewed by whichever pages you
happen to see. The excerpts are deliberately untagged: read the voice as
written.

OPENING:
"""
${head}
"""
${tail ? `\nCLOSING:\n"""\n${tail}\n"""` : ''}
${genreHint ? `\nThe author says the genre is: ${genreHint} (confirm or refine it).` : ''}${hasRefs(refs) ? `\n\n${mechanicsBrief(refs, 'es', refMode)}` : ''}${direction?.trim() ? `\n\nTHE AUTHOR'S INSTRUCTION FOR THIS EDIT (HIGH PRIORITY — it shapes the genre techniques, the elevation targets and what to avoid; orthography and grammar are still always fixed): """${direction.trim().slice(0, 1500)}"""` : ''}
Approximate length: ${wordCount.toLocaleString()} words.

Analyse THREE layers:
1) GENRE — name the precise genre/subgenre and the prose techniques it lives on.
2) STYLE — the author's voice (rhythm, register, POV/tense, punctuation, dialogue) is MEASURED by code and given to you above; do not re-describe it, only judge what to preserve. Spelling/accent/agreement mistakes are ERRORS, never idiosyncrasies.
3) WEIGHTS — read the arc: where should intensity peak, what must the prose carry hardest.

Return ONLY a valid JSON object (no markdown fences):
{
  "genre": "precise genre/subgenre, e.g. 'thriller psicológico claustrofóbico de ciencia ficción'",
  "genre_techniques": ["3-6 prose techniques this genre relies on — e.g. 'sensory dread built from small physical details', 'short clauses to spike pace in action', 'dramatic irony between what the reader knows and the character believes'"],
  "elevation_targets": ["4-7 concrete things to STRENGTHEN throughout so the text reads as professional ${genreHint ?? 'genre'} fiction — e.g. 'replace flat verbs with precise, charged ones', 'turn told emotion into shown bodily reaction', 'tighten flabby sentences', 'deepen atmosphere of confinement', 'sharpen subtext under dialogue'"],
  "preserve": ["3-5 sacred elements of the author's voice that must survive untouched — events, the POV, the rhythm signature, key images"],
  "avoid": ["3-5 clichés/pitfalls of the genre to steer away from while elevating"],
  "weight_read": "1-2 sentences: where the arc's intensity should peak and what the prose must carry hardest"
}`;

  let brief: EditorialBrief;
  if (uni) {   // no editorial taste to read: the engine measures the voice and the audit checks it, so this model call is not made
    const measuredStyle = engineStyle(text, language);
    brief = { genre: genreHint ?? '', style: measuredStyle as StyleDna, genre_techniques: [], elevation_targets: [], preserve: [], avoid: [], weight_read: '' };
  } else try {
    const raw = await callClaude({ prompt: briefPrompt, max_tokens: 3500 });
    const parsed = parseJSONUtil<EditorialBrief>(raw);
    if (!parsed) {
      console.error('[proofreader] Editorial brief parse failed. Preview:', raw.slice(0, 600));
      throw new Error('The AI did not return a valid editorial brief (truncated/malformed) — please retry.');
    }
    const measuredStyle = engineStyle(text, language);
    brief = { ...parsed, style: measuredStyle as StyleDna, avoid: [...(parsed.avoid ?? []), ...(measuredStyle.repeated.length ? [`words repeated too often (measured): ${measuredStyle.repeated.join(', ')} — vary the wording without changing the voice`] : [])] };   // the voice is measured by the engine, not guessed by the model
  } catch (err) {
    throw new Error(`Editorial analysis failed: ${(err as Error).message}`);
  }

  const styleDna = brief.style;
  if (!uni) refs = mergeRefs(refs, resolveRefs(brief.genre));   // the genre the model recognised joins what the author named
  const target = targetProfile(refs), distance: Distance | null = distanceReport(metrics, target, 'es'), gap = uni ? [] : guidanceLines(distance, refMode, 'es'), universe = uni ? [] : genreUniverse(refs), mechanics = hasRefs(refs) ? mechanicsBrief(refs, 'es', refMode) : '';
  const genre = brief.genre || genreHint || 'ficción literaria';

  updateJob(jobId, { statusMessage: `Género detectado: ${genre} — corrigiendo y elevando la obra…`, progress: 20 });

  // ── Pass 1: CORRECTION + GENRE ELEVATION, passage by passage ────────────────
  // the work as chapters: the real chapters (titles from the book's own index) are located and no passage straddles two of them; without three findable chapters the passages are cut by length as before
  let bounds = chapterBounds(text, parts.chapterTitles ?? []), via: 'index titles' | 'numbered headings' | 'none' = bounds.length >= 3 ? 'index titles' : 'none';
  if (via === 'none') { const nb = numberedBounds(text); if (nb.length >= 3) { bounds = nb; via = 'numbered headings'; } }
  const titleSet = new Set(bounds.map(b => normTitle(b.title))), isTitle = (line: string) => titleSet.has(normTitle(line));   // only a real chapter title is protected
  const chapterCheck = checkChapters(parts.chapterTitles ?? [], bounds, via), byChapter = bounds.length >= 3;
  if (options?.strictChapters && chapterCheck.warnings.length) throw new Error('STRUCTURE_ERROR: ' + chapterCheck.warnings.join(' · '));
  const cc = byChapter ? chunkByChapters(text, bounds, t => chunkText(t)) : { chunks: chunkText(text), chapter: [] as number[], titles: [] as string[] };
  const chunks      = cc.chunks;
  const offsets     = chunks.map((_, i) => chunks.slice(0, i).reduce((a, c) => a + c.split(/\s+/).length, 0)), lens = chunks.map(c => c.split(/\s+/).length), totalWords = Math.max(1, offsets[offsets.length - 1] + lens[lens.length - 1]);
  // the engine reads tension on its own scale (BSLB: 5 to 44), not on 0–100: it is put on the book's own range before it is compared with the expected curve, which is on 0–100
  const curve = (() => { try { return cachedNodes(text).tension.curve.map((x: { tension: number }) => x.tension); } catch { return [] as number[]; } })(), cLo = curve.length ? Math.min(...curve) : 0, cHi = curve.length ? Math.max(...curve) : 100;
  const toScale = (xs: number[]) => xs.map(x => Math.max(0, Math.min(100, Math.round((x - cLo) / Math.max(1, cHi - cLo) * 100))));
  const intensity   = toScale(byChapter ? intensityByChunk(chunkIntensity(text, 60), offsets, lens) : chunkIntensity(text, chunks.length));   // the tension the engine measured over each passage, on the book's own scale
  const expectedT   = chunks.map((_, i) => byChapter ? expectedAt((offsets[i] + lens[i] / 2) / totalWords) : tensionTargets(chunks.length)[i]);
  const protectedNames = (() => { try { return cachedNodes(text).nodes.slice(0, 30).map(n => n.name).filter(n => n.length > 2); } catch { return [] as string[]; } })();
  // the editor above the sentence: genre and voice, the strength of every part, and where to act (see editorial-balance.ts)
  const bal = balance(chunks, intensity, language, protectedNames, expectedT), standard = standardExcerpt(chunks[bal.reference] ?? '', language), genreNear = nearestGenres(novelMetrics(text, language), language, 2), voice = voiceOf(text, language);
  const cv = byChapter ? chapterView(cc, bal.scores.map(x => x.strength), intensity, lens) : null;   // each chapter scored and compared as a whole
  const kernelOn = await loadTotemheart(), blends: (Blend | null)[] = kernelOn ? await Promise.all(chunks.map(c => readBlend(c, language))) : chunks.map(() => null);   // the emotional blend of every passage, read by Totemheart
  tDiagnosed = Date.now();
  const lastSent = (t: string) => (t.trim().split(/(?<=[.!?…])\s+/).filter(Boolean).pop() ?? '').replace(/\s+/g, ' ').slice(-150), firstSent = (t: string) => (t.trim().split(/(?<=[.!?…])\s+/)[0] ?? '').replace(/\s+/g, ' ').slice(0, 150);
  /** where this passage stands in its chapter and in the work: read by every call made on it */
  const chapterLine = (ci: number): string | undefined => {
    const edge = `${ci > 0 ? ` The previous passage ends: «${lastSent(chunks[ci - 1])}».` : ''}${ci + 1 < chunks.length ? ` The next one begins: «${firstSent(chunks[ci + 1])}».` : ''}`;
    if (!cv) return edge ? '- Neighbours (read-only):' + edge : undefined;
    const r = cv.rows.find(x => x.index === cc.chapter[ci]); if (!r) return undefined;
    return `- Chapter «${r.title}» (passage ${r.passages.indexOf(ci) + 1} of ${r.passages.length}).${edge}`;   // no strength or shape here: those are the engine's own indicators, not validated
  };
  // Totemheart's blend goes to a call only when it tells the passage apart from the rest of the book; a blend that is the same everywhere is noise
  const domCount = new Map<string, number>(); for (const b of blends) if (b) domCount.set(b.dominant, (domCount.get(b.dominant) ?? 0) + 1);
  const commonDom = [...domCount].sort((a, b) => b[1] - a[1])[0]?.[0], meanShare = new Map<string, number>(); for (const b of blends) if (b) for (const x of b.blend) meanShare.set(x.emotion, (meanShare.get(x.emotion) ?? 0) + x.share / Math.max(1, blends.filter(Boolean).length));
  const informative = (b: Blend | null) => !!b && (b.dominant !== commonDom || b.blend.some(x => Math.abs(x.share - (meanShare.get(x.emotion) ?? 0)) >= 10));
  const passages: { original: string; corrected: string }[] = [];
  const bookWords = new Set((text.toLowerCase().match(/\p{L}+/gu) ?? []));   // every word the book already has: a capitalised word outside it is an invention
  const allChunks:  string[] = [];
  const corrections: ProofreadCorrection[] = [];
  let   failedChunks = 0;
  const audits: Audit[] = []; let surgicalCount = 0, strictCount = 0, failedWorld = 0, deletedCount = 0, autoCount = 0, untouched = 0, touchedSentences = 0, liftedParagraphs = 0, scenesTreated = 0; const sceneReads: { passage: number; expository: boolean; reason: string; total: number | null; weak: string[]; needsWork: boolean }[] = []; const sceneTier: SceneTier = options?.scene ?? 'existing';
  const callLog: { phase: string; passage: number; ms: number }[] = [], callT = async (phase: string, passage: number, args: Parameters<typeof callClaude>[0]) => { const t0 = Date.now(); try { return await callClaude(args); } finally { callLog.push({ phase, passage, ms: Date.now() - t0 }); } }; const weakSpots: { passage: number; weak: number; touched: number; reason: string }[] = []; const reverted: { passage: number; why: string[]; detail: ReviewDetail[] }[] = []; const reports: { passage: number; found: DefectReport[]; remaining: string[] }[] = [];
  const storyNodes = (() => { try { return cachedNodes(text).nodes; } catch { return []; } })();   // the engine's people and places: what exists in a passage, and what belongs to other parts of the book

  const briefBlock = `
EDITORIAL BRIEF — this drives the edit:${direction?.trim() ? `\n• THE AUTHOR'S INSTRUCTION (high priority, applied to every sentence you touch): ${direction.trim().slice(0, 1500)}` : ''}
• GENRE: ${genre}
• Genre techniques to weave in: ${(brief.genre_techniques ?? []).join('; ')}
• Strengthen throughout (elevation targets): ${(brief.elevation_targets ?? []).join('; ')}
• Avoid these genre clichés: ${(brief.avoid ?? []).join('; ')}
• Arc / weights: ${brief.weight_read ?? ''}

RULES OF THE EDIT (measured and checked after every passage):
- Never change a fact, a name, who does what or the order of events. Names appear exactly as in the original.
- CLOSED WORLD: add nothing the passage does not contain — no new character (named or not), object, place, event, date, figure, explanation or claim, and no speech that says more than the text says was said. Length may grow or shrink only by developing what is already written (staging reported events, gestures and sensations of the people present). Never skip content.
- Mood comes from concrete detail, rhythm and what is left unsaid — not from stacking adjectives or archaic words: at most one rare word per sentence, and never two similes in a row.
- DREAD IS CAUSED, NOT NAMED: do not write «presagio, premonición, ominoso, funesto, augurio» — show the thing that makes the reader feel it (a sound that stops, an object moved, a gesture that comes too late). The same for the name of the protagonist: use pronouns and descriptions, as a novelist does, instead of repeating it at the start of every sentence.
${language.startsWith('es') ? '- DIALOGUE: every spoken line opens with the raya (—) at the start of its own line, never quotation marks; remark in the middle: —Texto —dijo X—. Continuación; at the end: —Texto —dijo X.\n' : ''}- NO REPETITION: do not use the same striking word, image or turn of phrase twice in the book. Every image must be new and born from THIS story. (The system keeps a ledger and will send back anything repeated.)
${mechanics ? `\n${mechanics}\n` : ''}${gap.length ? `\nHOW FAR THIS WORK IS FROM THE REFERENCES${target ? ` (profile from ${target.from.join(', ')}; confidence ${target.confidence}${target.proxy ? ', ESTIMATED' : ''}; mode ${refMode})` : ''} — steer with it, never copy:\n${gap.map(x => '- ' + x).join('\n')}\n` : ''}
AUTHOR'S VOICE — PRESERVE (never "fix" these):
- Register: ${styleDna.register}
- Sentence rhythm: ${styleDna.sentence_rhythm}
- Punctuation style: ${styleDna.punctuation_style}
- POV & tense: ${styleDna.pov_and_tense}
- Dialogue style: ${styleDna.dialogue_style}
- Paragraph structure: ${styleDna.paragraph_structure}
${(styleDna.idiosyncrasies ?? []).length ? `- Deliberate idiosyncrasies to keep:\n${(styleDna.idiosyncrasies ?? []).map(i => `  • ${i}`).join('\n')}` : ''}
${(brief.preserve ?? []).length ? `- Sacred (untouchable):\n${(brief.preserve ?? []).map(i => `  • ${i}`).join('\n')}` : ''}
`.trim();

  // Passages are corrected INDEPENDENTLY against the same style brief, so they
  // run in bounded-parallel BATCHES: a long novel finishes in a fraction of the
  // time instead of one serial 16k-token call per chunk. Order is preserved.
  const PROOF_CONCURRENCY = Math.max(1, Number(process.env.PROOFREAD_CONCURRENCY ?? '8'));
  for (let start = 0; start < chunks.length; start += PROOF_CONCURRENCY) {
    const end = Math.min(start + PROOF_CONCURRENCY, chunks.length);
    updateJob(jobId, {
      statusMessage: `Corrigiendo y elevando pasajes ${start + 1}-${end} de ${chunks.length}…`,
      progress: 20 + Math.round((end / chunks.length) * 64),
    });

    const batchResults = await Promise.all(
      Array.from({ length: end - start }, (_, k) => start + k).map(async (ci) => {
    const position = arcPosition(ci, chunks.length);
    const tell = tellingScore(chunks[ci], language), pageFrom = Math.floor(offsets[ci] / 250) + 1, pageTo = Math.max(pageFrom, Math.ceil((offsets[ci] + chunks[ci].split(/\s+/).length) / 250));
    const said = tell.summary ? reportedSpeech(chunks[ci], language) : [];
    const anchors = tell.summary ? sceneAnchors(text, [Math.floor(offsets[ci] / 250) + 1, Math.max(1, Math.ceil((offsets[ci] + chunks[ci].split(/\s+/).length) / 250))], language) : [];
    const mode = tell.summary
      ? `THIS PASSAGE SUMMARISES (telling score ${tell.score}: little or no speech, ${tell.abstract} abstract nouns per thousand words, linking formulas). Turn it into SCENES: put the characters in a concrete space, show gestures, objects and sensations, let people speak where the original reports that they spoke, and slow down on the 2–3 most important beats. Do not recount: stage. It will be longer, and that is wanted.${said.length ? ` THESE SENTENCES REPORT THAT PEOPLE SPOKE: turn each into DIRECT DIALOGUE between the people involved (${language.startsWith('es') ? 'with the raya —, never quotation marks' : "in the author's dialogue convention"}), with the gesture and the reaction around it — do not leave them as reported speech:\n${said.map((x, i) => `  ${i + 1}) ${x}`).join('\n')}` : ''} ${anchors.length ? ` THE SCENES FOUND IN THIS PASSAGE (who is on stage, where, and the words of what happens; write ONE SCENE for each, with its people, its place, and what they say to each other):\n${anchors.map((x, i) => `  ${i + 1}) ${x}`).join('\n')}` : ''} The passage must contain at least ${Math.max(3, said.length, Math.min(anchors.length, 5))} spoken exchanges.`
      : `This passage already stages its action (telling score ${tell.score}): keep its events and speech, sharpen image and rhythm.`;
    const projection = nodeProjection(text, [pageFrom, pageTo], universe, language);

    const world = buildWorld(chunks[ci], storyNodes), sc0 = scan(chunks[ci], language, protectedNames, corrMode);
    const uniPrompt = `${langInstruction(language)}\n\n${neutralSystem(language)}\n\n${generateBrief(chunks[ci], language, protectedNames, corrMode, { instruction: direction, references: mechanics || undefined, guidance: tell.summary ? [mode] : [], arc: position, world }, sc0)}\n\nPASSAGE:\n"""\n${chunks[ci]}\n"""`;
    const chunkPrompt = `${langInstruction(language)}

You are a professional line editor correcting and ELEVATING a manuscript so it fully belongs to its genre. You return the author's passage REWRITTEN AT SENTENCE LEVEL — corrected and raised — NOT a report, NOT a list, NOT commentary. This is the finished, publishable version of the passage.

${briefBlock}\n\n${worldBlock(world, chunks[ci], language)}\n\nThis passage sits in the arc at: ${position}.${intensity[ci] != null ? ` The tension measured over this passage is ${intensity[ci]}/100 (the work peaks at ${Math.max(...intensity)}).` : ''} Calibrate intensity to that position and to that measure.

DO TWO THINGS AT ONCE, applied directly in the prose:

A) CORRECT every mechanical error:
- Spelling, typos, accents/tildes (e.g. "habia"→"había", "mas"→"más" when required)
- Punctuation, subject-verb and gender/number agreement, verb tense/mood, articles/prepositions
- Repeated words, doubled spaces, inconsistent character/place names
Orthography and grammar are ALWAYS fixed — never treated as "style", even if the errors are consistent.

B) ELEVATE the prose to its genre, sentence by sentence:
- Replace flat or generic verbs/adjectives with precise, charged ones
- Turn "told" emotion into shown, bodily, sensory reaction
- Tighten flabby or redundant sentences; vary rhythm for impact
- Deepen the genre's atmosphere and sharpen subtext under dialogue (per the brief)
- Strengthen weak imagery; cut filler ("empezó a", "pudo ver", obvious stage directions)
- SHOW, DON'T TELL: ${mode}
${projection ? `\n${projection}\n` : ''}- Make the passage land harder at its arc position — WITHOUT contradicting the plot, characters or dialogue meaning that are written, and WITHOUT summarising or shortening. Keep every beat and scene. Same story, far better told, in the author's own voice.

HARD CONSTRAINTS:
- Keep the SAME events, characters, names, who does what, dialogue meaning, POV and tense. CLOSED WORLD: introduce no new character (named or not), object, place, event, date, figure or claim.
- Length may grow where a summary must become a scene, but only by staging what the text already says; never compress or skip content.
- Preserve the author's rhythm signature and intentional idiosyncrasies.

OUTPUT: return ONLY the corrected-and-elevated passage as plain prose — same paragraphs/line breaks. No commentary, no JSON, no markdown, no lists.

PASSAGE:
"""
${chunks[ci]}
"""`;

    // scene work is decided by the independent judge, not by the engine's own strength or tension (not validated): a passage that is exposition is never treated as a scene
    const expo = isExpository(chunks[ci], language);
    let read: SceneRead | null = null;
    if (uni && sceneTier !== 'off' && options?.sceneJudge !== false && !expo.expository) read = await sceneScore(chunks[ci], ci > 0 ? 'The previous passage ends: «' + lastSent(chunks[ci - 1]) + '»' : 'This is the beginning of the work.', (prompt) => callT('scene-judge', ci + 1, { prompt, max_tokens: 700, tier: 'cheap', noBrief: true }));
    sceneReads.push({ passage: ci + 1, expository: expo.expository, reason: expo.reason, total: read?.total ?? null, weak: read?.weak ?? [], needsWork: read?.needsWork ?? false });
    const sceneNeeded = !!read?.needsWork, gapT = (expectedT[ci] ?? 0) - (intensity[ci] ?? 0);
    const level = sceneNeeded ? 'paragraph' as const : 'sentence' as const, phase: Phase = bal.scores[ci]?.phase ?? 'middle', share = sceneNeeded ? 0.12 : undefined;
    const sheet = passageSheet(chunks[ci], language, world, { chapter: chapterLine(ci), kernel: informative(blends[ci]) ? blendLine(blends[ci]!) : undefined });
    const plan = uni ? triage(chunks[ci], language, protectedNames, corrMode, sc0, share) : null;
    if (plan && plan.mode === 'untouched' && level !== 'paragraph') {   // a passage that needs nothing is left as the author wrote it (only the mechanical mends)
      untouched++; weakSpots.push({ passage: ci + 1, weak: plan.weak.length, touched: 0, reason: plan.reason });
      const keep = autoFix(language.startsWith('es') ? normalizeDialogue(chunks[ci]) : chunks[ci], language).text; return { text: keep, corr: diffCorrections(chunks[ci], keep), failed: false };
    }
    try {
      // a passage that comes back empty (the provider sometimes answers with nothing), broken or far too short gets one more try before it is given up
      const ask = async (extra = '') => stripFences(await callClaude({ prompt: (uni ? uniPrompt : chunkPrompt) + extra, max_tokens: 16000 })).trim();
      let correctedChunk = '';
      if (plan) {   // minimal intervention: only the weak sentences are rewritten, the rest of the passage is the author's, untouched
        let cur = chunks[ci], tp = plan;
        if (level === 'paragraph') {   // far below the author's own best part: the weakest paragraphs are lifted toward that standard first
          let extra = '', newTurns = 0;
          if (sceneNeeded && read) { const low = (d: string) => read!.weak.includes(d as never) ? 'absent' : 'present'; const sb = sceneBrief({ goal: low('goal_conflict'), opposition: low('goal_conflict'), change: low('state_change'), info: low('uncertainty'), consequence: low('structural_function') }, sceneTier, read.total); extra = sb.text.replace(/this passage carries far less tension than the work's own curve expects: \d+ points below/, `an independent reader scores this scene ${read.total}/20 as a scene`); newTurns = sb.newTurns; scenesTreated++; }
          const lifted = await liftParagraphs(cur, chunks[ci], weakParagraphs(cur, language, sceneNeeded ? 3 : 2, isTitle, sceneNeeded), standard, language, protectedNames, (prompt) => callT(sceneNeeded ? 'scene' : 'paragraph', ci + 1, { prompt, max_tokens: 6000 }), world, (read?.weak ?? []).map(d => d.replace('_', ' ')), sheet, extra, newTurns);
          if (lifted.rewritten) { cur = lifted.text; liftedParagraphs += lifted.rewritten; tp = triage(cur, language, protectedNames, corrMode, undefined, share); }
        }
        const cut = await surgicalTargeted(cur, language, protectedNames, corrMode, tp.targets, (prompt) => callT('sentences', ci + 1, { prompt, max_tokens: 4000 }), world, chunks[ci], sheet, isTitle);
        correctedChunk = cut.text; touchedSentences += cut.rewritten; weakSpots.push({ passage: ci + 1, weak: plan.weak.length, touched: cut.rewritten, reason: plan.reason });
      } else {
        correctedChunk = await ask().catch(() => '');
        if (correctedChunk.length < Math.floor(chunks[ci].length * 0.6)) correctedChunk = await ask();
      }
      // fidelity: an edit that swells past +14% or loses one of the work's names is asked again once, with the fault named
      if (!uni && correctedChunk && tell.summary) {
        const after = tellingScore(correctedChunk, language);
        if (after.summary && after.dialogue < 0.03) {
          const again = await ask(`\n\nIMPORTANT — your previous answer still SUMMARISED this passage (telling score ${after.score}, almost no speech). Write it again as scenes: put people in a place, let them speak in direct dialogue${said.length ? ' (the reported sentences listed above must become spoken exchanges)' : ''}, show gestures and reactions, slow down on the main beats. Do not add atmosphere in place of action.`).catch(() => '');
          if (again.length >= Math.floor(chunks[ci].length * 0.6)) { const a2 = tellingScore(again, language); if (a2.score < after.score || a2.dialogue > after.dialogue) correctedChunk = again; }
        }
      }
      const maxRatio = tell.summary ? 2.0 : 1.5, fid = editFidelity(chunks[ci], correctedChunk, protectedNames, bookWords), bad = fid.ratio > maxRatio || fid.ratio < 0.8 || fid.lostNames.length || fid.overusedNames.length || fid.invented.length >= 3;
      if (!uni && correctedChunk && bad) {
        const again = await ask(`\n\nIMPORTANT — your previous answer for this passage was rejected: ${fid.ratio > maxRatio ? `it was ${Math.round((fid.ratio - 1) * 100)}% longer than the original (stay within +${Math.round((maxRatio - 1) * 100 - 10)}%); ` : ''}${fid.ratio < 0.8 ? 'it compressed the passage (it must not lose content); ' : ''}${fid.lostNames.length ? `it dropped or changed these names, which must appear exactly as in the original: ${fid.lostNames.join(', ')}; ` : ''}${fid.overusedNames.length ? `it names ${fid.overusedNames.join(', ')} far more often than the original does — use pronouns, the verb's own subject or a description, as a novelist would; ` : ''}${fid.invented.length >= 3 ? `it introduced proper names that are NOT in the original (${fid.invented.join(', ')}) — remove them, invent no named person, place or object; ` : ''}Write the passage again, respecting the rules of the edit.`).catch(() => '');
        const f2 = editFidelity(chunks[ci], again, protectedNames, bookWords);
        if (again.length >= Math.floor(chunks[ci].length * 0.6) && fidelityPenalty(f2, f2.ratio, 0.8, maxRatio) < fidelityPenalty(fid, fid.ratio, 0.8, maxRatio)) correctedChunk = again;
      }
      if (correctedChunk.length >= Math.floor(chunks[ci].length * 0.6)) {
        // layers 4–5: audit the rewrite, repair the sentences that still carry a defect, and ask once more, stricter, if it still fails
        const es = language.startsWith('es');   // dialogue in Spanish is written with the raya: the model's quotation marks are converted in code, before the audit and after the repairs
        if (es) correctedChunk = normalizeDialogue(correctedChunk);
        { const fixed = autoFix(correctedChunk, language, { fillers: sc0.defects.some(d => d.id === 'D04' && d.over) }); correctedChunk = fixed.text; autoCount += fixed.changes; }   // mechanical mends, no model call
        const refined = await refinePassage({ original: chunks[ci], first: correctedChunk, lang: language, names: protectedNames, mode: corrMode, bookWords, world, sheet, surgeryOnly: !!plan && level !== 'paragraph', rewrite: (extra) => plan ? Promise.resolve('') : ask(extra), ask: (prompt) => callT('repair', ci + 1, { prompt, max_tokens: 4000 }) }).catch(() => null);
        if (refined) {
          correctedChunk = es ? normalizeDialogue(refined.text) : refined.text; audits.push(refined.audit); reports.push({ passage: ci + 1, found: defectReport(chunks[ci], language, protectedNames, corrMode, sc0, 15), remaining: refined.audit.remaining }); surgicalCount += refined.surgical; deletedCount += refined.deleted; if (refined.strict) strictCount++;
          if (refined.worse) {   // not reverted: a passage thrown back to the original would be no correction. The best attempt is kept and flagged for review
            const why = [...refined.regressed.map(d => `${d} above the original`), ...(refined.audit.dialogueAdded >= 2 ? [`${refined.audit.dialogueAdded} spoken turns added`] : []), ...(refined.audit.novel.persons.length || refined.audit.novel.foreign.length || refined.audit.novel.numbers.length || refined.audit.novel.attribution.length ? ['things not in the passage'] : []), ...(refined.audit.lostNames.length ? ['names lost'] : [])];
            reverted.push({ passage: ci + 1, why, detail: reviewDetail(chunks[ci], refined.text, language, protectedNames, corrMode, refined.regressed) }); console.error(`[proofreader] passage ${ci + 1} still not better than its original on: ${why.join('; ') || 'audit'} — kept, flagged for review.`);
          }
          if (refined.failedWorld) { failedWorld++; console.error(`[proofreader] passage ${ci + 1} still brings in something that is not in it — kept, flagged for review.`); }
        }
        // Corrections are derived from a real diff (never an empty/forged list).
        return { text: correctedChunk, corr: diffCorrections(chunks[ci], correctedChunk), failed: false };
      }
      console.error(`[proofreader] Chunk ${ci + 1} response too short — keeping original.`);
      return { text: chunks[ci], corr: [] as ReturnType<typeof diffCorrections>, failed: true };
    } catch (err) {
      console.error(`[proofreader] Chunk ${ci + 1} failed:`, (err as Error).message);
      return { text: chunks[ci], corr: [] as ReturnType<typeof diffCorrections>, failed: true };
    }
      })
    );

    for (const r0 of batchResults) {
      const r = language.startsWith('es') ? { ...r0, text: normalizeDialogue(r0.text) } : r0;   // every spoken line of a Spanish work leaves with the raya, also in a passage that went back as the author wrote it
      allChunks.push(r.text); passages.push({ original: chunks[allChunks.length - 1], corrected: r.text });
      corrections.push(...r.corr);
      if (r.failed) failedChunks++;
    }
  }

  tPassages = Date.now();
  // If every passage failed, the "corrected" manuscript is just the original —
  // that is a failure, not a result. Surface it as a job error.
  if (chunks.length > 0 && failedChunks === chunks.length) {
    throw new Error(
      `Correction failed for all ${chunks.length} passages — the AI returned no ` +
      `usable output. This usually means an API error or repeated malformed ` +
      `responses. Please retry.`,
    );
  }

  // ── Pass 2: the ledger of repetitions: block what the edit repeats, keep the best use in the best place ──
  updateJob(jobId, { statusMessage: 'Bloqueando repeticiones y reescribiéndolas con otra imagen…', progress: 84 });
  const rep = await repairRepetitions(chunks, allChunks, protectedNames, intensity, uni ? neutralFamilies(language) : undefined, (t, pi) => {   // the same locks as everywhere else: nothing from outside the passage, no new speech
    const nv = novelty(chunks[pi], t, language, bookWords, buildWorld(chunks[pi], storyNodes)); return !(nv.persons.length || nv.foreign.length || nv.numbers.length) && attributionItems(chunks[pi], t, protectedNames.filter(n => /^\p{Lu}/u.test(n))).length === 0;
  }, isTitle);
  allChunks.forEach((c, i) => { if (passages[i]) passages[i].corrected = c; });
  if (rep.rewritten) { corrections.length = 0; chunks.forEach((c, i) => corrections.push(...diffCorrections(c, allChunks[i]))); }
  console.log(`[proofreader] repetitions: ${rep.ledger} found, ${rep.rewritten} sentences rewritten in ${rep.rounds} round(s), ${rep.remaining} left`);

  tLedger = Date.now();
  updateJob(jobId, { statusMessage: 'Ensamblando la novela corregida…', progress: 86 });

  const correctedText = allChunks.join('\n\n');
  const stillOver: Record<string, number> = {}; for (const a of audits) for (const d of a.after) stillOver[d] = (stillOver[d] ?? 0) + 1;
  reports.sort((a, b) => a.passage - b.passage); reverted.sort((a, b) => a.passage - b.passage);
  // the weights of the whole book: every defect, counted over all passages before and after; none may end above where it began
  const weights = DEFECT_IDS.map(id => { let before = 0, after = 0; chunks.forEach((c, i) => { before += scan(c, language, protectedNames, corrMode).defects.find(d => d.id === id)?.raw ?? 0; after += scan(allChunks[i], language, protectedNames, corrMode).defects.find(d => d.id === id)?.raw ?? 0; }); return { id, before, after, held: after <= before }; }).filter(w => w.before || w.after);
  const notices = repetitionLedger(chunks, allChunks, protectedNames, intensity, uni ? neutralFamilies(language) : undefined).slice(0, 15).map(r => ({ phrase: r.phrase, total: r.total, passages: [...r.keep, ...r.hits].map(i => i + 1) }));   // what still resembles another part of the book
  const expected = expectedT, dips = chunks.map((_, i) => ({ passage: i + 1, measured: intensity[i] ?? 0, expected: expected[i] })).filter(x => x.measured < x.expected - 15);   // where the tension is lost, as the engine measures it
  weakSpots.sort((a, b) => a.passage - b.passage);
  const blendsAfter: (Blend | null)[] = kernelOn ? await Promise.all(allChunks.map(c => readBlend(c, language))) : [];
  const emotionKernel = { used: kernelOn, passages: kernelOn ? chunks.map((_, i) => ({ passage: i + 1, before: blends[i], after: blendsAfter[i] ?? null, shifted: blends[i] && blendsAfter[i] ? blendShift(blends[i]!, blendsAfter[i]!) : [] })) : [] };
  const lensAfter = allChunks.map(c => c.split(/\s+/).length), intensityAfter = toScale(byChapter ? intensityByChunk(chunkIntensity(allChunks.join('\n\n'), 60), allChunks.map((_, i) => allChunks.slice(0, i).reduce((a, c) => a + c.split(/\s+/).length, 0)), lensAfter) : chunkIntensity(allChunks.join('\n\n'), chunks.length));   // the tension measured again on the edited text, not carried over from the original
  const balAfter = balance(allChunks, intensityAfter, language, protectedNames, expectedT), cvAfter = byChapter ? chapterView(cc, balAfter.scores.map(x => x.strength), intensityAfter, lensAfter) : null;
  const editorial = { genre: genreNear, voice: { sentenceMean: Math.round(voice.sentenceMean * 10) / 10, dialogue: voice.dialogue, abstractPer1000: Math.round(voice.abstractPer1000 * 10) / 10, pronounShare: Math.round(voice.pronounShare * 100) / 100 }, phasesBefore: bal.phases, phasesAfter: balAfter.phases, best: bal.best, reference: bal.reference + 1, lift: bal.lift, plan: bal.plan, strengthBefore: bal.scores.map(x => x.strength), strengthAfter: balAfter.scores.map(x => x.strength), tensionBefore: intensity, tensionAfter: intensityAfter, tensionExpected: expectedT, paragraphsLifted: liftedParagraphs, chapters: cv ? { check: chapterCheck, found: bounds.length, before: cv.rows, after: cvAfter?.rows ?? [], notices: cv.notices, noticesAfter: cvAfter?.notices ?? [] } : null };
  const by: Record<string, { n: number; ms: number; max: number }> = {}; for (const c of callLog) { const b = by[c.phase] ?? (by[c.phase] = { n: 0, ms: 0, max: 0 }); b.n++; b.ms += c.ms; b.max = Math.max(b.max, c.ms); }
  const timing = { diagnoseSeconds: Math.round((tDiagnosed - phaseStart) / 1000), passagesSeconds: Math.round((tPassages - tDiagnosed) / 1000), repetitionsSeconds: Math.round((tLedger - tPassages) / 1000), totalSeconds: Math.round((Date.now() - phaseStart) / 1000), calls: callLog.length, meanCallSeconds: callLog.length ? Math.round(callLog.reduce((a, c) => a + c.ms, 0) / callLog.length / 100) / 10 : 0, byPhase: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, { calls: v.n, meanSeconds: Math.round(v.ms / v.n / 100) / 10, maxSeconds: Math.round(v.max / 100) / 10 }])) };
  sceneReads.sort((a, b) => a.passage - b.passage);
  const correction = { sceneReads, timing, scenesTreated, emotionKernel, editorial, diagnosis: { untouched, touchedSentences, weakSpots, tensionDips: dips }, weights, notices, reverted, reports, autoFixes: autoCount, failedWorld, removedAdditions: deletedCount, mode: corrMode, audited: audits.length, clean: audits.filter(a => a.ok).length, surgical: surgicalCount, strictRetries: strictCount, stillOver, before: universalMetrics(chunks.join('\n\n'), language, protectedNames), after: universalMetrics(correctedText, language, protectedNames) };
  console.log(`[proofreader] universal audit (${corrMode}; ${untouched} passages untouched, ${touchedSentences} sentences rewritten): ${correction.clean}/${correction.audited} passages clean, ${surgicalCount} sentences repaired, ${strictCount} stricter rewrites, still over: ${JSON.stringify(stillOver)}, world failures ${failedWorld}, additions removed ${deletedCount}, stability ${audits.length ? Math.round(audits.reduce((a, x) => a + x.stability, 0) / audits.length * 100) / 100 : '-'}`);
  const repNote = rep.rewritten ? ` · ${rep.rewritten} frases repetidas reescritas` : '';
  const revNote = reverted.length ? ` · ${reverted.length} pasajes por revisar (no mejoran todos los pesos del original)` : '';
  const worldNote = failedWorld ? ` · ${failedWorld} pasajes con algo que no estaba en el original` : '';
  const partialNote = failedChunks > 0
    ? ` · ⚠ ${failedChunks} de ${chunks.length} pasajes sin elevar (corrección no disponible)`
    : '';
  const summary = uni ? `${touchedSentences} frases y ${liftedParagraphs} párrafos reescritos en los puntos débiles · ${untouched} de ${chunks.length} pasajes sin tocar · el resto del texto es del autor${repNote}${revNote}${worldNote}${partialNote}` : `${corrections.length} cambio${corrections.length !== 1 ? 's' : ''} en ${wordCount.toLocaleString()} palabras · corregida y elevada al género ${genre}${repNote}${revNote}${worldNote}${partialNote}`;

  return {
    style_dna:      styleDna,
    corrections,
    corrected_text: correctedText,
    passages,
    front:          parts.hadFront ? parts.front : undefined,
    chapterTitles:  parts.chapterTitles, partTitles: parts.partTitles,
    correction,
    genreDistance:  distance && target ? { closeness: distance.closeness, mode: refMode, closest: distance.closest, farthest: distance.farthest, from: target.from, confidence: target.confidence } : undefined,
    summary,
    word_count:     wordCount,
    language:       styleDna.language,
  };
}
