/**
 * pdf-layout.ts — PDF → text that KEEPS the empty space between lines.
 *
 * A chapter title is an island: it sits apart from the prose around it. Plain text
 * extraction throws that distance away (pdftotext, pdf-parse's getText: one line
 * break whatever the gap), so a title looks like just another short line. Here every
 * line keeps its vertical position, and wherever the gap to the previous line is
 * clearly larger than the normal line pitch of that page, a blank line is written.
 * The node engine then reads "blank above and blank below" as an island.
 *
 * Pages are separated by form feeds, which is how the engine counts real pages.
 * Pure code: no model, no network.
 */

interface Item { str: string; x: number; y: number; w: number }

export async function pdfLayoutText(data: Uint8Array, gapRatio = 1.5): Promise<string> {
  // pdfjs-dist is already installed as pdf-parse's engine
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
  const pages: string[] = [];
  for (let pn = 1; pn <= doc.numPages; pn++) {
    const page = await doc.getPage(pn);
    const content = await page.getTextContent();
    const rows = new Map<number, Item[]>();
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const y = Math.round(it.transform[5]);
      (rows.get(y) ?? rows.set(y, []).get(y)!).push({ str: it.str, x: it.transform[4], y, w: it.width });
    }
    const ys = [...rows.keys()].sort((a, b) => b - a);
    const gaps = ys.slice(1).map((y, i) => ys[i] - y).filter(g => g > 0).sort((a, b) => a - b);
    const pitch = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;          // the normal distance between two lines of this page
    const out: string[] = [];
    ys.forEach((y, i) => {
      if (i && pitch) { const blanks = Math.min(2, Math.round((ys[i - 1] - y) / pitch) - 1); if ((ys[i - 1] - y) >= pitch * gapRatio) for (let b = 0; b < Math.max(1, blanks); b++) out.push(''); }
      const items = rows.get(y)!.sort((a, b) => a.x - b.x);
      let line = '';
      items.forEach((t, k) => { if (k && t.x - (items[k - 1].x + items[k - 1].w) > 1.5 && !line.endsWith(' ')) line += ' '; line += t.str; });
      out.push(line.trimEnd());
    });
    pages.push(out.join('\n'));
  }
  return pages.join('\n\f');
}
