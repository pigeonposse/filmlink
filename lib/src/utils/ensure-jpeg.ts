/**
 * ensure-jpeg.ts — WebP/unknown → JPEG converter for pdfkit
 *
 * pdfkit only supports JPEG and PNG. Flux returns WebP by default.
 * This utility converts any image buffer to JPEG so it can be embedded in PDFs.
 *
 * Uses sharp (in serverExternalPackages) for zero-dependency server-side conversion.
 */

import sharp from 'sharp';

/**
 * Converts an image buffer to JPEG if it isn't already JPEG or PNG.
 * Returns the original buffer if it's already in a supported format.
 */
export async function ensureJpeg(buf: Buffer): Promise<Buffer> {
  // Already JPEG? (FFD8 magic bytes)
  if (buf[0] === 0xff && buf[1] === 0xd8) return buf;
  // Already PNG? (89 50 4E 47 magic bytes)
  if (buf[0] === 0x89 && buf[1] === 0x50) return buf;
  // Convert everything else (WebP, GIF, AVIF, etc.) to JPEG
  return sharp(buf).jpeg({ quality: 92 }).toBuffer();
}
