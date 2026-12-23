import { afterEach, describe, expect, it } from 'vitest';
import { CALM_WAVES, SHOAL_WAVES, sea, seaFaceAt, swellAt } from './seaFace.ts';
import { depthHere, readDepths, RANGE_M, SHOAL_M } from './seaDepth.ts';
import { gerstnerDisplace, SEA_LEVEL } from './oceanProfile.ts';
import { seedClimate, surfaceBlockAt } from './climate.ts';

/** What floats must float on the water that is drawn: the same waves, the same calm, the same shoal. */
afterEach(() => { sea.time = 4; sea.calm = { x: 0, z: 0, near: 0, far: 0 }; });

describe('the sea\'s face', () => {
  it('is the drawn one: over the place each drawn point comes to, to a few centimetres', () => {
    seedClimate(12345);
    for (const time of [4, 91.3]) for (let i = 0; i < 60; i++) {
      const x = 30 + i * 7.3, z = -900 - i * 3.1, swell = swellAt(x, z), to = gerstnerDisplace(x, z, time) as { x: number; y: number; z: number };
      const face = seaFaceAt(x + (to.x - x) * swell, z + (to.z - z) * swell, time);
      expect(Math.abs(face - (SEA_LEVEL + (to.y - SEA_LEVEL) * swell))).toBeLessThan(0.12);
    }
  });

  it('lies low in the harbour and at the water\'s edge', () => {
    seedClimate(12345);
    sea.calm = { x: 500, z: 500, near: 50, far: 150 };
    expect(swellAt(500, 500)).toBeLessThanOrEqual(CALM_WAVES + 1e-6);
    while (readDepths(4, -470, 32));
    expect(swellAt(4, -452)).toBeLessThan(SHOAL_WAVES + 0.01);
  });

  it('reads the depth the land has, and open water past what it has read', () => {
    seedClimate(12345);
    expect(depthHere(4, -700)).toBeCloseTo(RANGE_M - SHOAL_M, 5);
    while (readDepths(4, -700, 64));
    let worst = 0;
    for (let i = 0; i < 80; i++) {
      const x = -260 + i * 3.4 + 1.7, z = -850 + ((i * 37) % 300);
      const real = Math.max(-SHOAL_M, Math.min(RANGE_M - SHOAL_M, SEA_LEVEL - (surfaceBlockAt(x, z).groundY as number)));
      worst = Math.max(worst, Math.abs(depthHere(x, z) - real));
    }
    expect(worst).toBeLessThan(2.5); // a texel is a few metres of a slope
    // Another world is another sea.
    seedClimate(777);
    readDepths(4, -700, 1);
    expect(depthHere(200, -500)).toBeCloseTo(RANGE_M - SHOAL_M, 5);
    seedClimate(12345);
  });
});
