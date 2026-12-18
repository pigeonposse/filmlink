/**
 * generate-poem-analysis-pdf.ts — Filmlink Poem Analysis PDF
 *
 * Professional, MONOCHROME (pure black & white) poetry-collection report.
 *
 * Design rules (per product feedback):
 *   • Logo at 50% size.
 *   • Every page carries a running header: "filmlink.pigeonposse.com" + generation date.
 *   • Cover stats are STACKED (label over value, one per row) — nothing wraps
 *     across columns.
 *   • NO colour anywhere — graded greys only.
 *   • NO appendix / no duplicate full-text dump / no sparse filler charts.
 *   • ONE DEDICATED PAGE per poem (close reading).
 *   • Labels localised to the document language (es/en).
 *   • Continuous flow with managed page breaks → no blank pages.
 */

import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import type { PoemCollectionAnalysis, PoemDetail } from '@/lib/services/poem-analysis';
import { materialize } from '@/lib/pipeline/generation-phase';

// ── Monochrome palette ────────────────────────────────────────────────────────
const C = {
  ink:     '#111111',
  dark:    '#333333',
  mid:     '#555555',
  light:   '#8a8a8a',
  faint:   '#b5b5b5',
  border:  '#e2e2e2',
  surface: '#f5f5f5',
  white:   '#ffffff',
};
// graded greys for bars (dark → light)
const GREYS = ['#1a1a1a', '#2f2f2f', '#454545', '#5b5b5b', '#727272', '#8a8a8a', '#a2a2a2'];

// ── A4 ────────────────────────────────────────────────────────────────────────
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const ML = 56;
const MR = 56;
const BODY_W = PAGE_W - ML - MR;
const TOP = 60;          // first content baseline (below the running header)
const BOTTOM_LIMIT = 56; // bottom margin for the footer

const logoPath = assetPath('logo-full.png');

// ── Localisation ──────────────────────────────────────────────────────────────
type Labels = Record<string, string>;
const LABELS: Record<string, Labels> = {
  en: {
    report: 'POETRY ANALYSIS REPORT', by: 'by', poems: 'POEMS', date: 'DATE', type: 'TYPE',
    tone: 'TONE', execSummary: 'Executive Summary', profile: 'General Profile',
    strengthsMain: 'Main Strengths', themes: 'Central Themes', axes: 'Quantitative Axes',
    formal: 'Formal & Technical', meter: 'Meter', rhythm: 'Rhythm', rhyme: 'Rhyme Scheme',
    sound: 'Sound Resources', imagery: 'Image & Linguistic Density', metaphor: 'Metaphor Quality',
    originality: 'Originality of Images', symbols: 'Symbolic Elements', synesthesia: 'Synesthesia',
    emotional: 'Emotional & Thematic', domEmotions: 'Dominant Emotions', layers: 'Layers of Meaning',
    readerEffect: 'Reader Effect', voice: 'Poetic Voice & Originality', authenticity: 'AUTHENTICITY',
    voiceSing: 'Voice Singularity', risk: 'Risk Taking', sw: 'Strengths & Weaknesses',
    strengths: 'STRENGTHS', weaknesses: 'WEAKNESSES', suggestions: 'Improvement Suggestions',
    comparative: 'Comparative Analysis', movement: 'Literary Movement', similarPoets: 'Similar Poets',
    conclusion: 'Conclusion & Potential', artistic: 'Artistic Value', pubPotential: 'Publication Potential',
    innovation: 'INNOVATION', globalScore: 'GLOBAL SCORE', perPoem: 'Poem-by-Poem Analysis',
    poem: 'POEM', reading: 'Reading', symbolism: 'Symbolism', references: 'Echoes & References',
    evokes: 'What It Evokes', form: 'Form', keyImages: 'Key Images', stdLines: 'Standout Lines',
    strength: 'Strength', improve: 'To Improve', order: 'Recommended Reading Order',
    orderRationale: 'The Logic of This Sequence',
    page: 'Page', tagline: 'AI tools for serious writers.',
  },
  es: {
    report: 'INFORME DE ANÁLISIS POÉTICO', by: 'por', poems: 'POEMAS', date: 'FECHA', type: 'TIPO',
    tone: 'TONO', execSummary: 'Resumen Ejecutivo', profile: 'Perfil General',
    strengthsMain: 'Fortalezas Principales', themes: 'Temas Centrales', axes: 'Ejes Cuantitativos',
    formal: 'Análisis Formal y Técnico', meter: 'Métrica', rhythm: 'Ritmo', rhyme: 'Esquema de Rima',
    sound: 'Recursos Sonoros', imagery: 'Imagen y Densidad Lingüística', metaphor: 'Calidad de la Metáfora',
    originality: 'Originalidad de las Imágenes', symbols: 'Elementos Simbólicos', synesthesia: 'Sinestesia',
    emotional: 'Emocional y Temático', domEmotions: 'Emociones Dominantes', layers: 'Capas de Significado',
    readerEffect: 'Efecto en el Lector', voice: 'Voz Poética y Originalidad', authenticity: 'AUTENTICIDAD',
    voiceSing: 'Singularidad de la Voz', risk: 'Riesgo Asumido', sw: 'Fortalezas y Debilidades',
    strengths: 'FORTALEZAS', weaknesses: 'DEBILIDADES', suggestions: 'Sugerencias de Mejora',
    comparative: 'Análisis Comparativo', movement: 'Movimiento Literario', similarPoets: 'Poetas Afines',
    conclusion: 'Conclusión y Potencial', artistic: 'Valor Artístico', pubPotential: 'Potencial de Publicación',
    innovation: 'INNOVACIÓN', globalScore: 'PUNTUACIÓN GLOBAL', perPoem: 'Análisis Poema a Poema',
    poem: 'POEMA', reading: 'Lectura', symbolism: 'Simbolismo', references: 'Ecos y Referencias',
    evokes: 'Qué Evoca', form: 'Forma', keyImages: 'Imágenes Clave', stdLines: 'Versos Destacados',
    strength: 'Fortaleza', improve: 'A Mejorar', order: 'Orden de Lectura Recomendado',
    orderRationale: 'La Lógica de Esta Secuencia',
    page: 'Página', tagline: 'Herramientas de IA para escritores serios.',
  },
};
const REC_LABELS: Record<string, Record<string, string>> = {
  en: { publish: 'PUBLISH', polish: 'POLISH', experiment: 'EXPERIMENT', develop: 'DEVELOP' },
  es: { publish: 'PUBLICAR', polish: 'PULIR', experiment: 'EXPERIMENTAR', develop: 'DESARROLLAR' },
};

// ── Low-level helpers ─────────────────────────────────────────────────────────

function pipeToFile(doc: PDFKit.PDFDocument, path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = createWriteStream(path);
    doc.pipe(s);
    s.on('finish', resolve);
    s.on('error', reject);
    doc.on('error', reject);
  });
}

function rule(doc: PDFKit.PDFDocument, y: number, color = C.border, x = ML, width = BODY_W) {
  doc.moveTo(x, y).lineTo(x + width, y).strokeColor(color).lineWidth(0.5).stroke();
}

// ── PDF generator ──────────────────────────────────────────────────────────────

export async function generatePoemAnalysisPdf(
  analysis: PoemCollectionAnalysis,
  outputDir: string,
  outputName?: string,
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  analysis = materialize(analysis);
  mkdirSync(outputDir, { recursive: true });
  const name = outputName ?? `poem-analysis-${Date.now()}`;
  const outputPath = join(outputDir, `${name}.pdf`);

  const lang = (analysis.language && LABELS[analysis.language]) ? analysis.language : 'en';
  const L = LABELS[lang];
  const REC = REC_LABELS[lang] ?? REC_LABELS.en;
  // An empty date means "no date" (used by the sample documents, which are not real runs).
  const dateStr = analysis.analysis_date ?? '';
  const runLabel = `${analysis.collection_title}`;

  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const done = pipeToFile(doc, outputPath);

  let pageNum = 0;

  // ── Page chrome ──────────────────────────────────────────────────────────────
  function addRawPage() {
    doc.addPage({ size: [PAGE_W, PAGE_H], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  }
  function runningHeader() {
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.light)
      .text('filmlink.pigeonposse.com', ML, 26, { lineBreak: false, characterSpacing: 0.5 });
    doc.font('Helvetica').fontSize(7.5).fillColor(C.light)
      .text(dateStr, ML, 26, { width: BODY_W, align: 'right', lineBreak: false });
    rule(doc, 42);
  }
  function footer() {
    const y = PAGE_H - 40;
    rule(doc, y - 6);
    doc.font('Helvetica').fontSize(7.5).fillColor(C.faint)
      .text(runLabel, ML, y, { width: BODY_W * 0.7, ellipsis: true, lineBreak: false });
    doc.font('Helvetica').fontSize(7.5).fillColor(C.faint)
      .text(`${L.page} ${pageNum}`, ML, y, { width: BODY_W, align: 'right', lineBreak: false });
  }
  /** Start a fresh content page (footer on the previous one is caller's job). */
  function newPage(): number {
    addRawPage(); pageNum++;
    runningHeader();
    return TOP;
  }
  /** Break to a new page if `needed` px don't fit; draws footer + header. */
  function brk(y: number, needed = 120): number {
    if (y > PAGE_H - BOTTOM_LIMIT - needed) {
      footer();
      return newPage();
    }
    return y;
  }

  // ── Content helpers ──────────────────────────────────────────────────────────
  function sectionHeader(title: string, y: number): number {
    rule(doc, y);
    y += 12;
    doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink)
      .text(title.toUpperCase(), ML, y, { characterSpacing: 1.1 });
    return doc.y + 12;
  }
  function tag(text: string, y: number): number {
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.light)
      .text(text.toUpperCase(), ML, y, { characterSpacing: 1.2 });
    return doc.y + 5;
  }
  // Long text blocks are JUSTIFIED on both sides by default (pass left:true to opt out).
  function para(text: string, y: number, opts: { size?: number; color?: string; left?: boolean; italic?: boolean } = {}): number {
    doc.font(opts.italic ? 'Helvetica-Oblique' : 'Helvetica').fontSize(opts.size ?? 9.5).fillColor(opts.color ?? C.dark)
      .text(text || '—', ML, y, { width: BODY_W, lineGap: 2.5, align: opts.left ? 'left' : 'justify' });
    return doc.y + 8;
  }
  /** Label + justified value, skipped entirely when the value is empty (no lonely "—"). */
  function field(label: string, value: string, y: number, opts: { size?: number; color?: string; italic?: boolean } = {}): number {
    if (!value || !value.trim()) return y;
    y = brk(y, 60);
    y = tag(label, y);
    return para(value, y, opts);
  }
  /** Label + a "·"-joined list (for SHORT tags), skipped when empty. */
  function fieldList(label: string, arr: string[], y: number): number {
    const items = (arr ?? []).filter(s => s && s.trim());
    if (!items.length) return y;
    y = brk(y, 50);
    y = tag(label, y);
    return para(items.join('   ·   '), y, { size: 9.5, color: C.dark });
  }
  /** Label + each item on its own bullet line (for LONG items like references). */
  function fieldBullets(label: string, arr: string[], y: number): number {
    const items = (arr ?? []).filter(s => s && s.trim());
    if (!items.length) return y;
    y = brk(y, 50);
    y = tag(label, y);
    items.forEach(it => {
      y = brk(y, 30);
      doc.circle(ML + 3, y + 5.5, 1.8).fillColor(C.mid).fill();
      doc.font('Helvetica').fontSize(9.5).fillColor(C.dark)
        .text(it, ML + 13, y, { width: BODY_W - 13, lineGap: 2, align: 'justify' });
      y = doc.y + 5;
    });
    return y + 3;
  }
  function bullet(text: string, y: number): number {
    doc.circle(ML + 3, y + 5.5, 2).fillColor(C.mid).fill();
    doc.font('Helvetica').fontSize(9.5).fillColor(C.dark)
      .text(text, ML + 13, y, { width: BODY_W - 13, lineGap: 2 });
    return doc.y + 5;
  }
  function scoreChip(score: number, x: number, y: number, size = 46): void {
    doc.roundedRect(x, y, size, size, 4).strokeColor(C.ink).lineWidth(0.75).stroke();
    doc.font('Helvetica-Bold').fontSize(19).fillColor(C.ink)
      .text(String(Math.round(score)), x, y + 11, { width: size, align: 'center', lineBreak: false });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // COVER
  // ═══════════════════════════════════════════════════════════════════════════
  addRawPage(); pageNum++;
  doc.rect(0, 0, PAGE_W, 2).fillColor(C.ink).fill();

  // Logo at 50% (was height 32 → now 16)
  let logoOk = false;
  try {
    if (existsSync(logoPath)) { doc.image(readFileSync(logoPath), ML, 30, { height: 16 }); logoOk = true; }
  } catch { /* non-fatal */ }
  if (!logoOk) {
    doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink).text('filmlink.pigeonposse.com', ML, 30);
  }
  // web + date + report type, top-right
  doc.font('Helvetica').fontSize(7.5).fillColor(C.light)
    .text(dateStr ? `filmlink.pigeonposse.com   ·   ${dateStr}` : 'filmlink.pigeonposse.com', ML, 30, { width: BODY_W, align: 'right', lineBreak: false });
  doc.font('Helvetica').fontSize(7).fillColor(C.faint)
    .text(L.report, ML, 42, { width: BODY_W, align: 'right', characterSpacing: 1.4, lineBreak: false });

  let y = 80;
  doc.moveTo(ML, y).lineTo(PAGE_W - MR, y).strokeColor(C.ink).lineWidth(0.75).stroke();
  y += 26;

  // Title (left, bounded) + score (right)
  doc.font('Helvetica-Bold').fontSize(30).fillColor(C.ink)
    .text(analysis.collection_title, ML, y, { width: BODY_W - 110 });
  const titleBottom = doc.y;
  doc.font('Helvetica-Bold').fontSize(30).fillColor(C.ink)
    .text(`${analysis.global_score} / 100`, PAGE_W - MR - 170, y + 8, { width: 170, align: 'right', lineBreak: false });

  y = Math.max(titleBottom, y + 60) + 6;
  if (analysis.poet_name && analysis.poet_name !== 'Unknown') {
    doc.font('Helvetica').fontSize(11).fillColor(C.mid).text(`${L.by} ${analysis.poet_name}`, ML, y);
    y = doc.y + 6;
  }

  y += 10;
  rule(doc, y); y += 14;

  // STACKED stats (label : value, one per row — nothing crosses columns)
  const stats = [
    { label: L.poems, value: String(analysis.poem_count) },
    ...(dateStr ? [{ label: L.date, value: dateStr }] : []),
    { label: L.type, value: analysis.poetry_type || '—' },
    { label: L.tone, value: analysis.dominant_tone || '—' },
  ];
  stats.forEach(s => {
    doc.font('Helvetica-Bold').fontSize(7).fillColor(C.light)
      .text(s.label, ML, y + 2, { width: 90, characterSpacing: 1, lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink)
      .text(s.value, ML + 100, y, { width: BODY_W - 100 });
    y = doc.y + 9;
  });

  y += 6; rule(doc, y); y += 16;
  if (analysis.executive_summary) {
    doc.font('Helvetica-Oblique').fontSize(10.5).fillColor(C.mid)
      .text(analysis.executive_summary, ML, y, { width: BODY_W, lineGap: 3.5 });
  }
  doc.moveTo(ML, PAGE_H - 44).lineTo(ML + 70, PAGE_H - 44).strokeColor(C.ink).lineWidth(1.5).stroke();

  // ═══════════════════════════════════════════════════════════════════════════
  // BODY — continuous flow (no forced blank pages)
  // ═══════════════════════════════════════════════════════════════════════════
  y = newPage();

  // Executive Summary + strengths
  y = sectionHeader(L.execSummary, y);
  y = para(analysis.executive_summary, y, { size: 10.5 });
  if (analysis.main_strengths.length) {
    y = tag(L.strengthsMain, y);
    analysis.main_strengths.forEach(s => { y = brk(y, 40); y = bullet(s, y); });
    y += 6;
  }

  // General profile (type / tone / themes)
  y = brk(y, 160);
  y = sectionHeader(L.profile, y);
  doc.font('Helvetica-Bold').fontSize(7).fillColor(C.light).text(L.type, ML, y, { width: 90, lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(analysis.poetry_type, ML + 100, y - 1, { width: BODY_W - 100 });
  y = doc.y + 8;
  doc.font('Helvetica-Bold').fontSize(7).fillColor(C.light).text(L.tone, ML, y, { width: 90, lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(analysis.dominant_tone, ML + 100, y - 1, { width: BODY_W - 100 });
  y = doc.y + 12;
  if (analysis.central_themes.length) {
    y = tag(L.themes, y);
    y = para(analysis.central_themes.join('  ·  '), y, { size: 10, color: C.dark });
  }

  // Quantitative axes (mono bars)
  y = brk(y, 280);
  y = sectionHeader(L.axes, y);
  const axisList = [
    { key: 'linguistic_density' as const },
    { key: 'musicality' as const },
    { key: 'sensory_imagery' as const },
    { key: 'lyrical_emotion' as const },
    { key: 'narrative' as const },
    { key: 'characters' as const },
    { key: 'structure' as const },
  ];
  const LABEL_W = 150, BAR_MAX = BODY_W - LABEL_W - 44, BAR_H = 9;
  axisList.forEach((ax, i) => {
    const d = analysis.axes[ax.key];
    const sc = d?.score ?? 0;
    doc.font('Helvetica').fontSize(8.5).fillColor(C.mid).text(d?.label || ax.key.replace(/_/g, ' '), ML, y + 1, { width: LABEL_W, lineBreak: false, ellipsis: true });
    const bx = ML + LABEL_W;
    doc.roundedRect(bx, y, BAR_MAX, BAR_H, 2).fillColor(C.border).fill();
    const fw = Math.max(0, Math.min(1, sc / 100)) * BAR_MAX;
    if (fw > 0) doc.roundedRect(bx, y, fw, BAR_H, 2).fillColor(GREYS[i] ?? C.dark).fill();
    doc.font('Helvetica-Bold').fontSize(8).fillColor(C.mid).text(String(sc), bx + BAR_MAX + 6, y, { lineBreak: false });
    y += 22;
  });
  y += 4;
  for (const ax of axisList) {
    const d = analysis.axes[ax.key];
    if (!d?.explanation) continue;
    y = brk(y, 70);
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.ink).text(d.label || ax.key.replace(/_/g, ' '), ML, y);
    y = doc.y + 2;
    y = para(d.explanation, y, { size: 9, color: C.mid });
  }

  // Formal & technical
  y = brk(y, 200);
  y = sectionHeader(L.formal, y);
  y = field(L.meter,  analysis.meter_analysis,  y);
  y = field(L.rhythm, analysis.rhythm_patterns, y);
  y = field(L.rhyme,  analysis.rhyme_scheme,    y);
  if (analysis.sound_resources.length) {
    y = brk(y, 60); y = tag(L.sound, y);
    analysis.sound_resources.forEach(s => { y = brk(y, 36); y = bullet(s, y); });
    y += 6;
  }

  // Image & linguistic density
  y = brk(y, 200);
  y = sectionHeader(L.imagery, y);
  y = field(L.metaphor,    analysis.metaphor_quality,     y);
  y = field(L.originality, analysis.originality_of_images, y);
  if (analysis.symbolic_elements.length) {
    y = brk(y, 60); y = tag(L.symbols, y);
    analysis.symbolic_elements.forEach(se => {
      y = brk(y, 50);
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.ink).text(se.symbol, ML, y, { width: BODY_W });
      y = doc.y + 1;
      y = para(se.meaning, y, { size: 9, color: C.mid });
    });
  }
  if (analysis.synesthesia_examples.length) {
    y = brk(y, 50); y = tag(L.synesthesia, y);
    analysis.synesthesia_examples.forEach(ex => { y = brk(y, 30); y = para(`"${ex}"`, y, { italic: true, color: C.mid, size: 9 }); });
  }

  // Emotional & thematic
  y = brk(y, 200);
  y = sectionHeader(L.emotional, y);
  if (analysis.dominant_emotions.length) {
    y = tag(L.domEmotions, y);
    const EBAR = BODY_W - 170 - 36;
    analysis.dominant_emotions.forEach((de, i) => {
      y = brk(y, 24);
      doc.font('Helvetica').fontSize(8.5).fillColor(C.mid).text(de.emotion, ML, y + 1, { width: 165, lineBreak: false, ellipsis: true });
      const bx = ML + 170;
      doc.roundedRect(bx, y, EBAR, 9, 2).fillColor(C.border).fill();
      const fw = (de.percentage / 100) * EBAR;
      if (fw > 0) doc.roundedRect(bx, y, fw, 9, 2).fillColor(GREYS[i % GREYS.length]).fill();
      doc.font('Helvetica-Bold').fontSize(8).fillColor(C.mid).text(`${de.percentage}%`, bx + EBAR + 6, y, { lineBreak: false });
      y += 17;
    });
    y += 6;
  }
  if (analysis.meaning_layers.length) {
    y = brk(y, 60); y = tag(L.layers, y);
    analysis.meaning_layers.forEach((lyr, i) => { y = brk(y, 36); y = bullet(`${i + 1}. ${lyr}`, y); });
    y += 4;
  }
  if (analysis.reader_effect) { y = brk(y, 60); y = tag(L.readerEffect, y); y = para(analysis.reader_effect, y, { italic: true, color: C.mid }); }

  // Voice & originality
  y = brk(y, 160);
  y = sectionHeader(L.voice, y);
  scoreChip(analysis.authenticity_score * 10, ML, y, 48);
  doc.font('Helvetica').fontSize(6.5).fillColor(C.light).text(L.authenticity, ML, y + 52, { width: 48, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.ink).text(L.voiceSing, ML + 62, y + 2);
  doc.font('Helvetica').fontSize(9.5).fillColor(C.dark).text(analysis.voice_singularity, ML + 62, y + 16, { width: BODY_W - 62, lineGap: 2 });
  y = Math.max(y + 60, doc.y + 10);
  y = tag(L.risk, y); y = para(analysis.risk_taking, y);

  // Strengths & weaknesses (MONO — labelled, no colour)
  y = brk(y, 160);
  y = sectionHeader(L.sw, y);
  if (analysis.strengths.length) {
    doc.font('Helvetica-Bold').fontSize(8).fillColor(C.ink).text(`+ ${L.strengths}`, ML, y, { characterSpacing: 0.8 });
    y = doc.y + 6;
    analysis.strengths.forEach(s => {
      y = brk(y, 44);
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.dark).text(s.point, ML, y, { width: BODY_W });
      y = doc.y + 1;
      if (s.example) y = para(s.example, y, { size: 8.5, italic: true, color: C.light });
      else y += 4;
    });
    y += 6;
  }
  if (analysis.weaknesses.length) {
    y = brk(y, 60);
    doc.font('Helvetica-Bold').fontSize(8).fillColor(C.ink).text(`− ${L.weaknesses}`, ML, y, { characterSpacing: 0.8 });
    y = doc.y + 6;
    analysis.weaknesses.forEach(w => {
      y = brk(y, 44);
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.dark).text(w.point, ML, y, { width: BODY_W });
      y = doc.y + 1;
      if (w.example) y = para(w.example, y, { size: 8.5, italic: true, color: C.light });
      else y += 4;
    });
    y += 6;
  }

  // Suggestions
  y = brk(y, 160);
  y = sectionHeader(L.suggestions, y);
  analysis.suggestions.forEach((sug, i) => {
    y = brk(y, 70);
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(`${i + 1}. ${sug.title}`, ML, y, { width: BODY_W });
    y = doc.y + 2;
    y = para(sug.description, y);
    if (sug.example) y = para(`→ ${sug.example}`, y, { size: 8.5, italic: true, color: C.light });
  });

  // Comparative
  y = brk(y, 160);
  y = sectionHeader(L.comparative, y);
  y = tag(L.movement, y);
  doc.font('Helvetica-Bold').fontSize(12).fillColor(C.ink).text(analysis.literary_movement || '—', ML, y, { width: BODY_W });
  y = doc.y + 12;
  if (analysis.similar_poets.length) {
    y = tag(L.similarPoets, y);
    analysis.similar_poets.forEach(sp => {
      y = brk(y, 50);
      doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(sp.name, ML, y, { width: BODY_W * 0.6, lineBreak: false, continued: false });
      doc.font('Helvetica').fontSize(8).fillColor(C.light).text(sp.movement, ML, y + 1, { width: BODY_W, align: 'right', lineBreak: false });
      y = doc.y + 2;
      y = para(sp.similarity, y, { size: 9, color: C.mid });
    });
  }

  // Conclusion
  y = brk(y, 200);
  y = sectionHeader(L.conclusion, y);
  y = tag(L.artistic, y);
  y = para(analysis.artistic_value, y, { size: 10.5 });
  const recLabel = REC[analysis.recommendation] ?? analysis.recommendation.toUpperCase();
  const recW = doc.font('Helvetica-Bold').fontSize(10).widthOfString(recLabel) + 28;
  doc.roundedRect(ML, y, recW, 22, 4).strokeColor(C.ink).lineWidth(1).stroke();
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(recLabel, ML, y + 6, { width: recW, align: 'center', lineBreak: false, characterSpacing: 1 });
  y += 32;
  y = para(analysis.recommendation_justification, y);
  y = brk(y, 90);
  scoreChip(analysis.innovation_level * 10, ML, y, 54);
  doc.font('Helvetica').fontSize(6.5).fillColor(C.light).text(L.innovation, ML, y + 58, { width: 54, align: 'center' });
  scoreChip(analysis.global_score, ML + 70, y, 54);
  doc.font('Helvetica').fontSize(6.5).fillColor(C.light).text(L.globalScore, ML + 70, y + 58, { width: 54, align: 'center' });
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.ink).text(analysis.publication_potential, ML + 140, y + 4, { width: BODY_W - 140 });
  doc.font('Helvetica').fontSize(9).fillColor(C.mid).text(analysis.publication_justification, ML + 140, y + 20, { width: BODY_W - 140, lineGap: 2 });
  footer();

  // ═══════════════════════════════════════════════════════════════════════════
  // PER-POEM — one dedicated page each
  // ═══════════════════════════════════════════════════════════════════════════
  analysis.per_poem.forEach((p: PoemDetail, i) => {
    let py = newPage();
    doc.font('Helvetica-Bold').fontSize(7).fillColor(C.light)
      .text(`${L.poem} ${String(i + 1).padStart(2, '0')} / ${String(analysis.per_poem.length).padStart(2, '0')}`, ML, py, { characterSpacing: 1.2 });
    py = doc.y + 6;
    doc.font('Helvetica-Bold').fontSize(20).fillColor(C.ink).text(p.title, ML, py, { width: BODY_W - 110 });
    const tBottom = doc.y;
    // Score on ONE line (not stacked): "91 / 100"
    doc.font('Helvetica-Bold').fontSize(16).fillColor(C.ink)
      .text(`${Math.round(p.score)} / 100`, PAGE_W - MR - 110, py + 3, { width: 110, align: 'right', lineBreak: false });
    py = tBottom + 8;
    if (p.one_line) { py = para(p.one_line, py, { italic: true, size: 11, color: C.mid }); }
    rule(doc, py); py += 12;

    py = field(L.reading,    p.reading,   py, { size: 10 });
    py = field(L.symbolism,  p.symbolism, py, { size: 9.5 });
    py = field(L.evokes,     p.evokes,    py, { size: 9.5, italic: true, color: C.mid });
    py = fieldBullets(L.references, p.references, py);
    py = field(L.form,       p.form_note, py, { size: 9.5 });
    py = fieldList(L.keyImages, p.key_images, py);
    py = fieldList(L.themes,    p.themes,     py);
    if (p.standout_lines?.length) {
      py = brk(py, 50); py = tag(L.stdLines, py);
      p.standout_lines.forEach(ln => {
        py = brk(py, 26);
        const startY = py;
        py = para(`   "${ln}"`, py, { italic: true, size: 10, color: C.dark });
        doc.moveTo(ML, startY).lineTo(ML, py - 8).strokeColor(C.ink).lineWidth(1.5).stroke();
      });
    }
    py = field(L.strength, p.strength,    py, { size: 9.5 });
    py = field(L.improve,  p.improvement, py, { size: 9.5 });
    footer();
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // RECOMMENDED ORDER
  // ═══════════════════════════════════════════════════════════════════════════
  if (analysis.recommended_order.length) {
    let oy = newPage();
    oy = sectionHeader(L.order, oy);
    // The reasoning behind the sequence (symbolic / emotional / thematic arc).
    oy = field(L.orderRationale, analysis.reading_order_rationale, oy, { size: 10 });
    oy += 4;
    analysis.recommended_order.forEach((item, i) => {
      oy = brk(oy, 46);
      const num = String(i + 1).padStart(2, '0');
      doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink).text(num, ML, oy, { width: 30, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink).text(item.title, ML + 34, oy, { width: BODY_W - 34 });
      oy = doc.y + 2;
      if (item.reason && item.reason.trim()) {
        doc.font('Helvetica').fontSize(9).fillColor(C.mid).text(item.reason, ML + 34, oy, { width: BODY_W - 34, lineGap: 1.5, align: 'justify' });
        oy = doc.y;
      }
      oy += 10;
    });
    footer();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // BACK COVER (logo at 50% — was width 140 → now 70)
  // ═══════════════════════════════════════════════════════════════════════════
  addRawPage(); pageNum++;
  try {
    if (existsSync(logoPath)) {
      const w = 70;
      doc.image(readFileSync(logoPath), (PAGE_W - w) / 2, PAGE_H / 2 - 24, { width: w });
    }
  } catch { /* non-fatal */ }
  doc.font('Helvetica').fontSize(10.5).fillColor(C.mid).text(L.tagline, 0, PAGE_H / 2 + 18, { width: PAGE_W, align: 'center' });
  doc.font('Helvetica').fontSize(9).fillColor(C.light).text(dateStr ? `filmlink.pigeonposse.com   ·   ${dateStr}` : 'filmlink.pigeonposse.com', 0, PAGE_H / 2 + 36, { width: PAGE_W, align: 'center' });

  doc.end();
  await done;
  return outputPath;
}
