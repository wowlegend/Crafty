import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import type { LootDrop } from '../ecs/entity.ts';
import { EAGER, stepHops } from './crateHops.ts';

const STEP = 1 / 60;
const chest = (x: number, z: number) => ({ position: new Vector3(x, 0, z), age: 1, landedAt: 1, spin: 0 }) as unknown as LootDrop;
type Land = Parameters<typeof stepHops>[4];
const meadow: Land = { floor: () => 0, walled: () => false };
/** Lets it be for `s` seconds near a player who stands at 0, 0. */
function lies(c: LootDrop, s: number, land = meadow, may = () => true) {
  let hops = 0, high = 0;
  for (let t = 0; t < s; t += STEP) { c.age += STEP; if (stepHops(c, STEP, { x: 0, z: 0 }, { x: 0, z: 1.6 }, land, may) === 'sets off') hops++; high = Math.max(high, c.position.y); }
  return { hops, high, far: Math.hypot(c.position.x, c.position.z) };
}

it('a chest left lying hops to its player’s feet, and lies still there', () => {
  const c = chest(0, 9);
  expect(lies(c, EAGER.liesS).hops, 'it lies a moment first').toBe(0);
  const { hops, high, far } = lies(c, 8);
  expect(hops).toBeGreaterThan(3);
  expect(high).toBeGreaterThan(0.4);
  expect(far).toBeLessThan(EAGER.nearM);
  expect(lies(c, 5).hops).toBe(0);
});

it('stays where it is from afar, and while somebody is after them', () => {
  expect(lies(chest(0, EAGER.farM + 1), 8).hops).toBe(0);
  expect(lies(chest(0, 8), 8, meadow, () => false).hops).toBe(0);
});

it('goes over a low wall and round a house, and never into one', () => {
  const wall: Land = { ...meadow, floor: (_x, z) => (z > 4 && z < 5 ? 1.6 : 0) };
  expect(lies(chest(0, 8), 10, wall).far).toBeLessThan(EAGER.nearM + 0.1);
  const house = (x: number, z: number) => Math.abs(x) < 1 && z > 4 && z < 6;
  const c = chest(0.4, 8);
  for (let i = 0; i < 12; i++) { lies(c, 1, { ...meadow, walled: house }); expect(!c.hop && house(c.position.x, c.position.z)).toBe(false); }
});
