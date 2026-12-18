/**
 * pdf.js — escritor de PDF mínimo, sin dependencias: texto Helvetica (acentos incluidos), cajas y
 * fotografías JPEG. Suficiente para entregar un storyboard.
 */
const WIN = { '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '€': 0x80 };
const code = (ch) => { const c = ch.codePointAt(0); return WIN[ch] ?? (c < 256 ? c : 63); };
const escape = (s) => [...s].map((ch) => { const c = code(ch); return c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 32 || c > 126 ? '\\' + c.toString(8).padStart(3, '0') : String.fromCharCode(c); }).join('');
const rgb = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const n = (v) => Number(v.toFixed(2));

/** `measure(texto, tamaño, negrita)` → ancho en puntos. */
export function createPdf({ width = 842, height = 595, measure = (t, s, b) => t.length * s * (b ? 0.56 : 0.51) } = {}) {
  const pages = [], images = [];
  let ops;
  const doc = {
    width, height,
    page() { ops = []; pages.push({ ops, images: new Set() }); return doc; },
    rect(x, y, w, h, { fill, stroke, line = 1, radius = 0 } = {}) {
      const Y = height - y - h, r = Math.min(radius, w / 2, h / 2), k = r * 0.5523;
      const path = r ? `${n(x + r)} ${n(Y)} m ${n(x + w - r)} ${n(Y)} l ${n(x + w - r + k)} ${n(Y)} ${n(x + w)} ${n(Y + r - k)} ${n(x + w)} ${n(Y + r)} c ${n(x + w)} ${n(Y + h - r)} l ${n(x + w)} ${n(Y + h - r + k)} ${n(x + w - r + k)} ${n(Y + h)} ${n(x + w - r)} ${n(Y + h)} c ${n(x + r)} ${n(Y + h)} l ${n(x + r - k)} ${n(Y + h)} ${n(x)} ${n(Y + h - r + k)} ${n(x)} ${n(Y + h - r)} c ${n(x)} ${n(Y + r)} l ${n(x)} ${n(Y + r - k)} ${n(x + r - k)} ${n(Y)} ${n(x + r)} ${n(Y)} c h` : `${n(x)} ${n(Y)} ${n(w)} ${n(h)} re`;
      if (fill) ops.push(`${rgb(fill)} rg ${path} f`);
      if (stroke) ops.push(`${rgb(stroke)} RG ${line} w ${path} S`);
      return doc;
    },
    text(str, x, y, { size = 10, bold = false, color = '#18181b', align = 'left', spacing = 0 } = {}) {
      const w = measure(str, size, bold) + spacing * str.length, X = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      ops.push(`BT /${bold ? 'B' : 'R'} ${size} Tf ${rgb(color)} rg ${spacing} Tc ${n(X)} ${n(height - y - size * 0.8)} Td (${escape(str)}) Tj ET`);
      return doc;
    },
    /** Parte el texto en líneas que quepan en `w`; devuelve la altura usada. */
    paragraph(str, x, y, w, { size = 9, leading = size * 1.38, maxLines = 99, ...rest } = {}) {
      const lines = [];
      let line = '';
      for (const word of str.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (line && measure(next, size, rest.bold) > w) { lines.push(line); line = word; } else line = next;
      }
      if (line) lines.push(line);
      const shown = lines.slice(0, maxLines);
      if (lines.length > maxLines && shown.length) { let last = shown.at(-1); while (last && measure(last + '…', size, rest.bold) > w) last = last.slice(0, -1); shown[shown.length - 1] = last + '…'; }
      shown.forEach((l, i) => doc.text(l, x, y + i * leading, { size, ...rest }));
      return shown.length * leading;
    },
    /** `jpeg` = {bytes, w, h}. La misma imagen se incrusta una sola vez. */
    image(jpeg, x, y, w, h) {
      let id = images.indexOf(jpeg); if (id < 0) id = images.push(jpeg) - 1;
      pages.at(-1).images.add(id);
      ops.push(`q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(height - y - h)} cm /I${id} Do Q`);
      return doc;
    },
    build() {
      const objects = [], chunks = [];
      const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
      const add = (body) => objects.push(body) && objects.length;
      const catalog = add(null), tree = add(null);
      const R = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      const B = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      const img = images.map((j) => add([bytes(`<< /Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.bytes.length} >>\nstream\n`), j.bytes, bytes('\nendstream')]));
      const kids = pages.map((p) => {
        const content = p.ops.join('\n');
        const stream = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
        const xo = [...p.images].map((i) => `/I${i} ${img[i]} 0 R`).join(' ');
        return add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /R ${R} 0 R /B ${B} 0 R >> /XObject << ${xo} >> >> /Contents ${stream} 0 R >>`);
      });
      objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
      objects[tree - 1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] >>`;
      let length = 0;
      const push = (u) => { chunks.push(u); length += u.length; };
      push(bytes('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
      const offsets = objects.map((body, i) => {
        const at = length; push(bytes(`${i + 1} 0 obj\n`));
        for (const part of Array.isArray(body) ? body : [bytes(body)]) push(part);
        push(bytes('\nendobj\n')); return at;
      });
      const xref = length;
      push(bytes(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`));
      const out = new Uint8Array(length);
      let at = 0; for (const c of chunks) { out.set(c, at); at += c.length; }
      return out;
    },
  };
  return doc;
}
