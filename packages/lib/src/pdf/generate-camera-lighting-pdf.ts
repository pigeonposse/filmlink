/**
 * generate-camera-lighting-pdf.ts — the Camera & Lighting Setup report.
 *
 * Two pages per scene:
 *   1) Overview + setup — nomenclature, emotional/narrative essence, a generated
 *      example frame, and a real FLOOR PLAN drawn from the scene's positions
 *      (actors, cameras with direction/move, lights by role with power).
 *   2) Technical breakdown — a framings table (moment · shot · angle · move ·
 *      justification) and a numbered gear table (camera · lens · exposure ·
 *      filters · lights · accessories · notes).
 */

import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync } from 'fs';
import { join } from 'path';
import type { CameraLightingReport, CLScene, LightRole } from '@/lib/lenses/cinema/camera-lighting';
import { materialize } from '@/lib/pipeline/generation-phase';

const INK = '#141414', DARK = '#333', GRAY = '#666', LIGHT = '#9a9a9a', RULE = '#E2E2E2', PANEL = '#F5F5F5';
const PW = 595.28, PH = 841.89, M = 48, CW = PW - M * 2, CB = PH - 56;

const LIGHT_LABEL: Record<LightRole, string> = {
  key: 'Key', fill: 'Fill', back: 'Back', practical: 'Practical', ambient: 'Ambient',
};

function pipe(doc: PDFKit.PDFDocument, p: string): Promise<void> {
  return new Promise((res, rej) => { const s = createWriteStream(p); doc.pipe(s); s.on('finish', res); s.on('error', rej); doc.on('error', rej); });
}

const clip = (s: string, n: number) => (!s ? '' : s.length > n ? s.slice(0, n - 1) + '…' : s);

export async function generateCameraLightingPdf(
  report: CameraLightingReport,
  filename: string,
  outputDir: string,
  exampleImages: Record<number, Buffer> = {},
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  report = materialize(report);
  mkdirSync(outputDir, { recursive: true });
  const path = join(outputDir, `${filename}-camera-lighting.pdf`);
  const doc = new PDFDocument({ size: [PW, PH], margin: 0, autoFirstPage: false });
  const done = pipe(doc, path);

  const stamp = () => doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
    .text('FILMLINK · CAMERA & LIGHTING', M, 26, { width: CW, align: 'right', characterSpacing: 0.6 });

  // ── Cover ──────────────────────────────────────────────────────────────────
  doc.addPage(); let y = 120;
  doc.fontSize(9).font('Helvetica').fillColor(LIGHT).text('CAMERA & LIGHTING SETUP', M, y, { characterSpacing: 2 }); y = doc.y + 8;
  doc.fontSize(30).font('Helvetica-Bold').fillColor(INK).text(report.title || 'Proyecto', M, y, { width: CW }); y = doc.y + 16;
  doc.fontSize(10.5).font('Helvetica').fillColor(GRAY);
  const budgetLabel = report.budget === 'low' ? 'Bajo (< $500)' : report.budget === 'medium' ? 'Medio ($1k–$5k)' : 'Alto (> $10k)';
  const meta = [
    `Presupuesto: ${budgetLabel}`,
    `Cámaras: ${report.cameras}`,
    report.visual_style ? `Estilo: ${report.visual_style}` : '',
    report.constraints ? `Restricciones: ${report.constraints}` : '',
    `Escenas: ${report.scenes.length}`,
  ].filter(Boolean);
  for (const m of meta) { doc.text(m, M, y, { width: CW }); y = doc.y + 4; }

  // ── Per scene ────────────────────────────────────────────────────────────────
  for (const sc of report.scenes) {
    pageOverview(doc, sc, stamp, exampleImages[sc.scene_number]);
    pageBreakdown(doc, sc, stamp);
  }

  doc.end();
  await done;
  return path;
}

// ── Page 1: overview + floor plan ──────────────────────────────────────────────
function pageOverview(doc: PDFKit.PDFDocument, sc: CLScene, stamp: () => void, example?: Buffer) {
  doc.addPage(); stamp();
  let y = 54;
  doc.fontSize(16).font('Helvetica-Bold').fillColor(INK).text(sc.nomenclature || `Escena ${sc.scene_number}`, M, y, { width: CW }); y = doc.y + 4;
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT)
    .text(`${sc.int_ext} · ${sc.time_of_day} · ${sc.moment_type} · peso dramático ${sc.dramatic_weight}/100`, M, y, { width: CW, characterSpacing: 0.5 }); y = doc.y + 9;
  doc.fontSize(9.5).font('Helvetica').fillColor(DARK).text(sc.essence || '', M, y, { width: CW, lineGap: 2 }); y = doc.y + 6;
  const notes = [
    sc.characters?.length ? `Personajes: ${sc.characters.join(', ')}` : '',
    sc.camera_movement ? `Cámara: ${sc.camera_movement}` : '',
    sc.direction_notes ? `Dirección: ${sc.direction_notes}` : '',
  ].filter(Boolean).join('   ·   ');
  if (notes) { doc.fontSize(8).font('Helvetica').fillColor(GRAY).text(notes, M, y, { width: CW }); y = doc.y + 8; }

  // Example frame — full width, short band.
  const imgH = 132;
  doc.fontSize(7).font('Helvetica-Bold').fillColor(LIGHT).text('ENCUADRE DE EJEMPLO', M, y, { characterSpacing: 0.8 }); y = doc.y + 5;
  if (example) {
    try { doc.save().roundedRect(M, y, CW, imgH, 4).clip(); doc.image(example, M, y, { cover: [CW, imgH], align: 'center', valign: 'center' }); doc.restore(); }
    catch { doc.save().roundedRect(M, y, CW, imgH, 4).fill(PANEL).restore(); }
  } else {
    doc.save().roundedRect(M, y, CW, imgH, 4).fill(PANEL).restore();
    doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('(imagen generada en la versión final)', M, y + imgH / 2 - 5, { width: CW, align: 'center' });
  }
  y += imgH + 12;

  // Floor plan — full width, the centrepiece.
  doc.fontSize(7).font('Helvetica-Bold').fillColor(LIGHT).text('PLANO DE PLANTA', M, y, { characterSpacing: 0.8 }); y = doc.y + 5;
  const planH = 300;
  drawFloorPlan(doc, sc, M, y, CW, planH);
  y += planH + 12;

  // Professional spec fiche under the plan — nomenclature (letters/numbers), not colour.
  const fp = sc.floor_plan;
  const outerMeters = /EXT/i.test(sc.int_ext || '') ? 8 : 4;
  const mpn = outerMeters * 2;                    // metres per normalised unit (matches the rings)
  const distTo = (x: number, y: number): string => {
    let bd = Infinity, bn = '';
    for (const a of fp.actors ?? []) { const d = Math.hypot(a.x - x, a.y - y); if (d < bd) { bd = d; bn = a.name; } }
    return (fp.actors ?? []).length ? `${(bd * mpn).toFixed(1)} m · ${bn}` : '—';
  };
  const FIX: Record<string, string> = { softbox: 'Softbox', led_panel: 'Panel LED', spot: 'Spot/Fresnel', bounce: 'Rebote' };

  doc.fontSize(7).font('Helvetica-Bold').fillColor(LIGHT).text('CÁMARAS', M, y, { characterSpacing: 0.8 }); y = doc.y + 5;
  y = table(doc, y, ['Cám.', 'Movimiento', 'Dist. al sujeto'], [0.12, 0.5, 0.38],
    (fp.cameras ?? []).map(c => [`CAM ${c.id}`, c.move || 'estático', distTo(c.x, c.y)]));

  y += 8;
  doc.fontSize(7).font('Helvetica-Bold').fillColor(LIGHT).text('LUCES', M, y, { characterSpacing: 0.8 }); y = doc.y + 5;
  table(doc, y, ['Luz', 'Rol', 'Equipo', 'Temp./color', 'Potencia', 'Int.', 'Dist. al sujeto', 'Motivación'],
    [0.05, 0.1, 0.12, 0.15, 0.1, 0.06, 0.16, 0.26],
    (fp.lights ?? []).map(l => [
      l.id || '?', LIGHT_LABEL[l.role] ?? l.role, FIX[l.fixture] ?? l.fixture,
      l.color || '—', l.power || '—', `${l.intensity ?? 60}%`, distTo(l.x, l.y), l.name || '—',
    ]));
}

// ── Professional floor-plan drawing ────────────────────────────────────────────

/** Aim unit vector, 0 = up (toward the top/background). */
function aimVec(angle: number): { dx: number; dy: number } {
  const r = (angle * Math.PI) / 180; return { dx: Math.sin(r), dy: -Math.cos(r) };
}
/** Render an icon drawn in the lucide 24×24 frame, centred at (cx,cy), scaled to
 *  `size`, rotated by `rotDeg` (clockwise). */
function icon(doc: PDFKit.PDFDocument, cx: number, cy: number, size: number, rotDeg: number, draw: () => void) {
  doc.save();
  doc.translate(cx, cy).rotate(rotDeg).scale(size / 24).translate(-12, -12);
  draw();
  doc.restore();
}
/** A field-of-view / beam wedge from (cx,cy) toward `angle`, spread ±halfDeg. */
function cone(doc: PDFKit.PDFDocument, cx: number, cy: number, angle: number, halfDeg: number, radius: number, color: string, opacity: number) {
  const steps = 10;
  doc.save();
  doc.moveTo(cx, cy);
  for (let i = 0; i <= steps; i++) {
    const a = angle - halfDeg + (2 * halfDeg) * (i / steps);
    const v = aimVec(a);
    doc.lineTo(cx + v.dx * radius, cy + v.dy * radius);
  }
  doc.closePath();
  doc.fillOpacity(opacity).fill(color).fillOpacity(1);
  // edge lines for definition
  const e0 = aimVec(angle - halfDeg), e1 = aimVec(angle + halfDeg);
  doc.lineWidth(0.5).strokeColor(color).opacity(0.5)
    .moveTo(cx, cy).lineTo(cx + e0.dx * radius, cy + e0.dy * radius)
    .moveTo(cx, cy).lineTo(cx + e1.dx * radius, cy + e1.dy * radius).stroke().opacity(1);
  doc.restore();
}

/** Person — lucide "user", solid (head + bust). */
function drawPerson(doc: PDFKit.PDFDocument, cx: number, cy: number, s: number, name: string) {
  const c = '#1F1F1F';
  icon(doc, cx, cy, s, 0, () => {
    doc.circle(12, 8, 4).fill(c);                                  // head
    doc.path('M5 21 V18 A7 7 0 0 1 19 18 V21 Z').fill(c);          // shoulders/bust
  });
  doc.fontSize(6.5).font('Helvetica-Bold').fillColor(c).text(clip(name, 14), cx + s * 0.5, cy - 4, { width: 70, lineBreak: false });
}

/** Camera — lucide "video" (lens on the right). Aims per `angle`; dashed sightline. */
function drawCamera(doc: PDFKit.PDFDocument, cx: number, cy: number, s: number, angle: number, id: string) {
  const AIM = '#C0392B';
  // lucide "video": body rect (rx2) + a trapezoid lens pointing +x (right).
  // Base rotation aligns the lens (+x, i.e. 90° in our convention) with `angle`.
  icon(doc, cx, cy, s, angle - 90, () => {
    doc.lineWidth(2).lineJoin('round').lineCap('round');
    doc.roundedRect(2, 6, 13, 12, 2).fillAndStroke('#FFFFFF', '#141414');
    doc.path('M15 11 L22 7 V17 L15 13 Z').fillAndStroke('#FFFFFF', '#141414');
  });
  doc.fontSize(6.5).font('Helvetica-Bold').fillColor(AIM).text(`CAM ${id}`, cx + s * 0.55, cy + s * 0.45, { width: 46, lineBreak: false });
}

/** Light fixture icon (neutral), the emitting face pointing down by default so
 *  rotate(angle-180) aims it at `angle`. The beam colour is shown by the cone. */
function drawLight(doc: PDFKit.PDFDocument, cx: number, cy: number, s: number, angle: number, id: string, badge: string, fixture: string) {
  icon(doc, cx, cy, s, angle - 180, () => {
    doc.lineWidth(2).lineCap('round').lineJoin('round');
    if (fixture === 'led_panel') {
      // Rectangular LED panel with a dot grid; face = bottom edge.
      doc.roundedRect(4, 5, 16, 10, 1.5).fillAndStroke('#FFFFFF', '#141414');
      doc.fillColor('#141414');
      for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) doc.circle(6.5 + c * 3.5, 7.5 + r * 3, 0.9).fill('#141414');
      doc.path('M11 3 H13 V5 H11 Z').fill('#141414');           // yoke nub (back)
    } else if (fixture === 'softbox') {
      // Softbox: box body + a domed diffusion face (bounce/ambient white).
      doc.roundedRect(6, 3, 12, 8, 1).fillAndStroke('#FFFFFF', '#141414');
      doc.path('M6 11 Q12 17 18 11 Z').fillAndStroke('#FFFFFF', '#141414');  // diffusion dome (face down)
      doc.path('M11 1 H13 V3 H11 Z').fill('#141414');           // mount nub
    } else if (fixture === 'bounce') {
      // Reflector/bounce board: a thin panel, face down.
      doc.roundedRect(4, 8, 16, 3, 1).fillAndStroke('#FFFFFF', '#141414');
      for (let c = 0; c < 6; c++) doc.path(`M${5.5 + c * 2.6} 8 L${5.5 + c * 2.6} 11`).stroke('#B0B0B0');  // texture
    } else {
      // spot / fresnel downlight: shade + beams.
      doc.path('M5 8 H19').stroke('#141414');
      doc.path('M7 8 A5 5 0 0 0 17 8 Z').fill('#141414');
      doc.strokeColor('#4A4A4A');
      doc.path('M12 15 V19').stroke(); doc.path('M8.5 15 L7 18.5').stroke(); doc.path('M15.5 15 L17 18.5').stroke();
    }
  });
  // Letter badge (nomenclature, not colour classification).
  doc.save().circle(cx + s * 0.5, cy - s * 0.5, 5.5).fill('#222').restore();
  doc.fontSize(7).font('Helvetica-Bold').fillColor('#FFFFFF').text(id, cx + s * 0.5 - 3, cy - s * 0.5 - 3.2, { width: 6, align: 'center', lineBreak: false });
  void badge;
}

/** Table/prop as a labelled block. */
function drawProp(doc: PDFKit.PDFDocument, x: number, y: number, w: number, h: number, label: string) {
  doc.save().roundedRect(x, y, w, h, 2).fill('#ECECEC').restore();
  doc.roundedRect(x, y, w, h, 2).lineWidth(0.6).stroke('#C8C8C8');
  doc.fontSize(6).font('Helvetica').fillColor('#8A8A8A').text(clip(label, 16), x, y + h / 2 - 3, { width: w, align: 'center', lineBreak: false });
}

/** Geometry intelligence pass (deterministic): keep the plan physically sensible.
 *  - actors never sit on top of a prop (pushed to the near edge),
 *  - lights never sit on a camera's lens axis / inside its frame (nudged aside),
 *  Operates in normalised 0..1 coordinates. */
/** Angle (0=up convention) that points from (x,y) toward (tx,ty). */
function angleTo(x: number, y: number, tx: number, ty: number): number {
  const dx = tx - x, dy = ty - y;
  return (Math.atan2(dx, -dy) * 180) / Math.PI;   // 0=up, 90=right (matches aimVec)
}
function nearestActor(fp: CLScene['floor_plan'], x: number, y: number) {
  let best: { x: number; y: number } | null = null, bd = Infinity;
  for (const a of fp.actors ?? []) { const d = Math.hypot(a.x - x, a.y - y); if (d < bd) { bd = d; best = a; } }
  return best;
}

function refineFloorPlan(fp: CLScene['floor_plan']) {
  const clamp = (v: number) => Math.max(0.06, Math.min(0.94, v));
  // Deterministic labels (in case they arrive empty, e.g. the demo).
  (fp.cameras ?? []).forEach((c, i) => { if (!c.id) c.id = String(i + 1); });
  (fp.lights ?? []).forEach((l, i) => { if (!l.id) l.id = String.fromCharCode(65 + (i % 26)); });

  // Actors out of props (never standing on a table).
  for (const a of fp.actors ?? []) {
    for (const p of fp.props ?? []) {
      const hw = (p.w || 0.12) / 2 + 0.03, hh = (p.h || 0.12) / 2 + 0.03;
      if (Math.abs(a.x - p.x) < hw && Math.abs(a.y - p.y) < hh) {
        a.y = clamp(p.y + hh + 0.03);
        if (Math.abs(a.x - p.x) < hw && Math.abs(a.y - p.y) < hh) a.x = clamp(p.x + hw + 0.03);
      }
    }
  }
  // Cameras FRAME the nearest actor.
  for (const c of fp.cameras ?? []) {
    const t = nearestActor(fp, c.x, c.y);
    if (t) c.angle = angleTo(c.x, c.y, t.x, t.y);
  }
  // Lights AIM at the actor they light — never at a camera. Then nudge any light
  // that sits on a camera's lens axis off to the side.
  for (const l of fp.lights ?? []) {
    const t = nearestActor(fp, l.x, l.y);
    if (t) l.angle = angleTo(l.x, l.y, t.x, t.y);
    for (const c of fp.cameras ?? []) {
      const aim = aimVec(c.angle ?? 0);
      const vx = l.x - c.x, vy = l.y - c.y;
      const d = Math.hypot(vx, vy) || 1e-6;
      const dot = (vx / d) * aim.dx + (vy / d) * aim.dy;
      if (dot > Math.cos((20 * Math.PI) / 180) && d < 0.7) {
        const perp = { dx: -aim.dy, dy: aim.dx };
        const side = (vx * perp.dx + vy * perp.dy) >= 0 ? 1 : -1;
        l.x = clamp(l.x + perp.dx * side * 0.22);
        l.y = clamp(l.y + perp.dy * side * 0.22);
        const t2 = nearestActor(fp, l.x, l.y);
        if (t2) l.angle = angleTo(l.x, l.y, t2.x, t2.y);
      }
    }
  }
}

/** Concentric staging rings labelled in METRES — the real movement space. */
function drawRings(doc: PDFKit.PDFDocument, cx: number, cy: number, maxR: number, outerMeters: number) {
  const perM = maxR / outerMeters;
  doc.save();
  for (let m = 1; m <= outerMeters; m++) {
    doc.lineWidth(0.5).strokeColor('#E6E6E6').dash(3, { space: 3 }).circle(cx, cy, perM * m).stroke().undash();
    doc.fontSize(5.5).font('Helvetica').fillColor('#B8B8B8').text(`${m} m`, cx + 2, cy - perM * m - 1, { lineBreak: false });
  }
  doc.lineWidth(0.4).strokeColor('#EDEDED')
    .moveTo(cx - maxR, cy).lineTo(cx + maxR, cy).moveTo(cx, cy - maxR).lineTo(cx, cy + maxR).stroke();
  doc.restore();
}

/** Beam colour by the light's real colour temperature (whites/ambers), gels only for effect. */
function beamColor(color: string): string {
  const c = (color || '').toLowerCase();
  if (/blue|azul/.test(c)) return '#5E8FD0';
  if (/red|rojo/.test(c)) return '#D06B6B';
  if (/green|verde/.test(c)) return '#6FAE74';
  if (/purple|magenta|lavand/.test(c)) return '#9B6FC0';
  if (/cyan|teal/.test(c)) return '#4FB3C0';
  if (/day|5600|6500|white|blanc|hmi/.test(c)) return '#EAE3C4';  // daylight / white
  return '#E6B25C';                                                // tungsten / warm (default)
}

function drawFloorPlan(doc: PDFKit.PDFDocument, sc: CLScene, x: number, y: number, w: number, h: number) {
  refineFloorPlan(sc.floor_plan);
  const isExt = /EXT/i.test(sc.int_ext || '');
  // Stage background.
  doc.save().rect(x, y, w, h).fill(isExt ? '#F7F8F5' : '#FAFAFA').restore();
  // Walls (INT) or open-space boundary (EXT).
  const inset = 8;
  if (isExt) {
    doc.save().lineWidth(1).dash(4, { space: 3 }).strokeColor('#C4CBBE')
      .rect(x + inset, y + inset, w - inset * 2, h - inset * 2).stroke().undash().restore();
  } else {
    doc.lineWidth(3).strokeColor('#2B2B2B').rect(x + inset, y + inset, w - inset * 2, h - inset * 2).stroke();
  }
  doc.lineWidth(0.6).strokeColor(RULE).rect(x, y, w, h).stroke();
  doc.fontSize(6).font('Helvetica').fillColor(LIGHT)
    .text(`${isExt ? 'EXTERIOR' : 'INTERIOR'}  ·  fondo = arriba · cámara/primer plano = abajo`, x, y + h - 10, { width: w, align: 'center', lineBreak: false });

  const px = (nx: number) => x + inset + 6 + Math.max(0, Math.min(1, nx)) * (w - inset * 2 - 12);
  const py = (ny: number) => y + inset + 6 + Math.max(0, Math.min(1, ny)) * (h - inset * 2 - 20);
  const S = Math.min(w, h) * 0.085;  // icon scale relative to plan size
  const innerW = w - inset * 2 - 12, innerH = h - inset * 2 - 20;
  const coneR = Math.min(innerW, innerH) * 0.5;
  const outerMeters = isExt ? 8 : 4;   // assumed staging radius (labelled on rings)

  // Concentric staging rings with metre labels (real scale).
  drawRings(doc, px(0.5), py(0.5), coneR, outerMeters);

  // Coverage cones UNDER everything: camera FOV (red) + light beams (by colour temp,
  // reach scaled by intensity so a strong key throws farther than a soft fill).
  for (const c of sc.floor_plan.cameras ?? []) cone(doc, px(c.x), py(c.y), c.angle ?? 0, 19, coneR, '#C0392B', 0.07);
  for (const l of sc.floor_plan.lights ?? []) {
    const reach = coneR * (0.4 + 0.6 * Math.max(0, Math.min(100, l.intensity ?? 60)) / 100);
    cone(doc, px(l.x), py(l.y), l.angle ?? 180, 28, reach, beamColor(l.color), 0.12);
  }

  // Props.
  for (const p of sc.floor_plan.props ?? []) {
    const pw = Math.max(10, (p.w || 0.12) * innerW);
    const ph = Math.max(10, (p.h || 0.12) * innerH);
    drawProp(doc, px(p.x) - pw / 2, py(p.y) - ph / 2, pw, ph, p.label || p.kind || '');
  }
  // Lights (letters), then actors, then cameras (numbers) on top.
  for (const l of sc.floor_plan.lights ?? []) drawLight(doc, px(l.x), py(l.y), S * 1.4, l.angle ?? 180, l.id || '?', beamColor(l.color), l.fixture || 'spot');
  for (const a of sc.floor_plan.actors ?? []) drawPerson(doc, px(a.x), py(a.y), S * 1.5, a.name);
  for (const c of sc.floor_plan.cameras ?? []) drawCamera(doc, px(c.x), py(c.y), S * 1.6, c.angle ?? 0, c.id);
}

// ── Page 2: framings + gear tables ──────────────────────────────────────────────
function pageBreakdown(doc: PDFKit.PDFDocument, sc: CLScene, stamp: () => void) {
  doc.addPage(); stamp();
  let y = 54;
  doc.fontSize(12).font('Helvetica-Bold').fillColor(INK).text(`${clip(sc.nomenclature, 70)} — Desglose técnico`, M, y, { width: CW }); y = doc.y + 12;

  // Framings table.
  doc.fontSize(8).font('Helvetica-Bold').fillColor(LIGHT).text('ENCUADRES RECOMENDADOS', M, y, { characterSpacing: 0.8 }); y = doc.y + 6;
  y = table(doc, y,
    ['Momento', 'Plano', 'Ángulo/altura', 'Movimiento', 'Justificación'],
    [0.22, 0.13, 0.16, 0.15, 0.34],
    (sc.framings ?? []).map(f => [f.moment, f.shot_type, f.angle_height, f.movement, f.justification]),
  );

  y += 10;
  doc.fontSize(8).font('Helvetica-Bold').fillColor(LIGHT).text('MATERIAL TÉCNICO (por setup)', M, y, { characterSpacing: 0.8 }); y = doc.y + 6;
  table(doc, y,
    ['#', 'Cámara', 'Óptica', 'Exposición', 'Filtros', 'Luces', 'Accesorios', 'Notas'],
    [0.04, 0.13, 0.11, 0.12, 0.11, 0.19, 0.15, 0.15],
    (sc.gear ?? []).map(g => [String(g.setup), g.camera, g.lens, g.aperture_iso, g.filters, g.lights, g.accessories, g.notes]),
  );
}

/** Minimal table with wrapped cells and page breaks. */
function table(doc: PDFKit.PDFDocument, startY: number, headers: string[], widths: number[], rows: string[][]): number {
  const totalW = CW;
  const cols = widths.map(w => w * totalW);
  const xs: number[] = []; let acc = M; for (const c of cols) { xs.push(acc); acc += c; }
  const pad = 4;
  let y = startY;

  const drawHeader = () => {
    doc.save().rect(M, y, totalW, 16).fill(PANEL).restore();
    doc.fontSize(6.8).font('Helvetica-Bold').fillColor(GRAY);
    headers.forEach((h, i) => doc.text(h.toUpperCase(), xs[i] + pad, y + 5, { width: cols[i] - pad * 2, lineBreak: false, characterSpacing: 0.4 }));
    y += 16;
  };
  drawHeader();

  doc.fontSize(7.5).font('Helvetica');
  for (const row of rows) {
    const heights = row.map((cell, i) => doc.heightOfString(cell || '—', { width: cols[i] - pad * 2, lineGap: 1 }));
    const rowH = Math.max(16, ...heights) + pad * 2;
    if (y + rowH > CB) { doc.addPage(); y = 54; drawHeader(); doc.fontSize(7.5).font('Helvetica'); }
    doc.save().rect(M, y, totalW, rowH).lineWidth(0.4).stroke(RULE).restore();
    row.forEach((cell, i) => {
      doc.fillColor(i === 0 ? INK : DARK).font(i === 0 ? 'Helvetica-Bold' : 'Helvetica')
        .text(cell || '—', xs[i] + pad, y + pad, { width: cols[i] - pad * 2, lineGap: 1 });
    });
    y += rowH;
  }
  return y;
}
