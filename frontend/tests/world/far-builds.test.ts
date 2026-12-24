import { expect, it } from 'vitest';
import { boxesOf, createFarBuilds } from '../../src/world/farBuilds.ts';

const tower = () => { const m = new Map<string, number>(); for (let y = 50; y < 90; y++) for (let x = 200; x < 205; x++) for (let z = 200; z < 205; z++) if (x === 200 || x === 204 || z === 200 || z === 204) m.set(`${x}_${y}_${z}`, 3); m.set('202_90_202', 26); return m; };

it('a tower a player built stands past the loaded chunks, whole and in few boxes, and goes where the near one stands or once it is taken down', () => {
  const builds = createFarBuilds(), blocks = tower();
  expect(builds.take(blocks)).toBe(true);
  const seen = builds.seen(0, 0, new Set());
  expect(seen.reduce((n, [, , , w, h, d]) => n + w * h * d, 0)).toBe(blocks.size);
  expect(seen.length).toBeLessThan(10);
  expect(builds.seen(0, 0, new Set(['12_12']))).toEqual([]);
  const left = new Map(blocks);
  left.delete('202_90_202');
  expect(builds.take(left)).toBe(true);
  expect(builds.seen(0, 0, new Set()).some((b) => b[6] === 26)).toBe(false);
});
it('no box holds a cell nobody built in', () => {
  const cells = new Map([[0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], [5, 2, 5]].map(([x, y, z]) => [`${x}_${y}_${z}`, [x, y, z, 3] as const]));
  expect(boxesOf(cells).reduce((n, [, , , w, h, d]) => n + w * h * d, 0)).toBe(cells.size);
});
