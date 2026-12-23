import { describe, it, expect } from 'vitest';
import { dissolvePose } from '../../src/game/deathFx.ts';

// SOTA M2 #7 (death beats): a mob kill no longer instantly vanishes -- the corpse dissolves
// (shrink + spin) over DEATH_DISSOLVE_MS before ecs.remove, so the kill has weight. The XP / spark /
// kill-bus still fire at health<=0 (unchanged); only the REMOVAL is deferred.
describe('death-weight dissolve gates (M2 #7 S1)', () => {
// A1.3 sweep + A1.8 dyingUntil set

  it('the pure dissolve is sane (full->gone)', () => {
    expect(dissolvePose(0).scale).toBe(1);
    expect(dissolvePose(1).scale).toBeCloseTo(0);
  });

});

