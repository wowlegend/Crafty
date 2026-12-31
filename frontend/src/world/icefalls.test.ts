// @vitest-environment node
// Frozen waterfalls (icefalls.ts): every browser in a world has the same ones, they stand where the ground lets them, and one costs a card no more than it may.
import { beforeAll, expect, it } from 'vitest';
import { climateNoise, seedClimate, surfaceBlockAt } from './climate.ts';
import { takenAt, treelessAt } from './treeless.ts';
import { iceOf } from './icefallShape.ts';
import { ICE_CELL, icefallIn, type Icefall } from './icefalls.ts';

const SEED = 12345, ground = (x: number, z: number) => surfaceBlockAt(x, z).groundY, cold = (x: number, z: number) => surfaceBlockAt(x, z).biome === 'snow';
const all = () => Array.from({ length: 80 }, (_, i) => icefallIn(climateNoise(), (i % 10) - 5, Math.floor(i / 10) - 2, takenAt)).filter((f) => f !== null);
let found: Icefall[];
beforeAll(() => { seedClimate(SEED); found = all(); });

it('hangs one on a high cold cliff, the same for whoever looks', () => {
  expect(found.length).toBeGreaterThan(4);
  expect(all()).toEqual(found);
  for (const { way, top, foot } of found) {
    expect(top - foot.y).toBeGreaterThan(12);
    expect(cold(foot.x, foot.z)).toBe(true);
    for (const p of way) expect(Math.abs(p.y - ground(p.x, p.z))).toBeLessThan(0.01);
    expect(way.every((p) => treelessAt(climateNoise(), Math.floor(p.x), Math.floor(p.z)))).toBe(true);
    expect(way.every((p) => Math.hypot(p.x - foot.x, p.z - foot.z) < ICE_CELL / 2)).toBe(true);
  }
});

it('is one whole body of ice that a card can bear', () => {
  for (const f of found) {
    const { position, normal, ice, index, far, reach, solid } = iceOf(f, ground), corners = position.length / 3;
    for (const list of [position, normal, ice, solid.position]) expect(list.every((n) => Number.isFinite(n))).toBe(true);
    for (const list of [index, far]) expect(Math.max(...list)).toBeLessThan(corners);
    expect(Math.max(...solid.index)).toBeLessThan(solid.position.length / 3);
    expect(index.length / 3).toBeLessThan(24000);
    expect(far.length / 3).toBeLessThan(3000);
    expect(reach).toBeLessThan(120);
    // Its lip lies in the rock: seen from above there is no sheet of ice standing free of the cliff.
    for (let k = 0; k < corners; k += 7) expect(position[k * 3 + 1]! + f.foot.y).toBeGreaterThan(ground(position[k * 3]! + f.foot.x, position[k * 3 + 2]! + f.foot.z) - 9);
  }
});
