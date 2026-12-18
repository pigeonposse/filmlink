/**
 * Captures the colours of a reference image in the browser, with the same algorithm the server uses
 * (palette-engine/src/core/palette.js): the author sees, and can change, what the colour book will be built from.
 */
import { imagePalette } from '../../palette-engine/src/core/palette.js';

/** x and y say where on the image the colour is (0–1); `picked` marks a colour the author chose or insisted on. */
export interface CapturedColour { hex: string; share: number; x?: number; y?: number; picked?: boolean }

export const MAX_COLOURS = 10;
const SAMPLE = 180;

function draw(image: CanvasImageSource & { width: number; height: number }, long: number) {
  const scale = Math.min(1, long / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
  const paint = canvas.getContext('2d', { willReadFrequently: true })!;
  paint.fillStyle = '#fff'; paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { canvas, paint };
}

export function captureColours(image: CanvasImageSource & { width: number; height: number }): CapturedColour[] {
  const { canvas, paint } = draw(image, SAMPLE);
  const extract = imagePalette as (data: Uint8ClampedArray, options: { width: number }) => CapturedColour[];
  return extract(paint.getImageData(0, 0, canvas.width, canvas.height).data, { width: canvas.width });
}

/** The colour at a point of the image (0–1), averaged over a few pixels so grain does not decide it. */
export async function colourAt(url: string, x: number, y: number): Promise<string> {
  // onload rather than decode(): decode() can wait for a frame that a background tab never paints
  const image = new Image();
  await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('The image could not be read')); image.src = url; });
  const { canvas, paint } = draw(image, 900);
  const side = 5, left = Math.round(Math.min(canvas.width - side, Math.max(0, x * canvas.width - side / 2))), top = Math.round(Math.min(canvas.height - side, Math.max(0, y * canvas.height - side / 2)));
  const data = paint.getImageData(left, top, side, side).data, sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += data[i + c];
  return '#' + sum.map((v) => Math.round(v / (data.length / 4)).toString(16).padStart(2, '0')).join('');
}
