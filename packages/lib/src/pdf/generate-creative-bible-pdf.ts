/**
 * generate-creative-bible-pdf.ts — Filmlink Professional Creative Bible PDF
 *
 * Pages:
 *   Cover         — title, format, taglines, loglines
 *   Synopsis      — 2-3 paragraph synopsis
 *   Characters    — protagonist + antagonist + secondary characters
 *   World         — setting, time period, world rules, world role
 *   Tone & Style  — tone, visual references, color palette, narrative rhythm
 *   Plot Map      — subplots + optional episode guide
 *   Author Notes  — why now, why me, themes
 *   Back cover
 */

import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import type { CreativeBible } from '@/lib/services/creative-bible';
import { materialize } from '@/lib/pipeline/generation-phase';

// ── Palette ──────────────────────────────────────────────────────────────────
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
};

// ── A4 ────────────────────────────────────────────────────────────────────────
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const ML = 56;
const MR = 56;
const BODY_W = PAGE_W - ML - MR;

// ── Logo paths ────────────────────────────────────────────────────────────────
const __dir        = dirname(new URL(import.meta.url).pathname);
const logoFullPath = join(__dir, 'logo-full.png');
const logoFullAlt  = assetPath('logo-full.png');
const logoFull     = existsSync(logoFullPath) ? logoFullPath : (existsSync(logoFullAlt) ? logoFullAlt : null);

// ── Helpers ───────────────────────────────────────────────────────────────────

function pipeToFile(doc: PDFKit.PDFDocument, path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = createWriteStream(path);
    doc.pipe(s);
    s.on('finish', resolve);
    s.on('error',  reject);
    doc.on('error', reject);
  });
}

function addPage(doc: PDFKit.PDFDocument) {
  doc.addPage({ size: [PAGE_W, PAGE_H], margins: { top: 0, bottom: 0, left: 0, right: 0 } });
}

function pageFooter(doc: PDFKit.PDFDocument, pageNum: number, title: string) {
  const y = PAGE_H - 36;
  doc.moveTo(ML, y - 6).lineTo(PAGE_W - MR, y - 6).strokeColor(C.border).lineWidth(0.5).stroke();
  doc.font('Helvetica').fontSize(8).fillColor(C.light)
    .text(`${title} — Creative Bible`, ML, y, { width: BODY_W / 2 })
    .text(`Page ${pageNum}`, ML + BODY_W / 2, y, { width: BODY_W / 2, align: 'right' });
}

function sectionTitle(doc: PDFKit.PDFDocument, title: string, y: number): number {
  doc.moveTo(ML, y).lineTo(PAGE_W - MR, y).strokeColor(C.border).lineWidth(0.5).stroke();
  y += 12;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(C.accent).text(title.toUpperCase(), ML, y);
  return doc.y + 10;
}

function label(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(C.light).text(text.toUpperCase(), ML, y, { characterSpacing: 1.2 });
  return doc.y + 4;
}

function body(doc: PDFKit.PDFDocument, text: string, y: number, indent = 0): number {
  doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
     .text(text, ML + indent, y, { width: BODY_W - indent, lineGap: 2.5, align: 'justify' });
  return doc.y + 8;
}

function bullet(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.circle(ML + 4, y + 5, 2.5).fillColor(C.mid).fill();
  doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
     .text(text, ML + 14, y, { width: BODY_W - 14, lineGap: 2 });
  return doc.y + 6;
}

function taglineRow(doc: PDFKit.PDFDocument, item: { text: string; symbolism: string; percentage: number }, y: number): number {
  // Percentage badge
  const pctW = 36;
  doc.roundedRect(ML, y, pctW, 20, 3).fillColor(C.accent).fill();
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.white)
     .text(`${item.percentage}%`, ML, y + 5, { width: pctW, align: 'center' });

  // Text
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink)
     .text(item.text, ML + pctW + 10, y, { width: BODY_W - pctW - 10 });
  const textH = doc.heightOfString(item.text, { width: BODY_W - pctW - 10 });

  // Symbolism
  if (item.symbolism) {
    doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(C.light)
       .text(item.symbolism, ML + pctW + 10, y + textH + 1, { width: BODY_W - pctW - 10 });
  }
  return doc.y + 10;
}

// ── PDF generator ──────────────────────────────────────────────────────────────

export async function generateCreativeBiblePdf(
  bible:      CreativeBible,
  outputDir:  string,
  outputName?: string,
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  bible = materialize(bible);
  mkdirSync(outputDir, { recursive: true });

  const name       = outputName ?? `creative-bible-${Date.now()}`;
  const outputPath = join(outputDir, `${name}.pdf`);

  const doc  = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const done = pipeToFile(doc, outputPath);

  let pageNum = 0;

  // ═══════════════════════════════════════════════════════════
  // PAGE 1 — COVER (white, minimalist)
  // ═══════════════════════════════════════════════════════════
  addPage(doc); pageNum++;

  // Top strip — light gray
  doc.rect(0, 0, PAGE_W, 52).fillColor(C.surface).fill();
  doc.moveTo(0, 52).lineTo(PAGE_W, 52).strokeColor(C.border).lineWidth(0.5).stroke();

  // Logo top-left
  if (logoFull) {
    try {
      const data = readFileSync(logoFull);
      doc.image(data, ML, 14, { height: 24 });
    } catch { /* non-fatal */ }
  }

  // Tool name below logo
  doc.font('Helvetica').fontSize(7.5).fillColor(C.light)
     .text('Creative Bible', ML, 38, { characterSpacing: 1.5 });

  // Title
  doc.font('Helvetica-Bold').fontSize(38).fillColor(C.ink)
     .text(bible.title, ML, 78, { width: BODY_W });
  let cy = doc.y + 10;

  // Format line
  doc.font('Helvetica').fontSize(12).fillColor(C.mid)
     .text(bible.format, ML, cy, { width: BODY_W });
  cy = doc.y + 24;

  // Divider
  doc.moveTo(ML, cy).lineTo(ML + 80, cy).strokeColor(C.accent).lineWidth(1.5).stroke();
  cy += 20;

  // Author note
  if (bible.author_note) {
    doc.font('Helvetica-Oblique').fontSize(10).fillColor(C.mid)
       .text(`"${bible.author_note}"`, ML, cy, { width: BODY_W - 40 });
    cy = doc.y + 24;
  }

  // Tagline preview (first tagline)
  if (bible.taglines && bible.taglines.length > 0) {
    const tg = bible.taglines[0];
    doc.font('Helvetica-Bold').fontSize(14).fillColor(C.ink)
       .text(tg.text, ML, cy, { width: BODY_W });
  }

  // ═══════════════════════════════════════════════════════════
  // PAGE 2 — TAGLINES & LOGLINES + SYNOPSIS
  // ═══════════════════════════════════════════════════════════
  addPage(doc); pageNum++;
  let y = 56;

  doc.font('Helvetica-Bold').fontSize(20).fillColor(C.ink)
     .text(bible.title, ML, y, { width: BODY_W });
  y = doc.y + 20;

  // Taglines
  y = sectionTitle(doc, 'Taglines', y);
  if (bible.taglines) {
    for (const tg of bible.taglines) {
      if (y > PAGE_H - 120) { addPage(doc); pageNum++; y = 56; }
      y = taglineRow(doc, tg, y);
    }
  }
  y += 8;

  // Loglines
  if (y > PAGE_H - 200) { addPage(doc); pageNum++; y = 56; }
  y = sectionTitle(doc, 'Loglines', y);
  if (bible.loglines) {
    for (const lg of bible.loglines) {
      if (y > PAGE_H - 120) { addPage(doc); pageNum++; y = 56; }
      y = taglineRow(doc, lg, y);
    }
  }

  pageFooter(doc, pageNum, bible.title);

  // ═══════════════════════════════════════════════════════════
  // PAGE 3 — SYNOPSIS
  // ═══════════════════════════════════════════════════════════
  addPage(doc); pageNum++;
  y = 56;

  y = sectionTitle(doc, 'Synopsis', y);
  y = body(doc, bible.synopsis, y);

  pageFooter(doc, pageNum, bible.title);

  // ═══════════════════════════════════════════════════════════
  // PAGE 4 — CHARACTERS
  // ═══════════════════════════════════════════════════════════
  addPage(doc); pageNum++;
  y = 56;

  y = sectionTitle(doc, 'Characters', y);

  // Protagonist
  if (bible.protagonist) {
    const p = bible.protagonist;
    doc.rect(ML, y, BODY_W, 32).fillColor(C.surface).fill();
    doc.moveTo(ML, y).lineTo(ML, y + 32).strokeColor(C.accent).lineWidth(3).stroke();
    doc.font('Helvetica-Bold').fontSize(12).fillColor(C.ink)
       .text(p.name, ML + 12, y + 6, { width: BODY_W - 90 });
    doc.font('Helvetica').fontSize(9).fillColor(C.light)
       .text(`PROTAGONIST · Age: ${p.age}`, ML + 12, y + 22, { width: BODY_W - 20 });
    y += 40;

    y = label(doc, 'Psychology', y);
    y = body(doc, p.psychology, y);
    y = label(doc, 'Internal Conflict', y);
    y = body(doc, p.internal_conflict, y);
    y = label(doc, 'Character Arc', y);
    y = body(doc, p.arc, y);
    y = label(doc, 'Casting Note', y);
    y = body(doc, p.casting_note, y);
    y += 8;
  }

  if (y > PAGE_H - 200) { addPage(doc); pageNum++; y = 56; }

  // Antagonist
  if (bible.antagonist) {
    const a = bible.antagonist;
    doc.rect(ML, y, BODY_W, 32).fillColor(C.surface).fill();
    doc.moveTo(ML, y).lineTo(ML, y + 32).strokeColor(C.mid).lineWidth(3).stroke();
    doc.font('Helvetica-Bold').fontSize(12).fillColor(C.ink)
       .text(a.name, ML + 12, y + 6, { width: BODY_W - 90 });
    doc.font('Helvetica').fontSize(9).fillColor(C.light)
       .text(`ANTAGONIST · Age: ${a.age}`, ML + 12, y + 22, { width: BODY_W - 20 });
    y += 40;

    y = label(doc, 'Psychology', y);
    y = body(doc, a.psychology, y);
    y = label(doc, 'Motivation', y);
    y = body(doc, a.motivation, y);
    y = label(doc, 'Arc', y);
    y = body(doc, a.arc, y);
    y = label(doc, 'Casting Note', y);
    y = body(doc, a.casting_note, y);
    y += 8;
  }

  // Secondary characters
  if (bible.secondary_characters && bible.secondary_characters.length > 0) {
    if (y > PAGE_H - 120) { addPage(doc); pageNum++; y = 56; }
    y = sectionTitle(doc, 'Secondary Characters', y);
    for (const sc of bible.secondary_characters) {
      if (y > PAGE_H - 100) { addPage(doc); pageNum++; y = 56; }
      doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink).text(sc.name, ML, y);
      y = doc.y + 2;
      doc.font('Helvetica').fontSize(8.5).fillColor(C.light).text(sc.role, ML, y);
      y = doc.y + 2;
      doc.font('Helvetica').fontSize(9).fillColor(C.mid)
         .text(sc.relationship_to_protagonist, ML, y, { width: BODY_W });
      y = doc.y + 10;
      doc.moveTo(ML, y).lineTo(ML + BODY_W, y).strokeColor(C.border).lineWidth(0.4).stroke();
      y += 10;
    }
  }

  pageFooter(doc, pageNum, bible.title);

  // ═══════════════════════════════════════════════════════════
  // PAGE 5 — WORLD & CONTEXT
  // ═══════════════════════════════════════════════════════════
  addPage(doc); pageNum++;
  y = 56;

  y = sectionTitle(doc, 'World & Context', y);

  y = label(doc, 'Setting', y);
  y = body(doc, bible.setting || 'Not specified', y);

  y = label(doc, 'Time Period', y);
  y = body(doc, bible.time_period || 'Not specified', y);

  if (bible.world_rules && bible.world_rules.length > 0) {
    y = label(doc, 'World Rules', y);
    for (const rule of bible.world_rules) {
      if (y > PAGE_H - 80) { addPage(doc); pageNum++; y = 56; }
      y = bullet(doc, rule, y);
    }
    y += 4;
  }

  y = label(doc, 'World as Obstacle / Catalyst', y);
  y = body(doc, bible.world_role || '', y);

  pageFooter(doc, pageNum, bible.title);

  // ═══════════════════════════════════════════════════════════
  // PAGE 6 — TONE, STYLE & REFERENCES
  // ═══════════════════════════════════════════════════════════
  addPage(doc); pageNum++;
  y = 56;

  y = sectionTitle(doc, 'Tone, Style & References', y);

  y = label(doc, 'Tone', y);
  y = body(doc, bible.tone || '', y);

  y = label(doc, 'Color Palette', y);
  y = body(doc, bible.color_palette || '', y);

  y = label(doc, 'Narrative Rhythm', y);
  y = body(doc, bible.narrative_rhythm || '', y);

  if (bible.visual_references && bible.visual_references.length > 0) {
    y = label(doc, 'Visual & Tonal References', y);
    for (const ref of bible.visual_references) {
      if (y > PAGE_H - 80) { addPage(doc); pageNum++; y = 56; }
      y = bullet(doc, ref, y);
    }
  }

  pageFooter(doc, pageNum, bible.title);

  // ═══════════════════════════════════════════════════════════
  // PAGE 7 — PLOT MAP
  // ═══════════════════════════════════════════════════════════
  addPage(doc); pageNum++;
  y = 56;

  y = sectionTitle(doc, 'Plot Map', y);

  if (bible.subplots && bible.subplots.length > 0) {
    y = label(doc, 'Subplots', y);
    for (const sp of bible.subplots) {
      if (y > PAGE_H - 130) { addPage(doc); pageNum++; y = 56; }
      const spBoxH = Math.max(60, 40 + doc.fontSize(9.5).heightOfString(sp.description, { width: BODY_W - 20, lineGap: 2 }));
      doc.rect(ML, y, BODY_W, spBoxH).fillColor(C.surface).fill();
      doc.rect(ML, y, 3, spBoxH).fillColor(C.accent).fill();
      doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink)
         .text(sp.name, ML + 12, y + 8, { width: BODY_W - 20 });
      doc.font('Helvetica').fontSize(9).fillColor(C.mid)
         .text(sp.description, ML + 12, y + 24, { width: BODY_W - 20, lineGap: 2 });
      const descH = doc.heightOfString(sp.description, { width: BODY_W - 20, lineGap: 2 });
      if (sp.intersection) {
        doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(C.light)
           .text(`Intersection: ${sp.intersection}`, ML + 12, y + 24 + descH + 4, { width: BODY_W - 20 });
      }
      y += spBoxH + 8;
    }
  }

  // Episode guide (optional, for series)
  if (bible.episode_guide && bible.episode_guide.length > 0) {
    if (y > PAGE_H - 120) { addPage(doc); pageNum++; y = 56; }
    y = sectionTitle(doc, 'Episode Guide', y);
    for (const ep of bible.episode_guide) {
      if (y > PAGE_H - 120) { addPage(doc); pageNum++; y = 56; }
      doc.font('Helvetica-Bold').fontSize(10).fillColor(C.ink)
         .text(`EP ${ep.number}: ${ep.title}`, ML, y);
      y = doc.y + 4;
      y = body(doc, ep.summary, y);
      if (ep.cliffhanger) {
        doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(C.light)
           .text(`Cliffhanger: ${ep.cliffhanger}`, ML, y, { width: BODY_W });
        y = doc.y + 6;
      }
      doc.moveTo(ML, y).lineTo(ML + BODY_W, y).strokeColor(C.border).lineWidth(0.4).stroke();
      y += 10;
    }
  }

  pageFooter(doc, pageNum, bible.title);

  // ═══════════════════════════════════════════════════════════
  // PAGE 8 — AUTHOR'S NOTES
  // ═══════════════════════════════════════════════════════════
  addPage(doc); pageNum++;
  y = 56;

  y = sectionTitle(doc, "Author's Notes", y);

  y = label(doc, 'Why This Story, Why Now', y);
  y = body(doc, bible.why_now || '', y);

  y = label(doc, 'Why Me', y);
  y = body(doc, bible.why_me || '', y);

  if (bible.themes && bible.themes.length > 0) {
    y = label(doc, 'Core Themes', y);
    for (const theme of bible.themes) {
      if (y > PAGE_H - 80) { addPage(doc); pageNum++; y = 56; }
      y = bullet(doc, theme, y);
    }
  }

  pageFooter(doc, pageNum, bible.title);

  // ═══════════════════════════════════════════════════════════
  // PAGE 9 — DRAMATIC ARCHITECTURE
  // ═══════════════════════════════════════════════════════════
  if (bible.mckee_story) {
    const m = bible.mckee_story;
    addPage(doc); pageNum++;
    y = 56;

    y = sectionTitle(doc, 'Dramatic Architecture', y);

    // Central premise — hero block
    if (m.controlling_idea) {
      const ciH = Math.max(56, doc.font('Helvetica-Oblique').fontSize(11).heightOfString(`"${m.controlling_idea}"`, { width: BODY_W - 32 }) + 28);
      doc.rect(ML, y, BODY_W, ciH).fillColor(C.accent).fill();
      doc.font('Helvetica').fontSize(7).fillColor('#ffffff88')
         .text('CENTRAL PREMISE', ML + 16, y + 10, { characterSpacing: 1.5 });
      doc.font('Helvetica-Oblique').fontSize(11).fillColor(C.white)
         .text(`"${m.controlling_idea}"`, ML + 16, y + 24, { width: BODY_W - 32 });
      y += ciH + 14;
    }

    // Two-column: what the protagonist wants vs. needs
    const colW = (BODY_W - 16) / 2;
    if (m.object_of_desire || m.object_of_need) {
      const lx = ML;
      const rx = ML + colW + 16;
      if (m.object_of_desire) {
        label(doc, 'What the Protagonist Wants', y);
        const ly = doc.y + 4;
        doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
           .text(m.object_of_desire, lx, ly, { width: colW, lineGap: 2 });
      }
      if (m.object_of_need) {
        label(doc, 'What the Protagonist Needs', y);
        const ry = doc.y + 4;
        doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
           .text(m.object_of_need, rx, ry, { width: colW, lineGap: 2 });
      }
      y = doc.y + 14;
    }

    if (m.value_charge) {
      y = label(doc, 'Value at Stake', y);
      y = body(doc, m.value_charge, y);
    }

    if (m.story_gap) {
      y = label(doc, 'The Dramatic Gap', y);
      y = body(doc, m.story_gap, y);
    }

    // Dramatic turning points
    if (m.inciting_incident || m.crisis || m.climax || m.resolution) {
      if (y > PAGE_H - 160) { addPage(doc); pageNum++; y = 56; }
      y = label(doc, 'Dramatic Turning Points', y);
      const commandments = [
        { num: 1, lbl: 'Inciting Incident', text: m.inciting_incident },
        { num: 3, lbl: 'Crisis',            text: m.crisis },
        { num: 4, lbl: 'Climax',            text: m.climax },
        { num: 5, lbl: 'Resolution',        text: m.resolution },
      ];
      for (const cmd of commandments) {
        if (!cmd.text) continue;
        if (y > PAGE_H - 80) { addPage(doc); pageNum++; y = 56; }
        // numbered badge
        doc.rect(ML, y, 22, 22).fillColor(C.accent).fill();
        doc.font('Helvetica-Bold').fontSize(9).fillColor(C.white)
           .text(String(cmd.num), ML, y + 5, { width: 22, align: 'center' });
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.ink)
           .text(cmd.lbl, ML + 30, y + 2);
        doc.font('Helvetica').fontSize(9.5).fillColor(C.mid)
           .text(cmd.text, ML + 30, doc.y + 2, { width: BODY_W - 30, lineGap: 2 });
        y = doc.y + 10;
      }
    }

    // Escalation beats
    if (m.progressive_complications && m.progressive_complications.length > 0) {
      if (y > PAGE_H - 120) { addPage(doc); pageNum++; y = 56; }
      y = label(doc, 'Escalation Beats', y);
      m.progressive_complications.forEach((comp) => {
        if (y > PAGE_H - 60) { addPage(doc); pageNum++; y = 56; }
        y = bullet(doc, comp, y);
      });
    }

    pageFooter(doc, pageNum, bible.title);
  }

  // ═══════════════════════════════════════════════════════════
  // BACK COVER
  // ═══════════════════════════════════════════════════════════
  addPage(doc); pageNum++;
  doc.rect(0, 0, PAGE_W, PAGE_H).fillColor(C.white).fill();
  doc.moveTo(0, 0).lineTo(PAGE_W, 0).strokeColor(C.border).lineWidth(0.5).stroke();

  if (logoFull) {
    try {
      const data = readFileSync(logoFull);
      const logoW = 140;
      doc.image(data, (PAGE_W - logoW) / 2, PAGE_H / 2 - 30, { width: logoW });
    } catch { /* non-fatal */ }
  } else {
    doc.font('Helvetica-Bold').fontSize(20).fillColor(C.ink)
       .text('filmlink.pigeonposse.com', 0, PAGE_H / 2 - 10, { width: PAGE_W, align: 'center' });
  }

  doc.font('Helvetica').fontSize(11).fillColor(C.mid)
     .text('Develop your story. Write it yourself.', 0, PAGE_H / 2 + 26, { width: PAGE_W, align: 'center' });
  doc.font('Helvetica').fontSize(9).fillColor(C.light)
     .text('filmlink.pigeonposse.com', 0, PAGE_H / 2 + 44, { width: PAGE_W, align: 'center' });
  doc.moveTo(ML, PAGE_H - 40).lineTo(PAGE_W - MR, PAGE_H - 40)
     .strokeColor(C.border).lineWidth(0.5).stroke();

  doc.end();
  await done;
  return outputPath;
}
