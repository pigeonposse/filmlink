/**
 * generate-storyboard-pdf.ts — Script → Storyboard PDF.
 *
 * Renders a clean professional storyboard: a grid of shot FRAMES (16:9 for
 * horizontal, 4:3 for vertical), each with a numbered badge and — optionally —
 * an annotation block (scene · shot type · camera · action · dialogue).
 *
 * The frame interior is left as a light placeholder (for hand-drawing or a later
 * AI thumbnail), so this whole module produces a usable deliverable with NO image
 * generation.
 */

import PDFDocument from 'pdfkit';
import { PassThrough } from 'stream';
import type { Shot, StoryboardOptions } from './storyboard-types';
import type { CoverageReport } from './coverage-audit';
import { materialize } from '@/lib/pipeline/generation-phase';

const C = {
  ink: '#141414', dark: '#333333', mid: '#5a5a5a', light: '#9a9a9a',
  border: '#d9d9d9', frame: '#f3f3f3', white: '#ffffff',
};

interface PageGeom { W: number; H: number; cols: number; rows: number; frameAspect: number; }

function geom(opts: StoryboardOptions): PageGeom {
  if (opts.orientation === 'horizontal') {
    return {
      W: 842, H: 595,                       // A4 landscape
      cols: opts.panelsPerPage === 6 ? 3 : 2,
      rows: 2,
      frameAspect: 16 / 9,
    };
  }
  return {
    W: 595, H: 842,                          // A4 portrait
    cols: 2,
    rows: opts.panelsPerPage === 6 ? 3 : 2,
    frameAspect: 4 / 3,
  };
}

export async function generateStoryboardPdf(
  shots: Shot[],
  opts: StoryboardOptions,
  /** Rendered frame per shot number. Absent → the empty frame is drawn instead. */
  frames?: Map<number, Buffer>,
  /** Metrics + gap check. When present, printed as a breakdown sheet up front. */
  coverage?: CoverageReport,
): Promise<Buffer> {
  // Central: collapse model-omitted fields back to undefined so the guards skip them.
  shots = materialize(shots);
  const g = geom(opts);
  const ML = 40, MT = 64, GUT = 18;
  const doc = new PDFDocument({ size: [g.W, g.H], margin: 0, autoFirstPage: false });
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  doc.pipe(stream);
  stream.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((res, rej) => { stream.on('end', res); stream.on('error', rej); });

  // ── BREAKDOWN SHEET ─────────────────────────────────────────────────────────
  // The board opens with its own accounting: what the script contains, what the
  // breakdown produced, and any scene whose coverage does not add up. A
  // storyboard that cannot show its working is a storyboard nobody can trust.
  if (coverage) {
    doc.addPage({ size: [g.W, g.H], margin: 0 });
    doc.rect(0, 0, g.W, g.H).fill(C.white);
    doc.rect(0, 0, g.W, 3).fill(C.ink);
    doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(15)
      .text(opts.projectTitle || 'Storyboard', ML, 22, { lineBreak: false });
    doc.fillColor(C.light).font('Helvetica').fontSize(8)
      .text('DESGLOSE Y COBERTURA', ML, 26, { width: g.W - ML * 2, align: 'right', lineBreak: false });
    doc.moveTo(ML, 48).lineTo(g.W - ML, 48).strokeColor(C.border).lineWidth(0.5).stroke();

    let yy = 62;
    const stat = (label: string, value: string, x: number) => {
      doc.fillColor(C.light).font('Helvetica-Bold').fontSize(6.5).text(label.toUpperCase(), x, yy, { width: 120, lineBreak: false, characterSpacing: 0.8 });
      doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(17).text(value, x, yy + 10, { width: 120, lineBreak: false });
    };
    stat('Páginas', String(coverage.pages), ML);
    stat('Escenas', String(coverage.scenes), ML + 130);
    stat('Planos', String(coverage.frames), ML + 260);
    stat('Planos/página', String(coverage.framesPerPage), ML + 390);
    yy += 44;
    doc.moveTo(ML, yy).lineTo(g.W - ML, yy).strokeColor(C.border).lineWidth(0.5).stroke();
    yy += 12;

    // Per-scene table.
    const cols = [ML, ML + 34, g.W - ML - 250, g.W - ML - 175, g.W - ML - 110, g.W - ML - 50];
    const head = ['#', 'ESCENA', 'PESO', 'PLANOS', 'MÍNIMO', 'ESTADO'];
    doc.fillColor(C.light).font('Helvetica-Bold').fontSize(6.5);
    head.forEach((h, i) => doc.text(h, cols[i], yy, { width: i === 1 ? cols[2] - cols[1] - 8 : 70, lineBreak: false, characterSpacing: 0.6 }));
    yy += 12;

    const SEV_COLOR: Record<string, string> = { ok: C.mid, thin: '#B54708', uncovered: '#B42318' };
    const SEV_LABEL: Record<string, string> = { ok: 'OK', thin: 'Escaso', uncovered: 'Sin cubrir' };

    for (const sc of coverage.perScene) {
      if (yy > g.H - 60) {
        doc.addPage({ size: [g.W, g.H], margin: 0 });
        doc.rect(0, 0, g.W, g.H).fill(C.white);
        yy = 50;
      }
      doc.fillColor(C.mid).font('Helvetica').fontSize(7.5);
      doc.text(String(sc.index), cols[0], yy, { width: 30, lineBreak: false });
      doc.fillColor(C.dark).text(sc.heading, cols[1], yy, { width: cols[2] - cols[1] - 10, lineBreak: false, ellipsis: true });
      doc.fillColor(C.mid).text(`${sc.weightPercent}%`, cols[2], yy, { width: 60, lineBreak: false });
      doc.fillColor(C.ink).font('Helvetica-Bold').text(String(sc.frames), cols[3], yy, { width: 50, lineBreak: false });
      doc.fillColor(C.light).font('Helvetica').text(String(sc.expectedMin), cols[4], yy, { width: 50, lineBreak: false });
      doc.fillColor(SEV_COLOR[sc.severity]).font('Helvetica-Bold')
        .text(SEV_LABEL[sc.severity], cols[5], yy, { width: 60, lineBreak: false });
      yy += 11;
    }

    if (!coverage.clean) {
      yy += 10;
      doc.fillColor('#B42318').font('Helvetica-Bold').fontSize(8)
        .text('ESCENAS A REVISAR', ML, yy, { width: g.W - ML * 2, lineBreak: false, characterSpacing: 0.8 });
      yy += 12;
      for (const gp of coverage.gaps.slice(0, 12)) {
        doc.fillColor(C.dark).font('Helvetica').fontSize(7.5)
          .text(`${gp.index}. ${gp.heading} — ${gp.note}`, ML, yy, { width: g.W - ML * 2, lineBreak: false, ellipsis: true });
        yy += 10;
      }
    }
  }

  const perPage = g.cols * g.rows;
  const totalPages = Math.max(1, Math.ceil(shots.length / perPage));
  const cellW = (g.W - ML * 2 - GUT * (g.cols - 1)) / g.cols;
  const linesH = opts.writingLines ? 34 : 0;   // two ruled lines + breathing room
  const annoH = (opts.annotations ? (opts.orientation === 'horizontal' ? 92 : 78) : 0) + linesH;
  const cellH = (g.H - MT - 40 - GUT * (g.rows - 1)) / g.rows;
  const frameH = Math.min(cellH - annoH - 8, cellW / g.frameAspect);
  const frameW = cellW;

  for (let p = 0; p < totalPages; p++) {
    doc.addPage({ size: [g.W, g.H], margin: 0 });
    doc.rect(0, 0, g.W, g.H).fill(C.white);

    // Header
    doc.rect(0, 0, g.W, 3).fill(C.ink);
    doc.fillColor(C.ink).font('Helvetica-Bold').fontSize(13)
      .text(opts.projectTitle || 'Storyboard', ML, 22, { lineBreak: false });
    doc.fillColor(C.light).font('Helvetica').fontSize(8)
      .text(`STORYBOARD · ${opts.orientation === 'horizontal' ? '16:9' : '4:3'} · ${opts.panelsPerPage}/pág`, ML, 24, { width: g.W - ML * 2, align: 'right', lineBreak: false });

    // WHERE IN THE SCRIPT THIS PAGE SITS. A board that shows only pictures is
    // unusable on a set: the crew needs to know which scenes and which shot
    // numbers this sheet covers without counting panels.
    const pageShots = shots.slice(p * perPage, (p + 1) * perPage);
    if (pageShots.length) {
      const first = pageShots[0], last = pageShots[pageShots.length - 1];
      const scenes = [...new Set(pageShots.map(sh => sh.scene).filter(Boolean))] as string[];
      const scenePart = scenes.length === 0 ? ''
        : scenes.length === 1 ? scenes[0]
        : `${scenes[0]}  ·  ${scenes[scenes.length - 1]}`;
      const shotPart = first.shotNumber === last.shotNumber
        ? `PLANO ${String(first.shotNumber).padStart(2, '0')}`
        : `PLANOS ${String(first.shotNumber).padStart(2, '0')}–${String(last.shotNumber).padStart(2, '0')} DE ${shots.length}`;
      doc.fillColor(C.mid).font('Helvetica-Bold').fontSize(7.5)
        .text(shotPart, ML, 40, { width: 220, lineBreak: false, characterSpacing: 0.6 });
      if (scenePart) {
        doc.fillColor(C.light).font('Helvetica').fontSize(7.5)
          .text(scenePart.toUpperCase(), ML + 226, 40, { width: g.W - ML * 2 - 226, align: 'right', lineBreak: false, ellipsis: true, characterSpacing: 0.4 });
      }
    }
    doc.moveTo(ML, 54).lineTo(g.W - ML, 54).strokeColor(C.border).lineWidth(0.5).stroke();

    for (let i = 0; i < perPage; i++) {
      const shotIdx = p * perPage + i;
      if (shotIdx >= shots.length) break;
      const shot = shots[shotIdx];
      const col = i % g.cols, row = Math.floor(i / g.cols);
      const x = ML + col * (cellW + GUT);
      const y = MT + row * (cellH + GUT);

      // Frame: the drawn panel when we have one, else the empty box to draw in.
      const art = frames?.get(shot.shotNumber);
      doc.rect(x, y, frameW, frameH).fill(C.frame);
      if (art) {
        try {
          // cover: fill the panel completely, cropping the overflow, so no
          // frame is letterboxed against its neighbours.
          doc.save().rect(x, y, frameW, frameH).clip();
          doc.image(art, x, y, { cover: [frameW, frameH], align: 'center', valign: 'center' });
          doc.restore();
        } catch {
          // A corrupt image must not take the whole board down with it.
          doc.moveTo(x, y).lineTo(x + frameW, y + frameH).moveTo(x + frameW, y).lineTo(x, y + frameH)
            .lineWidth(0.4).strokeColor(C.border).stroke();
        }
      } else {
        doc.moveTo(x, y).lineTo(x + frameW, y + frameH).moveTo(x + frameW, y).lineTo(x, y + frameH)
          .lineWidth(0.4).strokeColor(C.border).stroke();
      }
      doc.rect(x, y, frameW, frameH).lineWidth(1.2).strokeColor(C.ink).stroke();
      // Visual weight, bottom-left of the frame: why this moment earned a panel.
      if (typeof shot.visualWeight === 'number' && shot.visualWeight > 0) {
        const w = shot.visualWeight.toFixed(1);
        doc.rect(x, y + frameH - 13, 26, 13).fill(C.ink);
        doc.fillColor(C.white).font('Helvetica-Bold').fontSize(6.5)
          .text(w, x, y + frameH - 9.5, { width: 26, align: 'center', lineBreak: false });
      }
      // Shot number badge
      doc.rect(x, y, 30, 16).fill(C.ink);
      doc.fillColor(C.white).font('Helvetica-Bold').fontSize(9)
        .text(String(shot.shotNumber).padStart(2, '0'), x, y + 4, { width: 30, align: 'center', lineBreak: false });
      // Shot type chip (top-right of frame). It sits ON the drawing, so it
      // needs its own plate — grey-on-grey vanished the moment the panel had
      // an image behind it.
      if (shot.shotType) {
        const label = shot.shotType.toUpperCase();
        doc.font('Helvetica-Bold').fontSize(7);
        const tw = Math.min(doc.widthOfString(label, { characterSpacing: 0.5 }) + 10, frameW - 40);
        doc.rect(x + frameW - tw, y, tw, 14).fill(C.ink);
        doc.fillColor(C.white).font('Helvetica-Bold').fontSize(7)
          .text(label, x + frameW - tw, y + 4, { width: tw, align: 'center', lineBreak: false, characterSpacing: 0.5 });
      }

      // Annotations. When ruled lines are on they take the bottom of the cell,
      // so the printed text must stop above them.
      const textZoneH = annoH - linesH;
      if (opts.annotations) {
        let ay = y + frameH + 6;
        if (shot.scene) {
          doc.fillColor(C.light).font('Helvetica-Bold').fontSize(6.5)
            .text(shot.scene.toUpperCase(), x, ay, { width: frameW, lineBreak: false, ellipsis: true, characterSpacing: 0.6 });
          ay += 9;
        }
        const meta = [shot.camera, shot.emotionalBeat].filter(Boolean).join('  ·  ');
        // one line each, clipped with an ellipsis: a long camera position used to wrap and print over the action text
        if (meta) {
          doc.fillColor(C.mid).font('Helvetica-Oblique').fontSize(7).text(meta, x, ay, { width: frameW, height: 8, ellipsis: true });
          ay += 9;
        }
        if (shot.cameraPosition) {
          doc.fillColor(C.light).font('Helvetica-Oblique').fontSize(6.5).text(`Cámara: ${shot.cameraPosition}`, x, ay, { width: frameW, height: 8, ellipsis: true });
          ay += 9;
        }
        doc.fillColor(C.dark).font('Helvetica').fontSize(7.5)
          .text(shot.action, x, ay, { width: frameW, height: Math.max(10, textZoneH - (ay - (y + frameH + 6)) - 10), lineGap: 1, ellipsis: true });
        if (shot.dialogue) {
          doc.fillColor(C.ink).font('Helvetica-Oblique').fontSize(7.5)
            .text(`“${shot.dialogue}”`, x, y + frameH + textZoneH - 12, { width: frameW, lineBreak: false, ellipsis: true });
        }
      }

      // Two ruled lines for notes written by hand on the printed board.
      if (opts.writingLines) {
        const base = y + frameH + textZoneH + 8;
        for (let l = 0; l < 2; l++) {
          const ly = base + l * 13;
          doc.moveTo(x, ly).lineTo(x + frameW, ly).lineWidth(0.5).strokeColor(C.border).stroke();
        }
      }
    }

    // Footer
    doc.fillColor(C.light).font('Helvetica').fontSize(7.5)
      .text(`${opts.projectTitle || 'Storyboard'} — pág ${p + 1}/${totalPages}`, ML, g.H - 26, { width: g.W - ML * 2, align: 'right', lineBreak: false });
  }

  doc.end();
  await done;
  return Buffer.concat(chunks);
}
