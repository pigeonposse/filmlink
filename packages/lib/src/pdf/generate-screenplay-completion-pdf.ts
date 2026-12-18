/**
 * generate-screenplay-completion-pdf.ts
 * Full completion guide for an incomplete screenplay — 11+ pages:
 *   1  Cover
 *   2  Story Diagnosis (what works / needs work / missing structure / characters)
 *   3  Dramatic Arc of existing pages
 *   4  Tension Map
 *   5  Thematic Analysis + Opening Assessment
 *   6  Improvement Opportunities
 *   7  Completion Priorities (action plan for finishing)
 *   8+ Scene Plan
 *   N  Nomenclature Notes + Extra Ideas
 *   N  Colour Palettes
 *   N  Back cover
 */

import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type { ScreenplayCompletionGuide } from '@/lib/services/screenplay-completion';
import { materialize } from '@/lib/pipeline/generation-phase';

const logoPath = assetPath('logo-full.png');

const C = {
  black:   '#0f0f0f',
  white:   '#ffffff',
  ink:     '#1a1a2e',
  mid:     '#52525b',
  light:   '#a1a1aa',
  border:  '#e4e4e7',
  surface: '#f8f8f8',
  accent:  '#0f172a',
  good:    '#166534',
  goodBg:  '#dcfce7',
  warn:    '#854d0e',
  warnBg:  '#fef9c3',
  bad:     '#7f1d1d',
  badBg:   '#fee2e2',
  blue:    '#1e40af',
  blueBg:  '#eff6ff',
  scene:   '#1e40af',
  sceneBg: '#eff6ff',
};

const PAGE_W = 595.28, PAGE_H = 841.89, ML = 56, MR = 56;
const BODY_W = PAGE_W - ML - MR;

function hex2rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
}

function addPage(doc: PDFKit.PDFDocument) {
  doc.addPage({ size: [PAGE_W, PAGE_H], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
}

function pageFooter(doc: PDFKit.PDFDocument, n: number, title: string) {
  const y = PAGE_H - 36;
  doc.moveTo(ML, y-6).lineTo(PAGE_W-MR, y-6).strokeColor(C.border).lineWidth(0.5).stroke();
  doc.font('Helvetica').fontSize(8).fillColor(C.light)
    .text(`${title} — Completion Guide`, ML, y, { width: BODY_W / 2 })
    .text(`Page ${n}`, ML + BODY_W / 2, y, { width: BODY_W / 2, align: 'right' });
}

function sectionTitle(doc: PDFKit.PDFDocument, title: string, y: number): number {
  doc.moveTo(ML, y).lineTo(PAGE_W-MR, y).strokeColor(C.border).lineWidth(0.5).stroke();
  y += 12;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(C.accent).text(title.toUpperCase(), ML, y);
  return y + 22;
}

function label(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.light)
     .text(text.toUpperCase(), ML, y, { characterSpacing: 1 });
  return doc.y + 4;
}

function bodyText(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
     .text(text, ML, y, { width: BODY_W, lineGap: 2.5, align: 'justify' });
  return doc.y + 8;
}

function bullet(doc: PDFKit.PDFDocument, text: string, x: number, y: number, clr = C.mid): number {
  doc.circle(x + 3, y + 5, 2.5).fillColor(clr).fill();
  doc.font('Helvetica').fontSize(9).fillColor(C.mid)
     .text(text, x + 12, y, { width: BODY_W - 12 });
  return y + doc.heightOfString(text, { width: BODY_W - 12 }) + 4;
}

function tag(doc: PDFKit.PDFDocument, x: number, y: number, text: string, bgHex: string, fgHex: string) {
  const pad = 8;
  doc.font('Helvetica').fontSize(8);
  const tw = doc.widthOfString(text);
  doc.roundedRect(x, y, tw + pad * 2, 16, 4).fillColor(bgHex).fill();
  doc.fillColor(fgHex).text(text, x + pad, y + 3.5, { lineBreak: false });
}

function priorityBadge(doc: PDFKit.PDFDocument, x: number, y: number, priority: string) {
  const colors: Record<string, { bg: string; fg: string }> = {
    high:   { bg: C.badBg,   fg: C.bad  },
    medium: { bg: C.warnBg,  fg: C.warn },
    low:    { bg: C.surface, fg: C.light },
  };
  const c = colors[priority] ?? colors.low;
  const tw = doc.font('Helvetica-Bold').fontSize(7).widthOfString(priority.toUpperCase());
  doc.roundedRect(x, y, tw + 12, 14, 3).fillColor(c.bg).fill();
  doc.fillColor(c.fg).text(priority.toUpperCase(), x + 6, y + 3, { lineBreak: false });
}

function scoreBar(doc: PDFKit.PDFDocument, x: number, y: number, score: number, max = 10, w = 200, h = 10) {
  doc.roundedRect(x, y, w, h, 4).fillColor(C.border).fill();
  const fill = Math.max(0, Math.min(1, score / max));
  const color = fill >= 0.7 ? C.good : fill >= 0.5 ? C.warn : C.bad;
  doc.roundedRect(x, y, w * fill, h, 4).fillColor(color).fill();
}

function safeNewPage(
  doc: PDFKit.PDFDocument,
  pageNum: number,
  title: string,
  y: number,
  needed = 120,
): { y: number; pageNum: number } {
  if (y > PAGE_H - needed) {
    pageFooter(doc, pageNum, title);
    addPage(doc);
    return { y: 56, pageNum: pageNum + 1 };
  }
  return { y, pageNum };
}

// ── Main ──────────────────────────────────────────────────────────────────────

export async function generateScreenplayCompletionPdf(
  guide: ScreenplayCompletionGuide,
  outputDir: string,
  outputName = 'screenplay-completion',
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  guide = materialize(guide);
  if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });
  const outPath = join(outputDir, `${outputName}.pdf`);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ autoFirstPage: false, bufferPages: true }) as PDFKit.PDFDocument;
    const stream = createWriteStream(outPath);
    doc.pipe(stream);

    let pageNum = 0;
    const title = guide.title;

    // ════════════════════════════════════════════════════════════
    // PAGE 1 — Cover
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;

    doc.rect(0, 0, PAGE_W, 52).fillColor(C.surface).fill();
    doc.moveTo(0, 52).lineTo(PAGE_W, 52).strokeColor(C.border).lineWidth(0.5).stroke();

    try {
      if (existsSync(logoPath)) doc.image(readFileSync(logoPath), ML, 14, { height: 24 });
    } catch { /* non-fatal */ }

    doc.font('Helvetica').fontSize(7).fillColor(C.light)
      .text('Screenplay Completion Guide', ML, 38, { characterSpacing: 1 });
    doc.font('Helvetica').fontSize(7.5).fillColor(C.light)
      .text('SCREENPLAY COMPLETION GUIDE', 0, 21, { width: PAGE_W - ML, align: 'right', characterSpacing: 1.5 });

    doc.font('Helvetica-Bold').fontSize(30).fillColor(C.ink)
      .text(title, ML, 72, { width: BODY_W - 80 });

    const th = doc.heightOfString(title, { width: BODY_W - 80 });
    let cy = 72 + th + 16;

    const stats = [
      { label: 'Pages Written',  value: String(guide.current_pages) },
      { label: 'Current Act',    value: guide.current_act },
      { label: 'Scenes Planned', value: String(guide.scene_plan.length) },
    ];
    const sw = BODY_W / stats.length;

    doc.moveTo(ML, cy).lineTo(ML + BODY_W, cy).strokeColor(C.border).lineWidth(0.5).stroke();
    cy += 12;
    stats.forEach((s, i) => {
      doc.font('Helvetica').fontSize(6.5).fillColor(C.light).text(s.label, ML + i*sw, cy, { characterSpacing: 1 });
      doc.font('Helvetica-Bold').fontSize(16).fillColor(C.ink).text(s.value, ML + i*sw, cy + 10);
    });
    cy += 40;

    doc.moveTo(ML, cy).lineTo(ML + BODY_W, cy).strokeColor(C.border).lineWidth(0.5).stroke();
    cy += 14;

    doc.font('Helvetica-Oblique').fontSize(10).fillColor(C.mid)
      .text(guide.current_position, ML, cy, { width: BODY_W, lineGap: 3 });

    // ════════════════════════════════════════════════════════════
    // PAGE 2 — Story Diagnosis
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    let y = 56;

    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text('Story Diagnosis', ML, y); y += 36;

    y = sectionTitle(doc, "What's Working", y);
    guide.what_works.forEach(w => { y = bullet(doc, w, ML, y, C.good); });
    y += 8;

    y = sectionTitle(doc, "Needs Work", y);
    guide.what_needs_work.forEach(w => { y = bullet(doc, w, ML, y, C.bad); });
    y += 8;

    y = sectionTitle(doc, "Missing Structure", y);
    doc.font('Helvetica').fontSize(9).fillColor(C.mid)
      .text(guide.missing_structure.summary, ML, y, { width: BODY_W });
    y += doc.heightOfString(guide.missing_structure.summary, { width: BODY_W }) + 10;

    if (guide.missing_structure.beats_missing.length > 0) {
      doc.font('Helvetica-Bold').fontSize(9).fillColor(C.accent).text('Missing beats:', ML, y);
      y += 14;
      let bx = ML;
      guide.missing_structure.beats_missing.forEach(b => {
        const pad = 8; const tw = doc.font('Helvetica').fontSize(8).widthOfString(b);
        if (bx + tw + pad*2 + 6 > ML + BODY_W) { bx = ML; y += 22; }
        doc.roundedRect(bx, y, tw+pad*2, 17, 4).fillColor(C.surface).fill();
        doc.font('Helvetica').fontSize(8).fillColor(C.mid).text(b, bx+pad, y+3.5, { lineBreak: false });
        bx += tw + pad*2 + 6;
      });
      y += 26;
    }

    y += 8;
    y = sectionTitle(doc, "Characters to Develop", y);
    guide.characters_to_develop.forEach(c => {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 60));
      doc.font('Helvetica-Bold').fontSize(9).fillColor(C.accent).text(c.name, ML, y); y += 13;
      doc.font('Helvetica').fontSize(8.5).fillColor(C.mid)
         .text(`Now: ${c.current_state}`, ML+12, y, { width: BODY_W-12 }); y += 12;
      doc.font('Helvetica').fontSize(8.5).fillColor(C.good)
         .text(`→ ${c.suggested_dev}`, ML+12, y, { width: BODY_W-12 });
      y += doc.heightOfString(c.suggested_dev, { width: BODY_W-12 }) + 10;
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 3 — Dramatic Arc
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text('Dramatic Arc', ML, y); y += 20;
    doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
       .text('Analysis of what has been written so far.', ML, y, { width: BODY_W });
    y = doc.y + 16;

    y = label(doc, 'Existing Arc', y);
    y = bodyText(doc, guide.dramatic_arc.existing_arc, y);

    if (guide.dramatic_arc.turning_points.length > 0) {
      y = label(doc, 'Turning Points Detected', y);
      guide.dramatic_arc.turning_points.forEach(tp => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
        y = bullet(doc, tp, ML, y, C.blue);
      });
      y += 8;
    }

    ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 80));
    y = label(doc, 'Narrative Momentum', y);
    y = bodyText(doc, guide.dramatic_arc.momentum_notes, y);

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 4 — Tension Map
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text('Tension Map', ML, y); y += 36;

    y = label(doc, 'Dramatic Curve', y);
    y = bodyText(doc, guide.tension_map.curve_description, y);

    if (guide.tension_map.peak_moments.length > 0) {
      y = label(doc, 'Peak Tension Moments', y);
      guide.tension_map.peak_moments.forEach(pm => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
        y = bullet(doc, pm, ML, y, C.good);
      });
      y += 8;
    }

    if (guide.tension_map.tension_valleys.length > 0) {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 60));
      y = label(doc, 'Tension Valleys', y);
      guide.tension_map.tension_valleys.forEach(tv => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
        y = bullet(doc, tv, ML, y, C.warn);
      });
      y += 8;
    }

    if (guide.tension_map.pacing_issues.length > 0) {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 60));
      y = label(doc, 'Pacing Issues', y);
      guide.tension_map.pacing_issues.forEach(pi => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
        y = bullet(doc, pi, ML, y, C.bad);
      });
    }

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 5 — Thematic Analysis + Opening Assessment
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text('Thematic Analysis', ML, y); y += 36;

    if (guide.thematic_analysis.central_themes.length > 0) {
      y = label(doc, 'Central Themes', y);
      let tx2 = ML;
      guide.thematic_analysis.central_themes.forEach(theme => {
        const tw = doc.font('Helvetica').fontSize(9).widthOfString(theme);
        if (tx2 + tw + 22 > ML + BODY_W) { tx2 = ML; y += 20; }
        tag(doc, tx2, y, theme, C.blueBg, C.blue);
        tx2 += tw + 22;
      });
      y += 24;
    }

    y = label(doc, 'Theme Development (so far)', y);
    y = bodyText(doc, guide.thematic_analysis.theme_development, y);

    if (guide.thematic_analysis.suggested_themes.length > 0) {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 80));
      y = label(doc, 'Themes to Develop in Remaining Pages', y);
      guide.thematic_analysis.suggested_themes.forEach(st => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
        y = bullet(doc, st, ML, y, C.blue);
      });
      y += 12;
    }

    // Opening Assessment
    ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 120));
    y = sectionTitle(doc, 'Opening Assessment', y);

    const hookScore = guide.opening_assessment.hook_quality;
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.accent).text('Hook Quality', ML, y);
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.accent).text(`${hookScore}/10`, ML + 120, y);
    y += 16;
    scoreBar(doc, ML, y, hookScore); y += 24;

    y = label(doc, 'Analysis', y);
    y = bodyText(doc, guide.opening_assessment.hook_analysis, y);

    const osaY = y;
    const swCols2 = [
      { offset: 0,              clr: C.good, lbl: 'What Works', val: guide.opening_assessment.what_works },
      { offset: BODY_W / 2 + 8, clr: C.bad,  lbl: 'What to Fix', val: guide.opening_assessment.what_to_fix },
    ];
    swCols2.forEach(({ offset, clr, lbl, val }) => {
      doc.font('Helvetica-Bold').fontSize(9).fillColor(clr).text(lbl, ML + offset, osaY);
      doc.font('Helvetica').fontSize(9).fillColor(C.mid)
         .text(val, ML + offset + 12, osaY + 14, { width: BODY_W / 2 - 20 });
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 6 — Improvement Opportunities
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text('Key Improvement Opportunities', ML, y); y += 20;
    doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
       .text('Changes to make before continuing — ordered by impact.', ML, y, { width: BODY_W });
    y = doc.y + 16;

    guide.improvement_opportunities.forEach((opp, i) => {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 60));
      const numW = 28;
      doc.roundedRect(ML, y, numW, numW, 6).fillColor(C.accent).fill();
      doc.font('Helvetica-Bold').fontSize(11).fillColor(C.white)
         .text(String(i + 1), ML, y + 7, { width: numW, align: 'center' });
      doc.font('Helvetica').fontSize(10).fillColor(C.mid)
         .text(opp, ML + numW + 10, y + 6, { width: BODY_W - numW - 10 });
      y += Math.max(numW + 8, doc.heightOfString(opp, { width: BODY_W - numW - 10 }) + 14);
      if (i < guide.improvement_opportunities.length - 1) {
        doc.moveTo(ML, y).lineTo(ML + BODY_W, y).strokeColor(C.border).lineWidth(0.4).stroke();
        y += 10;
      }
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 7 — Completion Priorities
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text('Completion Priorities', ML, y); y += 20;
    doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
       .text('Step-by-step action plan for finishing your screenplay.', ML, y, { width: BODY_W });
    y = doc.y + 16;

    guide.completion_priorities.forEach((item) => {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 70));
      const blockH = Math.max(50, 16 + doc.font('Helvetica').fontSize(9).heightOfString(item.action, { width: BODY_W - 80, lineGap: 2 }) + 16);
      doc.roundedRect(ML, y, BODY_W, blockH, 6).fillColor(C.surface).fill();
      priorityBadge(doc, PAGE_W - MR - 60, y + (blockH - 14) / 2, item.priority);
      doc.font('Helvetica-Bold').fontSize(9).fillColor(C.accent)
         .text(item.section, ML + 12, y + 8, { width: BODY_W - 80 });
      doc.font('Helvetica').fontSize(9).fillColor(C.mid)
         .text(item.action, ML + 12, y + 22, { width: BODY_W - 80, lineGap: 2 });
      y += blockH + 8;
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // Professional Assessment
    // ════════════════════════════════════════════════════════════
    const pa = guide.professional_assessment;
    if (pa) {
      addPage(doc); pageNum++; y = 56;
      doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text('Valoración Profesional', ML, y); y += 22;
      const rows: [string, string | undefined][] = [
        ['Clímax y resolución', pa.climax_resolution], ['Suspense, anticipación y payoff', pa.suspense_payoff],
        ['Motivos recurrentes y símbolos', pa.recurring_motifs], ['Uso del tiempo', pa.time_handling],
        ['Descripción vs acción vs diálogo', pa.prose_balance], ['Figuras retóricas y recursos', pa.literary_devices],
        ['Originalidad', pa.originality], ['Coherencia interna', pa.internal_coherence],
        ['Impacto emocional e intelectual', pa.impact], ['Valor artístico, literario y comercial', pa.value],
      ];
      for (const [lab, val] of rows) {
        if (!val) continue;
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 60));
        doc.font('Helvetica-Bold').fontSize(7).fillColor(C.accent).text(lab.toUpperCase(), ML, y, { characterSpacing: 0.6 });
        y = doc.y + 3;
        doc.font('Helvetica').fontSize(9.5).fillColor(C.mid).text(val, ML, y, { width: BODY_W, lineGap: 2.5 });
        y = doc.y + 10;
      }
      pageFooter(doc, pageNum, title);
    }

    // ════════════════════════════════════════════════════════════
    // PAGE 8+ — Scene Plan
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text('Scene Plan', ML, y); y += 36;

    guide.scene_plan.forEach((scene, si) => {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 68));

      doc.rect(ML-4, y, BODY_W+8, 20).fillColor(C.sceneBg).fill();
      doc.font('Helvetica-Bold').fontSize(8).fillColor(C.scene)
        .text(`SCENE ${scene.number}  ·  ${scene.slugline}`, ML, y+5);
      doc.font('Helvetica').fontSize(7.5).fillColor(C.scene)
        .text(`~${scene.page_estimate} page${scene.page_estimate > 1 ? 's' : ''}`, PAGE_W-MR-50, y+5, { width: 46, align: 'right' });
      y += 24;

      // Development — the detailed unfolding of the scene (the heart)
      if (scene.development) {
        doc.font('Helvetica').fontSize(9.5).fillColor(C.ink)
          .text(scene.development, ML, y, { width: BODY_W, lineGap: 3, align: 'justify' });
        y = doc.y + 6;
      }

      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.accent).text('Purpose: ', ML, y, { continued: true });
      doc.font('Helvetica').fontSize(8.5).fillColor(C.mid).text(scene.purpose);
      y += doc.heightOfString(scene.purpose, { width: BODY_W }) + 4;

      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.accent).text('Action: ', ML, y, { continued: true });
      doc.font('Helvetica').fontSize(8.5).fillColor(C.mid).text(scene.key_action, { width: BODY_W - 50 });
      y += doc.heightOfString(scene.key_action, { width: BODY_W-50 }) + 4;

      if (scene.dialogue_note) {
        doc.font('Helvetica-Oblique').fontSize(8).fillColor(C.mid)
          .text(`"${scene.dialogue_note}"`, ML+12, y, { width: BODY_W-12 });
        y += doc.heightOfString(scene.dialogue_note, { width: BODY_W-12 }) + 4;
      }

      if (si < guide.scene_plan.length - 1) {
        doc.moveTo(ML, y+4).lineTo(ML+BODY_W, y+4).strokeColor(C.border).lineWidth(0.4).stroke();
        y += 14;
      } else { y += 8; }
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // Nomenclature Notes + Extra Ideas
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    y = sectionTitle(doc, 'Format & Nomenclature Notes', y);
    guide.nomenclature_notes.forEach(n => { y = bullet(doc, n, ML, y, C.blue); });
    y += 16;

    y = sectionTitle(doc, 'Extra Creative Ideas', y);
    guide.extra_ideas.forEach(idea => { y = bullet(doc, idea, ML, y, C.mid); });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // Colour Palettes
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink).text('Scene Colour Palettes', ML, y); y += 36;

    const SW = 44, SH = 44, GAP = 6;
    guide.color_palettes.forEach((palette, pi) => {
      if (y + 120 > PAGE_H - 56) { pageFooter(doc, pageNum, title); addPage(doc); pageNum++; y = 56; }

      doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(palette.scene_type, ML, y);
      doc.font('Helvetica').fontSize(8.5).fillColor(C.mid).text(palette.mood, ML, y+14);
      y += 30;

      palette.colors.forEach((c, ci) => {
        const sx = ML + ci*(SW+GAP);
        const [r, g, b] = hex2rgb(c.hex);
        doc.roundedRect(sx, y, SW, SH, 6).fillColor([r,g,b]).fill();
        doc.font('Helvetica').fontSize(6.5).fillColor(C.mid)
          .text(c.hex.toUpperCase(), sx, y+SH+3, { width: SW, align: 'center' })
          .text(c.name, sx, y+SH+12, { width: SW, align: 'center' });
      });
      y += SH + 30;

      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(C.mid)
        .text(palette.rationale, ML, y, { width: BODY_W });
      y += doc.heightOfString(palette.rationale, { width: BODY_W }) + 20;

      if (pi < guide.color_palettes.length - 1) {
        doc.moveTo(ML, y).lineTo(ML+BODY_W, y).strokeColor(C.border).lineWidth(0.4).stroke();
        y += 14;
      }
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // Back cover
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    doc.rect(0, 0, PAGE_W, PAGE_H).fillColor(C.white).fill();
    doc.moveTo(0, 0).lineTo(PAGE_W, 0).strokeColor(C.border).lineWidth(0.5).stroke();

    try {
      if (existsSync(logoPath)) {
        const logoW = 140;
        doc.image(readFileSync(logoPath), (PAGE_W - logoW) / 2, PAGE_H / 2 - 30, { width: logoW });
      }
    } catch { /* non-fatal */ }

    doc.font('Helvetica').fontSize(11).fillColor(C.mid)
      .text('AI tools for serious writers.', 0, PAGE_H / 2 + 26, { width: PAGE_W, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor(C.light)
      .text('filmlink.pigeonposse.com', 0, PAGE_H / 2 + 44, { width: PAGE_W, align: 'center' });
    doc.moveTo(ML, PAGE_H - 40).lineTo(PAGE_W - MR, PAGE_H - 40)
      .strokeColor(C.border).lineWidth(0.5).stroke();

    doc.end();
    stream.on('finish', () => resolve(outPath));
    stream.on('error', reject);
  });
}
