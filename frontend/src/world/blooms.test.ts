import { describe, expect, it } from 'vitest';
import { BIOME_NAMES } from './biomeTable.ts';
import { bloomAt, newBloom } from './blooms.ts';
import { LANDS, underLaw } from './law.ts';
import { makeWorldNoise } from './worldNoise.ts';

describe('rivers of flowers', () => {
  it.each(LANDS)('are told from grass by their blue in the other land too: %s', (law) => {
    const { noise2D } = makeWorldNoise(underLaw(4242, law)), f = newBloom(), shares = new Float32Array(BIOME_NAMES.length), seen = new Set<string>();
    BIOME_NAMES.forEach((name, i) => {
      shares.fill(0); shares[i] = 1;
      for (let z = -3000; z < 3000; z += 60) for (let x = -3000; x < 3000; x += 60) {
        if (bloomAt(noise2D, shares, x, z, f).share < 0.3) continue;
        const [r, g, b] = f.rgb;
        expect((Math.max(r, b) - g) / Math.max(r, b), name).toBeGreaterThan(0.15);
        expect(b, name).toBeGreaterThan(g);
        seen.add(name);
      }
    });
    expect(seen.size).toBeGreaterThan(4);
  });
  it('colour some of every green land, and every kind is told from grass, sand and snow by its blue', () => {
    const { noise2D } = makeWorldNoise(4242), f = newBloom(), shares = new Float32Array(BIOME_NAMES.length);
    BIOME_NAMES.forEach((name, i) => {
      shares.fill(0); shares[i] = 1;
      let on = 0, n = 0;
      for (let z = -3000; z < 3000; z += 25) for (let x = -3000; x < 3000; x += 25) {
        n++;
        if (bloomAt(noise2D, shares, x, z, f).share < 0.3) continue;
        on++;
        const [r, g, b] = f.rgb;
        expect((Math.max(r, b) - g) / Math.max(r, b), name).toBeGreaterThan(0.15);
        expect(b, name).toBeGreaterThan(g);
      }
      if (['snow', 'mesa', 'desert'].includes(name)) expect(on, name).toBe(0); else { expect(on / n, name).toBeGreaterThan(0.03); expect(on / n, name).toBeLessThan(0.2); }
    });
  });
});
