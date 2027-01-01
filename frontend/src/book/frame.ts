// frame.ts: a frame off the card made small enough to keep a book of them, and whether anything is to be seen on it. PURE, on plain numbers (workers/book.worker.ts).
import type { Frame } from '../render/snapshot.ts';

/** The longer side of a picture that is kept. A book of thirty is then some four megabytes. */
const LONGEST = 1280;
export interface Small { rgba: Uint8ClampedArray; w: number; h: number }

/** Red first, opaque, and every square of so many pixels as one. */
export function small({ bytes, width, height, row, blueFirst }: Frame, longest = LONGEST): Small {
  const from = new Uint8Array(bytes), by = Math.max(1, Math.round(Math.max(width, height) / longest)), w = Math.floor(width / by), h = Math.floor(height / by), rgba = new Uint8ClampedArray(w * h * 4), all = by * by, red = blueFirst ? 2 : 0;
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    let r = 0, g = 0, b = 0;
    for (let v = 0; v < by; v++) for (let u = 0, at = ((y * by + v) * row + x * by) * 4; u < by; u++, at += 4) { r += from[at + red]; g += from[at + 1]; b += from[at + 2 - red]; }
    rgba[o] = r / all; rgba[o + 1] = g / all; rgba[o + 2] = b / all; rgba[o + 3] = 255;
  }
  return { rgba, w, h };
}

/** False for a frame that is black, white or all of one colour: a card that was lost hands over such, and so does a camera inside a rock. */
export function worthKeeping({ rgba, w, h }: Small): boolean {
  let n = 0, sum = 0, square = 0;
  for (let i = 0; i < w * h; i += 97) { const o = i * 4, l = rgba[o] * 0.3 + rgba[o + 1] * 0.59 + rgba[o + 2] * 0.11; n += 1; sum += l; square += l * l; }
  const mean = sum / n;
  return mean > 9 && mean < 246 && Math.sqrt(square / n - mean * mean) > 7;
}
