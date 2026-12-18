/**
 * zip.ts — a tiny, dependency-free ZIP writer (STORE method, no compression).
 *
 * The illustration deliverable is a bundle of JPEGs, which are already
 * compressed — so storing them uncompressed costs nothing and lets us build the
 * archive in pure Node with zero third-party code. Filenames are written as
 * UTF-8 (bit-11 flag set) so names like "chapter001—Pags45-46.jpg" survive.
 */

export interface ZipEntry {
  name: string;   // path inside the archive
  data: Buffer;   // raw file bytes
}

// Standard CRC-32 (IEEE 802.3) with a lazily-built lookup table.
let CRC_TABLE: Uint32Array | null = null;
function crcTable(): Uint32Array {
  if (CRC_TABLE) return CRC_TABLE;
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  CRC_TABLE = t;
  return t;
}
function crc32(buf: Buffer): number {
  const t = crcTable();
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// DOS date/time — a fixed, valid timestamp keeps archives deterministic.
const DOS_TIME = 0;
const DOS_DATE = 0x21; // 1980-01-01

/** Build a STORE-method ZIP archive from the given entries. */
export function zipStore(entries: ZipEntry[]): Buffer {
  const chunks: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const crc = crc32(e.data);
    const size = e.data.length;

    // Local file header
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);   // signature
    local.writeUInt16LE(20, 4);           // version needed
    local.writeUInt16LE(0x0800, 6);       // flags: UTF-8 filename
    local.writeUInt16LE(0, 8);            // method: STORE
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(size, 18);        // compressed size (== size, stored)
    local.writeUInt32LE(size, 22);        // uncompressed size
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);           // extra field length

    chunks.push(local, nameBuf, e.data);

    // Central directory header
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);              // version made by
    cd.writeUInt16LE(20, 6);              // version needed
    cd.writeUInt16LE(0x0800, 8);         // flags: UTF-8
    cd.writeUInt16LE(0, 10);             // method
    cd.writeUInt16LE(DOS_TIME, 12);
    cd.writeUInt16LE(DOS_DATE, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(size, 20);
    cd.writeUInt32LE(size, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);             // extra len
    cd.writeUInt16LE(0, 32);             // comment len
    cd.writeUInt16LE(0, 34);             // disk number
    cd.writeUInt16LE(0, 36);             // internal attrs
    cd.writeUInt32LE(0, 38);             // external attrs
    cd.writeUInt32LE(offset, 42);        // local header offset
    central.push(Buffer.concat([cd, nameBuf]));

    offset += local.length + nameBuf.length + e.data.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);                       // disk number
  end.writeUInt16LE(0, 6);                       // central dir start disk
  end.writeUInt16LE(entries.length, 8);          // entries on this disk
  end.writeUInt16LE(entries.length, 10);         // total entries
  end.writeUInt32LE(centralBuf.length, 12);      // central dir size
  end.writeUInt32LE(offset, 16);                 // central dir offset
  end.writeUInt16LE(0, 20);                      // comment length

  return Buffer.concat([...chunks, centralBuf, end]);
}
