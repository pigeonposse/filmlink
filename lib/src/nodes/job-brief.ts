/**
 * job-brief.ts — the engine's reading of the author's work, written as plain statements for the model of ANY tool.
 *
 * A tool used to hand the model the raw text and ask it to work out who the characters are, where the tension peaks, how the scenes are laid out. The engine reads the whole
 * text in about a second with no model and measures all of it. This builds, for the route of the tool, the part of that reading the tool needs — a novel's chapters and cast,
 * a script's scenes and locations, a collection's poems, what an adaptation takes as scenes, what a production plan counts, which names a correction must leave alone, which
 * threads a continuation must close — in plain sentences with none of the engine's working words. `callClaude` adds it to the system prompt of every call of the job (`briefStore`).
 */
import { cachedNodes } from './engine-cache';
import { analyzeScreenplay } from './screenplay';
import { analyzePoems } from './poetry';
import { novelFacts, screenplayFacts, poetryFacts, TOOL_FACT_GROUPS, type Fact } from './facts';
import { sceneCandidates } from './tool-feeds';
import { plainThread } from './scrub';
import { detectFormat } from '@/lib/extraction/format';

const SCRIPT = new Set(['/create/analyze-screenplay', '/create/complete-screenplay', '/create/storyboard', '/create/shortfilm', '/create/production-plan', '/create/film-dossier', '/create/film-dossier-pro', '/create/camera-lighting']);
const VERSE = new Set(['/create/analyze-poems', '/create/illustrate-poems']);
const cap = (s: string, n: number) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const byGroups = (facts: Fact[], route: string) => { const g = TOOL_FACT_GROUPS[route]; return facts.filter(f => !g || g.includes(f.group)).map(f => `- ${f.text}`).join('\n'); };
const HEAD = (es: boolean) => es
  ? 'LECTURA PREVIA DE LA OBRA — medida por código sobre el texto completo. Tómala como hechos sobre la obra; no la cites ni menciones cómo se obtuvo; ante cualquier duda manda el texto.'
  : 'PRIOR READING OF THE WORK — measured by code over the whole text. Take it as facts about the work; never cite it or say how it was obtained; if in doubt the text decides.';

export function buildBrief(text: string, route: string, fileName?: string): string {
  if (text.trim().split(/\s+/).length < 150) return '';
  // the title of the work from the file name: «PASTA (2019) — V.6 2023 — Alejo Malia.pdf» → «PASTA»
  const name = (fileName ?? '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').split(/\s+[—–-]\s+/)[0].replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\b(?:v|ver|versi[oó]n)\.?\s*\d+(?:\.\d+)*\b/gi, ' ').replace(/\s+/g, ' ').trim();
  try {
    const body = buildBriefBody(text, route);
    return body && name ? `${body}\n\nTÍTULO PROBABLE (nombre del archivo): ${name}. Úsalo como título de la obra salvo que el texto traiga otro con claridad.` : body;
  } catch { return ''; }
}

function buildBriefBody(text: string, route: string): string {
  try {
    const forced = SCRIPT.has(route) ? 'script' : VERSE.has(route) ? 'verse' : undefined, fmt = forced ?? detectFormat(text), parts: string[] = [];
    // a script is recognised by its headings and cues before verse (an extracted script has short lines like a poem)
    const sp = forced === 'verse' ? undefined : (forced === 'script' || fmt === 'script' || fmt === 'verse') ? analyzeScreenplay(text, {}) : undefined;
    if (sp?.isScreenplay) {
      const es = sp.engine.language === 'es', l = es ? 'es' : 'en';
      parts.push(HEAD(es), byGroups(screenplayFacts(sp, l), route));
      parts.push((es ? 'ESCENAS (número · lugar · hora · reparto · tensión 0–100):\n' : 'SCENES (number · place · time · cast · tension 0–100):\n') + sp.scenes.slice(0, 80).map(s => `${s.index}. ${s.heading.intExt ?? ''} ${s.heading.place || '—'} · ${s.heading.time ?? '—'} · ${s.cast.slice(0, 5).join(', ') || '—'} · ${s.tension ?? '—'}`).join('\n'));
      if (route === '/create/production-plan' || route === '/create/camera-lighting') parts.push((es ? 'LOCALIZACIONES:\n' : 'LOCATIONS:\n') + sp.places.slice(0, 25).map(p => `- ${p.place}: ${p.scenes.length} ${es ? 'escenas' : 'scenes'}, ${[...new Set(p.intExt)].join('/') || '—'}, ${Object.entries(p.times).map(([k, v]) => `${k} ${v}`).join(', ')}`).join('\n'));
      if (route === '/create/complete-screenplay') {
        const pages = sp.stats.pages, lastPart = Math.max(1, sp.acts.findIndex(a => a.scenes[1] >= sp.scenes.length) + 1 || sp.acts.length), missLo = Math.max(0, 90 - pages), missHi = Math.max(0, 110 - pages);
        parts.push((es ? 'ESTRUCTURA (medida por código):\n' : 'STRUCTURE (measured by code):\n') + (es
          ? `- El guion llega a la página ${pages} (unos ${sp.stats.minutes} minutos) y se detiene en la parte ${lastPart} de 4. Un largometraje tiene entre 90 y 110 páginas: faltan unas ${missLo}–${missHi}.\n- ${novelFacts(sp.engine, 'es').filter(f => f.group === 'final').map(f => f.text).join('\n- ')}`
          : `- The script reaches page ${pages} (about ${sp.stats.minutes} minutes) and stops in part ${lastPart} of 4. A feature runs 90–110 pages: about ${missLo}–${missHi} are missing.\n- ${novelFacts(sp.engine, 'en').filter(f => f.group === 'final').map(f => f.text).join('\n- ')}`));
        parts.push((es ? 'HILOS ABIERTOS:\n' : 'OPEN THREADS:\n') + sp.engine.completion.openThreads.slice(0, 8).map(t => `- ${plainThread(t, l)}`).join('\n'));
      }
      return cap(parts.filter(Boolean).join('\n\n'), 7000);
    }
    if (forced === 'verse' || fmt === 'verse') {
      const p = analyzePoems(text, {});
      if (p.poems.length > 1) { const es = p.stats.language !== 'en', l = es ? 'es' : 'en';
        parts.push(HEAD(es), byGroups(poetryFacts(p, l), route), (es ? 'POEMAS (título · versos · forma · esquema de rima):\n' : 'POEMS (title · lines · form · rhyme scheme):\n') + p.poems.slice(0, 60).map(q => `${q.index}. ${q.title} · ${q.lines.length} · ${q.form} · ${q.scheme || '—'}`).join('\n'));
        return cap(parts.filter(Boolean).join('\n\n'), 6000); }
    }
    const r = cachedNodes(text), es = r.language === 'es', l = es ? 'es' : 'en', chars = r.dossiers.filter(d => d.kind === 'character').slice(0, 14);
    parts.push(HEAD(es), byGroups(novelFacts(r, l), TOOL_FACT_GROUPS[route] ? route : '/create/analyze'));
    const body = r.chapters.filter(c => c.kind !== 'part').slice(0, 60);
    if (body.length > 1) parts.push((es ? 'CAPÍTULOS (número · título · páginas · tensión 0–100 · personajes):\n' : 'CHAPTERS (number · title · pages · tension 0–100 · characters):\n') + body.map(c => `${c.index}. ${c.title} · ${c.pages[0]}–${c.pages[1]} · ${c.tension} · ${c.nodes.slice(0, 4).join(', ')}`).join('\n'));
    if (route === '/create/proofread') parts.push((es ? 'NOMBRES PROPIOS DE LA OBRA (se escriben así, no se corrigen):\n' : 'PROPER NAMES OF THE WORK (written like this, never corrected):\n') + [...new Set([...chars.flatMap(d => [d.name, ...d.aliases.slice(0, 2)]), ...r.places.slice(0, 15).map(p => p.name)])].join(', '));
    if (route === '/create/adapt-to-screenplay') parts.push((es ? 'CANDIDATAS A ESCENA (capítulo · lugar · quién · momento):\n' : 'SCENE CANDIDATES (chapter · place · who · moment):\n') + sceneCandidates(r).slice(0, 70).map(s => `Cap. ${s.chapter} · ${s.place ?? '—'} · ${s.actors.slice(0, 3).join(', ') || '—'} · ${s.words.slice(0, 5).join(' ')}`).join('\n'));
    if (['/create/complete', '/create/sequel', '/create/book-launch'].includes(route) || /sequel|complete/.test(route)) parts.push((es ? 'HILOS ABIERTOS:\n' : 'OPEN THREADS:\n') + r.completion.openThreads.slice(0, 8).map(t => `- ${plainThread(t, l)}`).join('\n'));
    if (chars.length) parts.push((es ? 'PERSONAJES:\n' : 'CHARACTERS:\n') + chars.map(d => `- ${d.name} (${d.rank === 'primary' ? (es ? 'principal' : 'main') : (es ? 'secundario' : 'secondary')}; ${d.presence.chapters.length}/${r.chapters.length}${d.home ? `; ${d.home}` : ''})`).join('\n'));
    return cap(parts.filter(Boolean).join('\n\n'), 7000);
  } catch (e) { console.error('[job-brief] no brief for this job:', (e as Error).message); return ''; }
}
