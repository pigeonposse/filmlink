/**
 * generate-screenplay-deep-pdf.ts — minimalist flowing PDF for the in-depth
 * screenplay analysis. No boxes, no charts; clean editorial layout with margins.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { ScreenplayDeepReport } from '@/lib/lenses/cinema/screenplay-deep';
import { tensionAreaChart, chapterBarChart, actBalanceChart } from './charts';
import { materialize } from '@/lib/pipeline/generation-phase';

/** Normalise an act label to I / II / III. */
function actIndex(label: string): number {
  const s = (label || '').toLowerCase();
  if (/(\b3\b|iii|tercer|third|tres)/.test(s)) return 2;
  if (/(\b2\b|ii|segund|second|dos|medio|mid)/.test(s)) return 1;
  return 0;
}

const INK = '#1A1A1A', DARK = '#333', GRAY = '#666', LIGHT = '#999', RULE = '#E5E5E5';
const PW = 595.28, PH = 841.89, MARGIN = 56, MTOP = 70, MBOT = 64, CW = PW - MARGIN * 2;
const CB = PH - MBOT;

function pipe(doc: PDFKit.PDFDocument, p: string): Promise<void> {
  return new Promise((res, rej) => { const s = createWriteStream(p); doc.pipe(s); s.on('finish', res); s.on('error', rej); doc.on('error', rej); });
}
function ensure(d: PDFKit.PDFDocument, y: number, need = 60): number { return y + need > CB ? (d.addPage(), MTOP) : y; }
function divider(d: PDFKit.PDFDocument, y: number): number { d.rect(MARGIN, y, CW, 0.4).fill(RULE); return y + 1; }
function label(d: PDFKit.PDFDocument, t: string, y: number): number {
  y = ensure(d, y, 22); d.fontSize(7).font('Helvetica').fillColor(LIGHT).text(t.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1.3 }); return d.y + 5;
}
function para(d: PDFKit.PDFDocument, t: string, y: number, size = 10.5, color = DARK): number {
  if (!t) return y; d.fontSize(size).font('Helvetica'); const h = d.heightOfString(t, { width: CW, lineGap: 3 });
  y = ensure(d, y, h + 8); d.fillColor(color).text(t, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 }); return d.y + 9;
}
function lblPara(d: PDFKit.PDFDocument, l: string, t: string, y: number): number {
  if (!t) return y; d.fontSize(9.5).font('Helvetica'); const h = d.heightOfString(t, { width: CW, lineGap: 2.5 });
  y = ensure(d, y, h + 18); d.fontSize(6.5).font('Helvetica-Bold').fillColor(LIGHT).text(l.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1 });
  y = d.y + 3; d.fontSize(9.5).font('Helvetica').fillColor(DARK).text(t, MARGIN, y, { width: CW, align: 'justify', lineGap: 2.5 }); return d.y + 8;
}
function bullet(d: PDFKit.PDFDocument, t: string, y: number): number {
  if (!t) return y; d.fontSize(9.5).font('Helvetica'); const h = d.heightOfString(t, { width: CW - 16, lineGap: 2.5 });
  y = ensure(d, y, h + 7); d.fillColor(GRAY).text('—', MARGIN, y, { width: 12 }); d.fillColor(DARK).text(t, MARGIN + 16, y, { width: CW - 16, align: 'justify', lineGap: 2.5 }); return d.y + 6;
}
function bullets(d: PDFKit.PDFDocument, l: string, items: string[], y: number): number {
  if (!items?.length) return y; y = label(d, l, y); for (const it of items) y = bullet(d, it, y); return y + 6;
}
function heading(d: PDFKit.PDFDocument, t: string, y: number, size = 13): number {
  if (!t) return y; d.fontSize(size).font('Helvetica-Bold'); const h = d.heightOfString(t, { width: CW });
  y = ensure(d, y, h + 64); d.fillColor(INK).text(t, MARGIN, y, { width: CW }); return d.y + 4;  // reserve body → no orphan heading
}

export async function generateScreenplayDeepPdf(report: ScreenplayDeepReport, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  report = materialize(report);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-analysis.pdf`);
  const logo = (() => { const a = assetPath('logo-full.png'); const b = assetPath('logo-full.png'); return existsSync(a) ? a : b; })();

  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const done = pipe(doc, out);
  const stamp = () => doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('FILMLINK', PW - MARGIN - 180, 30, { width: 180, align: 'right', characterSpacing: 0.8 });
  const section = (title: string, sub?: string): number => {
    doc.addPage(); stamp(); let y = MTOP;
    doc.fontSize(21).font('Helvetica-Bold').fillColor(INK).text(title, MARGIN, y, { width: CW }); y = doc.y + 3;
    if (sub) { doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text(sub, MARGIN, y, { width: CW }); y = doc.y; }
    y += 10; y = divider(doc, y); return y + 14;
  };

  // COVER
  doc.addPage(); let y = MTOP;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), MARGIN, y, { height: 26 }); } catch { /* */ } }
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('ANÁLISIS DE GUION', PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });
  y += 84;
  doc.fontSize(28).font('Helvetica-Bold').fillColor(INK).text('Análisis de Guion', MARGIN, y, { width: CW }); y = doc.y + 6;
  doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text(filename, MARGIN, y, { width: CW }); y = doc.y + 26;
  doc.fontSize(62).font('Helvetica-Bold').fillColor(INK).text(String(report.overall_score), MARGIN, y);
  const numW = doc.widthOfString(String(report.overall_score)); const an = doc.y;
  doc.fontSize(13).font('Helvetica').fillColor(LIGHT).text('/ 100', MARGIN + numW + 10, an - 26);
  y = an + 18; y = divider(doc, y); y += 14;
  if (report.logline) { y = label(doc, 'Logline', y); y = para(doc, report.logline, y, 12); }

  // DIAGNOSIS
  y = section('Diagnóstico', 'Radiografía del guion');
  y = lblPara(doc, 'Qué funciona', report.diagnosis.what_works, y);
  y = lblPara(doc, 'Problema principal', report.diagnosis.core_problem, y);
  y = lblPara(doc, 'Dirección de la reescritura', report.diagnosis.rewrite_direction, y);

  // SEQUENCES (the bulk)
  if (report.sequences?.length) {
    y = section('Análisis Escena por Escena', 'Función dramática, poder y ritmo de cada secuencia');
    report.sequences.forEach((s, i) => {
      if (i > 0) { y = ensure(doc, y, 28); y = divider(doc, y); y += 10; }
      y = heading(doc, s.title || `Secuencia ${i + 1}`, y, 12);
      doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT)
        .text(`${s.act} · pp. ${s.pages} · peso ${s.weight}/100 · ${(s.verdict || '').toUpperCase()}`, MARGIN, y, { characterSpacing: 0.5 });
      y = doc.y + 5;
      y = para(doc, s.summary, y, 10);
      y = lblPara(doc, 'Función dramática', s.dramatic_function, y);
      y = lblPara(doc, 'Información nueva', s.new_information, y);
      y = lblPara(doc, 'Cambio de poder', s.power_shift, y);
      y = lblPara(doc, 'Ritmo', s.pacing, y);
      y += 2;
    });
  }

  // CHARACTERS
  if (report.characters?.length) {
    y = section('Fichas de Personaje', 'Psicología, contradicción y arco');
    report.characters.forEach((c, i) => {
      if (i > 0) { y = ensure(doc, y, 28); y = divider(doc, y); y += 10; }
      y = heading(doc, c.name, y, 14);
      if (c.role) { doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT).text(c.role.toUpperCase(), MARGIN, y, { characterSpacing: 1 }); y = doc.y + 6; }
      y = lblPara(doc, 'Psicología', c.psychology, y);
      y = lblPara(doc, 'Contradicción interna', c.contradiction, y);
      y = lblPara(doc, 'Coherencia', c.coherence, y);
      y = lblPara(doc, 'Arco', c.arc, y);
      y = lblPara(doc, 'Relaciones', c.relationships, y);
      y += 2;
    });
  }
  if (report.relationship_map?.length) {
    y = section('Mapa de Relaciones', 'Dinámicas y conflictos entre personajes');
    for (const e of report.relationship_map) y = bullet(doc, `${e.from} ↔ ${e.to}: ${e.dynamic}`, y);
  }

  // DIALOGUE
  if (report.dialogue && (report.dialogue.assessment || report.dialogue.notes?.length)) {
    y = section('Diálogo y Subtexto', 'Voz, naturalidad y segundas lecturas');
    y = para(doc, report.dialogue.assessment, y);
    (report.dialogue.notes ?? []).forEach((n, i) => {
      if (i > 0) { y += 2; }
      if (n.excerpt) { doc.fontSize(9.5).font('Helvetica-Oblique').fillColor(INK); const h = doc.heightOfString(`“${n.excerpt}”`, { width: CW, lineGap: 2 }); y = ensure(doc, y, h + 8); doc.text(`“${n.excerpt}”`, MARGIN, y, { width: CW, lineGap: 2 }); y = doc.y + 4; }
      y = lblPara(doc, 'Problema', n.issue, y);
      y = lblPara(doc, 'Solución', n.fix, y);
    });
  }

  // THEME
  if (report.theme && (report.theme.thesis || report.theme.tone)) {
    y = section('Tema, Tono y Simbología', 'La tesis de la obra');
    y = lblPara(doc, 'Tesis', report.theme.thesis, y);
    y = lblPara(doc, 'Tono', report.theme.tone, y);
    y = lblPara(doc, 'Simbología', report.theme.symbology, y);
    y = lblPara(doc, 'Coherencia temática', report.theme.coherence, y);
  }

  // WEIGHTS — now VISUAL (attention curve, plot-weight bars, sequence power, act balance)
  if (report.plot_weights?.length || report.attention_map?.length || report.sequences?.length) {
    y = section('Pesos de Trama y Atención', 'Distribución visual del peso dramático');

    // Attention level across the script (the "nivel de atención" over reading).
    if (report.attention_map?.length >= 2) {
      y = label(doc, 'Nivel de atención a lo largo del guion', y);
      y = ensure(doc, y, 140);
      y = tensionAreaChart(doc, MARGIN, y, CW, 110, report.attention_map.map(p => p.weight), {
        xStartLabel: report.attention_map[0]?.label, xEndLabel: report.attention_map[report.attention_map.length - 1]?.label,
      });
      y += 6;
    }

    // Plot threads and their balance (the "niveles de tramas y equilibrios").
    if (report.plot_weights?.length) {
      y = label(doc, 'Peso de cada trama', y);
      y = ensure(doc, y, 140);
      y = chapterBarChart(doc, MARGIN, y, CW, 110, report.plot_weights.map(p => ({ label: p.label, value: p.weight })));
      y += 6;
    }

    // Dramatic power per sequence + balance across the three acts.
    if (report.sequences?.length) {
      y = label(doc, 'Potencia dramática por secuencia', y);
      y = ensure(doc, y, 130);
      y = chapterBarChart(doc, MARGIN, y, CW, 100, report.sequences.map((s, i) => ({ label: `${i + 1}`, value: s.weight ?? 0 })), { yMax: 100 });
      y += 6;

      const actAgg = [0, 1, 2].map(ai => {
        const seq = report.sequences.filter(s => actIndex(s.act) === ai);
        const intensity = seq.length ? seq.reduce((a, s) => a + (s.weight ?? 0), 0) / seq.length : 0;
        return { label: `Acto ${['I', 'II', 'III'][ai]}`, intensity, count: seq.length };
      });
      if (actAgg.some(a => a.count > 0)) {
        y = label(doc, 'Equilibrio de los tres actos', y);
        y = ensure(doc, y, 170);
        y = actBalanceChart(doc, MARGIN, y, CW, 100, actAgg, { unit: 'secuencias' });
      }
    }
  }

  // REWRITE + LISTS
  if (report.rewrite_proposals?.length) {
    y = section('Propuestas de Reescritura', 'Cómo arreglarlo, no solo qué falla');
    report.rewrite_proposals.forEach((r, i) => { y = ensure(doc, y, 50); doc.fontSize(10.5).font('Helvetica-Bold').fillColor(INK).text(`${i + 1}. ${r.problem}`, MARGIN, y, { width: CW }); y = doc.y + 2; y = para(doc, r.proposal, y, 9.5, GRAY); });
  }
  if (report.standout_elements?.length || report.improvements?.length) {
    y = section('Elementos y Mejoras', 'Qué proteger y qué corregir');
    y = bullets(doc, 'Elementos destacables', report.standout_elements ?? [], y);
    y = bullets(doc, 'A mejorar', report.improvements ?? [], y);
  }

  // ELEVATION — targeted "how to strengthen the weak points"
  if (report.elevation_plan?.points?.length) {
    y = section('Cómo Potenciar tu Guion', 'Recomendaciones concretas para elevar los puntos más flojos');
    if (report.elevation_plan.summary) y = para(doc, report.elevation_plan.summary, y);
    report.elevation_plan.points.forEach((pt, i) => {
      if (i > 0) { y = ensure(doc, y, 30); y = divider(doc, y); y += 10; }
      y = heading(doc, pt.location, y, 12);
      const tag = [String(pt.priority || '').toUpperCase(), pt.technique].filter(Boolean).join(' · ');
      if (tag) { doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text(tag.toUpperCase(), MARGIN, y, { characterSpacing: 0.8 }); y = doc.y + 5; }
      if (pt.issue) y = para(doc, pt.issue, y, 9.5, GRAY);
      y = lblPara(doc, 'Recomendación', pt.recommendation, y);
    });
  }

  // PROFESSIONAL ASSESSMENT
  const pa = report.professional_assessment;
  if (pa) {
    y = section('Valoración Profesional', 'Las dimensiones críticas del guion, evaluadas en profundidad');
    const rows: [string, string | undefined][] = [
      ['Clímax y resolución', pa.climax_resolution], ['Suspense, anticipación y payoff', pa.suspense_payoff],
      ['Motivos recurrentes y símbolos', pa.recurring_motifs], ['Uso del tiempo', pa.time_handling],
      ['Descripción vs acción vs diálogo', pa.prose_balance], ['Figuras retóricas y recursos', pa.literary_devices],
      ['Originalidad', pa.originality], ['Coherencia interna', pa.internal_coherence],
      ['Impacto emocional e intelectual', pa.impact], ['Valor artístico, literario y comercial', pa.value],
    ];
    for (const [lab, val] of rows) if (val) y = lblPara(doc, lab, val, y);
    if (pa.scores) {
      y = label(doc, 'Puntuaciones (0-100)', y);
      y = ensure(doc, y, 130);
      y = chapterBarChart(doc, MARGIN, y, CW, 100, [
        { label: 'Originalidad', value: pa.scores.originality ?? 0 },
        { label: 'Coherencia',   value: pa.scores.coherence   ?? 0 },
        { label: 'Impacto',      value: pa.scores.impact      ?? 0 },
        { label: 'Comercial',    value: pa.scores.commercial  ?? 0 },
      ], { yMax: 100 });
    }
  }

  // BACK
  doc.addPage(); const cy = PH / 2;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), (PW - 150) / 2, cy - 20, { width: 150 }); } catch { /* */ } }
  doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text('Análisis de guion con IA', MARGIN, cy + 30, { width: CW, align: 'center' });
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('filmlink.pigeonposse.com', MARGIN, cy + 46, { width: CW, align: 'center' });

  doc.end(); await done; return out;
}
