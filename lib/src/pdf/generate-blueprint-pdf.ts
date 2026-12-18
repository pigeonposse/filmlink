/**
 * generate-blueprint-pdf.ts — minimalist PDF for the novel BLUEPRINT
 * (ingredients + chapter plan + plot-weight map). No boxes/charts.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { NovelBlueprint } from '@/lib/novel/novel-blueprint';
import { materialize } from '@/lib/pipeline/generation-phase';

const INK = '#1A1A1A', DARK = '#333', GRAY = '#666', LIGHT = '#999', RULE = '#E5E5E5';
const PW = 595.28, PH = 841.89, MARGIN = 56, MTOP = 70, MBOT = 64, CW = PW - MARGIN * 2, CB = PH - MBOT;

function pipe(d: PDFKit.PDFDocument, p: string): Promise<void> { return new Promise((res, rej) => { const s = createWriteStream(p); d.pipe(s); s.on('finish', res); s.on('error', rej); d.on('error', rej); }); }
function ensure(d: PDFKit.PDFDocument, y: number, need = 60): number { return y + need > CB ? (d.addPage(), MTOP) : y; }
function divider(d: PDFKit.PDFDocument, y: number): number { d.rect(MARGIN, y, CW, 0.4).fill(RULE); return y + 1; }
function label(d: PDFKit.PDFDocument, t: string, y: number): number { y = ensure(d, y, 22); d.fontSize(7).font('Helvetica').fillColor(LIGHT).text(t.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1.3 }); return d.y + 5; }
function para(d: PDFKit.PDFDocument, t: string, y: number, size = 10.5, color = DARK): number { if (!t) return y; d.fontSize(size).font('Helvetica'); const h = d.heightOfString(t, { width: CW, lineGap: 3 }); y = ensure(d, y, h + 8); d.fillColor(color).text(t, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 }); return d.y + 9; }
function lblPara(d: PDFKit.PDFDocument, l: string, t: string, y: number): number { if (!t) return y; d.fontSize(9.5).font('Helvetica'); const h = d.heightOfString(t, { width: CW, lineGap: 2.5 }); y = ensure(d, y, h + 18); d.fontSize(6.5).font('Helvetica-Bold').fillColor(LIGHT).text(l.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1 }); y = d.y + 3; d.fontSize(9.5).font('Helvetica').fillColor(DARK).text(t, MARGIN, y, { width: CW, align: 'justify', lineGap: 2.5 }); return d.y + 8; }
function bullet(d: PDFKit.PDFDocument, t: string, y: number): number { if (!t) return y; d.fontSize(9.5).font('Helvetica'); const h = d.heightOfString(t, { width: CW - 16, lineGap: 2.5 }); y = ensure(d, y, h + 7); d.fillColor(GRAY).text('—', MARGIN, y, { width: 12 }); d.fillColor(DARK).text(t, MARGIN + 16, y, { width: CW - 16, align: 'justify', lineGap: 2.5 }); return d.y + 6; }
function bullets(d: PDFKit.PDFDocument, l: string, items: string[], y: number): number { if (!items?.length) return y; y = label(d, l, y); for (const it of items) y = bullet(d, it, y); return y + 6; }
function heading(d: PDFKit.PDFDocument, t: string, y: number, size = 13): number { if (!t) return y; d.fontSize(size).font('Helvetica-Bold'); const h = d.heightOfString(t, { width: CW }); y = ensure(d, y, h + 64); d.fillColor(INK).text(t, MARGIN, y, { width: CW }); return d.y + 4; }  // reserve body space so a heading never sits alone at the page bottom (no orphan titles)

export async function generateBlueprintPdf(bp: NovelBlueprint, filenameOrId: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  bp = materialize(bp);
  const lang = (bp.language ?? 'es').toLowerCase();
  /** Spanish by default (the tool's original language); English when the blueprint is. */
  const T = (es: string, en: string) => (lang === 'en' ? en : es);
  mkdirSync(outputDir, { recursive: true });
  const safe = filenameOrId.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-analysis.pdf`);
  const logo = (() => { const a = assetPath('logo-full.png'); const b = assetPath('logo-full.png'); return existsSync(a) ? a : b; })();

  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const done = pipe(doc, out);
  const stamp = () => doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('FILMLINK', PW - MARGIN - 180, 30, { width: 180, align: 'right', characterSpacing: 0.8 });
  const section = (title: string, sub: string | undefined, yy: number): number => {
    yy = ensure(doc, yy, 150);
    if (yy > MTOP) yy += 22;
    doc.fontSize(18).font('Helvetica-Bold').fillColor(INK).text(title, MARGIN, yy, { width: CW }); yy = doc.y + 3;
    if (sub) { doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text(sub, MARGIN, yy, { width: CW }); yy = doc.y; }
    yy += 8; yy = divider(doc, yy); return yy + 12;
  };

  // COVER
  doc.addPage(); let y = MTOP;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), MARGIN, y, { height: 26 }); } catch { /* */ } }
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text(T('BLUEPRINT DE NOVELA','NOVEL BLUEPRINT'), PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });
  y += 90;
  doc.fontSize(30).font('Helvetica-Bold').fillColor(INK).text(bp.title || 'Blueprint', MARGIN, y, { width: CW }); y = doc.y + 6;
  doc.fontSize(10).font('Helvetica').fillColor(GRAY).text(bp.genre, MARGIN, y, { width: CW }); y = doc.y + 20;
  y = divider(doc, y); y += 14;
  if (bp.logline) { y = label(doc, 'Logline', y); y = para(doc, bp.logline, y, 12); }
  if (bp.premise) { y = lblPara(doc, T('Premisa','Premise'), bp.premise, y); }

  // SYNOPSIS
  y = section(T('Sinopsis','Synopsis'), T('La historia de un vistazo','The story at a glance'), y);
  y = lblPara(doc, T('Sinopsis corta','Short synopsis'), bp.short_synopsis, y);
  y = lblPara(doc, T('Sinopsis larga','Long synopsis'), bp.long_synopsis, y);
  y = lblPara(doc, T('Qué representa','What it represents'), bp.what_it_represents, y);
  y = lblPara(doc, T('Tono','Tone'), bp.tone, y);
  if (bp.comparable_titles?.length) y = bullets(doc, T('Títulos comparables','Comparable titles'), bp.comparable_titles.map(c => `${c.title} — ${c.author}`), y);

  // CHARACTERS
  if (bp.characters?.length) {
    y = section(T('Personajes','Characters'), T('Los ingredientes humanos','The human ingredients'), y);
    bp.characters.forEach((c, i) => { if (i > 0) { y = ensure(doc, y, 150); y = divider(doc, y); y += 10; } y = heading(doc, c.name, y, 13); if (c.role) { doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT).text(c.role.toUpperCase(), MARGIN, y, { characterSpacing: 1 }); y = doc.y + 6; } y = para(doc, c.description, y, 10); y = lblPara(doc, T('Motivación','Motivation'), c.motivation, y); y = lblPara(doc, T('Arco','Arc'), c.arc, y); y = lblPara(doc, T('Simbolismo','Symbolism'), c.symbolism, y); y += 2; });
  }

  // LOCATIONS
  if (bp.locations?.length) {
    y = section(T('Ubicaciones','Locations'), T('Los espacios del mundo','The spaces of the world'), y);
    bp.locations.forEach((l, i) => { if (i > 0) { y = ensure(doc, y, 150); y = divider(doc, y); y += 10; } y = heading(doc, l.name, y, 12.5); y = para(doc, l.description, y, 10); y = lblPara(doc, T('Atmósfera','Atmosphere'), l.atmosphere, y); y = lblPara(doc, T('Simbolismo','Symbolism'), l.symbolism, y); y += 2; });
  }

  // PLOT & THEMES
  y = section(T('Trama y Temas','Plot & Themes'), T('La columna vertebral','The spine of the story'), y);
  y = lblPara(doc, T('Trama principal','Main plot'), bp.main_plot, y);
  if (bp.subplots?.length) { y = label(doc, T('Subtramas','Subplots'), y); for (const s of bp.subplots) { y = heading(doc, s.name, y, 11); y = para(doc, `${s.description} (${s.ties_to_main})`, y, 9.5, GRAY); } y += 4; }
  if (bp.symbolism?.length) { y = label(doc, T('Simbolismo','Symbolism'), y); for (const s of bp.symbolism) y = bullet(doc, `${s.symbol}: ${s.meaning}`, y); y += 4; }
  y = bullets(doc, T('Temas','Themes'), bp.themes ?? [], y);

  // KEY MOMENTS — the top most impactful beats of the novel
  if (bp.key_moments?.length) {
    y = section(T('Momentos Clave','Key Moments'), T('Los instantes más impactantes de la novela','The most striking moments of the novel'), y);
    bp.key_moments.forEach((m, i) => {
      if (i > 0) { y = ensure(doc, y, 150); y = divider(doc, y); y += 10; }
      y = heading(doc, `${m.title}`, y, 12);
      doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text(`${T('CAPÍTULO','CHAPTER')} ${m.chapter}`, MARGIN, y, { characterSpacing: 1 }); y = doc.y + 6;
      y = para(doc, m.description, y, 10);
      if (m.impact) y = lblPara(doc, T('Por qué impacta','Why it lands'), m.impact, y);
      y += 2;
    });
  }

  // CHAPTER PLAN
  if (bp.chapters?.length) {
    y = section(T('Plan de Capítulos','Chapter Plan'), T(`${bp.chapter_count} capítulos — desarrollados en profundidad`, `${bp.chapter_count} chapters — developed in depth`), y);
    bp.chapters.forEach((c, i) => {
      if (i > 0) { y = ensure(doc, y, 150); y = divider(doc, y); y += 10; }
      y = heading(doc, `${c.number}. ${c.title}`, y, 12);
      y = para(doc, c.summary, y, 10);
      if (c.beats?.length) y = bullets(doc, 'Beats', c.beats, y);
      if (c.turning_point) y = lblPara(doc, T('Giro','Turning point'), c.turning_point, y);
      if (c.purpose) y = lblPara(doc, T('Función','Purpose'), c.purpose, y);
      if (c.hook) y = lblPara(doc, T('Gancho al siguiente','Hook to the next'), c.hook, y);
      y += 2;
    });
  }

  // PLOT-WEIGHT MAP
  if (bp.plot_weight_map?.length) {
    y = section(T('Mapa de Pesos de la Trama','Plot-Weight Map'), T('El equilibrio estructural de la novela','The structural balance of the novel'), y);
    for (const p of bp.plot_weight_map) y = bullet(doc, `${p.element} — ${p.weight}% · ${p.note}`, y);
    if (bp.structure_notes) { y += 4; y = lblPara(doc, T('Notas de estructura','Structure notes'), bp.structure_notes, y); }
  }

  // ESCALETA — sequential beat sheet of the whole novel
  if (bp.escaleta?.length) {
    y = section(T('Escaleta','Beat Sheet'), T('El esqueleto completo de la novela, beat a beat','The complete skeleton of the novel, beat by beat'), y);
    for (const b of bp.escaleta) {
      y = ensure(doc, y, 16);
      const sub = b.beat.startsWith('   ·');
      doc.fontSize(sub ? 8.5 : 9.5).font(sub ? 'Helvetica' : 'Helvetica-Bold').fillColor(sub ? GRAY : DARK)
         .text(b.beat.trim(), MARGIN + (sub ? 16 : 0), y, { width: CW - (sub ? 16 : 0), lineGap: 1.5 });
      y = doc.y + 4;
    }
  }

  // PROFESSIONAL ASSESSMENT
  if (bp.professional_assessment) {
    const pa = bp.professional_assessment;
    y = section(T('Valoración Profesional','Professional Assessment'), T('Las dimensiones críticas de la obra','The work’s critical dimensions'), y);
    const rows: [string, string | undefined][] = [
      [T('Clímax y resolución','Climax & resolution'), pa.climax_resolution], [T('Suspense, anticipación y payoff','Suspense, anticipation & payoff'), pa.suspense_payoff],
      [T('Motivos recurrentes y símbolos','Recurring motifs & symbols'), pa.recurring_motifs], [T('Uso del tiempo','Handling of time'), pa.time_handling],
      [T('Descripción vs acción vs diálogo','Description vs action vs dialogue'), pa.prose_balance], [T('Figuras retóricas y recursos','Rhetorical figures & devices'), pa.literary_devices],
      [T('Originalidad','Originality'), pa.originality], [T('Coherencia interna','Internal coherence'), pa.internal_coherence],
      [T('Impacto emocional e intelectual','Emotional & intellectual impact'), pa.impact], [T('Valor artístico, literario y comercial','Artistic, literary & commercial value'), pa.value],
    ];
    for (const [lab, val] of rows) if (val) y = lblPara(doc, lab, val, y);
  }

  // BACK
  doc.addPage(); const cy = PH / 2;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), (PW - 150) / 2, cy - 20, { width: 150 }); } catch { /* */ } }
  doc.fontSize(9.5).font('Helvetica').fillColor(GRAY).text(T('Tu novela, planificada con IA','Your novel, planned with AI'), MARGIN, cy + 30, { width: CW, align: 'center' });
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('filmlink.pigeonposse.com', MARGIN, cy + 46, { width: CW, align: 'center' });

  doc.end(); await done; return out;
}
