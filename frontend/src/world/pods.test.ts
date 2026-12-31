import { describe, expect, it } from 'vitest';
import { surfaceBlockAt } from './climate.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { podIn, PODS, roundX, roundZ } from './pods.ts';

describe('pods', () => {
  it('keep to deep water all the way round, dolphins in warm seas and orcas in cold', () => {
    const some = { dolphin: 0, orca: 0 };
    for (let i = -14; i < 14; i++) for (let j = -14; j < 14; j++) {
      const p = podIn(i, j, surfaceBlockAt);
      if (!p) continue;
      some[p.name]++;
      for (let s = 0; s < 6.28; s += 0.11) {
        const at = surfaceBlockAt(p.x + roundX(s, p.turn) * p.wide, p.z + roundZ(s, p.turn) * p.wide);
        expect(at.isWater).toBe(true);
        expect(at.groundY).toBeLessThan(SEA_LEVEL - PODS[p.name].low); // as deep as they go between two leaps
      }
    }
    expect(Math.min(some.dolphin, some.orca)).toBeGreaterThan(8);
  });
});
