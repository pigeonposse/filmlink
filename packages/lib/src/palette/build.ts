/**
 * build.ts — from the paid upload to the finished colour book. The script is read and analysed by the text engine in
 * palette-engine/ on the server: no model is called.
 */
import { assetPath, paletteEngineDir } from '@/lib/assets';
import sharp from 'sharp';
import path from 'path';
import { pathToFileURL } from 'url';
import { generatePalettePdf, type Book, type Colour, type Reference, type Words } from './generate-palette-pdf';

/** The colours the author saw (and perhaps changed) for one image, and what it applies to. */
export interface Captured { target?: string; colours?: { hex: string; share: number; x?: number; y?: number; picked?: boolean }[] }

interface Engine {
  buildProject(text: string, previous: unknown, options: { lazy: boolean }): { blocks: unknown[] };
  readPdf(pdfjs: unknown, data: Uint8Array): Promise<{ text: string; marks?: string[] }>;
  readDocx(data: ArrayBuffer): Promise<{ text: string }>;
  fileHints(name: string, marks: string[]): unknown;
  paletteBook(project: unknown, options: { refs: unknown[]; notes: string; lang: string }): Book;
  imagePalette(data: Uint8Array, options: { width: number }): Colour[];
  colorName(hex: string, lang: string): string;
  label: Words['label'];
  emotionLabel: Words['emotion'];
}

async function engine(): Promise<Engine> {
  const load = (file: string) => import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pathToFileURL(path.join(paletteEngineDir(), file)).href);
  const [director, importer, palette] = await Promise.all([load('director.js'), load('import.js'), load('palette.js')]);
  return { ...director, ...importer, ...palette } as Engine;
}

/** Final Draft files are XML: their paragraphs become a plain script. */
function fromFdx(xml: string): string {
  const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  return [...xml.matchAll(/<Paragraph\b([^>]*)>([\s\S]*?)<\/Paragraph>/g)].map(([, attributes, body]) => {
    const line = [...body.matchAll(/<Text\b[^>]*>([\s\S]*?)<\/Text>/g)].map((m) => decode(m[1])).join('').trim(), type = /Type="([^"]*)"/.exec(attributes)?.[1];
    return type === 'Dialogue' || type === 'Parenthetical' ? line : `\n${type === 'Character' || type === 'Scene Heading' ? line.toUpperCase() : line}`;
  }).join('\n').trim();
}

export async function buildPaletteBook(input: {
  script: { name: string; data: Buffer }; images: ({ name: string; data: Buffer } & Captured)[]; notes: string; lang: 'es' | 'en' | 'auto'; outPath: string;
  progress?: (message: string, percent: number) => void;
}): Promise<{ pages: number; scenes: number; title: string }> {
  const previs = await engine();
  const say = input.progress ?? (() => {});
  const ext = input.script.name.split('.').pop()?.toLowerCase() ?? '';
  say('Reading your script…', 15);
  let read: { text: string; marks?: string[] };
  if (ext === 'pdf') read = await previs.readPdf(await import('pdfjs-dist/legacy/build/pdf.mjs'), new Uint8Array(input.script.data));
  else if (ext === 'docx') read = await previs.readDocx(new Uint8Array(input.script.data).buffer);
  else read = { text: ext === 'fdx' ? fromFdx(input.script.data.toString('utf8')) : input.script.data.toString('utf8') };
  if ((read.text.match(/\p{L}/gu) ?? []).length < 20) throw new Error('The file has no selectable text (is it a scanned PDF?)');

  say('Analysing scenes, plot and atmosphere…', 45);
  const project = previs.buildProject(read.text, { global: {}, cast: [], scenes: [], meta: { source: input.script.name, hints: previs.fileHints(input.script.name, read.marks ?? []), edited: {} } }, { lazy: true });
  if (!project.blocks.length) throw new Error('No scenes were found in the script');
  const spanish = (read.text.match(/\b(el|la|que|los|una|con|por)\b/gi) ?? []).length > (read.text.match(/\b(the|and|that|with|his|her)\b/gi) ?? []).length;
  const lang = input.lang === 'auto' ? (spanish ? 'es' : 'en') : input.lang;

  say('Reading your references…', 65);
  const references: Reference[] = [];
  for (const image of input.images.slice(0, 100)) {
    try {
      // the author's selection is used as it is; without one the colours are captured here, the same way
      let colors: Colour[] = (image.colours ?? []).map((c) => ({ ...c, name: '' }));
      if (!colors.length) {
        const { data, info } = await sharp(image.data).rotate().resize(180, 180, { fit: 'inside' }).flatten({ background: '#ffffff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        colors = previs.imagePalette(new Uint8Array(data), { width: info.width });
      }
      colors = colors.map((c) => ({ ...c, name: previs.colorName(c.hex, lang) }));
      const { data: jpeg, info } = await sharp(image.data).rotate().resize(900, 900, { fit: 'inside' }).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer({ resolveWithObject: true });
      // the name says what it applies to; two images never share one
      const base = [image.target?.trim(), image.name.replace(/\.\w+$/, '')].filter(Boolean).join(' — ');
      let name = base;
      for (let n = 2; references.some((r) => r.name === name); n++) name = `${base} (${n})`;
      references.push({ name, jpeg, width: info.width, height: info.height, colors });
    } catch { /* a file that is not an image is left out */ }
  }

  say('Laying out your colour book…', 85);
  const book = previs.paletteBook(project, { refs: references.map(({ name, colors }) => ({ name, colors })), notes: input.notes, lang });
  const { pages } = await generatePalettePdf(book, { label: previs.label, emotion: previs.emotionLabel }, input.outPath, {
    references: references.map((r) => { const used = book.references?.find((o) => o.name === r.name); return { ...r, scenes: used?.scenes ?? [], characters: used?.characters ?? [] }; }),
    notes: input.notes,
  });
  return { pages, scenes: book.scenes.length, title: book.title };
}
