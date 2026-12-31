import { describe, expect, it } from 'vitest';
import { cliffSide } from './cliffSide.ts';
import { BIOME_NAMES } from './biomeTable.ts';
import { COVER_KINDS } from './coverKinds.ts';

/** What grows on 100 m by 100 m of a slope that falls toward +x, `steep` metres a metre, all of it one biome. */
function grown(biome: string, steep: number) {
  const n = Math.hypot(steep, 1), shares = new Float32Array(BIOME_NAMES.map((b) => +(b === biome))), all: { name: string; yaw: number }[] = [];
  for (let wx = 0; wx < 100; wx++) for (let wz = 0; wz < 100; wz++) {
    cliffSide({ wx, wz, nx: steep / n, ny: 1 / n, nz: 0, noise2D: (x, z) => Math.sin(x * 2.1) * Math.cos(z * 1.7), shares, from: 0, stone: [1, 1, 1], fall: (m) => m * steep, put: (k, { yaw }) => all.push({ name: COVER_KINDS[k]!.name, yaw }) });
  }
  return all;
}

describe('a cliff', () => {
  it('bears crags, pines, ivy and cress, and what has a front turns it down the slope', () => {
    const all = grown('meadow', 1.5);
    for (const name of ['crag', 'rockpine', 'ivy', 'cushion']) {
      const own = all.filter((a) => a.name === name);
      expect(own.length, name).toBeGreaterThan(10);
      for (const { yaw } of own) expect(Math.sin(yaw), name).toBeGreaterThan(0.85); // +z turned by its yaw points along +x
    }
  });
  it('keeps its crags off a bank that is no cliff, and its flowers out of the desert', () => {
    expect(grown('meadow', 0.55).filter((a) => a.name === 'crag')).toEqual([]);
    expect(grown('desert', 1.5).filter((a) => a.name === 'cushion' || a.name === 'ivy')).toEqual([]);
  });
});
