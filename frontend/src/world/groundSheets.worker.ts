// Cuts the ground's two pictures (scripts/art/bake-ground.py) into the layers of two texture arrays off the main thread:
// decoding them and reading them back is a tenth of a second.
import { GROUND_LAYERS, GROUND_TEXELS as N } from './groundLayers.ts';
import { askAgain } from '../utils/askAgain.ts';
import colourSheet from './ground/colour.avif?url';
import detailSheet from './ground/detail.avif?url';

async function rows(url: string, tiles: number, take: (pixels: Uint8ClampedArray, layer: number) => void) {
  const sheet = await askAgain(async () => {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    return createImageBitmap(await answer.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  });
  const g = new OffscreenCanvas(N * tiles, N).getContext('2d', { willReadFrequently: true })!;
  for (let layer = 0; layer < GROUND_LAYERS; layer++) {
    g.drawImage(sheet, 0, layer * N, N * tiles, N, 0, 0, N * tiles, N);
    take(g.getImageData(0, 0, N * tiles, N).data, layer);
  }
  sheet.close();
}

self.onmessage = async () => {
  const size = N * N * 4;
  const colour = new Uint8Array(size * GROUND_LAYERS), detail = new Uint8Array(size * GROUND_LAYERS);
  try {
    await Promise.all([
      rows(colourSheet, 1, (p, layer) => {
        for (let i = 0, o = layer * size; i < size; i += 4, o += 4) { colour[o] = p[i]!; colour[o + 1] = p[i + 1]!; colour[o + 2] = p[i + 2]!; }
      }),
      rows(detailSheet, 5, (p, layer) => {
        for (let y = 0; y < N; y++) {
          for (let x = 0; x < N; x++) {
            const o = layer * size + (y * N + x) * 4, at = (tile: number) => p[(y * N * 5 + tile * N + x) * 4]!;
            detail[o] = at(0); detail[o + 1] = at(1); colour[o + 3] = at(2); detail[o + 2] = at(3); detail[o + 3] = at(4);
          }
        }
      }),
    ]);
    self.postMessage({ colour, detail }, { transfer: [colour.buffer, detail.buffer] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
