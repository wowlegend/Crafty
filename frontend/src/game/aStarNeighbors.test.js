// A mob's way over open ground is guessed exactly, slantwise first.
import { describe, it, expect } from 'vitest';
import { octileHeuristic, DIAG_COST } from './aStarNeighbors.js';

describe('octileHeuristic — admissible for this 8-way grid', () => {
  // The true cost of the cheapest obstacle-free path, by construction: diagonal while both axes remain,
  // then straight. Derived from NEIGHBOR_OFFSETS' own movement model rather than restated by hand.
  const trueCost = (dx, dz) => {
    const diag = Math.min(dx, dz);
    return diag * DIAG_COST + (Math.max(dx, dz) - diag) * 1.0;
  };

  it('is EXACT on an open grid, so it is not admissible by being uselessly small', () => {
    // A heuristic of 0 is admissible and worthless. This one must equal the true cost where there are
    // no obstacles, which is what makes A* expand almost nothing.
    for (const [dx, dz] of [[0, 0], [5, 0], [0, 7], [4, 4], [9, 3], [2, 11]]) {
      expect(octileHeuristic(0, 0, dx, dz)).toBeCloseTo(trueCost(dx, dz), 9);
    }
  });
});
