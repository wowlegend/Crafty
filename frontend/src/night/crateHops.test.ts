import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import type { LootDrop } from '../ecs/entity.ts';
import { EAGER, ROOM_M, stepHops } from './crateHops.ts';

const STEP = 1 / 60;
const chest = (x: number, z: number) => ({ position: new Vector3(x, 0, z), age: 1, landedAt: 1, spin: 0 }) as unknown as LootDrop;
type Land = Parameters<typeof stepHops>[4];
const meadow: Land = { floor: () => 0, walled: () => false, chest: () => false, stood: () => false };
/** Lets it be for `s` seconds near a player who stands at 0, 0. */
function lies(c: LootDrop, s: number, land = meadow, may = () => true) {
  let hops = 0, high = 0;
  for (let t = 0; t < s; t += STEP) { c.age += STEP; if (stepHops(c, STEP, { x: 0, y: 0, z: 0 }, { x: 0, z: 1.6 }, land, may) === 'sets off') hops++; high = Math.max(high, c.position.y); }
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

it('no two of them come to lie in one another, nor in a player, and those that fell into one place part', () => {
  const all = [chest(0, 7), chest(0.2, 7.1), chest(3, 6), chest(-2, 8), chest(0.1, 9), chest(0, 1.9)], mate = { x: 0.9, z: 1.9 };
  const spot = (c: LootDrop) => c.hop?.to ?? c.position, land = (me: LootDrop): Land => ({
    ...meadow, chest: (x, z) => all.some((c) => c !== me && Math.hypot(spot(c).x - x, spot(c).z - z) < ROOM_M), stood: (x, z) => Math.hypot(mate.x - x, mate.z - z) < 0.9,
  });
  for (let t = 0; t < 20; t += STEP) for (const c of all) { c.age += STEP; stepHops(c, STEP, { x: 0, y: 0, z: 0 }, { x: 0, z: 1.6 }, land(c), () => true); }
  for (const [i, a] of all.entries()) {
    expect(a.hop, 'they have come to rest').toBe(undefined);
    for (const b of all.slice(i + 1)) expect(Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z)).toBeGreaterThanOrEqual(ROOM_M);
    if (i < 5) expect(Math.hypot(a.position.x - mate.x, a.position.z - mate.z)).toBeGreaterThanOrEqual(0.9);
  }
  const far = all.map((c) => Math.hypot(c.position.x, c.position.z)).sort((a, b) => a - b);
  expect(far[2], 'as many about their feet as there is room for').toBeLessThan(EAGER.nearM + 0.1);
  expect(far[5]).toBeLessThan(4);
});

it('never half in a wall, nor on the edge of a drop or over it, but down to a player who is there', () => {
  const rests = (c: LootDrop, land: Land, feet = 0) => { for (let t = 0; t < 12; t += STEP) { c.age += STEP; stepHops(c, STEP, { x: 0, y: feet, z: 0 }, { x: 0, z: 1.6 }, land, () => true); } return c; };
  const walk = (x: number) => (Math.abs(x) < 1 ? 0 : 1.2), lane: Land = { ...meadow, floor: (x) => walk(x) };
  const c = rests(chest(0.3, 8), lane);
  expect([c.position.y, Math.abs(c.position.x) < 0.6]).toEqual([0, true]);
  const cliff: Land = { ...meadow, floor: (_x, z) => (z > 3 && z < 7 ? -5 : 0) };
  expect(rests(chest(0, 9), cliff).position).toMatchObject({ y: 0 });
  const stairs: Land = { ...meadow, floor: (_x, z) => (z < 6 ? -4 : 0) };
  expect(rests(chest(0, 9), stairs, -4).position.y).toBe(-4);
});
