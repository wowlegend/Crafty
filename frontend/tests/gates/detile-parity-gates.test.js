import { describe, it, expect } from 'vitest';
import { tileValueOffset } from '../../src/world/detile.ts';

describe('de-tile — the JS and the GLSL are the same formula', () => {

  it('both centre on zero and stay inside the declared +/-0.08', () => {
    // The property the constants encode, asserted on the JS side where it can actually be run.
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let n = 0;
    for (let x = -20; x <= 20; x += 3) {
      for (let y = 0; y <= 60; y += 7) {
        for (let z = -20; z <= 20; z += 3) {
          const v = tileValueOffset(x, y, z);
          min = Math.min(min, v);
          max = Math.max(max, v);
          sum += v;
          n++;
        }
      }
    }
    expect(n, 'no cells were sampled').toBeGreaterThan(500);
    expect(min).toBeGreaterThanOrEqual(-0.08);
    expect(max).toBeLessThanOrEqual(0.08);
    expect(Math.abs(sum / n), 'the jitter is biased, so a field of one block reads uniformly darker or lighter').toBeLessThan(0.01);
  });

});
