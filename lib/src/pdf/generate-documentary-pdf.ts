/**
 * generate-documentary-pdf.ts — ~30-35 page production bible for the
 * "Documentary project generator". Same minimalist editorial layout as the
 * other reports: cover, synopsis & angle, research dossier, voices map,
 * locations, detailed escaleta, cinematographic style, production plan,
 * market & distribution, annexes.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { DocumentaryDossier } from '@/lib/lenses/cinema/documentary';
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

export async function generateDocumentaryPdf(dx: DocumentaryDossier, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  dx = materialize(dx);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-docuproject.pdf`);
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

  // ── COVER ────────────────────────────────────────────────────────────────────
  doc.addPage(); let y = MTOP;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), MARGIN, y, { height: 26 }); } catch { /* */ } }
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('DOCUMENTARY PRODUCTION BIBLE', PW - MARGIN - 240, y + 6, { width: 240, align: 'right', characterSpacing: 1 });
  y += 110;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(dx.title || 'Documentary project', MARGIN, y, { width: CW }); y = doc.y + 10;
  if (dx.logline) { doc.fontSize(13).font('Helvetica-Oblique').fillColor(GRAY).text(dx.logline, MARGIN, y, { width: CW }); y = doc.y + 8; }
  if (dx.tagline) { doc.fontSize(10.5).font('Helvetica').fillColor(GRAY).text(dx.tagline, MARGIN, y, { width: CW }); y = doc.y + 14; }
  doc.fontSize(10).font('Helvetica').fillColor(GRAY).text(dx.format ?? '', MARGIN, y, { width: CW }); y = doc.y + 14;
  y = divider(doc, y); y += 14;
  y = lblPara(doc, 'Suggested cover image', dx.cover_image_hint ?? '', y);
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('Production bible: synopsis, research, voices, structure, style, production and market. Generated by filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── Sinopsis y enfoque ───────────────────────────────────────────────────────
  y = section('Synopsis and angle', 'The story, the thesis and why now');
  y = para(doc, dx.synopsis ?? '', y, 11);
  y = lblPara(doc, 'The thesis', dx.angle?.thesis ?? '', y);
  y = lblPara(doc, 'Why now', dx.angle?.why_now ?? '', y);
  y = bullets(doc, 'Rigor angles', dx.angle?.rigor_angles ?? [], y);
  y = lblPara(doc, 'Target audience', dx.audience_tone?.audience ?? '', y);
  y = lblPara(doc, 'Tone', dx.audience_tone?.tone ?? '', y);
  y = bullets(doc, 'Initial moodboard', dx.audience_tone?.moodboard ?? [], y);

  // ── Dossier de investigación ─────────────────────────────────────────────────
  y = section('Research dossier', 'Context, conflict, questions and sources');
  y = para(doc, dx.research?.context ?? '', y);
  y = lblPara(doc, 'Central conflict', dx.research?.central_conflict ?? '', y);
  y = lblPara(doc, 'The stakes', dx.research?.stakes ?? '', y);
  y = bullets(doc, 'Key questions', dx.research?.key_questions ?? [], y);
  y = heading(doc, 'Findings and sources', y, 12);
  for (const f of dx.research?.findings_sources ?? []) y = lblPara(doc, f.source, f.finding, y);
  y = bullets(doc, 'Possible archive material', dx.research?.archive_material ?? [], y);

  // Section guards: after `materialize`, an omitted field is genuinely absent,
  // so these skip a whole section instead of printing an empty header. The
  // paid dossier shows only the parts it actually has — never blank scaffolding.
  const has  = (a: unknown): boolean => Array.isArray(a) && a.length > 0;
  const txt  = (s: unknown): boolean => typeof s === 'string' && s.trim().length > 0;

  // ── Mapa de voces ────────────────────────────────────────────────────────────
  if (has(dx.voices)) {
    y = section('Voices and characters map', 'Who speaks in this documentary and why');
    for (const v of dx.voices ?? []) {
      y = heading(doc, `${v.name_or_profile} — ${v.kind}`, y, 12);
      y = lblPara(doc, 'Suggested profile', v.suggested_bio, y);
      y = lblPara(doc, 'Narrative role', v.narrative_role, y);
      y = lblPara(doc, 'Unique value', v.unique_value, y);
      y = lblPara(doc, 'How to access', v.access_how, y);
      y += 4;
    }
  }

  // ── Localizaciones ───────────────────────────────────────────────────────────
  if (has(dx.locations)) {
    y = section('Locations and access', 'Where this story lives');
    for (const l of dx.locations ?? []) {
      y = heading(doc, `${l.name} · ${l.tier}`, y, 12);
      y = lblPara(doc, 'Visual and narrative value', l.visual_narrative_value, y);
      y = lblPara(doc, 'Logistics and permits', l.logistics, y);
      y = lblPara(doc, 'Alternative', l.alternative, y);
      y += 4;
    }
  }

  // ── Escaleta estructural ─────────────────────────────────────────────────────
  if (txt(dx.structure?.overview) || has(dx.structure?.sequences)) {
    y = section('Structural beat sheet', 'The film sequence by sequence, with times');
    y = para(doc, dx.structure?.overview ?? '', y);
    for (const s of dx.structure?.sequences ?? []) {
      y = heading(doc, `${s.act} · ${s.title} (${s.minutes})`, y, 12);
      y = lblPara(doc, 'What happens', s.what_happens, y);
      y = lblPara(doc, 'Emotional beat', s.emotional_beat, y);
      y = lblPara(doc, 'B-roll and transitions', s.broll, y);
      y += 4;
    }
    y = lblPara(doc, 'Visual arc', dx.structure?.visual_arc ?? '', y);
  }

  // ── Estilo cinematográfico ───────────────────────────────────────────────────
  const st = dx.style;
  if (st && (txt(st.documentary_mode) || txt(st.cinematography) || txt(st.color_palette) || txt(st.camera_movement) || txt(st.editing) || txt(st.sound_music) || txt(st.narration) || has(st.visual_comps))) {
    y = section('Cinematographic approach and style', 'How it looks and how it sounds');
    y = lblPara(doc, 'Documentary mode', st.documentary_mode ?? '', y);
    y = lblPara(doc, 'Cinematography', st.cinematography ?? '', y);
    y = lblPara(doc, 'Color palette', st.color_palette ?? '', y);
    y = lblPara(doc, 'Camera movement', st.camera_movement ?? '', y);
    y = lblPara(doc, 'Editing', st.editing ?? '', y);
    y = lblPara(doc, 'Sound and music', st.sound_music ?? '', y);
    y = lblPara(doc, 'Narration', st.narration ?? '', y);
    if (has(st.visual_comps)) {
      y = heading(doc, 'Visual references', y, 12);
      for (const cmp of st.visual_comps ?? []) y = lblPara(doc, cmp.title, cmp.why, y);
    }
  }

  // ── Plan de producción ───────────────────────────────────────────────────────
  const prod = dx.production;
  if (prod && (has(prod.timeline) || has(prod.team) || has(prod.budget) || has(prod.risks))) {
    y = section('Production plan', 'Team, timeline, high-level budget and risks');
    if (has(prod.timeline)) { y = heading(doc, 'Timeline', y, 12); for (const t of prod.timeline ?? []) y = lblPara(doc, `${t.phase} · ${t.duration}`, t.what, y); }
    if (has(prod.team))     { y = heading(doc, 'Key team', y, 12); for (const t of prod.team ?? []) y = lblPara(doc, t.role, t.responsibility, y); }
    if (has(prod.budget))   { y = heading(doc, 'High-level budget', y, 12); for (const b of prod.budget ?? []) y = lblPara(doc, `${b.category} · ${b.range}`, b.note, y); }
    if (has(prod.risks))    { y = heading(doc, 'Risks and mitigation', y, 12); for (const r of prod.risks ?? []) y = lblPara(doc, r.risk, r.mitigation, y); }
  }

  // ── Mercado y distribución ───────────────────────────────────────────────────
  const mk = dx.market;
  if (mk && (has(mk.comps) || has(mk.platforms) || has(mk.festivals) || txt(mk.target_strategy) || txt(mk.impact_engagement))) {
    y = section('Distribution, market and impact', 'Where this documentary lives and who will watch it');
    if (has(mk.comps)) { y = heading(doc, 'Comparables', y, 12); for (const cmp of mk.comps ?? []) y = lblPara(doc, cmp.title, cmp.why, y); }
    y = bullets(doc, 'Target platforms', mk.platforms ?? [], y);
    y = bullets(doc, 'Target festivals', mk.festivals ?? [], y);
    y = lblPara(doc, 'Audience strategy', mk.target_strategy ?? '', y);
    y = lblPara(doc, 'Impact and engagement', mk.impact_engagement ?? '', y);
  }

  // ── Anexos ───────────────────────────────────────────────────────────────────
  const ax = dx.annexes;
  if (ax && (txt(ax.directors_statement) || has(ax.moodboard) || has(ax.archive_list) || has(ax.bibliography))) {
    y = section('Annexes', 'Director’s statement, moodboard, archive and sources');
    if (txt(ax.directors_statement)) { y = heading(doc, 'Director’s statement', y, 12); y = para(doc, ax.directors_statement ?? '', y); }
    y = bullets(doc, 'Moodboard — visual references', ax.moodboard ?? [], y);
    y = bullets(doc, 'Archive material list', ax.archive_list ?? [], y);
    y = bullets(doc, 'Bibliography and sources', ax.bibliography ?? [], y);
  }

  y = heading(doc, 'Transparency note', y, 11);
  y = para(doc, 'This dossier is AI-generated development material built from the author’s idea: sources, profiles and estimates must be verified before presenting to funds or producers.', y, 9.5, GRAY);

  doc.end();
  await done;
  return out;
}
