import { describe, it, expect } from 'vitest';
import { hash01 } from './grassVariation.ts';

// The meadow hashes world columns, negative and positive, so the sweep covers both, not a convenience range.
const LATTICE = [];
for (let x = -1024; x <= 1024; x += 2) LATTICE.push(x);

const sweep = (fn) => {
  for (const x of LATTICE) for (const z of [-512, -2, 0, 2, 514]) fn(x, z);
};

describe('hash01 — deterministic, bounded, and NOT diagonally symmetric', () => {
  it('is stable across calls (capture-determinism invariant 3: no RNG, no clock)', () => {
    sweep((x, z) => {
      expect(hash01(x, z, 1)).toBe(hash01(x, z, 1));
    });
  });

  it('stays in [0,1) over the whole lattice INCLUDING negative coords', () => {
    // The naive `fract(sin(dot(p, k)) * 43758.5453)` hash is the one that leaks here: JS `%` keeps the
    // sign of the dividend, so a negative x yields a negative "01" value and the blade gets a negative
    // scale — a mesh flipped inside out, on exactly half the world.
    sweep((x, z) => {
      for (const salt of [0, 1, 2, 3]) {
        const h = hash01(x, z, salt);
        expect(Number.isFinite(h)).toBe(true);
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThan(1);
      }
    });
  });

  it('separates ADJACENT lattice cells on both axes (the point of the whole slice)', () => {
    // Neighbours are 2 apart, not 1. A hash that only decorrelates at distance 1 leaves the grid
    // visible at the spacing the grid actually has.
    //
    // Asserted as a MEAN, deliberately. The obvious version — "the smallest adjacent difference
    // exceeds 0.005" — is a flaky test dressed as a strict one: for two independent uniforms
    // P(|a-b| < 0.005) ~= 1%, so over 400 adjacent pairs a *correct* hash produces about four
    // violations every run. It would have failed here roughly as often as it passed, and the fix
    // would have looked like loosening a threshold. E|a-b| = 1/3 for uniforms, so 0.25 is a real
    // floor that a correlated hash (mean -> 0) cannot clear.
    const meanGap = (pick) => {
      let sum = 0;
      const xs = LATTICE.slice(0, 400);
      for (const x of xs) sum += Math.abs(pick(x) - pick(x + 2));
      return sum / xs.length;
    };
    expect(meanGap((x) => hash01(x, 0, 1))).toBeGreaterThan(0.25);
    expect(meanGap((x) => hash01(0, x, 1))).toBeGreaterThan(0.25);
  });

  it('is NOT symmetric in (x,z) — a symmetric hash re-creates the diagonal it exists to break', () => {
    // The shader phase this replaces was `x*0.5 + z*0.5`, which is constant along every x+z diagonal.
    // If hash01(a,b) === hash01(b,a) the new phase inherits a mirror of the same artifact.
    let same = 0;
    for (const x of LATTICE.slice(0, 200)) if (hash01(x, 6, 1) === hash01(6, x, 1)) same++;
    expect(same).toBe(0);
  });

  it('decorrelates across salts, so yaw/scale/jitter are not the same number three times', () => {
    let collisions = 0;
    for (const x of LATTICE.slice(0, 200)) {
      if (hash01(x, 4, 0) === hash01(x, 4, 1)) collisions++;
      if (hash01(x, 4, 1) === hash01(x, 4, 2)) collisions++;
    }
    expect(collisions).toBe(0);
  });
});
