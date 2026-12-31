import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { GROUND_LAYERS } from '../../src/world/groundLayers.ts';
import { LAYERS, LAYER_SIZE } from '../../src/render/trees/leafLayers.ts';

/** Width and height, from an AVIF's own `ispe` box. */
const size = (file) => { const b = readFileSync(new URL(`../../src/${file}`, import.meta.url)), at = b.indexOf('ispe'); return [b.readUInt32BE(at + 8), b.readUInt32BE(at + 12)]; };
it('the small pictures hold every layer of the whole ones: run scripts/art/halve-sheets.py after a bake', () => {
  const half = LAYER_SIZE / 2;
  expect(size('render/trees/leaves/detail.small.avif')).toEqual([half * 2, half * LAYERS.length]);
  expect(size('render/trees/leaves/relief.small.avif')).toEqual([half, half * LAYERS.length]);
  const [wide, tall] = size('world/ground/detail.avif'), N = wide / 5;
  expect(tall).toBe(N * GROUND_LAYERS);
  expect(size('world/ground/slope.small.avif')).toEqual([N * 2, tall]);
  expect(size('world/ground/rest.small.avif')).toEqual([N * 3 / 2, tall / 2]);
  expect(size('render/surfaces/places.relief.small.avif')).toEqual(size('render/surfaces/places.relief.avif').map((v) => v / 2));
});
