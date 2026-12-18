/**
 * epub-builder.ts — build a valid EPUB 3 from a StructuredBook, no dependencies.
 *
 * An EPUB is a ZIP with a fixed internal layout. We write a STORE-ONLY ZIP
 * (allowed by the spec) so we need no compression library: the first entry is
 * an uncompressed `mimetype`, followed by the container, the OPF package, a
 * nav document, a stylesheet and one XHTML file per chapter.
 *
 * The layout is print/ebook-correct: proper front matter, a real table of
 * contents (EPUB nav + NCX for old readers), semantic headings, justified body
 * with drop-safe typography, and page breaks between chapters.
 */

import { StructuredBook } from '@/lib/utils/book-structure';

// ── Minimal store-only ZIP writer (CRC-32 + local headers + central dir) ───────

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry { name: string; data: Buffer; crc: number; offset: number }

function zip(files: { name: string; data: Buffer }[]): Buffer {
  const parts: Buffer[] = [];
  const entries: ZipEntry[] = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);   // local file header sig
    local.writeUInt16LE(20, 4);           // version needed
    local.writeUInt16LE(0, 6);            // flags
    local.writeUInt16LE(0, 8);            // method 0 = store
    local.writeUInt16LE(0, 10);           // mod time
    local.writeUInt16LE(0, 12);           // mod date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(f.data.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);           // extra len
    entries.push({ name: f.name, data: f.data, crc, offset });
    parts.push(local, nameBuf, f.data);
    offset += 30 + nameBuf.length + f.data.length;
  }
  const central: Buffer[] = [];
  let centralSize = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);       // central dir sig
    c.writeUInt16LE(20, 4);               // version made by
    c.writeUInt16LE(20, 6);               // version needed
    c.writeUInt16LE(0, 8); c.writeUInt16LE(0, 10);
    c.writeUInt16LE(0, 12); c.writeUInt16LE(0, 14);
    c.writeUInt32LE(e.crc, 16);
    c.writeUInt32LE(e.data.length, 20);
    c.writeUInt32LE(e.data.length, 24);
    c.writeUInt16LE(nameBuf.length, 28);
    c.writeUInt16LE(0, 30); c.writeUInt16LE(0, 32);
    c.writeUInt16LE(0, 34); c.writeUInt16LE(0, 36);
    c.writeUInt32LE(0, 38);               // external attrs
    c.writeUInt32LE(e.offset, 42);
    central.push(c, nameBuf);
    centralSize += 46 + nameBuf.length;
  }
  const centralOffset = offset;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4); end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(centralOffset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, ...central, end]);
}

// ── XHTML helpers ──────────────────────────────────────────────────────────────

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Turn a plain-text chapter body into justified <p> paragraphs. */
function bodyToXhtml(body: string): string {
  return body
    .split(/\n\s*\n/)
    .map(p => p.trim().replace(/\n/g, ' '))
    .filter(Boolean)
    .map(p => `    <p>${esc(p)}</p>`)
    .join('\n');
}

function chapterDoc(title: string, body: string, lang: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${esc(lang)}" lang="${esc(lang)}">
<head><meta charset="utf-8"/><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
  <section epub:type="chapter" xmlns:epub="http://www.idpf.org/2007/ops">
    <h1>${esc(title)}</h1>
${bodyToXhtml(body)}
  </section>
</body>
</html>`;
}

const STYLESHEET = `@page { margin: 5% 6%; }
html { font-size: 100%; }
body { font-family: Georgia, "Iowan Old Style", "Times New Roman", serif; line-height: 1.5; margin: 0; text-align: justify; }
h1 { font-family: "Helvetica Neue", Arial, sans-serif; font-weight: 700; font-size: 1.6em; line-height: 1.15; text-align: left; margin: 2.5em 0 1.4em; page-break-before: always; -webkit-hyphens: none; hyphens: none; }
p { margin: 0; text-indent: 1.4em; orphans: 2; widows: 2; }
p:first-of-type, h1 + p { text-indent: 0; }
.title-page { text-align: center; margin-top: 30%; page-break-after: always; }
.title-page h1 { page-break-before: avoid; font-size: 2.4em; margin: 0 0 0.5em; }
.title-page .author { font-family: Georgia, serif; font-size: 1.2em; color: #333; }`;

// ── Public API ──────────────────────────────────────────────────────────────

export function buildEpub(book: StructuredBook): Buffer {
  const lang = book.language || 'en';
  const uid  = `urn:uuid:${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;

  const titlePage = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${esc(lang)}" lang="${esc(lang)}">
<head><meta charset="utf-8"/><title>${esc(book.title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body><div class="title-page"><h1>${esc(book.title)}</h1>${book.author ? `<p class="author">${esc(book.author)}</p>` : ''}</div></body>
</html>`;

  const chapterFiles = book.chapters.map((c, i) => ({
    id: `ch${i}`,
    href: `ch${i}.xhtml`,
    title: c.title,
    data: Buffer.from(chapterDoc(c.title, c.body, lang), 'utf8'),
  }));

  // OPF package: metadata + manifest + spine.
  const manifest = [
    '    <item id="css" href="style.css" media-type="text/css"/>',
    '    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
    '    <item id="title" href="title.xhtml" media-type="application/xhtml+xml"/>',
    ...chapterFiles.map(c => `    <item id="${c.id}" href="${c.href}" media-type="application/xhtml+xml"/>`),
  ].join('\n');
  const spine = [
    '    <itemref idref="title"/>',
    ...chapterFiles.map(c => `    <itemref idref="${c.id}"/>`),
  ].join('\n');

  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${uid}</dc:identifier>
    <dc:title>${esc(book.title)}</dc:title>
    <dc:language>${esc(lang)}</dc:language>
    ${book.author ? `<dc:creator>${esc(book.author)}</dc:creator>` : ''}
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
${manifest}
  </manifest>
  <spine toc="ncx">
${spine}
  </spine>
</package>`;

  const navItems = chapterFiles.map(c => `      <li><a href="${c.href}">${esc(c.title)}</a></li>`).join('\n');
  const nav = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${esc(lang)}" lang="${esc(lang)}">
<head><meta charset="utf-8"/><title>Contents</title></head>
<body><nav epub:type="toc" id="toc"><h1>Contents</h1><ol>
${navItems}
</ol></nav></body>
</html>`;

  const ncxPoints = chapterFiles.map((c, i) => `    <navPoint id="np${i}" playOrder="${i + 1}"><navLabel><text>${esc(c.title)}</text></navLabel><content src="${c.href}"/></navPoint>`).join('\n');
  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="${uid}"/></head>
  <docTitle><text>${esc(book.title)}</text></docTitle>
  <navMap>
${ncxPoints}
  </navMap>
</ncx>`;

  const container = `<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

  // mimetype MUST be first and stored uncompressed.
  const files: { name: string; data: Buffer }[] = [
    { name: 'mimetype', data: Buffer.from('application/epub+zip', 'ascii') },
    { name: 'META-INF/container.xml', data: Buffer.from(container, 'utf8') },
    { name: 'OEBPS/content.opf', data: Buffer.from(opf, 'utf8') },
    { name: 'OEBPS/nav.xhtml', data: Buffer.from(nav, 'utf8') },
    { name: 'OEBPS/toc.ncx', data: Buffer.from(ncx, 'utf8') },
    { name: 'OEBPS/style.css', data: Buffer.from(STYLESHEET, 'utf8') },
    { name: 'OEBPS/title.xhtml', data: Buffer.from(titlePage, 'utf8') },
    ...chapterFiles.map(c => ({ name: `OEBPS/${c.href}`, data: c.data })),
  ];
  return zip(files);
}
