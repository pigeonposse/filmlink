/**
 * charts.ts — lightweight, on-brand vector charts for the analysis PDFs.
 *
 * Pure pdfkit drawing (no AI, no external libs) so the analysis reports can show
 * professional visual sections, not just text. All charts share one minimalist
 * language: light gridlines, ink strokes, a single accent, generous whitespace.
 *
 *   tensionAreaChart   — tension / attention curve across the manuscript
 *   chapterBarChart    — power level per chapter (bars)
 *   actBalanceChart    — plot intensity & balance across the three acts
 *   characterActMatrix — characters' presence/weight across the three acts (dot grid)
 */

const INK = '#1A1A1A', DARK = '#333333', GRAY = '#666666', LIGHT = '#999999';
const RULE = '#E5E5E5', FILL = '#EDEDED', ACCENT = '#1A1A1A';

/** Greyscale by weight: higher value → darker. t in 0..1. */
function greyFor(t: number): string {
  const v = Math.round(190 - Math.max(0, Math.min(1, t)) * 165); // 190 (light) → 25 (dark)
  const h = v.toString(16).padStart(2, '0');
  return `#${h}${h}${h}`;
}

type Doc = PDFKit.PDFDocument;

function gridY(doc: Doc, x: number, y: number, w: number, h: number, divisions: number) {
  for (let i = 0; i <= divisions; i++) {
    const yy = y + (h * i) / divisions;
    doc.moveTo(x, yy).lineTo(x + w, yy).lineWidth(0.4).strokeColor(RULE).stroke();
  }
}

/**
 * Tension / attention curve. `values` are arbitrary-scale numbers (auto-scaled).
 * Marks the highest points so peaks read at a glance.
 * Returns the y just below the chart.
 */
export function tensionAreaChart(
  doc: Doc, x: number, y: number, w: number, h: number,
  values: number[], opts: { xStartLabel?: string; xEndLabel?: string; accent?: string } = {},
): number {
  if (values.length < 2) return y;
  const accent = opts.accent ?? ACCENT;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const px = (i: number) => x + (w * i) / (values.length - 1);
  const py = (v: number) => y + h - ((v - min) / span) * h;

  gridY(doc, x, y, w, h, 4);

  // area fill
  doc.moveTo(px(0), y + h);
  values.forEach((v, i) => doc.lineTo(px(i), py(v)));
  doc.lineTo(px(values.length - 1), y + h).closePath().fillColor(FILL).fill();

  // line
  doc.moveTo(px(0), py(values[0]));
  values.forEach((v, i) => { if (i > 0) doc.lineTo(px(i), py(v)); });
  doc.lineWidth(1.6).strokeColor(INK).stroke();

  // peak markers (top 3 local maxima)
  const peaks = values
    .map((v, i) => ({ v, i }))
    .filter(({ v, i }) => i > 0 && i < values.length - 1 && v >= values[i - 1] && v >= values[i + 1])
    .sort((a, b) => b.v - a.v).slice(0, 3);
  for (const p of peaks) {
    doc.circle(px(p.i), py(p.v), 2.8).fillColor(accent).fill();
  }

  // axis labels
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT);
  if (opts.xStartLabel) doc.text(opts.xStartLabel, x, y + h + 4, { width: w / 2, align: 'left' });
  if (opts.xEndLabel)   doc.text(opts.xEndLabel,   x + w / 2, y + h + 4, { width: w / 2, align: 'right' });
  return y + h + 18;
}

/** Power level per chapter — vertical bars with a baseline and value-driven height. */
export function chapterBarChart(
  doc: Doc, x: number, y: number, w: number, h: number,
  bars: { label: string; value: number }[], opts: { yMax?: number; accent?: string } = {},
): number {
  if (!bars.length) return y;
  const accent = opts.accent ?? ACCENT;
  const yMax = opts.yMax ?? Math.max(...bars.map(b => b.value), 1);
  gridY(doc, x, y, w, h, 4);

  const n = bars.length;
  const slot = w / n;
  const bw = Math.min(slot * 0.62, 26);
  const showEvery = n > 14 ? Math.ceil(n / 14) : 1;

  void accent;
  bars.forEach((b, i) => {
    const bh = Math.max(1, (b.value / yMax) * (h - 12));   // headroom for the value label
    const bx = x + i * slot + (slot - bw) / 2;
    const by = y + h - bh;
    // Greyscale by weight: the higher the value, the darker the bar.
    doc.rect(bx, by, bw, bh).fillColor(greyFor(b.value / yMax)).fill();
    // Value number on top of the bar.
    if (showEvery === 1 || i % showEvery === 0) {
      doc.fontSize(5.6).font('Helvetica-Bold').fillColor(GRAY)
        .text(String(Math.round(b.value)), x + i * slot, Math.max(y, by - 8), { width: slot, align: 'center' });
      doc.fontSize(6).font('Helvetica').fillColor(LIGHT)
        .text(b.label.slice(0, 10), x + i * slot, y + h + 4, { width: slot, align: 'center' });
    }
  });
  return y + h + 16;
}

/**
 * Plot intensity & balance across the three acts: one bar per act (average
 * intensity) with the scene count annotated — shows whether the structure is
 * front/back-loaded or balanced.
 */
export function actBalanceChart(
  doc: Doc, x: number, y: number, w: number, h: number,
  acts: { label: string; intensity: number; count: number }[],
  opts: { accent?: string; unit?: string } = {},
): number {
  if (!acts.length) return y;
  const accent = opts.accent ?? ACCENT;
  const unit = opts.unit ?? 'escenas';
  const yMax = Math.max(...acts.map(a => a.intensity), 1);
  gridY(doc, x, y, w, h, 4);

  void accent;
  const totalInt = acts.reduce((s, a) => s + a.intensity, 0) || 1;
  const slot = w / acts.length;
  const bw = Math.min(slot * 0.5, 80);
  acts.forEach((a, i) => {
    const bh = Math.max(1, (a.intensity / yMax) * (h - 14));   // headroom for the % label
    const bx = x + i * slot + (slot - bw) / 2;
    const by = y + h - bh;
    doc.rect(bx, by, bw, bh).fillColor(greyFor(a.intensity / yMax)).fill();
    // % of the total weight carried by this act + the raw intensity.
    doc.fontSize(7).font('Helvetica-Bold').fillColor(DARK)
      .text(`${Math.round((a.intensity / totalInt) * 100)}%`, x + i * slot, Math.max(y, by - 11), { width: slot, align: 'center' });
    doc.fontSize(8).font('Helvetica-Bold').fillColor(INK)
      .text(a.label, x + i * slot, y + h + 5, { width: slot, align: 'center' });
    doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
      .text(`${a.count} ${unit} · ${Math.round(a.intensity)}/100`, x + i * slot, y + h + 16, { width: slot, align: 'center' });
  });
  return y + h + 30;
}

/**
 * Character presence/weight across the three acts as a dot grid: rows are
 * characters, columns are acts, dot radius encodes presence (0–1). Crossings and
 * imbalances (a character absent from an act) read instantly.
 */
export function characterActMatrix(
  doc: Doc, x: number, y: number, w: number,
  characters: string[], actLabels: string[], matrix: number[][],
  opts: { accent?: string } = {},
): number {
  if (!characters.length || !actLabels.length) return y;
  const accent = opts.accent ?? ACCENT;
  const labelW = Math.min(160, w * 0.42);
  const gridX = x + labelW;
  const gridW = w - labelW;
  const colSlot = gridW / actLabels.length;
  const rowH = 20;
  const maxR = Math.min(8, rowH * 0.42);

  // column headers
  actLabels.forEach((a, c) => {
    doc.fontSize(7.5).font('Helvetica-Bold').fillColor(GRAY)
      .text(a, gridX + c * colSlot, y, { width: colSlot, align: 'center' });
  });
  let yy = y + 16;

  characters.forEach((name, r) => {
    doc.fontSize(8.5).font('Helvetica').fillColor(DARK)
      .text(name.slice(0, 28), x, yy + rowH / 2 - 5, { width: labelW - 8, align: 'left' });
    // faint connecting line across the acts (the character's "thread")
    doc.moveTo(gridX + colSlot / 2, yy + rowH / 2)
       .lineTo(gridX + gridW - colSlot / 2, yy + rowH / 2)
       .lineWidth(0.4).strokeColor(RULE).stroke();
    actLabels.forEach((_, c) => {
      const v = Math.max(0, Math.min(1, matrix[r]?.[c] ?? 0));
      const cx = gridX + c * colSlot + colSlot / 2;
      const cy = yy + rowH / 2;
      if (v > 0.02) {
        doc.circle(cx, cy, 2 + v * (maxR - 2)).fillColor(greyFor(v)).opacity(0.9).fill().opacity(1);
      } else {
        doc.circle(cx, cy, 1.4).fillColor('#D8D8D8').fill();
      }
    });
    yy += rowH;
  });
  return yy + 6;
}
