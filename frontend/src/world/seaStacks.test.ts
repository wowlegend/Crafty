import { describe, expect, it } from 'vitest';
import { columnSurface } from './columnSurface.ts';
import { oceanBlend, OCEAN_CONTINENT_THRESHOLD, SEA_LEVEL } from './oceanProfile.ts';
import { onStack } from './seaStacks.ts';
import { savedSeed } from './worldMint.ts';
import { makeWorldNoise } from './worldNoise.ts';
import { FIRST_WORLD_SEED, STACKED } from './worldSeed.ts';

const now = makeWorldNoise(FIRST_WORLD_SEED).noise2D, was = makeWorldNoise(FIRST_WORLD_SEED - STACKED).noise2D;
const own = (x: number, z: number) => now(x * 0.0011, z * 0.0011);
/** Every column of the bay by the first beach. */
const bay: [x: number, z: number][] = [];
for (let x = -330; x < -60; x += 2) for (let z = -200; z < 260; z += 2) bay.push([x, z]);

describe('rocks that stand in the sea', () => {
  it('stand high out of the first bay, each in shallows, and change no shore and no dry land', () => {
    let rock = 0, high = 0, shoal = 0;
    for (const [x, z] of bay) {
      const a = columnSurface(was, x, z), b = columnSurface(now, x, z);
      if (a.groundY === b.groundY) continue;
      expect(a.groundY, `${x}, ${z} was water`).toBeLessThan(SEA_LEVEL);
      expect(own(x, z)).toBeLessThan(OCEAN_CONTINENT_THRESHOLD - 0.1);
      if (onStack(b.continent)) { rock++; high = Math.max(high, b.groundY - SEA_LEVEL); } else { shoal++; expect(b.groundY).toBeGreaterThanOrEqual(a.groundY - 1e-6); expect(b.groundY).toBeLessThan(SEA_LEVEL); }
    }
    expect(high).toBeGreaterThan(35);
    expect(rock).toBeGreaterThan(200); // some of the bay is the wave's (standingWave.ts), and none stand there
    expect(shoal).toBeGreaterThan(rock);
  });

  it('are taken for no place to build on, so that the ground of a great ruin near them stays level', () => {
    const seed = 16439318142, before = makeWorldNoise(seed).noise2D, after = makeWorldNoise(seed + STACKED).noise2D;
    for (let x = 144; x < 304; x += 4) for (let z = -336; z < -176; z += 4) {
      const a = columnSurface(before, x, z).groundY;
      if (a >= SEA_LEVEL) expect(columnSurface(after, x, z).groundY, `${x}, ${z}`).toBe(a);
    }
  });

  it('stand clear of the shore, whose own bed would cut them off flat', () => {
    for (let x = -790; x < -690; x += 2) for (let z = 300; z < 400; z += 2) {
      if (oceanBlend(own(x, z)) >= 0.5) continue;
      for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) { const c = columnSurface(now, x + dx, z + dz); if (onStack(c.continent)) expect(c.groundY, `${x}, ${z}`).toBeLessThan(SEA_LEVEL + 6); }
    }
  });

  it('rise in a saved world too, but not under a house, a boat or a swimmer', () => {
    const [x, z] = bay.find(([x, z]) => onStack(columnSurface(now, x, z).continent))!, saved = { worldSeed: FIRST_WORLD_SEED - STACKED }, kept = { worldSeed: FIRST_WORLD_SEED - STACKED, landKept: false };
    expect(savedSeed(saved, [['3_52_4', 7]], { x: 0, z: 9 })).toEqual({ worldSeed: FIRST_WORLD_SEED, landKept: false });
    expect(savedSeed(saved, [[`${x}_30_${z}`, 7]])).toEqual(kept);
    expect(savedSeed(saved, [], { x: x + 3, z })).toEqual(kept);
    expect(savedSeed({ ...saved, ship: { x, z: z - 10, yaw: 0 } }, [])).toEqual(kept);
    expect(savedSeed({ ...saved, landKept: true }, [])).toEqual({ ...kept, landKept: true });
  });
});
