/**
 * generate-development-pdf.ts — Filmlink Story Bible PDF
 *
 * Minimal white design, same visual language as generate-analysis-pdf.ts.
 * Sections:
 *   Cover         — title ideas + synopsis
 *   Introducción  — plot section 1 (Act I)
 *   Nudo          — plot section 2 (Act II)
 *   Desenlace     — plot section 3 (Act III)
 *   Personajes    — character profiles (overflows to new pages as needed)
 *   Mapa de Trama — key plot points + tension curve
 *   Ubicaciones   — locations
 *   Ideas Extra   — creative suggestions
 *   Back cover
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import type { StoryBible } from '@/lib/services/story-development';
import { materialize } from '@/lib/pipeline/generation-phase';

// ── Palette ──────────────────────────────────────────────────────────────────
const INK    = '#1A1A1A';
const DARK   = '#333333';
const GRAY   = '#666666';
const LIGHT  = '#999999';
const RULE   = '#E5E5E5';
const BG     = '#F7F7F7';
const WHITE  = '#FFFFFF';
const ACCENT = '#2C2C2C';

// ── A4 ────────────────────────────────────────────────────────────────────────
const PW     = 595.28;
const PH     = 841.89;
const MARGIN = 52;
const CW     = PW - MARGIN * 2;

// ── i18n ──────────────────────────────────────────────────────────────────────
const T: Record<string, Record<string, string>> = {
  es: {
    brand:         'FILMLINK',
    doc_type:      'BIBLIA NARRATIVA',
    cover_label:   'IDEAS DE TÍTULO',
    synopsis_lbl:  'SINOPSIS',
    sec_intro:     'INTRODUCCIÓN',
    sec_nudo:      'NUDO',
    sec_des:       'DESENLACE',
    beats_lbl:     'BEATS',
    emotional_lbl: 'ARCO EMOCIONAL',
    midpoint_lbl:  'PUNTO MEDIO',
    sec_chars:     'PERSONAJES',
    role_lbl:      'ROL',
    age_lbl:       'EDAD',
    physical_lbl:  'DESCRIPCIÓN FÍSICA',
    psych_lbl:     'PERFIL PSICOLÓGICO',
    arc_lbl:       'ARC DEL PERSONAJE',
    rel_lbl:       'RELACIONES CLAVE',
    sec_map:       'MAPA DE LA TRAMA',
    key_points_lbl:'PUNTOS CLAVE',
    tension_lbl:   'CURVA DE TENSIÓN',
    sec_loc:       'UBICACIONES',
    atm_lbl:       'ATMÓSFERA',
    sig_lbl:       'IMPORTANCIA',
    sec_extra:     'IDEAS EXTRA',
    tagline:       'Desarrolla tu historia. Escríbela tú.',
    tagline2:      'filmlink.pigeonposse.com',
  },
  en: {
    brand:         'FILMLINK',
    doc_type:      'STORY BIBLE',
    cover_label:   'TITLE IDEAS',
    synopsis_lbl:  'SYNOPSIS',
    sec_intro:     'INTRODUCTION',
    sec_nudo:      'MIDDLE',
    sec_des:       'RESOLUTION',
    beats_lbl:     'BEATS',
    emotional_lbl: 'EMOTIONAL ARC',
    midpoint_lbl:  'MIDPOINT',
    sec_chars:     'CHARACTERS',
    role_lbl:      'ROLE',
    age_lbl:       'AGE',
    physical_lbl:  'PHYSICAL DESCRIPTION',
    psych_lbl:     'PSYCHOLOGICAL PROFILE',
    arc_lbl:       'CHARACTER ARC',
    rel_lbl:       'KEY RELATIONSHIPS',
    sec_map:       'PLOT MAP',
    key_points_lbl:'KEY MOMENTS',
    tension_lbl:   'TENSION CURVE',
    sec_loc:       'LOCATIONS',
    atm_lbl:       'ATMOSPHERE',
    sig_lbl:       'SIGNIFICANCE',
    sec_extra:     'EXTRA IDEAS',
    tagline:       'Develop your story. Write it yourself.',
    tagline2:      'filmlink.pigeonposse.com',
  },
  fr: {
    brand:         'FILMLINK',
    doc_type:      'BIBLE NARRATIVE',
    cover_label:   'IDÉES DE TITRE',
    synopsis_lbl:  'SYNOPSIS',
    sec_intro:     'INTRODUCTION',
    sec_nudo:      'DÉVELOPPEMENT',
    sec_des:       'DÉNOUEMENT',
    beats_lbl:     'BEATS',
    emotional_lbl: 'ARC ÉMOTIONNEL',
    midpoint_lbl:  'POINT MÉDIAN',
    sec_chars:     'PERSONNAGES',
    role_lbl:      'RÔLE',
    age_lbl:       'ÂGE',
    physical_lbl:  'DESCRIPTION PHYSIQUE',
    psych_lbl:     'PROFIL PSYCHOLOGIQUE',
    arc_lbl:       'ARC DU PERSONNAGE',
    rel_lbl:       'RELATIONS CLÉS',
    sec_map:       'CARTE DE L\'INTRIGUE',
    key_points_lbl:'MOMENTS CLÉS',
    tension_lbl:   'COURBE DE TENSION',
    sec_loc:       'LIEUX',
    atm_lbl:       'ATMOSPHÈRE',
    sig_lbl:       'IMPORTANCE',
    sec_extra:     'IDÉES SUPPLÉMENTAIRES',
    tagline:       'Développez votre histoire. Écrivez-la vous-même.',
    tagline2:      'filmlink.pigeonposse.com',
  },
};

function tr(lang: string, key: string): string {
  return (T[lang] ?? T['en'])[key] ?? (T['en'][key] ?? key);
}

// ── Logo paths ─────────────────────────────────────────────────────────────────
const __dir        = dirname(new URL(import.meta.url).pathname);
const logoFullPath = join(__dir, 'logo-full.png');
const logoFullAlt  = assetPath('logo-full.png');
const logoFull     = existsSync(logoFullPath) ? logoFullPath : (existsSync(logoFullAlt) ? logoFullAlt : null);

const logoWaterPath = join(__dir, 'logo-watermark.png');
const logoWaterAlt  = assetPath('logo-watermark.png');
const logoWater     = existsSync(logoWaterPath) ? logoWaterPath : (existsSync(logoWaterAlt) ? logoWaterAlt : null);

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

function drawWatermark(doc: PDFKit.PDFDocument): void {
  if (!logoWater) return;
  try {
    const data = readFileSync(logoWater);
    doc.image(data, PW / 2 - 100, PH / 2 - 100, { width: 200 });
  } catch { /* non-fatal */ }
}

function rule(doc: PDFKit.PDFDocument, y: number, color = RULE): void {
  doc.rect(MARGIN, y, CW, 0.75).fill(color);
}

function labelTag(doc: PDFKit.PDFDocument, text: string, y: number): number {
  doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
     .text(text.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1.6 });
  return doc.y + 6;
}

function bulletItem(doc: PDFKit.PDFDocument, text: string, x: number, y: number, w: number): number {
  doc.rect(x, y + 6, 3, 3).fill(ACCENT);
  doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
     .text(text, x + 10, y, { width: w - 10, lineGap: 2 });
  return doc.y + 6;
}

function numberedBeat(doc: PDFKit.PDFDocument, n: number, text: string, x: number, y: number, w: number): number {
  // Number badge
  doc.rect(x, y, 18, 18).fill(INK);
  doc.fontSize(7.5).font('Helvetica-Bold').fillColor(WHITE)
     .text(String(n), x, y + 5, { width: 18, align: 'center' });
  doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
     .text(text, x + 24, y + 3, { width: w - 24, lineGap: 2 });
  const after = Math.max(doc.y, y + 18);
  return after + 8;
}

/** Page header: thin top rule, brand stamp right, section title left. Returns starting y. */
function pageHeader(
  doc: PDFKit.PDFDocument,
  sectionTitle: string,
  lang: string,
  subtitle?: string,
): number {
  doc.rect(0, 0, PW, 1).fill(RULE);
  // Brand stamp top-right
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
     .text(tr(lang, 'brand'), MARGIN, 16, { width: CW, align: 'right', characterSpacing: 1 });

  const y = MARGIN + 4;
  doc.fontSize(22).font('Helvetica-Bold').fillColor(INK)
     .text(sectionTitle, MARGIN, y, { width: CW });
  let ny = doc.y;
  if (subtitle) {
    doc.fontSize(9).font('Helvetica').fillColor(GRAY)
       .text(subtitle, MARGIN, ny + 2, { width: CW });
    ny = doc.y;
  }
  return ny + 14;
}

function newPage(doc: PDFKit.PDFDocument): void {
  doc.addPage();
  drawWatermark(doc);
}

// ── PDF generator ─────────────────────────────────────────────────────────────

export async function generateDevelopmentPdf(
  bible:     StoryBible,
  idea:      string,
  outputDir: string,
  outputName?: string,
  lang       = 'es',
): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  bible = materialize(bible);
  mkdirSync(outputDir, { recursive: true });

  const normalizedLang = ['es', 'en', 'fr'].includes(lang) ? lang : 'es';
  const L = (k: string) => tr(normalizedLang, k);

  const name       = outputName ?? `story-bible-${Date.now()}`;
  const outputPath = join(outputDir, `${name}.pdf`);

  const doc  = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const done = pipeToFile(doc, outputPath);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PAGE 1 — COVER
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  doc.addPage();
  drawWatermark(doc);

  // Top strip
  doc.rect(0, 0, PW, 52).fill('#F4F4F4');
  doc.rect(0, 52, PW, 0.75).fill(RULE);

  // Logo top-left
  if (logoFull) {
    try {
      const data = readFileSync(logoFull);
      doc.image(data, MARGIN, 12, { height: 24 });
    } catch { /* non-fatal */ }
  }

  // Tool name below logo
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT)
     .text('Story Development Bible', MARGIN, 37, { characterSpacing: 1 });

  // Doc type top-right
  doc.fontSize(7.5).font('Helvetica').fillColor(LIGHT)
     .text(L('doc_type'), MARGIN, 21, { width: CW, align: 'right', characterSpacing: 1.4 });

  // Idea excerpt
  let y = 80;
  doc.rect(MARGIN, y, 3, 50).fill(INK);
  doc.fontSize(11).font('Helvetica-Oblique').fillColor(DARK)
     .text(`"${idea.slice(0, 220)}${idea.length > 220 ? '…' : ''}"`, MARGIN + 14, y, {
       width: CW - 14, lineGap: 3,
     });
  y = Math.max(y + 60, doc.y + 8);

  rule(doc, y);
  y += 20;

  // ── Title ideas ─────────────────────────────────────────────────────────────
  y = labelTag(doc, L('cover_label'), y);
  bible.title_ideas.forEach((t, i) => {
    const sz = i === 0 ? 24 : i === 1 ? 18 : 14;
    const col = i === 0 ? INK : i === 1 ? DARK : GRAY;
    doc.fontSize(sz).font('Helvetica-Bold').fillColor(col)
       .text(t, MARGIN, y, { width: CW });
    y = doc.y + (i === 0 ? 10 : 6);
  });

  y += 12;
  rule(doc, y);
  y += 20;

  // ── Synopsis ─────────────────────────────────────────────────────────────────
  y = labelTag(doc, L('synopsis_lbl'), y);
  doc.fontSize(10).font('Helvetica').fillColor(DARK)
     .text(bible.synopsis, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PAGE 2 — INTRODUCCIÓN
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  newPage(doc);
  const intro = bible.plot_structure.introduccion;
  y = pageHeader(doc, L('sec_intro'), normalizedLang, 'Act I — Save the Cat: Opening Image → Break into Two');

  doc.fontSize(10).font('Helvetica').fillColor(DARK)
     .text(intro.summary, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 });
  y = doc.y + 16;

  rule(doc, y); y += 16;
  y = labelTag(doc, L('beats_lbl'), y);
  intro.beats.forEach((beat, i) => {
    y = numberedBeat(doc, i + 1, beat, MARGIN, y, CW);
  });

  y = Math.max(y, doc.y) + 12;
  if (y > PH - 100) { newPage(doc); y = MARGIN + 20; }
  rule(doc, y); y += 16;
  y = labelTag(doc, L('emotional_lbl'), y);
  doc.rect(MARGIN, y, CW, 1).fill('#EEEEEE');
  doc.fontSize(10).font('Helvetica-Oblique').fillColor(GRAY)
     .text(intro.emotional_arc, MARGIN + 10, y + 10, { width: CW - 20, lineGap: 2 });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PAGE 3 — NUDO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  newPage(doc);
  const nudo = bible.plot_structure.nudo;
  y = pageHeader(doc, L('sec_nudo'), normalizedLang, 'Act II — Save the Cat: B Story → Dark Night of the Soul');

  doc.fontSize(10).font('Helvetica').fillColor(DARK)
     .text(nudo.summary, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 });
  y = doc.y + 16;

  // Midpoint highlight box
  y = labelTag(doc, L('midpoint_lbl'), y);
  const mpBoxH = Math.max(52, doc.fontSize(10).heightOfString(nudo.midpoint, { width: CW - 28, lineGap: 2 }) + 24);
  doc.rect(MARGIN, y, CW, mpBoxH).fill(BG);
  doc.rect(MARGIN, y, 3, mpBoxH).fill(INK);
  doc.fontSize(10).font('Helvetica').fillColor(INK)
     .text(nudo.midpoint, MARGIN + 14, y + 12, { width: CW - 28, lineGap: 2 });
  y += mpBoxH + 14;

  rule(doc, y); y += 16;
  y = labelTag(doc, L('beats_lbl'), y);
  nudo.beats.forEach((beat, i) => {
    if (y > PH - 80) { newPage(doc); y = MARGIN + 20; }
    y = numberedBeat(doc, i + 1, beat, MARGIN, y, CW);
  });

  y = Math.max(y, doc.y) + 12;
  if (y > PH - 100) { newPage(doc); y = MARGIN + 20; }
  rule(doc, y); y += 16;
  y = labelTag(doc, L('emotional_lbl'), y);
  doc.fontSize(10).font('Helvetica-Oblique').fillColor(GRAY)
     .text(nudo.emotional_arc, MARGIN + 10, y + 4, { width: CW - 20, lineGap: 2 });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PAGE 4 — DESENLACE
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  newPage(doc);
  const des = bible.plot_structure.desenlace;
  y = pageHeader(doc, L('sec_des'), normalizedLang, 'Act III — Save the Cat: Break into Three → Final Image');

  doc.fontSize(10).font('Helvetica').fillColor(DARK)
     .text(des.summary, MARGIN, y, { width: CW, align: 'justify', lineGap: 3 });
  y = doc.y + 16;

  rule(doc, y); y += 16;
  y = labelTag(doc, L('beats_lbl'), y);
  des.beats.forEach((beat, i) => {
    if (y > PH - 80) { newPage(doc); y = MARGIN + 20; }
    y = numberedBeat(doc, i + 1, beat, MARGIN, y, CW);
  });

  y = Math.max(y, doc.y) + 12;
  if (y > PH - 100) { newPage(doc); y = MARGIN + 20; }
  rule(doc, y); y += 16;
  y = labelTag(doc, L('emotional_lbl'), y);
  doc.fontSize(10).font('Helvetica-Oblique').fillColor(GRAY)
     .text(des.emotional_arc, MARGIN + 10, y + 4, { width: CW - 20, lineGap: 2 });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PAGES 5+ — PERSONAJES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  newPage(doc);
  y = pageHeader(doc, L('sec_chars'), normalizedLang);

  bible.characters.forEach((char, ci) => {
    // Check for page overflow before each character
    if (ci > 0 && y > PH - 280) {
      newPage(doc);
      y = MARGIN + 12;
    }

    // Character header
    const headerH = 44;
    doc.rect(MARGIN, y, CW, headerH).fill(BG);
    doc.rect(MARGIN, y, 3, headerH).fill(INK);
    doc.fontSize(15).font('Helvetica-Bold').fillColor(INK)
       .text(char.name, MARGIN + 14, y + 8, { width: CW - 120 });
    doc.fontSize(8.5).font('Helvetica').fillColor(LIGHT)
       .text(`${char.role}  ·  ${L('age_lbl')}: ${char.age}`, MARGIN + 14, y + 30, { width: CW - 24 });
    y += headerH + 10;

    const colW = CW / 2 - 8;

    // Physical | Psychological (2 cols)
    const phH = Math.max(48, doc.fontSize(9).heightOfString(char.physical_description, { width: colW - 20, lineGap: 2 }) + 28);
    const psH = Math.max(48, doc.fontSize(9).heightOfString(char.psychological_profile, { width: colW - 20, lineGap: 2 }) + 28);
    const boxH = Math.max(phH, psH);

    doc.rect(MARGIN, y, colW, boxH).fill(BG);
    doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
       .text(L('physical_lbl'), MARGIN + 10, y + 8, { characterSpacing: 1.2 });
    doc.fontSize(9).font('Helvetica').fillColor(DARK)
       .text(char.physical_description, MARGIN + 10, y + 20, { width: colW - 20, lineGap: 2 });

    doc.rect(MARGIN + colW + 16, y, colW, boxH).fill(BG);
    doc.fontSize(6.5).font('Helvetica').fillColor(LIGHT)
       .text(L('psych_lbl'), MARGIN + colW + 26, y + 8, { characterSpacing: 1.2 });
    doc.fontSize(9).font('Helvetica').fillColor(DARK)
       .text(char.psychological_profile, MARGIN + colW + 26, y + 20, { width: colW - 20, lineGap: 2 });
    y += boxH + 10;

    // Arc
    y = labelTag(doc, L('arc_lbl'), y);
    doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
       .text(char.arc, MARGIN, y, { width: CW, lineGap: 2 });
    y = doc.y + 6;

    // Relationships
    y = labelTag(doc, L('rel_lbl'), y);
    doc.fontSize(9.5).font('Helvetica-Oblique').fillColor(GRAY)
       .text(char.key_relationships, MARGIN, y, { width: CW, lineGap: 2 });
    y = doc.y + 14;

    rule(doc, y); y += 16;
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // MAPA DE LA TRAMA
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  newPage(doc);
  y = pageHeader(doc, L('sec_map'), normalizedLang);

  if (bible.plot_map.key_points.length > 0) {
    y = labelTag(doc, L('key_points_lbl'), y);

    bible.plot_map.key_points.forEach((pt, i) => {
      if (y > PH - 100) { newPage(doc); y = MARGIN + 20; }

      // Position badge
      const badgeW = 110;
      doc.rect(MARGIN, y, badgeW, 22).fill(BG);
      doc.rect(MARGIN, y, badgeW, 22).strokeColor(RULE).lineWidth(0.5).stroke();
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor(INK)
         .text(pt.position.toUpperCase(), MARGIN + 6, y + 7, { width: badgeW - 12, align: 'center' });

      // Moment
      doc.fontSize(10).font('Helvetica-Bold').fillColor(INK)
         .text(pt.moment, MARGIN + badgeW + 12, y + 2, { width: CW - badgeW - 12 });
      const momentH = doc.heightOfString(pt.moment, { width: CW - badgeW - 12 });

      // Significance
      doc.fontSize(8.5).font('Helvetica').fillColor(GRAY)
         .text(pt.significance, MARGIN + badgeW + 12, y + 2 + momentH + 3, {
           width: CW - badgeW - 12, lineGap: 1.5,
         });
      const totalH = Math.max(30, momentH + doc.heightOfString(pt.significance, { width: CW - badgeW - 12 }) + 12);
      y += Math.max(36, totalH) + 8;
    });
  }

  if (bible.plot_map.tension_curve) {
    y += 8;
    if (y > PH - 100) { newPage(doc); y = MARGIN + 20; }
    rule(doc, y); y += 16;
    y = labelTag(doc, L('tension_lbl'), y);
    const tcBoxH = Math.max(52, doc.fontSize(10).heightOfString(bible.plot_map.tension_curve, { width: CW - 28, lineGap: 2 }) + 24);
    doc.rect(MARGIN, y, CW, tcBoxH).fill(BG);
    doc.fontSize(10).font('Helvetica').fillColor(DARK)
       .text(bible.plot_map.tension_curve, MARGIN + 14, y + 12, { width: CW - 28, align: 'justify', lineGap: 2 });
    y += tcBoxH + 8;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // UBICACIONES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  newPage(doc);
  y = pageHeader(doc, L('sec_loc'), normalizedLang);

  bible.locations.forEach((loc, li) => {
    if (li > 0 && y > PH - 180) { newPage(doc); y = MARGIN + 20; }

    doc.rect(MARGIN, y, 3, 22).fill(INK);
    doc.fontSize(14).font('Helvetica-Bold').fillColor(INK)
       .text(loc.name, MARGIN + 12, y + 3, { width: CW - 12 });
    y = doc.y + 8;

    doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
       .text(loc.description, MARGIN, y, { width: CW, align: 'justify', lineGap: 2.5 });
    y = doc.y + 8;

    y = labelTag(doc, L('atm_lbl'), y);
    doc.fontSize(9.5).font('Helvetica-Oblique').fillColor(GRAY)
       .text(loc.atmosphere, MARGIN, y, { width: CW, lineGap: 2 });
    y = doc.y + 8;

    y = labelTag(doc, L('sig_lbl'), y);
    doc.fontSize(9.5).font('Helvetica').fillColor(DARK)
       .text(loc.significance, MARGIN, y, { width: CW, lineGap: 2 });
    y = doc.y + 14;

    rule(doc, y); y += 16;
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // IDEAS EXTRA
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  if (bible.extra_ideas.length > 0) {
    newPage(doc);
    y = pageHeader(doc, L('sec_extra'), normalizedLang);

    bible.extra_ideas.forEach((idea, i) => {
      if (y > PH - 80) { newPage(doc); y = MARGIN + 20; }

      // Numbered card
      const cardH = Math.max(52, doc.fontSize(10).heightOfString(idea, { width: CW - 56, lineGap: 2 }) + 24);
      doc.rect(MARGIN, y, CW, cardH).fill(BG);
      doc.rect(MARGIN, y, 3, cardH).fill(INK);

      // Number
      doc.fontSize(18).font('Helvetica-Bold').fillColor(RULE)
         .text(String(i + 1).padStart(2, '0'), MARGIN + 8, y + (cardH / 2) - 14, { width: 32 });

      // Idea text
      doc.fontSize(10).font('Helvetica').fillColor(DARK)
         .text(idea, MARGIN + 44, y + 12, { width: CW - 56, lineGap: 2 });

      y += cardH + 10;
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // BACK COVER
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  doc.addPage();
  doc.rect(0, 0, PW, PH).fill(WHITE);

  // Top thin rule
  doc.rect(0, 0, PW, 0.75).fill(RULE);

  // Centered logo
  if (logoFull) {
    try {
      const data = readFileSync(logoFull);
      doc.image(data, PW / 2 - 60, PH / 2 - 80, { width: 120 });
    } catch { /* non-fatal */ }
  } else {
    doc.fontSize(28).font('Helvetica-Bold').fillColor(INK)
       .text('FILMLINK', 0, PH / 2 - 40, { width: PW, align: 'center' });
  }

  doc.fontSize(11).font('Helvetica').fillColor(GRAY)
     .text(L('tagline'), 0, PH / 2 + 60, { width: PW, align: 'center' });
  doc.fontSize(9).font('Helvetica').fillColor(LIGHT)
     .text(L('tagline2'), 0, PH / 2 + 82, { width: PW, align: 'center' });

  // Bottom rule
  doc.rect(0, PH - 0.75, PW, 0.75).fill(RULE);

  doc.end();
  await done;
  return outputPath;
}
