import { expect, it } from 'vitest';
import { boxesOf, createFarBuilds } from '../../src/world/farBuilds.ts';

const tower = () => { const m = new Map<string, number>(); for (let y = 50; y < 90; y++) for (let x = 200; x < 205; x++) for (let z = 200; z < 205; z++) if (x === 200 || x === 204 || z === 200 || z === 204) m.set(`${x}_${y}_${z}`, 3); m.set('202_90_202', 26); return m; };

it('a tower a player built stands past the loaded chunks, whole and in few boxes, and goes where the near one stands or once it is taken down', () => {
  const builds = createFarBuilds(), blocks = tower();
  expect(builds.take(blocks, new Set())).toBe(true);
  const seen = builds.seen(0, 0, new Set());
  expect(seen.reduce((n, [, , , w, h, d]) => n + w * h * d, 0)).toBe(blocks.size);
  expect(seen.length).toBeLessThan(10);
  expect(builds.seen(0, 0, new Set(['12_12']))).toEqual([]);
  const left = new Map(blocks);
  left.delete('202_90_202');
  expect(builds.take(left, new Set())).toBe(true);
  expect(builds.seen(0, 0, new Set()).some((b) => b[6] === 26)).toBe(false);
});
it('one block set in a world of very many is found a few thousand cells a frame, and what is set beside the player is drawn by nobody here', () => {
  const builds = createFarBuilds(), near = new Set(['0_0']), base = Array.from({ length: 20_000 }, (_, i) => [`${400 + (i % 100)}_${40 + Math.floor(i / 10_000)}_${Math.floor(i / 100) % 100}`, 0] as const);
  let asked = 0;
  const counted = (cells: Iterable<readonly [string, number]>) => { const m = new Map(cells), { get, has } = Map.prototype; m.get = (k) => { asked++; return get.call(m, k); }; m.has = (k) => { asked++; return has.call(m, k); }; return m; };
  const settle = (m: ReadonlyMap<string, number>) => { const told: boolean[] = []; let most = 0; for (let f = 0; f < 60; f++) { asked = 0; told.push(builds.take(m, near)); most = Math.max(most, asked); } return { moved: told.includes(true), most }; };
  const world = counted(base);
  settle(world);
  const far = counted([...world, ['300_60_5', 3]]), one = settle(far);
  expect(one.moved).toBe(true);
  expect(one.most, 'cells asked for in one frame').toBeLessThan(3000);
  expect(builds.seen(0, 0, near)).toEqual([[300, 60, 5, 1, 1, 1, 3]]);
  expect(settle(counted([...far, ['3_60_5', 3]])).moved, 'a block set in front of the player').toBe(false);
  expect(builds.seen(0, 0, new Set()), 'until its chunk is gone').toHaveLength(2);
});
it('no box holds a cell nobody built in', () => {
  const cells = new Map([[0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], [5, 2, 5]].map(([x, y, z]) => [`${x}_${y}_${z}`, [x, y, z, 3] as const]));
  expect(boxesOf(cells).reduce((n, [, , , w, h, d]) => n + w * h * d, 0)).toBe(cells.size);
});
