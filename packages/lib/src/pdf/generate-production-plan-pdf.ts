/**
 * generate-production-plan-pdf.ts — ~30-32 page "Production Bible — Budget &
 * Schedule" for the Production Planner tool. Executive summary, assumptions,
 * three-scenario budget with per-category notes, financial analysis, full
 * production timeline (phases + weekly tables), detailed shooting plan with
 * sample call sheets, team & risk matrix, annexes.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { ProductionPlan } from '@/lib/lenses/cinema/production-plan';
import { materialize } from '@/lib/pipeline/generation-phase';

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
  y = ensure(d, y, Math.min(h, 120) + 8); d.fillColor(color).text(t, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 }); return d.y + 9;
}
function lblPara(d: PDFKit.PDFDocument, l: string, t: string, y: number): number {
  if (!t) return y; d.fontSize(9.5).font('Helvetica'); const h = d.heightOfString(t, { width: CW, lineGap: 2.5 });
  y = ensure(d, y, Math.min(h, 90) + 18); d.fontSize(6.5).font('Helvetica-Bold').fillColor(LIGHT).text(l.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1 });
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
  y = ensure(d, y, h + 64); d.fillColor(INK).text(t, MARGIN, y, { width: CW }); return d.y + 4;
}
/** Simple 3-column scenario row: label + Low/Realistic/Premium values. */
function scenarioRow(d: PDFKit.PDFDocument, name: string, low: string, real: string, prem: string, y: number, bold = false): number {
  const colW = (CW - 170) / 3;
  y = ensure(d, y, 26);
  d.fontSize(8.5).font(bold ? 'Helvetica-Bold' : 'Helvetica').fillColor(bold ? INK : DARK)
    .text(name, MARGIN, y, { width: 165 });
  const rowY = y;
  d.fontSize(8.5).font(bold ? 'Helvetica-Bold' : 'Helvetica')
    .fillColor(GRAY).text(low,  MARGIN + 170,            rowY, { width: colW - 6 })
    .fillColor(DARK).text(real, MARGIN + 170 + colW,     rowY, { width: colW - 6 })
    .fillColor(GRAY).text(prem, MARGIN + 170 + colW * 2, rowY, { width: colW - 6 });
  const bottom = Math.max(d.y, rowY + 12);
  d.rect(MARGIN, bottom + 3, CW, 0.3).fill(RULE);
  return bottom + 8;
}

export async function generateProductionPlanPdf(pp: ProductionPlan, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  pp = materialize(pp);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-prodplan.pdf`);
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
  const rows = (items: { period?: string; day?: string; task?: string; location?: string; detail?: string; scenes?: string; crew?: string; notes?: string }[], y0: number): number => {
    let y = y0;
    for (const r of items ?? []) {
      const head = [r.period ?? r.day, r.task ?? r.location].filter(Boolean).join(' · ');
      const body = [r.detail, r.scenes && `Scenes: ${r.scenes}`, r.crew && `Crew: ${r.crew}`, r.notes].filter(Boolean).join(' — ');
      y = lblPara(doc, head || '·', body || '—', y);
    }
    return y;
  };

  // ── COVER ────────────────────────────────────────────────────────────────────
  doc.addPage(); let y = MTOP;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), MARGIN, y, { height: 26 }); } catch { /* */ } }
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('PRODUCTION BIBLE — BUDGET & SCHEDULE', PW - MARGIN - 260, y + 6, { width: 260, align: 'right', characterSpacing: 1 });
  y += 110;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(pp.title || 'Production plan', MARGIN, y, { width: CW }); y = doc.y + 10;
  doc.fontSize(11).font('Helvetica').fillColor(GRAY).text(pp.format ?? '', MARGIN, y, { width: CW }); y = doc.y + 16;
  y = divider(doc, y); y += 16;

  // Executive summary on the cover spread
  y = label(doc, 'Executive summary', y);
  y = lblPara(doc, 'Total budget (realistic scenario)', pp.executive_summary?.total_budget_realistic ?? '', y);
  y = lblPara(doc, 'Shoot duration', pp.executive_summary?.shoot_duration ?? '', y);
  y = bullets(doc, 'Key locations', pp.executive_summary?.key_locations ?? [], y);
  y = lblPara(doc, 'Viability verdict', pp.executive_summary?.viability ?? '', y);
  y = bullets(doc, 'Project highlights', pp.executive_summary?.highlights ?? [], y);
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('Three-scenario budget, full schedule and shooting plan. Generated by filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── Supuestos e inputs ───────────────────────────────────────────────────────
  y = section('Assumptions and inputs', 'What you declared and what was assumed');
  for (const a of pp.assumptions ?? []) y = lblPara(doc, `${a.input} — ${a.value}`, a.implication, y);

  // ── Presupuesto detallado ────────────────────────────────────────────────────
  y = section('Detailed budget', 'Three comparative scenarios: Low · Realistic · Premium');
  y = para(doc, pp.budget?.scenarios_note ?? '', y, 9.5, GRAY);
  y = scenarioRow(doc, 'CATEGORY', 'LOW', 'REALISTIC', 'PREMIUM', y, true);
  for (const c of pp.budget?.categories ?? []) y = scenarioRow(doc, c.category, c.low, c.realistic, c.premium, y);
  y = scenarioRow(doc, 'GRAND TOTAL', pp.budget?.totals?.low ?? '', pp.budget?.totals?.realistic ?? '', pp.budget?.totals?.premium ?? '', y, true);
  y = para(doc, pp.budget?.totals?.vat_note ?? '', y, 9, GRAY);
  y = heading(doc, 'Notes and savings per category', y, 12);
  for (const c of pp.budget?.categories ?? []) {
    y = lblPara(doc, c.category, c.note, y);
    if (c.savings) y = lblPara(doc, 'Possible savings', c.savings, y);
    y += 2;
  }

  // ── Análisis financiero ──────────────────────────────────────────────────────
  y = section('Financial analysis', 'Available vs estimated, gap and financing');
  y = lblPara(doc, 'Available vs estimated', pp.financial?.available_vs_estimated ?? '', y);
  y = lblPara(doc, 'Funding gap', pp.financial?.funding_gap ?? '', y);
  y = heading(doc, 'Recommended funding sources', y, 12);
  for (const f of pp.financial?.funding_sources ?? []) y = lblPara(doc, f.source, f.fit, y);
  y = lblPara(doc, 'ROI projection (approx., comps-based)', pp.financial?.roi_projection ?? '', y);

  // ── Cronograma completo ──────────────────────────────────────────────────────
  y = section('Full production schedule', 'From development to premiere');
  y = heading(doc, 'Overall timeline', y, 12);
  for (const t of pp.timeline?.overview ?? []) y = lblPara(doc, `${t.phase} · ${t.months}`, t.summary, y);
  y = heading(doc, 'Pre-production — week by week', y, 12);
  y = rows(pp.timeline?.preproduction ?? [], y);
  y = heading(doc, 'Shoot', y, 12);
  y = rows(pp.timeline?.shoot ?? [], y);
  y = heading(doc, 'Post-production', y, 12);
  y = rows(pp.timeline?.postproduction ?? [], y);
  y = heading(doc, 'Festivals and distribution', y, 12);
  y = rows(pp.timeline?.festivals_distribution ?? [], y);

  // ── Plan de rodaje detallado ─────────────────────────────────────────────────
  y = section('Detailed shooting plan', 'Blocks, call sheets and locations');
  y = heading(doc, 'Shooting blocks', y, 12);
  for (const b of pp.shooting_plan?.blocks ?? []) y = lblPara(doc, `${b.block} · ${b.locations} · ${b.days}`, b.rationale, y);
  y = heading(doc, 'Sample call sheets (first 3 days)', y, 12);
  for (const cs of pp.shooting_plan?.call_sheets ?? []) {
    y = lblPara(doc, `${cs.day} · ${cs.location} · call ${cs.call_time}`, [`Scenes: ${cs.scenes}`, `Cast/crew: ${cs.cast_crew}`, `Logistics: ${cs.logistics}`].join(' — '), y);
    y += 2;
  }
  y = heading(doc, 'Locations plan', y, 12);
  for (const l of pp.shooting_plan?.locations_plan ?? []) y = lblPara(doc, `${l.primary} → alt: ${l.alternative}`, l.note, y);

  // ── Equipo y riesgos ─────────────────────────────────────────────────────────
  y = section('Recommended team and risk matrix', 'Who with, and against what');
  y = heading(doc, 'Key crew profiles', y, 12);
  for (const t of pp.team_risks?.team ?? []) y = lblPara(doc, `${t.role} · joins at ${t.when}`, t.profile, y);
  y = heading(doc, 'Risk matrix', y, 12);
  for (const r of pp.team_risks?.risk_matrix ?? []) y = lblPara(doc, `${r.risk} · probability ${r.probability} · impact ${r.impact}`, r.mitigation, y);

  // ── Anexos ───────────────────────────────────────────────────────────────────
  y = section('Annexes', 'Next steps, glossary and methodology');
  y = bullets(doc, 'Next-steps checklist', pp.annexes?.next_steps ?? [], y);
  y = heading(doc, 'Production glossary', y, 12);
  for (const g of pp.annexes?.glossary ?? []) y = lblPara(doc, g.term, g.meaning, y);
  y = heading(doc, 'Methodology and transparency note', y, 11);
  y = para(doc, pp.annexes?.methodology ?? '', y, 9.5, GRAY);
  y = para(doc, 'The figures in this document are AI estimates over industry ranges: validate them with a line producer before committing financing.', y, 9.5, GRAY);

  doc.end();
  await done;
  return out;
}
