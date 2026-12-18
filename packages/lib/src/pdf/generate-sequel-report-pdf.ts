/**
 * generate-sequel-report-pdf.ts — editorial PDF for the "Sequel Creator" report
 * (~40 pages in sequel mode, ~60 in trilogy mode). Same minimalist flowing
 * layout as the world-encyclopedia report. Each module opens on its own page;
 * the mandatory quality filter closes the document; trilogy projections get one
 * chapter per route.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { SequelReport, KeyBeat, QualityCheck, TrilogyPart } from '@/lib/lenses/sequel-architect';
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

export async function generateSequelReportPdf(rep: SequelReport, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  rep = materialize(rep);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-sequelreport.pdf`);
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
  // Causal beat sheet: each beat followed by the consequence that forces the next.
  const beatSheet = (beatsList: KeyBeat[] | undefined, y: number): number => {
    if (!beatsList?.length) return y;
    y = label(doc, 'Escaleta causal', y);
    beatsList.forEach((b, i) => {
      y = bullet(doc, `${i + 1}. ${b.beat}`, y);
      if (b.therefore) {
        // "»" instead of "→": standard Helvetica has no arrow glyph.
        doc.fontSize(9).font('Helvetica-Oblique');
        const h = doc.heightOfString(`» ${b.therefore}`, { width: CW - 32, lineGap: 2.5 });
        y = ensure(doc, y, h + 6);
        doc.fillColor(GRAY).text(`» ${b.therefore}`, MARGIN + 32, y, { width: CW - 32, align: 'justify', lineGap: 2.5 });
        y = doc.y + 6;
      }
    });
    return y + 6;
  };
  const trilogyPart = (partLabel: string, p: TrilogyPart | undefined, y: number): number => {
    if (!p) return y;
    y = heading(doc, `${partLabel} — ${p.title ?? ''}`, y, 12);
    y = lblPara(doc, 'Motor', p.premise ?? '', y);
    y = lblPara(doc, 'Viaje del protagonista', p.protagonist_journey ?? '', y);
    y = beatSheet(p.key_beats, y);
    y = lblPara(doc, 'Final (irreversible)', p.ending ?? '', y);
    return y + 6;
  };

  // ── COVER ────────────────────────────────────────────────────────────────────
  doc.addPage(); let y = MTOP;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), MARGIN, y, { height: 26 }); } catch { /* */ } }
  const modeTag = rep.mode === 'trilogy' ? 'PROYECCIÓN DE TRILOGÍA' : 'INFORME DE SECUELA';
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text(modeTag, PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });
  y += 120;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(rep.source_title || 'Creador de continuaciones', MARGIN, y, { width: CW }); y = doc.y + 12;
  if (rep.one_line) { doc.fontSize(13).font('Helvetica-Oblique').fillColor(GRAY).text(rep.one_line, MARGIN, y, { width: CW }); y = doc.y + 26; }
  y = divider(doc, y); y += 14;
  y = label(doc, 'El principio de diseño', y);
  y = para(doc, 'El objetivo no es "hacerlo más grande", sino "hacerlo más profundo". Este informe desarrolla la continuación desde tres perspectivas arquitectónicas, evitando la escalada artificial del blockbuster comercial, y somete cada propuesta a un filtro de calidad obligatorio.', y, 11);
  if (rep.author_focus) { y = lblPara(doc, 'Enfoque solicitado por el autor', rep.author_focus, y); }
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('Arquitectura de continuaciones + filtro de calidad. Generado por filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── El núcleo de la obra ─────────────────────────────────────────────────────
  const c = rep.core;
  y = section('El núcleo de la obra original', 'Lo que toda continuación inteligente debe respetar');
  y = para(doc, c?.synopsis_with_ending ?? '', y);
  y = lblPara(doc, 'Protagonista y arco', `${c?.protagonist_name ?? ''} — ${c?.protagonist_arc ?? ''}`, y);
  y = lblPara(doc, 'La habilidad aprendida', c?.learned_skill ?? '', y);
  y = lblPara(doc, 'La victoria y su precio', c?.victory_and_price ?? '', y);
  y = bullets(doc, 'Deudas morales abiertas', c?.moral_debts ?? [], y);
  y = lblPara(doc, 'La tesis de la obra', c?.thesis ?? '', y);
  y = lblPara(doc, 'Firma estilística (el ADN invisible)', c?.stylistic_signature ?? '', y);
  y = lblPara(doc, 'Reglas del mundo', c?.world_rules ?? '', y);
  y = bullets(doc, 'Zonas ciegas del original', c?.blind_spots ?? [], y);

  // ── Módulo 1: continuación directa ───────────────────────────────────────────
  const m1 = rep.module_direct;
  y = section('Módulo 1 — La continuación directa', 'Mismos personajes, misma esencia: la victoria anterior tuvo un precio');
  y = para(doc, m1?.premise ?? '', y);
  y = lblPara(doc, 'Motor de conflicto (el gatillo)', m1?.trigger ?? '', y);
  y = lblPara(doc, 'Evolución, no reinicio', m1?.protagonist_evolution ?? '', y);
  y = lblPara(doc, 'Sus virtudes se vuelven sus defectos', m1?.virtues_become_flaws ?? '', y);
  if (m1?.antagonist) {
    y = heading(doc, `El antagonista perfecto — ${m1.antagonist.name ?? ''}`, y, 12);
    y = lblPara(doc, 'Lo que representa', m1.antagonist.represents ?? '', y);
    y = lblPara(doc, 'Por qué tiene razón moralmente', m1.antagonist.why_morally_right ?? '', y);
  }
  y = lblPara(doc, 'Escalada emocional e intelectual', m1?.emotional_escalation ?? '', y);
  y = beatSheet(m1?.key_beats, y);
  y = lblPara(doc, 'Cliché destruido: la escalada de amenaza', m1?.cliche_destroyed ?? '', y);

  // ── Módulo 2: expansión de universo ──────────────────────────────────────────
  const m2 = rep.module_spinoff;
  y = section('Módulo 2 — Expansión de universo / Spin-off', 'Distintos personajes, mismas reglas: cambiar la lente');
  y = para(doc, m2?.premise ?? '', y);
  y = lblPara(doc, 'Motor de conflicto (el daño colateral)', m2?.trigger ?? '', y);
  if (m2?.genre_shift) {
    y = lblPara(doc, 'Cambio de género narrativo', `De ${m2.genre_shift.from ?? ''} a ${m2.genre_shift.to ?? ''}. ${m2.genre_shift.why ?? ''}`, y);
  }
  y = heading(doc, 'La antítesis del héroe anterior', y, 12);
  for (const p of m2?.new_protagonists ?? []) {
    y = lblPara(doc, p.name, p.description, y);
    y = lblPara(doc, 'Antítesis de', p.antithesis_of, y);
    y += 4;
  }
  y = lblPara(doc, 'Conexión con la obra original', m2?.connection_to_original ?? '', y);
  y = beatSheet(m2?.key_beats, y);
  y = lblPara(doc, 'Cliché destruido: el héroe de marca blanca', m2?.cliche_destroyed ?? '', y);

  // ── Módulo 3: sucesora espiritual ────────────────────────────────────────────
  const m3 = rep.module_spiritual;
  y = section('Módulo 3 — Continuación alternativa / Sucesora espiritual', 'Otro contexto, misma alma: la disección de la tesis');
  y = para(doc, m3?.premise ?? '', y);
  y = lblPara(doc, 'La tesis atacada (deconstrucción)', m3?.thesis_attacked ?? '', y);
  y = lblPara(doc, 'El nuevo laboratorio', m3?.new_context ?? '', y);
  y = lblPara(doc, 'El ADN invisible (firma estilística intacta)', m3?.stylistic_dna ?? '', y);
  y = heading(doc, 'El reflejo oscuro', y, 12);
  for (const p of m3?.dark_mirror_characters ?? []) {
    y = lblPara(doc, p.name, p.description, y);
    y = lblPara(doc, 'Dilema paralelo', p.parallel_dilemma, y);
    y += 4;
  }
  y = beatSheet(m3?.key_beats, y);
  y = lblPara(doc, 'Cliché destruido: el multiverso superficial', m3?.cliche_destroyed ?? '', y);

  // ── Proyecciones de trilogía ─────────────────────────────────────────────────
  rep.projections?.forEach((proj, i) => {
    y = section(`Proyección ${i + 1} — ${proj.route_name ?? ''}`, 'Ruta de trilogía: de la segunda a la tercera parte');
    y = para(doc, proj.logline ?? '', y, 11);
    y = lblPara(doc, 'Módulo que la impulsa', proj.based_on_module ?? '', y);
    y = trilogyPart('Segunda parte', proj.part_two, y);
    y = trilogyPart('Tercera parte', proj.part_three, y);
    y = lblPara(doc, 'Qué gana esta ruta', proj.why_this_route ?? '', y);
    y = lblPara(doc, 'Riesgos', proj.risks ?? '', y);
  });

  // ── Filtro de calidad obligatorio ────────────────────────────────────────────
  y = section('Filtro de calidad obligatorio', 'Irreversibilidad · Causalidad estricta · La razón del villano');
  const test = (name: string, t: QualityCheck['irreversibility'], yy: number): number => {
    if (!t) return yy;
    return lblPara(doc, `${name} · ${t.passes ? 'Aprobada' : 'Suspendida'}`, t.analysis ?? '', yy);
  };
  for (const q of rep.quality ?? []) {
    y = heading(doc, `${q.module} — ${q.verdict === 'aprobado' ? 'APROBADO' : 'RECHAZADO'}`, y, 12);
    y = test('Prueba de la irreversibilidad', q.irreversibility, y);
    y = test('Prueba de la causalidad ("por lo tanto…")', q.causality, y);
    y = test('Prueba de la razón del villano', q.villain_reason, y);
    y = bullets(doc, 'Reparaciones propuestas', q.fixes ?? [], y);
    y += 6;
  }
  y = heading(doc, 'Nota final', y, 11);
  y = para(doc, rep.closing_note ?? '', y, 9.5, GRAY);

  doc.end();
  await done;
  return out;
}
