import { describe, it, expect } from 'vitest';
import { SEA_LEVEL, BEACH_BAND_TOP } from '../../src/world/oceanProfile.ts';

// World-Design M2: the two shoreline consts must stay distinct (the 28->30 gap is the shoreline),
// and the worker must route the ocean profile through the named module (no leftover magic 28/30 at the
// 4 worldgen sites). (W2: the voxel water mesh is GONE -- the Ocean.jsx Gerstner plane owns the surface
// now, so the old "water mesh does NOT cast shadow" assertion no longer applies.)
describe('Ocean + coastline gates (World-M2)', () => {

  it('the two shoreline consts stay distinct (the 28->30 gap is load-bearing)', () => {
    expect(BEACH_BAND_TOP).toBeGreaterThan(SEA_LEVEL);
  });
});
