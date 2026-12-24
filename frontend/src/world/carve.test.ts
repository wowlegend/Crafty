import { describe, expect, it } from 'vitest';
import { columnSurface } from './columnSurface.ts';
import { makeWorldNoise } from './worldNoise.ts';
import { CARVED } from './worldSeed.ts';

const { noise2D } = makeWorldNoise(12345 + CARVED), high = (x: number, z: number) => columnSurface(noise2D, x, z).groundY;

describe('carved mountains', () => {
  // Lines through the ranges, asked every four millimetres: a cliff of the desert's beds climbs a hand in that and no more: a gully's wave that ended at once would stand there as a blade.
  it('have no blade or crack in them', () => {
    let worst = 0, up = 0;
    for (const [x0, z0, dx, dz] of [[2300, 1100, 1, 0.3], [330, 1900, 0.2, 1], [-900, -700, 1, 1], [720, -1300, -1, 0.4]]) {
      const l = Math.hypot(dx, dz) * 250;
      let was = high(x0, z0);
      for (let i = 1; i < 60000; i++) {
        const h = high(x0 + (dx * i) / l, z0 + (dz * i) / l);
        worst = Math.max(worst, Math.abs(h - was)); up = Math.max(up, h); was = h;
      }
    }
    expect(up, 'SETUP: the lines cross no mountain').toBeGreaterThan(120);
    expect(worst, 'metres in 4 mm').toBeLessThan(0.12);
  });

  it('are as high as before, and no steeper on the whole', () => {
    const old = makeWorldNoise(12345).noise2D, of = (noise: typeof noise2D) => {
      let steep = 0, all = 0, top = 0;
      for (let x = 1500; x < 2900; x += 23) for (let z = 500; z < 1900; z += 23) {
        const h = columnSurface(noise, x, z).groundY, g = Math.hypot(columnSurface(noise, x + 1, z).groundY - h, columnSurface(noise, x, z + 1).groundY - h);
        all++; top = Math.max(top, h); if (g > 1.2) steep++;
      }
      return { steep: steep / all, top };
    };
    const was = of(old), now = of(noise2D);
    expect(now.top).toBeGreaterThan(150);
    expect(now.top).toBeLessThan(235);
    expect(now.steep).toBeLessThan(was.steep + 0.05);
  });
});
