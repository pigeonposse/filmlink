/**
 * creative-layout.ts — Weight-driven, non-symmetric comic page layout.
 *
 * Instead of a rigid 2×2 / 2×3 grid, this lays out a page from PER-PANEL WEIGHTS:
 *
 *   • Heavier panels get their own (taller) row and more width.
 *   • Rows have DIFFERENT heights (∝ the weight of their panels).
 *   • Columns within a row have DIFFERENT widths (∝ each panel's weight).
 *   • TENSION tilts the interior gutters (panels become parallelograms / trapezoids),
 *     alternating direction per row for kinetic energy — straight when calm.
 *
 * Output is a list of POLYGON slots (4 points each), so the renderer can draw
 * angled gutters, not just axis-aligned rectangles.
 *
 * This module is pure geometry (no PDF/image deps) so it's trivially testable.
 */

export type Point = [number, number];

export interface CreativePanelInput {
  /** Narrative weight 0..1 — drives size. */
  weight: number;
}

export interface PolySlot {
  panelIndex: number;
  /** Polygon corners in page coordinates, clockwise from top-left. */
  points: Point[];
  /** Rough size bucket (by area) for labelling/debug. */
  sizeLabel: 'hero' | 'large' | 'medium' | 'small';
  /** True when this panel sits ON TOP of another (drawn later, with a keyline). */
  overlay?: boolean;
}

/** Page composition archetypes. */
export type LayoutArchetype = 'flow' | 'overlay' | 'fan' | 'compound';

export interface CreativeLayoutOpts {
  width:   number;
  height:  number;
  margin:  number;
  gutter:  number;
  /** 0..1 — how much to tilt the interior gutters (0 = straight grid). */
  tension?: number;
  /** Max gutter tilt in degrees at tension=1. */
  maxAngleDeg?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function polygonArea(pts: Point[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

export function polygonCentroid(pts: Point[]): Point {
  const n = pts.length;
  const x = pts.reduce((s, p) => s + p[0], 0) / n;
  const y = pts.reduce((s, p) => s + p[1], 0) / n;
  return [x, y];
}

/**
 * Groups panels into rows. Heavy panels claim their own row; light/medium panels
 * share a row (up to 3). This is what breaks the uniform grid.
 */
function planRows(panels: CreativePanelInput[]): number[][] {
  const rows: number[][] = [];
  let i = 0;
  const n = panels.length;
  while (i < n) {
    const w = panels[i].weight;
    if (w >= 0.78) {           // dominant panel → its own wide row
      rows.push([i]); i++;
      continue;
    }
    const row = [i]; i++;
    while (
      i < n &&
      row.length < 3 &&
      panels[i].weight < 0.78 &&
      (row.length < 2 || panels[i].weight < 0.5)   // 3rd panel only if it's light
    ) {
      row.push(i); i++;
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Lays out `panels` on a single page, returning polygon slots with angled
 * gutters. Reading order (top→bottom, left→right) is preserved.
 */
export function creativeLayout(panels: CreativePanelInput[], opts: CreativeLayoutOpts): PolySlot[] {
  const { width: W, height: H, margin: m, gutter: g } = opts;
  const tension = clamp(opts.tension ?? 0, 0, 1);
  const maxAngle = (opts.maxAngleDeg ?? 9) * Math.PI / 180;
  const theta = tension * maxAngle;
  const tanT = Math.tan(theta);

  const contentW = W - m * 2;
  const contentH = H - m * 2;
  const pageArea = W * H;

  if (panels.length === 0) return [];

  // Single panel → splash (full content area).
  if (panels.length === 1) {
    const pts: Point[] = [[m, m], [W - m, m], [W - m, H - m], [m, H - m]];
    return [{ panelIndex: 0, points: pts, sizeLabel: 'hero' }];
  }

  const rows = planRows(panels);

  // Row heights ∝ (0.45 + maxWeightInRow). Heavier rows are taller.
  const rowScores = rows.map(r => 0.45 + Math.max(...r.map(idx => panels[idx].weight)));
  const scoreSum  = rowScores.reduce((s, v) => s + v, 0);
  const totalGutterV = g * (rows.length - 1);
  const usableH   = contentH - totalGutterV;

  const slots: PolySlot[] = [];
  let rowY = m;

  rows.forEach((row, rowIdx) => {
    const rowH = Math.max(36, (rowScores[rowIdx] / scoreSum) * usableH);
    const dir  = rowIdx % 2 === 0 ? 1 : -1;           // alternate tilt → zigzag energy
    const k    = row.length;

    // Column widths ∝ (0.4 + weight), normalised within the row.
    const colScores = row.map(idx => 0.4 + panels[idx].weight);
    const colSum    = colScores.reduce((s, v) => s + v, 0);
    const usableW   = contentW - g * (k - 1);

    // Cap tilt so adjacent edges never cross the smallest panel.
    const minColW = Math.min(...colScores.map(cs => (cs / colSum) * usableW));
    const slant   = Math.min((rowH / 2) * tanT, minColW * 0.34);

    let x = m;
    row.forEach((panelIdx, j) => {
      const wj = (colScores[j] / colSum) * usableW;

      const leftSlant  = j === 0       ? 0 : slant;       // outer edges stay straight
      const rightSlant = j === k - 1   ? 0 : slant;

      const topY = rowY;
      const botY = rowY + rowH;
      const lx = x;
      const rx = x + wj;

      const pts: Point[] = [
        [lx + dir * leftSlant,  topY],   // top-left
        [rx + dir * rightSlant, topY],   // top-right
        [rx - dir * rightSlant, botY],   // bottom-right
        [lx - dir * leftSlant,  botY],   // bottom-left
      ];

      const frac = polygonArea(pts) / pageArea;
      const sizeLabel: PolySlot['sizeLabel'] =
        frac >= 0.45 ? 'hero' : frac >= 0.26 ? 'large' : frac >= 0.12 ? 'medium' : 'small';

      slots.push({ panelIndex: panelIdx, points: pts, sizeLabel });
      x = rx + g;
    });

    rowY += rowH + g;
  });

  return slots;
}

// ── Archetype: OVERLAY (full-bleed hero + overlaid bottom strip) ────────────────
/**
 * panel[0] is a FULL-BLEED background covering the whole page; panels[1..] are a
 * strip of tall vertical panels overlaid across the lower third, sitting ON TOP
 * of the hero. Great for "big establishing image + beats of a moment underneath".
 */
export function overlayStripLayout(panels: CreativePanelInput[], opts: CreativeLayoutOpts): PolySlot[] {
  const { width: W, height: H, gutter: g } = opts;
  if (panels.length === 0) return [];
  if (panels.length === 1) {
    return [{ panelIndex: 0, points: [[0, 0], [W, 0], [W, H], [0, H]], sizeLabel: 'hero' }];
  }

  const tension = clamp(opts.tension ?? 0, 0, 1);
  const tanT = Math.tan(tension * (opts.maxAngleDeg ?? 9) * Math.PI / 180);

  const slots: PolySlot[] = [
    // Full-bleed hero background.
    { panelIndex: 0, points: [[0, 0], [W, 0], [W, H], [0, H]], sizeLabel: 'hero' },
  ];

  const strip = panels.slice(1);
  const k = strip.length;
  const inset = Math.round(W * 0.045);
  const stripTop = Math.round(H * 0.60);
  const stripBot = Math.round(H * 0.93);
  const stripH = stripBot - stripTop;
  const usableW = (W - inset * 2) - g * (k - 1);

  const colScores = strip.map(p => 0.45 + p.weight);
  const colSum = colScores.reduce((s, v) => s + v, 0);
  const minColW = Math.min(...colScores.map(cs => (cs / colSum) * usableW));
  const slant = Math.min((stripH / 2) * tanT, minColW * 0.3);

  let x = inset;
  strip.forEach((p, j) => {
    const wj = (colScores[j] / colSum) * usableW;
    const ls = j === 0 ? 0 : slant;
    const rs = j === k - 1 ? 0 : slant;
    slots.push({
      panelIndex: j + 1,
      points: [
        [x + ls, stripTop], [x + wj + rs, stripTop],
        [x + wj - rs, stripBot], [x - ls, stripBot],
      ],
      sizeLabel: 'small',
      overlay: true,
    });
    x += wj + g;
  });

  return slots;
}

// ── Archetype: FAN (radial wedges — motion / sunburst) ──────────────────────────

/** Point where a ray from (fx,fy) at `ang` first hits the rectangle [x0,y0,x1,y1]. */
function borderHit(fx: number, fy: number, ang: number, x0: number, y0: number, x1: number, y1: number): Point {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  let bestT = Infinity;
  let pt: Point = [fx, fy];
  const consider = (t: number, x: number, y: number) => {
    if (t > 1e-6 && t < bestT && x >= x0 - 0.5 && x <= x1 + 0.5 && y >= y0 - 0.5 && y <= y1 + 0.5) {
      bestT = t; pt = [clamp(x, x0, x1), clamp(y, y0, y1)];
    }
  };
  if (Math.abs(dx) > 1e-9) {
    let t = (x0 - fx) / dx; consider(t, x0, fy + t * dy);
    t = (x1 - fx) / dx;     consider(t, x1, fy + t * dy);
  }
  if (Math.abs(dy) > 1e-9) {
    let t = (y0 - fy) / dy; consider(t, fx + t * dx, y0);
    t = (y1 - fy) / dy;     consider(t, fx + t * dx, y1);
  }
  return pt;
}

/**
 * Radial "sunburst / fan" of `count` wedges from focal point F, confined to the
 * rectangle [x0,y0,x1,y1]. `panelBase` offsets panelIndex (for compound bands).
 */
function fanInRect(
  count: number, F: Point, x0: number, y0: number, x1: number, y1: number,
  start: number, span: number, panelBase: number,
): PolySlot[] {
  const n = Math.max(3, Math.min(9, count));
  const step = span / n;
  const corners: Point[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const cornerAng = corners.map(c => ({ c, a: Math.atan2(c[1] - F[1], c[0] - F[0]) }));

  const slots: PolySlot[] = [];
  const norm = (x: number) => { let v = x; while (v < start - 1e-6) v += Math.PI * 2; return v; };
  for (let i = 0; i < n; i++) {
    const a0 = start + i * step;
    const a1 = start + (i + 1) * step;
    const between = cornerAng
      .filter(({ a }) => norm(a) > a0 + 1e-4 && norm(a) < a1 - 1e-4)
      .sort((u, v) => norm(u.a) - norm(v.a))
      .map(x => x.c);
    const pts: Point[] = [F, borderHit(F[0], F[1], a0, x0, y0, x1, y1), ...between, borderHit(F[0], F[1], a1, x0, y0, x1, y1)];
    slots.push({ panelIndex: panelBase + i, points: pts, sizeLabel: 'medium' });
  }
  return slots;
}

export function fanLayout(
  count: number,
  opts: CreativeLayoutOpts,
  focal: 'center' | 'bottom' | 'top-left' = 'center',
): PolySlot[] {
  const { width: W, height: H } = opts;
  const F: Point =
    focal === 'bottom'   ? [W / 2, H * 0.98] :
    focal === 'top-left' ? [W * 0.04, H * 0.04] :
                           [W / 2, H / 2];
  const start = focal === 'center' ? -Math.PI / 2 : (focal === 'bottom' ? Math.PI + 0.35 : 0.15);
  const span  = focal === 'center' ? Math.PI * 2 : (focal === 'bottom' ? Math.PI - 0.7 : Math.PI / 2 - 0.3);
  return fanInRect(count, F, 0, 0, W, H, start, span, 0);
}

// ── Archetype: COMPOUND (background + floating insets + optional bottom band) ────
/**
 * The "auteur" page: a full-bleed BACKGROUND, a few FLOATING insets anchored at
 * varied corners (overlapping the background), and an OPTIONAL bottom band laid
 * out with another archetype (e.g. a fan of motion, or a row of beats).
 *
 *   panel[0]            → full-bleed background
 *   next `floatCount`   → floating insets (anchored, tilted, overlay)
 *   remaining           → bottom band (fan or flow row)
 */
export function compoundLayout(
  panels: CreativePanelInput[],
  opts: CreativeLayoutOpts & { band?: 'fan' | 'flow' | 'none'; floatCount?: number },
): PolySlot[] {
  const { width: W, height: H, gutter: g } = opts;
  if (panels.length === 0) return [];
  if (panels.length === 1) {
    return [{ panelIndex: 0, points: [[0, 0], [W, 0], [W, H], [0, H]], sizeLabel: 'hero' }];
  }
  const tension = clamp(opts.tension ?? 0, 0, 1);
  const tanT = Math.tan(tension * (opts.maxAngleDeg ?? 9) * Math.PI / 180);

  const band = opts.band ?? 'none';
  const hasBand = band !== 'none' && panels.length >= 4;
  const bandTop = hasBand ? Math.round(H * 0.66) : H;
  const bandCount = hasBand ? Math.min(6, panels.length - 1 - (opts.floatCount ?? 2)) : 0;

  const floatCount = Math.max(0, Math.min(
    opts.floatCount ?? 2,
    panels.length - 1 - bandCount,
  ));

  const slots: PolySlot[] = [
    { panelIndex: 0, points: [[0, 0], [W, 0], [W, H], [0, H]], sizeLabel: 'hero' },
  ];

  // Floating insets, anchored at varied positions over the background.
  const anchors: Array<'tr' | 'tl' | 'br' | 'bl' | 'tc'> = ['tr', 'tl', 'bl', 'br', 'tc'];
  for (let k = 0; k < floatCount; k++) {
    const idx = 1 + k;
    const wgt = panels[idx].weight;
    const fw = (0.24 + 0.16 * wgt) * W;
    const fh = (0.18 + 0.12 * wgt) * H;
    const anchor = anchors[k % anchors.length];
    const pad = Math.round(W * 0.05);
    let x = pad, y = pad;
    if (anchor === 'tr') { x = W - pad - fw; y = pad; }
    else if (anchor === 'tl') { x = pad; y = pad; }
    else if (anchor === 'br') { x = W - pad - fw; y = (hasBand ? bandTop : H) - pad - fh; }
    else if (anchor === 'bl') { x = pad; y = (hasBand ? bandTop : H) - pad - fh; }
    else { x = (W - fw) / 2; y = pad; } // tc
    const sl = Math.min((fh / 2) * tanT, fw * 0.25) * (k % 2 === 0 ? 1 : -1);
    slots.push({
      panelIndex: idx,
      points: [[x + sl, y], [x + fw + sl, y], [x + fw - sl, y + fh], [x - sl, y + fh]],
      sizeLabel: 'small', overlay: true,
    });
  }

  // Bottom band.
  if (hasBand && bandCount >= 1) {
    const base = 1 + floatCount;
    if (band === 'fan') {
      const F: Point = [W / 2, H - Math.round(H * 0.02)];
      slots.push(...fanInRect(bandCount, F, 0, bandTop, W, H, Math.PI + 0.35, Math.PI - 0.7, base)
        .map(s => ({ ...s, overlay: true })));
    } else {
      // flow row of beats
      const k = bandCount;
      const m2 = Math.round(W * 0.04);
      const usableW = (W - m2 * 2) - g * (k - 1);
      let x = m2;
      for (let j = 0; j < k; j++) {
        const w = usableW / k;
        const sl = (j === 0 || j === k - 1) ? 0 : Math.min(((H - bandTop) / 2) * tanT, w * 0.3);
        slots.push({
          panelIndex: base + j,
          points: [[x + sl, bandTop + 6], [x + w + sl, bandTop + 6], [x + w - sl, H - 6], [x - sl, H - 6]],
          sizeLabel: 'small', overlay: true,
        });
        x += w + g;
      }
    }
  }

  return slots;
}

// ── Dispatcher ──────────────────────────────────────────────────────────────────

export function layoutPage(
  panels: CreativePanelInput[],
  opts: CreativeLayoutOpts & {
    archetype?: LayoutArchetype;
    focal?: 'center' | 'bottom' | 'top-left';
    band?: 'fan' | 'flow' | 'none';
    floatCount?: number;
  },
): PolySlot[] {
  switch (opts.archetype) {
    case 'overlay':  return overlayStripLayout(panels, opts);
    case 'fan':      return fanLayout(panels.length, opts, opts.focal);
    case 'compound': return compoundLayout(panels, opts);
    default:         return creativeLayout(panels, opts);
  }
}
