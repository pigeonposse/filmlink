/**
 * generate-colored-script-pdf.ts — the script, colour-coded by element.
 *
 * The parser already classifies every line to help the model read the document.
 * The same classification, printed, is what a director marks up by hand before
 * a shoot: sluglines findable at a glance, dialogue separable from action,
 * transitions and sound cues visible without reading for them.
 *
 * It costs one extra PDF and no AI, so it ships alongside the storyboard rather
 * than as a separate product.
 */

import PDFDocument from 'pdfkit';
import { PassThrough } from 'stream';
import { parseScript, ELEMENT_COLOR, ELEMENT_LABEL, type ElementType } from './script-parser';
import { isSlugline } from './scene-splitter';
import { parseProse, PROSE_COLOR, PROSE_LABEL, type ProseElementType } from '@/lib/utils/prose-parser';

const PW = 595.28, PH = 841.89, ML = 52, MT = 58, MB = 52;
const CW = PW - ML * 2;
const INK = '#1A1A1A', LIGHT = '#999', RULE = '#E5E5E5';

/** Indentation per element, mirroring how a screenplay is actually laid out. */
const SCRIPT_INDENT: Record<ElementType, number> = {
  scene_heading: 0, sub_heading: 0, action: 0,
  character: 150, dialogue: 100, parenthetical: 130,
  transition: 330, sfx: 0, music: 0, insert: 0, blank: 0,
};

const SCRIPT_WIDTH: Record<ElementType, number> = {
  scene_heading: CW, sub_heading: CW, action: CW,
  character: CW - 150, dialogue: CW - 200, parenthetical: CW - 260,
  transition: CW - 330, sfx: CW, music: CW, insert: CW, blank: CW,
};

const BOLD: ReadonlySet<ElementType | ProseElementType> = new Set([
  'scene_heading', 'sub_heading', 'character', 'transition', 'chapter_heading',
]);

export interface ColoredScriptOptions {
  title: string;
  /** Print the colour key on the first page. Worth it the first time only. */
  legend?: boolean;
}

export async function generateColoredScriptPdf(
  text: string,
  opts: ColoredScriptOptions,
): Promise<Buffer> {
  // A screenplay and a novel get different palettes, because their elements
  // are different things — forcing one vocabulary onto both would mislabel
  // every paragraph of prose as "action".
  const isScreenplay = splitCount(text) >= 2;

  const doc = new PDFDocument({ size: [PW, PH], margin: 0, autoFirstPage: false });
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  doc.pipe(stream);
  stream.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((res, rej) => { stream.on('end', res); stream.on('error', rej); });

  let y = 0;
  const newPage = () => {
    doc.addPage({ size: [PW, PH], margin: 0 });
    doc.rect(0, 0, PW, PH).fill('#ffffff');
    doc.fillColor(LIGHT).font('Helvetica').fontSize(7)
      .text(opts.title, ML, 26, { width: CW, lineBreak: false, ellipsis: true });
    doc.fillColor(LIGHT).font('Helvetica').fontSize(7)
      .text('FILMLINK', ML, 26, { width: CW, align: 'right', lineBreak: false, characterSpacing: 0.8 });
    doc.moveTo(ML, 40).lineTo(PW - ML, 40).strokeColor(RULE).lineWidth(0.5).stroke();
    y = MT;
  };
  const ensure = (need: number) => { if (y + need > PH - MB) newPage(); };

  newPage();

  if (opts.legend !== false) {
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(13)
      .text(opts.title, ML, y, { width: CW }); y = doc.y + 6;
    doc.fillColor(LIGHT).font('Helvetica').fontSize(8)
      .text(isScreenplay ? 'Colour-coded screenplay' : 'Colour-coded manuscript', ML, y, { width: CW });
    y = doc.y + 12;

    const entries: [string, string][] = isScreenplay
      ? (Object.keys(ELEMENT_LABEL) as ElementType[])
          .filter(k => k !== 'blank')
          .map(k => [ELEMENT_LABEL[k], ELEMENT_COLOR[k]])
      : (Object.keys(PROSE_LABEL) as ProseElementType[])
          .filter(k => k !== 'blank')
          .map(k => [PROSE_LABEL[k], PROSE_COLOR[k]]);

    let lx = ML;
    for (const [label, color] of entries) {
      doc.font('Helvetica-Bold').fontSize(7.5);
      const w = doc.widthOfString(label) + 22;
      if (lx + w > PW - ML) { lx = ML; y += 14; }
      doc.rect(lx, y + 1, 8, 8).fill(color);
      doc.fillColor(INK).font('Helvetica').fontSize(7.5)
        .text(label, lx + 12, y, { width: w - 12, lineBreak: false });
      lx += w;
    }
    y += 20;
    doc.moveTo(ML, y).lineTo(PW - ML, y).strokeColor(RULE).lineWidth(0.5).stroke();
    y += 14;
  }

  if (isScreenplay) {
    for (const el of parseScript(text, isSlugline)) {
      if (el.type === 'blank') { y += 5; continue; }
      const indent = SCRIPT_INDENT[el.type];
      const width = SCRIPT_WIDTH[el.type];
      doc.font(BOLD.has(el.type) ? 'Helvetica-Bold' : 'Helvetica').fontSize(9);
      const h = doc.heightOfString(el.text, { width, lineGap: 1.5 });
      ensure(h + 4);
      doc.fillColor(ELEMENT_COLOR[el.type])
        .text(el.text, ML + indent, y, { width, lineGap: 1.5 });
      y = doc.y + 3;
    }
  } else {
    for (const el of parseProse(text)) {
      if (el.type === 'blank') continue;
      doc.font(BOLD.has(el.type) ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(el.type === 'chapter_heading' ? 12 : 9.5);
      const h = doc.heightOfString(el.text, { width: CW, lineGap: 2 });
      // A chapter heading with no room under it belongs on the next page, not
      // stranded at the bottom of this one.
      ensure(el.type === 'chapter_heading' ? Math.min(h + 60, 200) : h + 6);
      doc.fillColor(PROSE_COLOR[el.type])
        .text(el.text, ML, y, { width: CW, lineGap: 2, align: el.type === 'chapter_heading' ? 'left' : 'justify' });
      y = doc.y + (el.type === 'chapter_heading' ? 10 : 6);
    }
  }

  doc.end();
  await done;
  return Buffer.concat(chunks);
}

/** Scenes found, without importing the splitter's whole result shape. */
function splitCount(text: string): number {
  let n = 0;
  for (const line of text.split(/\r?\n/)) if (isSlugline(line)) n++;
  return n;
}
