/**
 * generate-collage-pdf.ts — editorial PDF for "Creative Collage".
 * Same minimalist flowing layout as the other reports: cover, the synthesis,
 * what was distilled from each reference, the frictions and how they were
 * resolved, characters, the causal three-act spine, and the originality audit.
 */
import { assetPath } from '@/lib/assets';
import PDFDocument from 'pdfkit';
import { createWriteStream, mkdirSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import type { CollageReport } from '@/lib/lenses/narrative/collage';
import { materialize } from '@/lib/pipeline/generation-phase';

const INK = '#1A1A1A', DARK = '#333', GRAY = '#666', LIGHT = '#999', RULE = '#E5E5E5';
const RED = '#B42318', AMBER = '#B54708', GREEN = '#027A48';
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
function lblPara(d: PDFKit.PDFDocument, l: string, t: string, y: number, color = DARK): number {
  if (!t) return y; d.fontSize(9.5).font('Helvetica'); const h = d.heightOfString(t, { width: CW, lineGap: 2.5 });
  y = ensure(d, y, Math.min(h, 90) + 18); d.fontSize(6.5).font('Helvetica-Bold').fillColor(LIGHT).text(l.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 1 });
  y = d.y + 3; d.fontSize(9.5).font('Helvetica').fillColor(color).text(t, MARGIN, y, { width: CW, align: 'justify', lineGap: 2.5 }); return d.y + 8;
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

const RISK_COLOR: Record<string, string> = { clear: GREEN, watch: AMBER, too_close: RED };
const RISK_LABEL: Record<string, string> = { clear: 'Clear', watch: 'Watch', too_close: 'Too close — change it' };

export async function generateCollagePdf(report: CollageReport, filename: string, outputDir: string): Promise<string> {
  // Central: collapse any model-omitted field back to undefined so this
  // generator's own ?./?? guards SKIP empty sections instead of printing
  // blank headers. Input is pure model JSON, so the round-trip is safe.
  report = materialize(report);
  mkdirSync(outputDir, { recursive: true });
  const safe = filename.replace(/[^a-z0-9_\-.]/gi, '_').replace(/\.[^.]+$/, '');
  const out = join(outputDir, `${safe}-collage.pdf`);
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

  // ── COVER ───────────────────────────────────────────────────────────────────
  doc.addPage(); let y = MTOP;
  if (existsSync(logo)) { try { doc.image(readFileSync(logo), MARGIN, y, { height: 26 }); } catch { /* */ } }
  doc.fontSize(7).font('Helvetica').fillColor(LIGHT).text('CREATIVE COLLAGE', PW - MARGIN - 220, y + 6, { width: 220, align: 'right', characterSpacing: 1 });
  y += 120;
  doc.fontSize(34).font('Helvetica-Bold').fillColor(INK).text(report.title || 'Untitled Story', MARGIN, y, { width: CW }); y = doc.y + 6;
  if (report.tagline) { doc.fontSize(12).font('Helvetica-Bold').fillColor(GRAY).text(report.tagline.toUpperCase(), MARGIN, y, { width: CW, characterSpacing: 0.8 }); y = doc.y + 10; }
  if (report.logline) { doc.fontSize(13).font('Helvetica-Oblique').fillColor(GRAY).text(report.logline, MARGIN, y, { width: CW }); y = doc.y + 14; }
  doc.fontSize(10).font('Helvetica').fillColor(GRAY).text(report.genre ?? '', MARGIN, y, { width: CW }); y = doc.y + 14;
  y = divider(doc, y); y += 14;
  y = para(doc, report.premise ?? '', y);
  doc.fontSize(8).font('Helvetica').fillColor(LIGHT).text('An original story built from the mechanisms behind the works you love. Generated by filmlink.pigeonposse.com', MARGIN, PH - 90, { width: CW });

  // ── The synthesis ───────────────────────────────────────────────────────────
  y = section('The synthesis', 'What this story is that none of your references are');
  y = lblPara(doc, 'The new thing', report.synthesis?.the_new_thing ?? '', y);
  y = lblPara(doc, 'Thesis', report.synthesis?.thesis ?? '', y);
  y = lblPara(doc, 'Tone', report.synthesis?.tone ?? '', y);
  y = lblPara(doc, 'How this world works', report.synthesis?.world_rules ?? '', y);

  // ── Synopses ────────────────────────────────────────────────────────────────
  y = section('Synopsis', 'The short pitch, and the whole story with its ending');
  y = lblPara(doc, 'Short synopsis', report.synopsis_short ?? '', y);
  y = label(doc, 'Full synopsis (ending included)', y);
  y = para(doc, report.synopsis_long ?? '', y, 11);

  // ── What was taken from each reference ──────────────────────────────────────
  y = section('What was taken', 'The mechanism behind each reference — never its surface');
  for (const d of report.distilled ?? []) {
    const named = d.source_title?.trim() ? ` — "${d.source_title.trim()}"` : '';
    y = heading(doc, `${d.label} · ${d.source_kind}${named}`, y, 12);
    y = lblPara(doc, 'Mechanism extracted', d.mechanism, y);
    y = lblPara(doc, 'Why it works', d.why_it_works, y);
    y = bullets(doc, 'Deliberately left behind', d.discarded ?? [], y);
    y += 4;
  }

  // ── Frictions ───────────────────────────────────────────────────────────────
  y = section('Where they collided', 'Your references disagree — here is how it was resolved');
  for (const f of report.frictions ?? []) {
    y = heading(doc, (f.between ?? []).join('  ×  '), y, 12);
    y = lblPara(doc, 'The collision', f.collision, y);
    y = lblPara(doc, 'Resolution', f.resolution, y);
    y = lblPara(doc, 'What it costs', f.cost, y, GRAY);
    y += 4;
  }

  // ── Characters ──────────────────────────────────────────────────────────────
  y = section('Characters', 'The full cast — sourced and invented');
  for (const c of report.characters ?? []) {
    y = heading(doc, `${c.name} — ${c.role}`, y, 12);
    if (c.from_reference === false) y = lblPara(doc, 'Origin', 'Added to complete the cast — not from one of your references', y, GRAY);
    y = lblPara(doc, 'Wants', c.want, y);
    y = lblPara(doc, 'Needs', c.need, y);
    y = lblPara(doc, 'Contradiction', c.contradiction, y);
    y = lblPara(doc, 'Arc', c.arc, y);
    y += 4;
  }

  // ── Structure ───────────────────────────────────────────────────────────────
  y = section('Three-act structure', 'Every beat forced by the one before it');
  const acts: [string, typeof report.structure.act_one][] = [
    ['Act I', report.structure?.act_one ?? []],
    ['Act II', report.structure?.act_two ?? []],
    ['Act III', report.structure?.act_three ?? []],
  ];
  for (const [name, beats] of acts) {
    y = heading(doc, name, y, 13);
    for (const b of beats) {
      y = para(doc, b.beat, y, 10);
      y = lblPara(doc, 'Therefore', b.therefore, y);
      if (b.from_mechanism) y = lblPara(doc, 'Driven by', b.from_mechanism, y, GRAY);
      y += 2;
    }
    y += 6;
  }
  y = heading(doc, 'Ending', y, 13);
  y = para(doc, report.structure?.ending ?? '', y);

  // ── Outline ─────────────────────────────────────────────────────────────────
  y = section('Outline', 'The story step by step, and what each step is for');
  for (const o of report.outline ?? []) {
    y = heading(doc, o.step, y, 11.5);
    y = para(doc, o.what_happens, y, 10);
    y = lblPara(doc, 'Purpose', o.purpose, y, GRAY);
    y += 2;
  }

  // ── Plot threads ────────────────────────────────────────────────────────────
  y = section('Plot map', 'Every thread: who carries it, where it turns, where it lands');
  for (const t of report.threads ?? []) {
    y = heading(doc, `${t.name} — ${t.kind}`, y, 12);
    y = lblPara(doc, 'Carried by', t.carried_by, y);
    y = lblPara(doc, 'Starts', t.starts, y);
    y = lblPara(doc, 'Turns', t.turns, y);
    y = lblPara(doc, 'Resolves', t.resolves, y);
    y = lblPara(doc, 'Feeds the theme', t.feeds_theme, y, GRAY);
    y += 4;
  }

  // ── Symbolism ───────────────────────────────────────────────────────────────
  y = section('Symbolism', 'What the story means beneath what it says');
  for (const sy of report.symbolism ?? []) {
    y = heading(doc, sy.symbol, y, 12);
    y = lblPara(doc, 'Meaning', sy.meaning, y);
    y = lblPara(doc, 'Where it recurs', sy.appears, y);
    y = lblPara(doc, 'How its meaning shifts', sy.evolution, y);
    y += 4;
  }

  // ── Elements ────────────────────────────────────────────────────────────────
  y = section('Elements', 'The concrete furniture of the story, and what it does');
  for (const e of report.elements ?? []) {
    y = heading(doc, `${e.name} — ${e.kind}`, y, 12);
    y = para(doc, e.description, y, 10);
    y = lblPara(doc, 'Role in the plot', e.role, y, GRAY);
    y += 2;
  }

  // ── Comparables ─────────────────────────────────────────────────────────────
  y = section('Comparable works', 'What it sits beside on the shelf — and how it differs');
  for (const c of report.comparables ?? []) {
    y = heading(doc, `${c.title}${c.author_or_director ? ` — ${c.author_or_director}` : ''}${c.year ? ` (${c.year})` : ''}`, y, 12);
    y = lblPara(doc, 'Why a reader would compare them', c.why_similar, y);
    y = lblPara(doc, 'How this one differs', c.how_this_differs, y);
    y += 4;
  }

  // ── Originality audit ───────────────────────────────────────────────────────
  y = section('Originality audit', 'Anything still traceable to a single source');
  for (const o of report.originality ?? []) {
    const color = RISK_COLOR[o.risk] ?? DARK;
    y = heading(doc, o.element, y, 11.5);
    y = lblPara(doc, 'Verdict', RISK_LABEL[o.risk] ?? o.risk, y, color);
    y = lblPara(doc, 'Reasoning', o.reasoning, y);
    if (o.fix) y = lblPara(doc, 'How to push it further', o.fix, y);
    y += 4;
  }
  y = heading(doc, 'Note', y, 11);
  y = para(doc, report.note ?? '', y, 9.5, GRAY);

  doc.end();
  await done;
  return out;
}
