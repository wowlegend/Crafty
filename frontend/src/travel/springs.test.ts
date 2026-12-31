import { expect, test } from 'vitest';
import { CAPS, capOf } from '../world/caps.ts';
import { TREE_KIND } from '../world/treeKinds.ts';
import { capsOf } from '../world/capsNear.ts';
import { springOf, thrownBy } from './springs.ts';

const at = (kind: 'bigcap' | 'stool', seed: number) => springOf(capsOf(new Float32Array([10, 50, -4, TREE_KIND[kind], seed]))[0]!);
test('whoever comes down on a cap goes up again, and the harder the higher', () => {
  for (const seed of [0.12, 0.5, 0.77]) {
    const s = at('bigcap', seed), top = s.y + s.top, c = capOf('bigcap', Math.fround(seed));
    expect(s.wide).toBeCloseTo(c.wide, 3);
    expect(thrownBy([s], { x: 10, y: top, z: -4 }, -3, 1 / 60)).toBe(s.up);
    expect(thrownBy([s], { x: 10, y: top, z: -4 }, -28, 1 / 60)).toBeGreaterThan(s.up);
    // Not on the way up, not beside it, not under it.
    expect(thrownBy([s], { x: 10, y: top, z: -4 }, 9, 1 / 60)).toBe(0);
    expect(thrownBy([s], { x: 10 + s.wide * 1.2, y: top - s.deep, z: -4 }, -3, 1 / 60)).toBe(0);
    expect(thrownBy([s], { x: 11, y: s.y, z: -4 }, -3, 1 / 60)).toBe(0);
    // A slow machine's frame falls metres at once.
    expect(thrownBy([s], { x: 10, y: top - 3, z: -4 }, -24, 0.1)).toBeGreaterThan(0);
  }
});
test('a low one throws whoever runs against it, high enough for the tall ones', () => {
  const s = at('stool', 0.3), reach = (s.up * s.up) / 64;
  expect(thrownBy([s], { x: 10 + s.wide * 0.9, y: 50, z: -4 }, -0.1, 1 / 60)).toBe(s.up);
  expect(reach).toBeGreaterThan(CAPS.bigcap[2]!.top);
});
test('no other tree throws anybody', () => { expect(capsOf(new Float32Array([0, 0, 0, TREE_KIND.oak, 0.5]))).toEqual([]); });
