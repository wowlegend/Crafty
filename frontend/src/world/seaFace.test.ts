import { afterEach, describe, expect, it } from 'vitest';
import { CALM_WAVES, sea, seaFaceAt, swellAt } from './seaFace.ts';
import { SWELL } from './waterSwell.ts';
import { depthHere, takeDepths, RANGE_M, SHOAL_M } from './seaDepth.ts';
import { buildWaterMap, waterMapOrigin, WATER_NEAR_STEP as STEP } from './waterMap.ts';
import { SEA_LEVEL } from './oceanProfile.js';
import { climateNoise, getClimateSeed, seedClimate, surfaceBlockAt } from './climate.js';

/** What floats must float on the water that is drawn: the same waves, the same calm, the same shoal. */
afterEach(() => { sea.time = 4; sea.calm = { x: 0, z: 0, near: 0, far: 0 }; });

/** How far the waves carry the water that lies at (x, z) on a flat sea, as the sheet's own points are moved (render/waterNodes.ts swell). */
function carried(x: number, z: number, time: number) {
  let dx = 0, dy = 0, dz = 0;
  for (const w of SWELL) {
    const phase = w.k * (w.nx * x + w.nz * z) + time * w.rate;
    dx += w.nx * Math.cos(phase) * w.amp; dz += w.nz * Math.cos(phase) * w.amp; dy += Math.sin(phase) * w.amp;
  }
  return { dx, dy, dz };
}

/** What the water's worker says of the ground round (x, z). */
function mapped(x: number, z: number) {
  const { x: originX, z: originZ } = waterMapOrigin(x, z, STEP);
  takeDepths('near', { seed: getClimateSeed(), step: STEP, originX, originZ, tops: buildWaterMap(climateNoise(), originX, originZ, STEP).tops });
}

describe('the sea\'s face', () => {
  it('is the drawn one: over the place each drawn point comes to, to a few centimetres', () => {
    seedClimate(12345);
    for (const time of [4, 91.3]) for (let i = 0; i < 60; i++) {
      const x = 30 + i * 7.3, z = -900 - i * 3.1, swell = swellAt(x, z), { dx, dy, dz } = carried(x, z, time);
      const face = seaFaceAt(x + dx * swell, z + dz * swell, time);
      expect(Math.abs(face - (SEA_LEVEL + dy * swell))).toBeLessThan(0.12);
    }
  });

  it('lies low in the harbour and at the water\'s edge', () => {
    seedClimate(12345);
    sea.calm = { x: 500, z: 500, near: 50, far: 150 };
    expect(swellAt(500, 500)).toBeLessThanOrEqual(CALM_WAVES + 1e-6);
    mapped(4, -470);
    expect(swellAt(4, -452)).toBeLessThan(0.5);
  });

  it('reads the depth the land has, and open water past what it has read', () => {
    seedClimate(12345);
    expect(depthHere(4, -700)).toBeCloseTo(RANGE_M - SHOAL_M, 5);
    mapped(4, -700);
    let worst = 0;
    for (let i = 0; i < 80; i++) {
      const x = -130 + i * 3.4 + 1.7, z = -850 + ((i * 37) % 300);
      const real = Math.max(-SHOAL_M, Math.min(RANGE_M - SHOAL_M, SEA_LEVEL - (surfaceBlockAt(x, z).groundY as number)));
      worst = Math.max(worst, Math.abs(depthHere(x, z) - real));
    }
    expect(worst).toBeLessThan(1); // a dot of the map is a metre and a half of a slope
    // Another world is another sea.
    seedClimate(777);
    expect(depthHere(200, -500)).toBeCloseTo(RANGE_M - SHOAL_M, 5);
    seedClimate(12345);
  });
});
