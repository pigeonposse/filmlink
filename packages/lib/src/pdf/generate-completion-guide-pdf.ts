/**
 * generate-completion-guide-pdf.ts — Filmlink Novel Completion Guide PDF
 *
 * Minimal white design, same visual language as the story bible PDF.
 * Sections:
 *   Cover       — title, current position, chapter count
 *   Diagnóstico — what works, what needs work, voice notes
 *   Trama       — missing plot sections (Intro/Nudo/Desenlace as needed)
 *   Personajes  — characters to develop
 *   Plan        — chapter-by-chapter plan
 *   Mecánicas   — style rules to preserve
 *   Ideas Extra — creative suggestions
 *   Back cover
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import type { NovelCompletionGuide } from '@/lib/novel/novel-completion-guide';
import { materialize } from '@/lib/pipeline/generation-phase';

// ── Palette ──────────────────────────────────────────────────────────────────
const INK   = '#1A1A1A';
const DARK  = '#333333';
const GRAY  = '#666666';
const LIGHT = '#999999';
const RULE  = '#E5E5E5';
const BG    = '#F7F7F7';
const WHITE = '#FFFFFF';
const GREEN = '#2D6A4F';

// ── A4 ────────────────────────────────────────────────────────────────────────
const PW     = 595.28;
const PH     = 841.89;
const MARGIN = 52;
const CW     = PW - MARGIN * 2;

// ── i18n ──────────────────────────────────────────────────────────────────────
const T: Record<string, Record<string, string>> = {
  es: {
    brand:           'FILMLINK',
    doc_type:        'GUÍA DE FINALIZACIÓN',
    existing_ch:     'CAPÍTULOS EXISTENTES',
    missing_ch:      'CAPÍTULOS POR ESCRIBIR',
    position:        'POSICIÓN EN LA HISTORIA',
    sec_diag:        'DIAGNÓSTICO',
    works_lbl:       'LO QUE FUNCIONA',
    improve_lbl:     'LO QUE NECESITA TRABAJO',
    voice_lbl:       'NOTAS DE VOZ Y ESTILO',
    sec_plot:        'ESTRUCTURA FALTANTE',
    sec_intro:       'INTRODUCCIÓN (falta)',
    sec_nudo:        'NUDO (falta)',
    sec_des:         'DESENLACE (falta)',
    beats_lbl:       'BEATS',
    emotional_lbl:   'ARCO EMOCIONAL',
    midpoint_lbl:    'PUNTO MEDIO',
    sec_chars:       'PERSONAJES A DESARROLLAR',
    current_lbl:     'ESTADO ACTUAL',
    develop_lbl:     'CÓMO DESARROLLARLOS',
    sec_plan:        'PLAN DE CAPÍTULOS',
    ch_purpose:      'FUNCIÓN NARRATIVA',
    ch_events:       'EVENTOS CLAVE',
    ch_target:       'PALABRAS',
    sec_mech:        'MECÁNICAS A PRESERVAR',
    sec_extra:       'IDEAS EXTRA',
    tagline:         'Termina tu novela. A tu manera.',
    tagline2:        'filmlink.pigeonposse.com',
  },
  en: {
    brand:           'FILMLINK',
    doc_type:        'COMPLETION GUIDE',
    existing_ch:     'EXISTING CHAPTERS',
    missing_ch:      'CHAPTERS TO WRITE',
    position:        'STORY POSITION',
    sec_diag:        'DIAGNOSIS',
    works_lbl:       'WHAT WORKS',
    improve_lbl:     'WHAT NEEDS WORK',
    voice_lbl:       'VOICE & STYLE NOTES',
    sec_plot:        'MISSING STRUCTURE',
    sec_intro:       'INTRODUCTION (missing)',
    sec_nudo:        'MIDDLE (missing)',
    sec_des:         'RESOLUTION (missing)',
    beats_lbl:       'BEATS',
    emotional_lbl:   'EMOTIONAL ARC',
    midpoint_lbl:    'MIDPOINT',
    sec_chars:       'CHARACTERS TO DEVELOP',
    current_lbl:     'CURRENT STATE',
    develop_lbl:     'HOW TO DEVELOP THEM',
    sec_plan:        'CHAPTER PLAN',
    ch_purpose:      'NARRATIVE FUNCTION',
    ch_events:       'KEY EVENTS',
    ch_target:       'WORDS',
    sec_mech:        'MECHANICS TO PRESERVE',
    sec_extra:       'EXTRA IDEAS',
    tagline:         'Finish your novel. Your way.',
    tagline2:        'filmlink.pigeonposse.com',
  },
};

function tr(lang: string, key: string): string {
  return (T[lang] ?? T['es'])[key] ?? (T['es'][key] ?? key);
}

// ── Logo paths ─────────────────────────────────────────────────────────────────
const __dir        = dirname(new URL(import.meta.url).pathname);
const logoFullPath = join(__dir, 'logo-full.png');
const logoFullAlt  = assetPath('logo-full.png');
const logoFull     = existsSync(logoFullPath) ? logoFullPath : (existsSync(logoFullAlt) ? logoFullAlt : null);

const logoWaterPath = join(__dir, 'logo-watermark.png');
const logoWaterAlt  = assetPath('logo-watermark.png');
const logoWater     = existsSync(logoWaterPath) ? logoWaterPath : (existsSync(logoWaterAlt) ? logoWaterAlt : null);

// ── Helpers ───────────────────────────────────────────────────────────────────

function pipeToFile(doc: PDFKit.PDFDocument, path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = createWriteStream(path);
    doc.pipe(s);
    s.on('finish', resolve);
    s.on('error',  reject);
    doc.on('error', reject);
  });
}

function drawWatermark(doc: PDFKit.PDFDocument): void {
  if (!logoWater) return;
  try {
    const data = readFileSync(logoWater);
    doc.image(data, PW / 2 - 100, PH / 2 - 100, { width: 200 });
  } catch { /* non-fatal */ }
}

function rule(doc: PDFKit.PDFDocument, y: number, color = RULE): void {
  doc.rect(MARGIN, y, CW, 0.75).fill(color);
}

function labelTag(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
     .text(text.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1.6 });
  return doc.y + 6;
}

function bulletItem(doc: PDFKit.PDFDocument, text: string, x: number, y: number, w: number, color = DARK): number {
  doc.rect(x, y + 6, 3, 3).fill(color === DARK ? INK : color);
  doc.fontSize(9.5).font('Helvetica').fillColor(color)
     .text(text, x + 10, y, { width: w - 10, lineGap: 2 });
  return doc.y + 6;
}

function numberedBeat(doc: PDFKit.PDFDocument, n: number, text: string, x: number, y: number, w: number): number {
  doc.rect(x, y, 18, 18).fill(INK);
  doc.fontSize(7.5).font('Helvetica-Bold').fillColor(WHITE)
     .text(String(n), x, y + 5, { width: 18, align: 'center' });
  doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
     .text(text, x + 24, y + 3, { width: w - 24, lineGap: 2 });
  const after = Math.max(doc.y, y + 18);
  return after + 8;
}

function pageHeader(doc: PDFKit.PDFDocument, title: string, lang: string, subtitle?: string): number {
  doc.rect(0, 0, PW, 1).fill(RULE);
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
     .text(tr(lang, 'brand'), MARGIN, 16, { width: CW, align: 'right', characterSpacing: 1 });
  const y = MARGIN + 4;
  doc.fontSize(22).font('Helvetica-Bold').fillColor(INK).text(title, MARGIN, y, { width: CW });
  let ny = doc.y;
  if (subtitle) {
    doc.fontSize(9).font('Helvetica').fillColor(GRAY).text(subtitle, MARGIN, ny + 2, { width: CW });
    ny = doc.y;
  }
  return ny + 14;
}

function newPage(doc: PDFKit.PDFDocument): void {
  doc.addPage();
  drawWatermark(doc);
}

function plotSection(
  doc:      PDFKit.PDFDocument,
  title:    string,
  section:  { summary: string; beats: string[]; emotional_arc: string; midpoint?: string },
  lang:     string,
): void {
  let y = doc.y;

  doc.rect(MARGIN, y, 3, 22).fill(INK);
  doc.fontSize(14).font('Helvetica-Bold').fillColor(INK)
     .text(title, MARGIN + 12, y + 3, { width: CW - 12 });
  y = doc.y + 10;

  doc.fontSize(10).font('Helvetica').fillColor(DARK)
     .text(section.summary, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 });
  y = doc.y + 12;

  if (section.midpoint) {
    y = labelTag(doc, tr(lang, 'midpoint_lbl'), y);
    const mpH = Math.max(44, doc.fontSize(10).heightOfString(section.midpoint, { width: CW - 28, lineGap: 2 }) + 20);
    doc.rect(MARGIN, y, CW, mpH).fill(BG);
    doc.rect(MARGIN, y, 3, mpH).fill(INK);
    doc.fontSize(10).font('Helvetica').fillColor(INK)
       .text(section.midpoint, MARGIN + 14, y + 10, { width: CW - 28, lineGap: 2 });
    y += mpH + 12;
  }

  y = labelTag(doc, tr(lang, 'beats_lbl'), y);
  section.beats.forEach((beat, i) => {
    if (y > PH - 80) { newPage(doc); y = MARGIN + 20; }
    y = numberedBeat(doc, i + 1, beat, MARGIN, y, CW);
  });

  y = Math.max(y, doc.y) + 8;
  if (y > PH - 80) { newPage(doc); y = MARGIN + 20; }
  y = labelTag(doc, tr(lang, 'emotional_lbl'), y);
  doc.fontSize(10).font('Helvetica-Oblique').fillColor(GRAY)
     .text(section.emotional_arc, MARGIN + 10, y + 4, { width: CW - 20, lineGap: 2 });

  // Update doc position
  doc.text('', MARGIN, Math.max(y, doc.y) + 20);
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function generateCompletionGuidePdf(
  guide:     NovelCompletionGuide,
  outputDir: string,
  outputName?: string,
  lang        = 'es',
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  guide = materialize(guide);
  mkdirSync(outputDir, { recursive: true });

  const normalizedLang = ['es', 'en'].includes(lang) ? lang : 'es';
  const L = (k: string) => tr(normalizedLang, k);

  const name       = outputName ?? `completion-guide-${Date.now()}`;
  const outputPath = join(outputDir, `${name}.pdf`);

  const doc  = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const done = pipeToFile(doc, outputPath);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PAGE 1 — COVER
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  doc.addPage();
  drawWatermark(doc);

  doc.rect(0, 0, PW, 52).fill('#F4F4F4');
  doc.rect(0, 52, PW, 0.75).fill(RULE);

  if (logoFull) {
    try { doc.image(readFileSync(logoFull), MARGIN, 12, { height: 24 }); } catch { /* */ }
  }
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
     .text('Novel Completion Guide', MARGIN, 37, { characterSpacing: 1 });
  doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT)
     .text(L('doc_type'), MARGIN, 21, { width: CW, align: 'right', characterSpacing: 1.4 });

  let y = 80;

  // Title
  doc.fontSize(28).font('Helvetica-Bold').fillColor(INK)
     .text(guide.title || 'Tu Novela', MARGIN, y, { width: CW });
  y = doc.y + 16;

  // Stats row
  const statW = CW / 3 - 8;
  const stats = [
    { label: L('existing_ch'), value: String(guide.detected_chapters) },
    { label: L('missing_ch'),  value: String(guide.estimated_missing_chapters) },
    { label: L('position'),    value: guide.current_position },
  ];
  stats.forEach((s, i) => {
    const sx = MARGIN + i * (statW + 12);
    doc.rect(sx, y, statW, 56).fill(BG);
    doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
       .text(s.label, sx + 10, y + 10, { width: statW - 20, characterSpacing: 1 });
    doc.fontSize(i < 2 ? 22 : 11).font('Helvetica-Bold').fillColor(INK)
       .text(s.value, sx + 10, y + 24, { width: statW - 20 });
  });
  y += 68;

  rule(doc, y); y += 20;

  // Voice notes on cover
  y = labelTag(doc, L('voice_lbl'), y);
  doc.fontSize(10).font('Helvetica-Oblique').fillColor(DARK)
     .text(guide.voice_notes, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PAGE 2 — DIAGNÓSTICO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  newPage(doc);
  y = pageHeader(doc, L('sec_diag'), normalizedLang);

  if (guide.what_works.length > 0) {
    y = labelTag(doc, L('works_lbl'), y);
    guide.what_works.forEach(item => {
      y = bulletItem(doc, item, MARGIN, y, CW, GREEN);
    });
    y += 12;
  }

  rule(doc, y); y += 16;

  if (guide.what_needs_work.length > 0) {
    y = labelTag(doc, L('improve_lbl'), y);
    guide.what_needs_work.forEach(item => {
      y = bulletItem(doc, item, MARGIN, y, CW);
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // MAPA DE FINALIZACIÓN (regla de tres) + ELEVAR
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (guide.completion_map?.length) {
    newPage(doc);
    y = pageHeader(doc, 'Mapa de Finalización', normalizedLang, 'Regla de tres: peso, escrito y lo que falta por bloque');
    guide.completion_map.forEach(b => {
      if (y > PH - 140) { newPage(doc); y = MARGIN + 20; }
      y = labelTag(doc, b.block, y);
      doc.fontSize(9).font('Helvetica').fillColor(GRAY)
         .text(`Peso ${b.weight}%   ·   Escrito ${b.done}%   ·   Falta ${b.missing}%`, MARGIN, y, { width: CW });
      y = doc.y + 4;
      doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
         .text(b.what_to_write, MARGIN, y, { width: CW, lineGap: 2 });
      y = doc.y + 14;
    });
  }
  if (guide.elevation_suggestions?.length) {
    if (y > PH - 160) { newPage(doc); y = MARGIN + 20; }
    y = labelTag(doc, 'Sugerencias para elevar la novela', y);
    guide.elevation_suggestions.forEach(s => { y = bulletItem(doc, s, MARGIN, y, CW); });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PAGES — ESTRUCTURA FALTANTE
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const mp = guide.missing_plot;

  if (mp.introduccion) {
    newPage(doc);
    pageHeader(doc, L('sec_intro'), normalizedLang);
    plotSection(doc, L('sec_intro'), mp.introduccion, normalizedLang);
  }

  if (mp.nudo) {
    newPage(doc);
    pageHeader(doc, L('sec_nudo'), normalizedLang);
    plotSection(doc, L('sec_nudo'), mp.nudo, normalizedLang);
  }

  if (mp.desenlace) {
    newPage(doc);
    pageHeader(doc, L('sec_des'), normalizedLang);
    plotSection(doc, L('sec_des'), mp.desenlace, normalizedLang);
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PERSONAJES A DESARROLLAR
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (guide.characters_to_develop.length > 0) {
    newPage(doc);
    y = pageHeader(doc, L('sec_chars'), normalizedLang);

    guide.characters_to_develop.forEach((char, ci) => {
      if (ci > 0 && y > PH - 160) { newPage(doc); y = MARGIN + 20; }

      doc.rect(MARGIN, y, CW, 32).fill(BG);
      doc.rect(MARGIN, y, 3, 32).fill(INK);
      doc.fontSize(14).font('Helvetica-Bold').fillColor(INK)
         .text(char.name, MARGIN + 14, y + 8, { width: CW - 28 });
      y += 36;

      const colW = CW / 2 - 8;
      const curH = Math.max(52, doc.fontSize(9).heightOfString(char.current_state, { width: colW - 20, lineGap: 2 }) + 28);
      const devH = Math.max(52, doc.fontSize(9).heightOfString(char.suggested_development, { width: colW - 20, lineGap: 2 }) + 28);
      const boxH = Math.max(curH, devH);

      doc.rect(MARGIN, y, colW, boxH).fill(BG);
      doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
         .text(L('current_lbl'), MARGIN + 10, y + 8, { characterSpacing: 1 });
      doc.fontSize(9).font('Helvetica').fillColor(DARK)
         .text(char.current_state, MARGIN + 10, y + 20, { width: colW - 20, lineGap: 2 });

      doc.rect(MARGIN + colW + 16, y, colW, boxH).fill(BG);
      doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
         .text(L('develop_lbl'), MARGIN + colW + 26, y + 8, { characterSpacing: 1 });
      doc.fontSize(9).font('Helvetica').fillColor(DARK)
         .text(char.suggested_development, MARGIN + colW + 26, y + 20, { width: colW - 20, lineGap: 2 });

      y += boxH + 12;
      rule(doc, y); y += 14;
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PLAN DE CAPÍTULOS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (guide.chapter_plan.length > 0) {
    newPage(doc);
    y = pageHeader(doc, L('sec_plan'), normalizedLang);

    guide.chapter_plan.forEach((ch) => {
      // Each developed chapter is substantial → give it room.
      if (y > PH - 260) { newPage(doc); y = MARGIN + 20; }

      // Chapter header
      const chH = 32;
      doc.rect(MARGIN, y, CW, chH).fill(BG);
      doc.rect(MARGIN, y, 3, chH).fill(INK);
      doc.fontSize(7).font('Helvetica-Bold').fillColor(LIGHT)
         .text(`CAP. ${ch.number}`, MARGIN + 12, y + 6, { width: 40 });
      doc.fontSize(12).font('Helvetica-Bold').fillColor(INK)
         .text(ch.title, MARGIN + 54, y + 8, { width: CW - 130 });
      doc.fontSize(8).font('Helvetica').fillColor(GRAY)
         .text(`~${ch.word_target.toLocaleString()} ${L('ch_target')}`, MARGIN + CW - 90, y + 11, { width: 80, align: 'right' });
      y += chH + 10;

      // Summary — the detailed development of the chapter (the heart)
      if (ch.summary) {
        doc.fontSize(10.5).font('Helvetica').fillColor(INK)
           .text(ch.summary, MARGIN, y, { width: CW, lineGap: 3, align: 'justify' });
        y = doc.y + 10;
      }

      // Purpose
      if (ch.purpose) {
        y = labelTag(doc, L('ch_purpose'), y);
        doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
           .text(ch.purpose, MARGIN, y, { width: CW, lineGap: 2 });
        y = doc.y + 8;
      }

      // Key events
      if (ch.key_events.length > 0) {
        y = labelTag(doc, L('ch_events'), y);
        ch.key_events.forEach(ev => { y = bulletItem(doc, ev, MARGIN, y, CW); });
        y += 4;
      }

      // Scenes
      if (ch.scenes?.length) {
        y = labelTag(doc, 'Escenas', y);
        ch.scenes.forEach(sc => { y = bulletItem(doc, sc, MARGIN, y, CW); });
        y += 4;
      }

      // Turning point + emotional arc
      if (ch.turning_point) {
        y = labelTag(doc, 'Giro', y);
        doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
           .text(ch.turning_point, MARGIN, y, { width: CW, lineGap: 2 });
        y = doc.y + 6;
      }
      if (ch.emotional_arc) {
        y = labelTag(doc, 'Arco emocional', y);
        doc.fontSize(9.5).font('Helvetica-Oblique').fillColor(GRAY)
           .text(ch.emotional_arc, MARGIN, y, { width: CW, lineGap: 2 });
        y = doc.y + 6;
      }

      y = Math.max(y, doc.y) + 10;
      rule(doc, y); y += 14;
    });
  }

  // ━━━ ESCALETA COMPLETA (lo del usuario + lo que añade la herramienta) ━━━━━━━━
  if (guide.escaleta?.length) {
    newPage(doc);
    y = pageHeader(doc, normalizedLang === 'en' ? 'FULL BEAT SHEET' : 'ESCALETA COMPLETA', normalizedLang);
    // % de obra que queda por completar (de completion_map).
    const cmap = guide.completion_map ?? [];
    const missingPct = cmap.length
      ? Math.round(cmap.reduce((s, b) => s + (b.missing * (b.weight / 100)), 0))
      : Math.round((guide.estimated_missing_chapters / Math.max(1, guide.detected_chapters + guide.estimated_missing_chapters)) * 100);
    doc.fontSize(13).font('Helvetica-Bold').fillColor(INK)
       .text(`${normalizedLang === 'en' ? 'Remaining to complete' : 'Queda por completar'}: ${missingPct}%`, MARGIN, y);
    y = doc.y + 4;
    doc.fontSize(9).font('Helvetica').fillColor(GRAY)
       .text(normalizedLang === 'en'
         ? 'The whole skeleton of the work: what you have written and the parts the tool adds.'
         : 'El esqueleto completo de la obra: lo que tienes escrito y los apartados que añade la herramienta.', MARGIN, y, { width: CW });
    y = doc.y + 12;
    guide.escaleta.forEach(b => {
      if (y > PH - 60) { newPage(doc); y = MARGIN + 20; }
      const isNew = b.origin === 'a completar';
      doc.rect(MARGIN, y + 3, 3, 3).fillColor(isNew ? '#1A1A1A' : '#BBBBBB').fill();
      doc.fontSize(6.5).font('Helvetica-Bold').fillColor(isNew ? INK : LIGHT)
         .text(isNew ? (normalizedLang === 'en' ? 'TOOL' : 'AÑADE') : (normalizedLang === 'en' ? 'YOURS' : 'TUYO'), MARGIN + 10, y, { width: 36 });
      doc.fontSize(9).font('Helvetica').fillColor(isNew ? DARK : GRAY)
         .text(b.beat, MARGIN + 50, y, { width: CW - 50, lineGap: 1.5 });
      y = doc.y + 7;
    });
  }

  // ━━━ VALORACIÓN PROFESIONAL ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  const pa = guide.professional_assessment;
  if (pa) {
    newPage(doc);
    y = pageHeader(doc, normalizedLang === 'en' ? 'PROFESSIONAL ASSESSMENT' : 'VALORACIÓN PROFESIONAL', normalizedLang);
    const rows: [string, string | undefined][] = [
      ['Clímax y resolución', pa.climax_resolution], ['Suspense, anticipación y payoff', pa.suspense_payoff],
      ['Motivos recurrentes y símbolos', pa.recurring_motifs], ['Uso del tiempo', pa.time_handling],
      ['Descripción vs acción vs diálogo', pa.prose_balance], ['Figuras retóricas y recursos', pa.literary_devices],
      ['Originalidad', pa.originality], ['Coherencia interna', pa.internal_coherence],
      ['Impacto emocional e intelectual', pa.impact], ['Valor artístico, literario y comercial', pa.value],
    ];
    for (const [lab, val] of rows) {
      if (!val) continue;
      if (y > PH - 90) { newPage(doc); y = MARGIN + 20; }
      y = labelTag(doc, lab, y);
      doc.fontSize(9.5).font('Helvetica').fillColor(DARK).text(val, MARGIN, y, { width: CW, lineGap: 2 });
      y = doc.y + 8;
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // MECÁNICAS + IDEAS EXTRA
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  newPage(doc);
  y = pageHeader(doc, L('sec_mech'), normalizedLang);

  guide.mechanics_to_preserve.forEach(m => {
    y = bulletItem(doc, m, MARGIN, y, CW);
  });

  if (guide.extra_ideas.length > 0) {
    y = Math.max(y, doc.y) + 16;
    if (y > PH - 160) { newPage(doc); y = MARGIN + 20; }
    rule(doc, y); y += 16;

    y = pageHeader(doc, L('sec_extra'), normalizedLang);

    guide.extra_ideas.forEach((idea, i) => {
      if (y > PH - 80) { newPage(doc); y = MARGIN + 20; }
      const cardH = Math.max(48, doc.fontSize(10).heightOfString(idea, { width: CW - 56, lineGap: 2 }) + 20);
      doc.rect(MARGIN, y, CW, cardH).fill(BG);
      doc.rect(MARGIN, y, 3, cardH).fill(INK);
      doc.fontSize(18).font('Helvetica-Bold').fillColor(RULE)
         .text(String(i + 1).padStart(2, '0'), MARGIN + 8, y + (cardH / 2) - 12, { width: 32 });
      doc.fontSize(10).font('Helvetica').fillColor(DARK)
         .text(idea, MARGIN + 44, y + 10, { width: CW - 56, lineGap: 2 });
      y += cardH + 10;
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // DRAMATIC ARCHITECTURE
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (guide.mckee_analysis) {
    const mk = guide.mckee_analysis;
    newPage(doc);
    y = pageHeader(doc, 'Dramatic Architecture', normalizedLang,
      'Structural depth analysis of your manuscript');

    // Central premise — accent block
    if (mk.controlling_idea_suggested) {
      const ciText = `"${mk.controlling_idea_suggested}"`;
      const ciH = Math.max(60, doc.fontSize(11).heightOfString(ciText, { width: CW - 32 }) + 28);
      doc.rect(MARGIN, y, CW, ciH).fill(INK);
      doc.rect(MARGIN, y, 3, ciH).fill(WHITE);
      doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
         .text('CENTRAL PREMISE', MARGIN + 14, y + 10, { characterSpacing: 1.6 });
      doc.fontSize(11).font('Helvetica-Oblique').fillColor(WHITE)
         .text(ciText, MARGIN + 14, y + 24, { width: CW - 28, lineGap: 3 });
      y += ciH + 16;
    }

    // Dramatic gap
    if (mk.story_gap_diagnosis) {
      y = labelTag(doc, 'The Dramatic Gap', y);
      doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
         .text(mk.story_gap_diagnosis, MARGIN, y, { width: CW, lineGap: 2.5 });
      y = doc.y + 14;
    }

    // Structure written vs. missing — two columns
    const halfW = (CW - 12) / 2;
    if ((mk.commandments_present?.length ?? 0) > 0 || (mk.commandments_missing?.length ?? 0) > 0) {
      if (y > PH - 160) { newPage(doc); y = MARGIN + 20; }
      const lx = MARGIN;
      const rx = MARGIN + halfW + 12;
      const startY = y;

      y = labelTag(doc, '✓ Dramatic Structure Present', startY);
      (mk.commandments_present ?? []).forEach(c => {
        y = bulletItem(doc, c, lx, y, halfW, GREEN);
      });
      const leftEndY = y;

      let ry = labelTag(doc, '✗ Still to Write', startY);
      (mk.commandments_missing ?? []).forEach(c => {
        ry = bulletItem(doc, c, rx, ry, halfW);
      });

      y = Math.max(leftEndY, ry) + 16;
    }

    // Value shifts already present
    if ((mk.turning_points_written?.length ?? 0) > 0) {
      if (y > PH - 100) { newPage(doc); y = MARGIN + 20; }
      y = labelTag(doc, 'Key Moments Already Written', y);
      (mk.turning_points_written ?? []).forEach(tp => {
        y = bulletItem(doc, tp, MARGIN, y, CW, GREEN);
      });
      y = Math.max(y, doc.y) + 10;
    }

    // Value shifts still needed
    if ((mk.turning_points_needed?.length ?? 0) > 0) {
      if (y > PH - 100) { newPage(doc); y = MARGIN + 20; }
      y = labelTag(doc, 'Key Moments Still to Write', y);
      (mk.turning_points_needed ?? []).forEach((tp, i) => {
        if (y > PH - 60) { newPage(doc); y = MARGIN + 20; }
        const cardH = Math.max(44, doc.fontSize(9.5).heightOfString(tp, { width: CW - 56, lineGap: 2 }) + 20);
        doc.rect(MARGIN, y, CW, cardH).fill(BG);
        doc.rect(MARGIN, y, 3, cardH).fill(INK);
        doc.fontSize(16).font('Helvetica-Bold').fillColor(RULE)
           .text(String(i + 1).padStart(2, '0'), MARGIN + 8, y + (cardH / 2) - 10, { width: 28 });
        doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
           .text(tp, MARGIN + 40, y + 10, { width: CW - 52, lineGap: 2 });
        y += cardH + 8;
      });
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // BACK COVER
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  doc.addPage();
  doc.rect(0, 0, PW, PH).fill(WHITE);
  doc.rect(0, 0, PW, 0.75).fill(RULE);

  if (logoFull) {
    try { doc.image(readFileSync(logoFull), PW / 2 - 60, PH / 2 - 80, { width: 120 }); } catch { /* */ }
  } else {
    doc.fontSize(28).font('Helvetica-Bold').fillColor(INK)
       .text('FILMLINK', 0, PH / 2 - 40, { width: PW, align: 'center' });
  }

  doc.fontSize(11).font('Helvetica').fillColor(GRAY)
     .text(L('tagline'), 0, PH / 2 + 60, { width: PW, align: 'center' });
  doc.fontSize(9).font('Helvetica').fillColor(LIGHT)
     .text(L('tagline2'), 0, PH / 2 + 82, { width: PW, align: 'center' });
  doc.rect(0, PH - 0.75, PW, 0.75).fill(RULE);

  doc.end();
  await done;
  return outputPath;
}
