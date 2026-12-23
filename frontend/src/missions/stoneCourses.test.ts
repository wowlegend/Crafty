import { expect, test } from 'vitest';
import { AIR, box, rasterize } from './blueprint.ts';
import { stonework } from './stoneCourses.ts';

const white = () => [1, 1, 1] as const;
const faces = (g: { getAttribute(n: string): { count: number } }) => g.getAttribute('position').count / 6;
const BOUNDS = { x: [0, 2], h: [0, 2], z: [0, 2] } as const;

test('a room under the ground is dressed inside only, and one over it on both sides', () => {
  const plan = rasterize([box(17, [0, 2], [0, 2], [0, 2]), box(AIR, [1, 1], [1, 1], [1, 1])], BOUNDS);
  const under = stonework(plan, 17, 99, white), over = stonework(plan, 17, 0, white);
  expect([faces(under.floor), faces(under.wall)]).toEqual([1, 5]);
  // 54 faces outside, less the nine that stand on the ground.
  expect([faces(over.floor), faces(over.wall)]).toEqual([10, 5 + 36]);
});

test('every face looks out of its stone, so none is culled away', () => {
  const plan = rasterize([box(17, [1, 1], [1, 1], [1, 1])], BOUNDS), { floor, wall } = stonework(plan, 17, 0, white);
  for (const g of [floor, wall]) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i += 3) {
      const e = [1, 2].map((k) => [p.getX(i + k) - p.getX(i), p.getY(i + k) - p.getY(i), p.getZ(i + k) - p.getZ(i)]);
      const out = (e[0][1] * e[1][2] - e[0][2] * e[1][1]) * n.getX(i) + (e[0][2] * e[1][0] - e[0][0] * e[1][2]) * n.getY(i) + (e[0][0] * e[1][1] - e[0][1] * e[1][0]) * n.getZ(i);
      expect(out).toBeGreaterThan(0);
    }
  }
});
