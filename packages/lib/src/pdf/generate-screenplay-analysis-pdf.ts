/**
 * generate-screenplay-analysis-pdf.ts
 * Full screenplay analysis report — 11+ pages:
 *   1  Cover
 *   2  Act Structure + Character Weight + Strengths/Weaknesses
 *   3  Nomenclature & Format Report
 *   4  Dramatic Arc
 *   5  Tension Map
 *   6  Thematic Analysis + Opening Assessment
 *   7  Improvement Opportunities
 *   8  Rewrite Action Plan
 *   9+ Scene Colour Palettes
 *   N  Back cover
 */

import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import type { ScreenplayAnalysis } from '@/lib/services/screenplay-analysis';
import { actBalanceChart, chapterBarChart } from './charts';
import { materialize } from '@/lib/pipeline/generation-phase';

/** Parse a page range like "1-30", "30 - 75", "p. 12" → numeric page span. */
function pageSpan(range: string): number {
  const nums = (range.match(/\d+/g) ?? []).map(Number);
  if (nums.length >= 2) return Math.max(1, Math.abs(nums[1] - nums[0]) + 1);
  if (nums.length === 1) return 1;
  return 0;
}

const logoPath = assetPath('logo-full.png');

const C = {
  black:   '#0f0f0f',
  white:   '#ffffff',
  ink:     '#1a1a1a',
  mid:     '#52525b',
  light:   '#a1a1aa',
  border:  '#e4e4e7',
  surface: '#f4f4f4',
  accent:  '#1a1a1a',
  good:    '#1a1a1a',
  goodBg:  '#efefef',
  warn:    '#3c3c3c',
  warnBg:  '#e8e8e8',
  bad:     '#555555',
  badBg:   '#e0e0e0',
  blue:    '#1a1a1a',
  blueBg:  '#f0f0f0',
};

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const ML = 56; const MR = 56; const BODY_W = PAGE_W - ML - MR;

function hex2rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)];
}

function addPage(doc: PDFKit.PDFDocument) {
  doc.addPage({ size: [PAGE_W, PAGE_H], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
}

function pageFooter(doc: PDFKit.PDFDocument, pageNum: number, title: string) {
  const y = PAGE_H - 36;
  doc.moveTo(ML, y - 6).lineTo(PAGE_W - MR, y - 6).strokeColor(C.border).lineWidth(0.5).stroke();
  doc.font('Helvetica').fontSize(8).fillColor(C.light)
    .text(`${title} — Screenplay Analysis`, ML, y, { width: BODY_W / 2 })
    .text(`Page ${pageNum}`, ML + BODY_W / 2, y, { width: BODY_W / 2, align: 'right' });
}

function sectionTitle(doc: PDFKit.PDFDocument, title: string, y: number): number {
  doc.moveTo(ML, y).lineTo(PAGE_W - MR, y).strokeColor(C.border).lineWidth(0.5).stroke();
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

function scoreBar(doc: PDFKit.PDFDocument, x: number, y: number, score: number, max = 10, w = 120, h = 8) {
  doc.roundedRect(x, y, w, h, 4).fillColor(C.border).fill();
  const fill = Math.max(0, Math.min(1, score / max));
  const color = fill >= 0.7 ? C.good : fill >= 0.5 ? C.warn : C.bad;
  doc.roundedRect(x, y, w * fill, h, 4).fillColor(color).fill();
}

function tag(doc: PDFKit.PDFDocument, x: number, y: number, text: string, bgHex: string, fgHex: string) {
  const pad = 8;
  doc.font('Helvetica').fontSize(8);
  const tw = doc.widthOfString(text);
  doc.roundedRect(x, y, tw + pad * 2, 16, 4).fillColor(bgHex).fill();
  doc.fillColor(fgHex).text(text, x + pad, y + 3.5, { lineBreak: false });
}

function bullet(doc: PDFKit.PDFDocument, text: string, x: number, y: number, color = C.mid): number {
  doc.circle(x + 3, y + 5, 2.5).fillColor(color).fill();
  doc.font('Helvetica').fontSize(9).fillColor(C.mid)
     .text(text, x + 12, y, { width: BODY_W - 12, lineBreak: true });
  return y + doc.heightOfString(text, { width: BODY_W - 12 }) + 4;
}

function priorityBadge(doc: PDFKit.PDFDocument, x: number, y: number, priority: string) {
  const colors: Record<string, { bg: string; fg: string }> = {
    high:   { bg: C.badBg,  fg: C.bad  },
    medium: { bg: C.warnBg, fg: C.warn },
    low:    { bg: C.surface, fg: C.light },
  };
  const c = colors[priority] ?? colors.low;
  const tw = doc.font('Helvetica-Bold').fontSize(7).widthOfString(priority.toUpperCase());
  doc.roundedRect(x, y, tw + 12, 14, 3).fillColor(c.bg).fill();
  doc.fillColor(c.fg).text(priority.toUpperCase(), x + 6, y + 3, { lineBreak: false });
}

function pageHeader(doc: PDFKit.PDFDocument, title: string, y: number): number {
  doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink)
     .text(title, ML, y, { width: BODY_W });
  return doc.y + 20;
}

function safeNewPage(doc: PDFKit.PDFDocument, pageNum: number, title: string, y: number, needed = 120): { y: number; pageNum: number } {
  if (y > PAGE_H - needed) {
    pageFooter(doc, pageNum, title);
    addPage(doc);
    return { y: 56, pageNum: pageNum + 1 };
  }
  return { y, pageNum };
}

// ── Main ─────────────────────────────────────────────────────────────────────

export async function generateScreenplayAnalysisPdf(
  report: ScreenplayAnalysis,
  outputDir: string,
  outputName = 'screenplay-analysis',
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  report = materialize(report);

  if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });
  const outPath = join(outputDir, `${outputName}.pdf`);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ autoFirstPage: false, bufferPages: true }) as PDFKit.PDFDocument;
    const stream = createWriteStream(outPath);
    doc.pipe(stream);

    let pageNum = 0;
    const title = report.title;

    // ════════════════════════════════════════════════════════════
    // PAGE 1 — Cover (full white, professional)
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;

    // Top thin black rule
    doc.rect(0, 0, PAGE_W, 2).fillColor(C.ink).fill();

    // Logo — top-left, prominent
    let logoDrawn = false;
    try {
      if (existsSync(logoPath)) {
        doc.image(readFileSync(logoPath), ML, 22, { height: 32 });
        logoDrawn = true;
      }
    } catch { /* non-fatal */ }
    if (!logoDrawn) {
      doc.font('Helvetica-Bold').fontSize(14).fillColor(C.ink).text('filmlink.pigeonposse.com', ML, 26);
    }

    // Report type — top-right
    doc.font('Helvetica').fontSize(7).fillColor(C.light)
      .text('SCREENPLAY ANALYSIS REPORT', 0, 28, { width: PAGE_W - MR, align: 'right', characterSpacing: 1.5 });

    // Separator
    doc.moveTo(ML, 72).lineTo(PAGE_W - MR, 72).strokeColor(C.ink).lineWidth(0.75).stroke();

    doc.font('Helvetica-Bold').fontSize(32).fillColor(C.ink)
      .text(title, ML, 88, { width: BODY_W - 80 });

    const titleH = doc.heightOfString(title, { width: BODY_W - 80 });
    let cy = 88 + titleH + 16;

    const stats = [
      { label: 'Est. Pages', value: String(report.estimated_pages) },
      { label: 'Scenes',     value: String(report.scene_count) },
      { label: 'Format',     value: report.format_type },
      { label: 'Score',      value: `${report.overall_score}/10` },
    ];
    const statW = BODY_W / stats.length;

    doc.moveTo(ML, cy).lineTo(ML + BODY_W, cy).strokeColor(C.border).lineWidth(0.5).stroke();
    cy += 12;

    stats.forEach((s, i) => {
      const sx = ML + i * statW;
      doc.font('Helvetica').fontSize(6.5).fillColor(C.light).text(s.label, sx, cy, { characterSpacing: 1 });
      doc.font('Helvetica-Bold').fontSize(16).fillColor(C.ink).text(s.value, sx, cy + 10);
    });

    cy += 40;
    doc.moveTo(ML, cy).lineTo(ML + BODY_W, cy).strokeColor(C.border).lineWidth(0.5).stroke();
    cy += 14;

    doc.font('Helvetica-Oblique').fontSize(10).fillColor(C.mid)
      .text(report.summary, ML, cy, { width: BODY_W, lineGap: 3 });

    // ════════════════════════════════════════════════════════════
    // PAGE 2 — Act Structure + Character Weight + Strengths/Weaknesses
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    let y = 56;

    y = pageHeader(doc, title, y);
    y = sectionTitle(doc, 'Act Structure', y);

    const acts = [
      { label: 'ACT I',    value: report.act_structure.act1_pages },
      { label: 'Midpoint', value: report.act_structure.midpoint },
      { label: 'ACT II',   value: report.act_structure.act2_pages },
      { label: 'ACT III',  value: report.act_structure.act3_pages },
    ];
    acts.forEach((a) => {
      doc.font('Helvetica-Bold').fontSize(9).fillColor(C.accent).text(a.label, ML, y);
      doc.font('Helvetica').fontSize(9).fillColor(C.mid).text(a.value, ML + 80, y);
      y += 16;
    });
    doc.font('Helvetica').fontSize(9).fillColor(C.mid)
       .text(report.act_structure.notes, ML, y + 4, { width: BODY_W });
    y += doc.heightOfString(report.act_structure.notes, { width: BODY_W }) + 16;

    // Visual: structural balance across the three acts (by page span).
    const actBars = [
      { label: 'ACT I',   intensity: pageSpan(report.act_structure.act1_pages), count: pageSpan(report.act_structure.act1_pages) },
      { label: 'ACT II',  intensity: pageSpan(report.act_structure.act2_pages), count: pageSpan(report.act_structure.act2_pages) },
      { label: 'ACT III', intensity: pageSpan(report.act_structure.act3_pages), count: pageSpan(report.act_structure.act3_pages) },
    ];
    if (actBars.some(a => a.intensity > 0)) {
      if (y + 150 > PAGE_H - 56) { addPage(doc); pageNum++; y = 56; }
      y = actBalanceChart(doc, ML, y, BODY_W, 100, actBars, { unit: 'pages' });
      y += 10;
    }

    // Characters table
    if (y + 200 > PAGE_H - 56) { addPage(doc); pageNum++; y = 56; }
    y = sectionTitle(doc, 'Character Weight', y);

    // Visual: character weight by dialogue lines (bars).
    const charBars = (report.characters ?? []).slice(0, 12)
      .map(c => ({ label: c.name, value: c.dialogue_count }))
      .filter(b => b.value > 0);
    if (charBars.length >= 2) {
      y = chapterBarChart(doc, ML, y, BODY_W, 96, charBars);
      y += 12;
    }

    const colW = [BODY_W * 0.22, BODY_W * 0.10, BODY_W * 0.14, BODY_W * 0.16, BODY_W * 0.38];
    const headers = ['Name', 'Lines', 'Screen Time', 'Role', 'Arc'];
    headers.forEach((h, i) => {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(C.accent)
        .text(h, ML + colW.slice(0, i).reduce((a, b) => a + b, 0), y);
    });
    y += 14;
    doc.moveTo(ML, y).lineTo(ML + BODY_W, y).strokeColor(C.border).lineWidth(0.5).stroke();
    y += 6;

    (report.characters ?? []).slice(0, 10).forEach((c, ci) => {
      if (ci % 2 === 0) doc.rect(ML - 4, y - 2, BODY_W + 8, 14).fillColor(C.surface).fill();
      const row = [c.name, String(c.dialogue_count), c.screen_time, c.role, c.arc];
      row.forEach((v, i) => {
        doc.font('Helvetica').fontSize(8).fillColor(C.mid)
          .text(v, ML + colW.slice(0, i).reduce((a, b) => a + b, 0), y, { width: colW[i] - 4, ellipsis: true, lineBreak: false });
      });
      y += 14;
    });
    y += 12;

    // Strengths & Weaknesses
    y = sectionTitle(doc, 'Strengths & Weaknesses', y);
    const swCols = [0, BODY_W / 2 + 8];
    ['Strengths', 'Weaknesses'].forEach((lbl, li) => {
      const items = li === 0 ? report.strengths : report.weaknesses;
      const clr   = li === 0 ? C.good : C.bad;
      doc.font('Helvetica-Bold').fontSize(9).fillColor(clr).text(lbl, ML + swCols[li], y);
      let ly = y + 16;
      items.forEach(item => {
        const tx = ML + swCols[li] + 12;
        doc.circle(tx - 8, ly + 4, 2.5).fillColor(clr).fill();
        doc.font('Helvetica').fontSize(8.5).fillColor(C.mid)
          .text(item, tx, ly, { width: BODY_W / 2 - 20 });
        ly += doc.heightOfString(item, { width: BODY_W / 2 - 20 }) + 5;
      });
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 3 — Nomenclature & Format Report
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    y = pageHeader(doc, 'Nomenclature & Format Report', y);

    const fscore = report.nomenclature.format_score;
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.accent).text('Format Score', ML, y);
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.accent).text(`${fscore}/10`, ML + 150, y);
    y += 16;
    scoreBar(doc, ML, y, fscore, 10, 200, 10); y += 24;

    const nomSections: { label: string; value: string }[] = [
      { label: 'Sluglines',      value: report.nomenclature.sluglines_quality },
      { label: 'Parentheticals', value: report.nomenclature.parentheticals_quality },
      { label: 'Camera Dirs.',   value: report.nomenclature.camera_directions_noted },
    ];
    nomSections.forEach(({ label: lbl, value }) => {
      doc.font('Helvetica-Bold').fontSize(9).fillColor(C.accent).text(lbl + ':', ML, y);
      doc.font('Helvetica').fontSize(9).fillColor(C.mid).text(value, ML + 100, y, { width: BODY_W - 100 });
      y += doc.heightOfString(value, { width: BODY_W - 100 }) + 12;
    });

    y += 4;
    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.accent).text('Transitions found:', ML, y);
    let tx = ML + 130;
    (report.nomenclature.transitions_used ?? []).forEach(tr => {
      tag(doc, tx, y - 1, tr, C.surface, C.mid); tx += doc.widthOfString(tr) + 20;
    });
    y += 22;

    doc.font('Helvetica-Bold').fontSize(9).fillColor(C.accent).text('Dialogue extensions:', ML, y);
    tx = ML + 130;
    (report.nomenclature.dialogue_extensions_found ?? []).forEach(ext => {
      tag(doc, tx, y - 1, ext, C.surface, C.mid); tx += doc.widthOfString(ext) + 20;
    });
    y += 30;

    y = sectionTitle(doc, 'Issues', y);
    (report.nomenclature.issues ?? []).forEach(issue => { y = bullet(doc, issue, ML, y, C.bad); });

    y += 8;
    y = sectionTitle(doc, 'Recommendations', y);
    (report.nomenclature.recommendations ?? []).forEach(rec => { y = bullet(doc, rec, ML, y, C.good); });

    y += 16;
    doc.font('Helvetica-Oblique').fontSize(9).fillColor(C.mid)
       .text(report.pacing_notes, ML, y, { width: BODY_W });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 4 — Dramatic Arc
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    y = pageHeader(doc, 'Dramatic Arc', y);

    y = label(doc, 'Act Breakdown', y);
    y = bodyText(doc, report.dramatic_arc.act_breakdown, y);

    y = label(doc, 'Turning Points', y);
    (report.dramatic_arc.turning_points ?? []).forEach(tp => {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
      y = bullet(doc, tp, ML, y, C.blue);
    });
    y += 8;

    ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 80));
    y = label(doc, 'Narrative Momentum', y);
    y = bodyText(doc, report.dramatic_arc.momentum_notes, y);

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 5 — Tension Map
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    y = pageHeader(doc, 'Tension Map', y);

    y = label(doc, 'Dramatic Curve', y);
    y = bodyText(doc, report.tension_map.curve_description, y);

    if (report.tension_map.peak_moments.length > 0) {
      y = label(doc, 'Peak Tension Moments', y);
      (report.tension_map.peak_moments ?? []).forEach(pm => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
        y = bullet(doc, pm, ML, y, C.good);
      });
      y += 8;
    }

    if (report.tension_map.tension_valleys.length > 0) {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 60));
      y = label(doc, 'Tension Valleys', y);
      (report.tension_map.tension_valleys ?? []).forEach(tv => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
        y = bullet(doc, tv, ML, y, C.warn);
      });
      y += 8;
    }

    if (report.tension_map.pacing_issues.length > 0) {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 60));
      y = label(doc, 'Pacing Issues', y);
      (report.tension_map.pacing_issues ?? []).forEach(pi => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
        y = bullet(doc, pi, ML, y, C.bad);
      });
    }

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 6 — Thematic Analysis + Opening Assessment
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    y = pageHeader(doc, 'Thematic Analysis', y);

    if (report.thematic_analysis.central_themes.length > 0) {
      y = label(doc, 'Central Themes', y);
      let tx2 = ML;
      (report.thematic_analysis.central_themes ?? []).forEach(theme => {
        const tw = doc.font('Helvetica').fontSize(9).widthOfString(theme);
        if (tx2 + tw + 22 > ML + BODY_W) { tx2 = ML; y += 20; }
        tag(doc, tx2, y, theme, C.blueBg, C.blue);
        tx2 += tw + 22;
      });
      y += 24;
    }

    y = label(doc, 'Theme Development', y);
    y = bodyText(doc, report.thematic_analysis.theme_development, y);

    if (report.thematic_analysis.symbolic_elements.length > 0) {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 80));
      y = label(doc, 'Symbolic Elements & Motifs', y);
      (report.thematic_analysis.symbolic_elements ?? []).forEach(se => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 40));
        y = bullet(doc, se, ML, y, C.blue);
      });
      y += 12;
    }

    // Opening Assessment
    ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 120));
    y = sectionTitle(doc, 'Opening Assessment', y);

    const hookScore = report.opening_assessment.hook_quality;
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.accent)
       .text('Hook Quality', ML, y);
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.accent)
       .text(`${hookScore}/10`, ML + 120, y);
    y += 16;
    scoreBar(doc, ML, y, hookScore, 10, 200, 10); y += 24;

    y = label(doc, 'Analysis', y);
    y = bodyText(doc, report.opening_assessment.hook_analysis, y);

    const swCols2 = [[0, C.good, 'What Works'], [BODY_W / 2 + 8, C.bad, 'What to Fix']] as const;
    const osaY = y;
    swCols2.forEach(([offset, clr, lbl]) => {
      doc.font('Helvetica-Bold').fontSize(9).fillColor(clr)
         .text(lbl, ML + offset, osaY);
      const val = lbl === 'What Works' ? report.opening_assessment.what_works : report.opening_assessment.what_to_fix;
      doc.font('Helvetica').fontSize(9).fillColor(C.mid)
         .text(val, ML + offset + 12, osaY + 14, { width: BODY_W / 2 - 20 });
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 7 — Improvement Opportunities
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    y = pageHeader(doc, 'Key Improvement Opportunities', y);
    doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
       .text('Ordered by narrative impact — address these to make the greatest difference.', ML, y, { width: BODY_W });
    y = doc.y + 16;

    (report.improvement_opportunities ?? []).forEach((opp, i) => {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 60));

      const numW = 28;
      doc.roundedRect(ML, y, numW, numW, 6).fillColor(C.accent).fill();
      doc.font('Helvetica-Bold').fontSize(11).fillColor(C.white)
         .text(String(i + 1), ML, y + 7, { width: numW, align: 'center' });

      doc.font('Helvetica').fontSize(10).fillColor(C.mid)
         .text(opp, ML + numW + 10, y + 6, { width: BODY_W - numW - 10 });

      y += Math.max(numW + 8, doc.heightOfString(opp, { width: BODY_W - numW - 10 }) + 14);

      if (i < report.improvement_opportunities.length - 1) {
        doc.moveTo(ML, y).lineTo(ML + BODY_W, y).strokeColor(C.border).lineWidth(0.4).stroke();
        y += 10;
      }
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 8 — Rewrite Action Plan
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    y = pageHeader(doc, 'Rewrite Action Plan', y);

    (report.rewrite_action_plan ?? []).forEach((item, i) => {
      ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 70));

      const blockH = Math.max(50, 16 + doc.font('Helvetica').fontSize(9).heightOfString(item.action, { width: BODY_W - 120, lineGap: 2 }) + 16);
      doc.roundedRect(ML, y, BODY_W, blockH, 6).fillColor(C.surface).fill();

      // Priority badge
      priorityBadge(doc, PAGE_W - MR - 60, y + (blockH - 14) / 2, item.priority);

      // Section
      doc.font('Helvetica-Bold').fontSize(9).fillColor(C.accent)
         .text(item.section, ML + 12, y + 8, { width: BODY_W - 80 });

      // Action
      doc.font('Helvetica').fontSize(9).fillColor(C.mid)
         .text(item.action, ML + 12, y + 22, { width: BODY_W - 80, lineGap: 2 });

      y += blockH + 8;
    });

    pageFooter(doc, pageNum, title);

    // ════════════════════════════════════════════════════════════
    // PAGE 8b — How to Elevate Your Screenplay (targeted recommendations)
    // ════════════════════════════════════════════════════════════
    if (report.elevation_plan?.points?.length) {
      addPage(doc); pageNum++;
      y = 56;
      y = pageHeader(doc, title, y);
      y = sectionTitle(doc, 'How to Elevate Your Screenplay', y);
      if (report.elevation_plan.summary) {
        doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
           .text(report.elevation_plan.summary, ML, y, { width: BODY_W, lineGap: 2.5 });
        y = doc.y + 14;
      }
      report.elevation_plan.points.forEach((pt) => {
        ({ y, pageNum } = safeNewPage(doc, pageNum, title, y, 76));
        doc.font('Helvetica-Bold').fontSize(11).fillColor(C.ink).text(pt.location, ML, y, { width: BODY_W });
        y = doc.y + 1;
        const tag = [String(pt.priority || '').toUpperCase(), pt.technique].filter(Boolean).join('  ·  ');
        if (tag) { doc.font('Helvetica').fontSize(7).fillColor(C.light).text(tag.toUpperCase(), ML, y, { width: BODY_W, characterSpacing: 0.8 }); y = doc.y + 4; }
        if (pt.issue) { doc.font('Helvetica').fontSize(9).fillColor(C.mid).text(pt.issue, ML, y, { width: BODY_W, lineGap: 2 }); y = doc.y + 4; }
        doc.font('Helvetica-Bold').fontSize(6.5).fillColor(C.light).text('RECOMMENDATION', ML, y, { characterSpacing: 1 }); y = doc.y + 2;
        doc.font('Helvetica').fontSize(9.5).fillColor(C.ink).text(pt.recommendation, ML, y, { width: BODY_W, lineGap: 2.5 }); y = doc.y + 14;
      });
      pageFooter(doc, pageNum, title);
    }

    // ════════════════════════════════════════════════════════════
    // PAGE 9+ — Colour Palettes
    // ════════════════════════════════════════════════════════════
    addPage(doc); pageNum++;
    y = 56;

    doc.font('Helvetica-Bold').fontSize(18).fillColor(C.ink)
      .text('Scene Colour Palettes', ML, y); y += 12;
    doc.font('Helvetica').fontSize(10).fillColor(C.mid)
      .text('Harmonious palettes derived from the screenplay\'s locations and emotional tones.', ML, y, { width: BODY_W });
    y += 28;

    const SWATCH_W = 44, SWATCH_H = 44, GAP = 6, PALETTE_H = 110;

    (report.color_palettes ?? []).forEach((palette, pi) => {
      if (y + PALETTE_H > PAGE_H - 56) { addPage(doc); pageNum++; y = 56; }

      doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(palette.scene_type, ML, y);
      doc.font('Helvetica').fontSize(8.5).fillColor(C.mid).text(palette.mood, ML, y + 14);
      y += 30;

      palette.colors.forEach((c, ci) => {
        const sx = ML + ci * (SWATCH_W + GAP);
        const [r, g, b] = hex2rgb(c.hex);
        doc.roundedRect(sx, y, SWATCH_W, SWATCH_H, 6).fillColor([r, g, b]).fill();
        doc.font('Helvetica').fontSize(6.5).fillColor(C.mid)
          .text(c.hex.toUpperCase(), sx, y + SWATCH_H + 3, { width: SWATCH_W, align: 'center' });
        doc.font('Helvetica').fontSize(6.5).fillColor(C.mid)
          .text(c.name, sx, y + SWATCH_H + 12, { width: SWATCH_W, align: 'center' });
      });
      y += SWATCH_H + 28;

      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(C.mid)
        .text(palette.rationale, ML, y, { width: BODY_W });
      y += doc.heightOfString(palette.rationale, { width: BODY_W }) + 20;

      if (pi < report.color_palettes.length - 1) {
        doc.moveTo(ML, y).lineTo(ML + BODY_W, y).strokeColor(C.border).lineWidth(0.5).stroke();
        y += 16;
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
