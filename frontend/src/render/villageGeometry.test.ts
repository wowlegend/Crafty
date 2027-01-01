import { expect, test } from 'vitest';
import { seedClimate, surfaceBlockAt } from '../world/climate.ts';
import { landDrawn, PAD_TOP, steppingStones, villageThings } from './villageGeometry.ts';
import { layVillage } from './villageLaid.ts';

test('no stone of the old road hangs over a ditch, whenever it was dug; the others stay', () => {
  seedClimate(12345);
  const things = villageThings(landDrawn, PAD_TOP), { floor } = layVillage({}, things, PAD_TOP), p = floor.getAttribute('position'), index = floor.index!;
  const stones = things.filter(({ kind }) => kind === 'step' || kind === 'step2').map(({ matrix: { elements: e } }) => ({ x: e[12], z: e[14] }));
  /** Those that have a face, each by the corner in its middle. */
  const lie = () => {
    const seen = new Set<number>();
    for (let i = 0; i < index.count; i += 3) { const a = index.getX(i), b = index.getX(i + 1); if (p.getX(a) !== p.getX(b) || p.getZ(a) !== p.getZ(b)) seen.add(stones.findIndex((s) => Math.hypot(p.getX(a) - s.x, p.getZ(a) - s.z) < 0.06)); }
    seen.delete(-1);
    return seen;
  };
  expect(lie().size).toBe(stones.length);
  const over = (from: number, to: number) => stones.flatMap(({ x, z }, i) => (z >= from && z < to ? [{ i, cell: `${Math.floor(x)}_${surfaceBlockAt(Math.floor(x), Math.floor(z)).surfaceY}_${Math.floor(z)}` }] : []));
  const old = over(20, 23), now = over(26, 27), take = steppingStones(things, floor);
  expect(Math.min(old.length, now.length), 'SETUP: the road goes there').toBeGreaterThan(0);
  const blocks = new Map(old.map(({ cell }) => [cell, 0]));
  take(blocks);
  expect(stones.flatMap((_, i) => (lie().has(i) ? [] : [i]))).toEqual(old.map(({ i }) => i));
  take(new Map([...blocks, ...now.map(({ cell }): [string, number] => [cell, 0]), ['0_10_0', 0]]));
  expect(stones.flatMap((_, i) => (lie().has(i) ? [] : [i]))).toEqual([...old, ...now].map(({ i }) => i));
});
