/**
 * generate-world-encyclopedia-pdf.ts — 25-30 page editorial PDF for the
 * "Encyclopedia of Worlds" worldbuilding bible. Same minimalist flowing layout
 * as the film-dossier report. Each domain opens on its own page; the coherence
 * report closes the document with its honest transparency note.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { WorldEncyclopedia } from '@/lib/lenses/world-encyclopedia';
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

export async function generateWorldEncyclopediaPdf(enc: WorldEncyclopedia, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  enc = materialize(enc);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-worldbible.pdf`);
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
  const named = (items: { name: string; description: string }[] | undefined, y: number): number => {
    for (const it of items ?? []) y = lblPara(doc, it.name, it.description, y);
    return y;
  };

  // ── COVER ────────────────────────────────────────────────────────────────────
  doc.addPage(); let y = MTOP;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), MARGIN, y, { height: 26 }); } catch { /* */ } }
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('ENCICLOPEDIA DE MUNDO', PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });
  y += 120;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(enc.world_name || 'Enciclopedia de Mundo', MARGIN, y, { width: CW }); y = doc.y + 12;
  if (enc.one_line) { doc.fontSize(13).font('Helvetica-Oblique').fillColor(GRAY).text(enc.one_line, MARGIN, y, { width: CW }); y = doc.y + 26; }
  y = divider(doc, y); y += 14;
  if (enc.overview) { y = label(doc, 'Panorama', y); y = para(doc, enc.overview, y, 11); }
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('Biblia de mundo estructurada + reporte de coherencia. Generado por filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── Magia / Tecnología ─────────────────────────────────────────────────────────
  y = section('Magia y tecnología', 'El sistema y sus reglas');
  y = para(doc, enc.magic_tech?.summary ?? '', y);
  y = bullets(doc, 'Reglas', enc.magic_tech?.rules ?? [], y);
  y = bullets(doc, 'Límites', enc.magic_tech?.limits ?? [], y);
  y = lblPara(doc, 'Coste / precio', enc.magic_tech?.costs ?? '', y);

  // ── Política y poder ────────────────────────────────────────────────────────────
  y = section('Política y poder', 'Facciones, instituciones y tensiones');
  y = para(doc, enc.politics?.summary ?? '', y);
  y = named(enc.politics?.powers, y);
  y = lblPara(doc, 'Conflictos centrales', enc.politics?.conflicts ?? '', y);

  // ── Geografía y clima ───────────────────────────────────────────────────────────
  y = section('Geografía y clima', 'La forma del mundo');
  y = para(doc, enc.geography?.summary ?? '', y);
  y = named(enc.geography?.regions, y);
  y = lblPara(doc, 'Clima y entorno', enc.geography?.climate ?? '', y);

  // ── Cultura y sociedad ──────────────────────────────────────────────────────────
  y = section('Cultura y sociedad', 'Pueblos, costumbres, creencias');
  y = para(doc, enc.culture?.summary ?? '', y);
  y = named(enc.culture?.peoples, y);
  y = lblPara(doc, 'Costumbres y vida diaria', enc.culture?.customs ?? '', y);
  y = lblPara(doc, 'Religión y mitos', enc.culture?.religion ?? '', y);
  y = lblPara(doc, 'Lengua y nomenclatura', enc.culture?.language_notes ?? '', y);

  // ── Historia y cronología ───────────────────────────────────────────────────────
  y = section('Historia y cronología', 'El arco del mundo en el tiempo');
  y = para(doc, enc.history?.summary ?? '', y);
  for (const era of enc.history?.timeline ?? []) y = lblPara(doc, era.era, era.events, y);

  // ── Reporte de coherencia ───────────────────────────────────────────────────────
  y = section('Reporte de coherencia', 'Inconsistencias y huecos lógicos identificables');
  const c = enc.coherence;
  if (!c?.contradictions?.length && !c?.gaps?.length) {
    y = para(doc, 'No se detectaron contradicciones ni huecos lógicos necesarios en las notas aportadas.', y);
  } else {
    y = heading(doc, 'Contradicciones detectadas', y, 12);
    if (!c.contradictions?.length) y = para(doc, 'Ninguna.', y);
    for (const ct of c.contradictions ?? []) {
      y = lblPara(doc, `${ct.area} · ${ct.severity}`, ct.description, y);
      y = lblPara(doc, 'Fuentes en conflicto', ct.sources, y);
      y = lblPara(doc, 'Sugerencia', ct.suggestion, y);
      y += 4;
    }
    y = heading(doc, 'Huecos lógicos identificados', y, 12);
    if (!c.gaps?.length) y = para(doc, 'Ninguno.', y);
    for (const g of c.gaps ?? []) {
      y = lblPara(doc, g.area, g.question, y);
      y = lblPara(doc, 'Por qué importa', g.why_matters, y);
      y += 4;
    }
  }
  // Honest transparency note (identifiable vs non-identifiable gaps).
  y = heading(doc, 'Nota de transparencia', y, 11);
  y = para(doc, c?.note ?? '', y, 9.5, GRAY);

  doc.end();
  await done;
  return out;
}
