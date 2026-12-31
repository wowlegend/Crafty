// Cuts the ground's two pictures (scripts/art/bake-ground.py) into the layers of two texture arrays off the main thread:
// decoding them and reading them back is a tenth of a second.
import { GROUND_LAYERS, GROUND_TEXELS as N } from './groundLayers.ts';
import type { Tell } from '../utils/helper.worker.ts';
import { askAgain } from '../utils/askAgain.ts';
import colourSheet from './ground/colour.avif?url';
import detailSheet from './ground/detail.avif?url';
import restSheet from './ground/rest.small.avif?url';
import slopeSheet from './ground/slope.small.avif?url';

async function rows(url: string, tiles: number, take: (pixels: Uint8ClampedArray, layer: number) => void) {
  const sheet = await askAgain(async () => {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    return createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  });
  const g = new OffscreenCanvas(N * tiles, N).getContext('2d', { willReadFrequently: true })!;
  const side = sheet.width / tiles;
  for (let layer = 0; layer < GROUND_LAYERS; layer++) {
    // One at a time: a picture drawn larger is smoothed, across the seam between two tiles too.
    for (let tile = 0; tile < tiles; tile++) g.drawImage(sheet, tile * side, layer * side, side, side, tile * N, 0, N, N);
    take(g.getImageData(0, 0, N * tiles, N).data, layer);
  }
  sheet.close();
}

/** `small`: a phone's, whose height, roughness and shade come at half the side (scripts/art/halve-sheets.py). */
export const job = async ({ small }: { small: boolean }, tell: Tell) => {
  const size = N * N * 4;
  const colour = new Uint8Array(size * GROUND_LAYERS), detail = new Uint8Array(size * GROUND_LAYERS);
  /** Its tiles, left to right, into these channels. */
  const into = (...channels: readonly (readonly [Uint8Array, number])[]) => (p: Uint8ClampedArray, layer: number) => {
    const wide = N * channels.length;
    channels.forEach(([to, channel], tile) => {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) to[layer * size + (y * N + x) * 4 + channel] = p[(y * wide + tile * N + x) * 4]!;
    });
  };
  const slope = [[detail, 0], [detail, 1]] as const, rest = [[colour, 3], [detail, 2], [detail, 3]] as const;
  await Promise.all([
      rows(colourSheet, 1, (p, layer) => {
        for (let i = 0, o = layer * size; i < size; i += 4, o += 4) { colour[o] = p[i]!; colour[o + 1] = p[i + 1]!; colour[o + 2] = p[i + 2]!; }
      }),
      ...(small ? [rows(slopeSheet, 2, into(...slope)), rows(restSheet, 3, into(...rest))] : [rows(detailSheet, 5, into(...slope, ...rest))]),
    ]);
  tell({ colour, detail }, [colour.buffer, detail.buffer]);
};
