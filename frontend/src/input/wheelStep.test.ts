import { expect, it } from 'vitest';
import { makeWheelStepper, nextHotbarSlot } from './wheelStep.ts';

type Turn = { y?: number; x?: number; lines?: boolean; after?: number };
/** The steps a run of wheel events makes, one entry for each. */
function steps(turns: Turn[]) {
  const step = makeWheelStepper();
  let timeStamp = 1000;
  return turns.map(({ y = 0, x = 0, lines, after = 16 }) => step({ deltaY: y, deltaX: x, deltaMode: lines ? 1 : 0, timeStamp: (timeStamp += after) }));
}

it('one slot for each notch, slow or fast, in every browser\'s units, and back at once', () => {
  expect(steps([{ y: 100, after: 300 }, { y: 100, after: 300 }, { y: -100, after: 300 }]), 'Chrome on Windows').toEqual([1, 1, -1]);
  expect(steps([{ y: 100 }, { y: 100, after: 30 }, { y: 100, after: 30 }, { y: -100, after: 30 }]), 'spun fast').toEqual([1, 1, 1, -1]);
  expect(steps([{ y: 3, lines: true, after: 300 }, { y: 3, lines: true, after: 30 }]), 'Firefox, in lines').toEqual([1, 1]);
  expect(steps([{ y: 4.000244140625, after: 300 }, { y: 4.000244140625, after: 300 }]), 'a slow notch on macOS').toEqual([1, 1]);
  expect(steps([{ y: 100, after: 300 }, { y: -4.000244140625, after: 30 }])).toEqual([1, -1]);
});

it('a trackpad\'s swipe is one slot or two, its glide and all, where each of its thirty events once moved one', () => {
  const glide = Array.from({ length: 18 }, (_, i) => 9 * 0.85 ** i);
  const moved = steps([1, 2, 4, 7, 10, 12, 12, 10, 8, 6, 4, 2, ...glide].map((y) => ({ y }))).filter(Boolean).length;
  expect(moved).toBeGreaterThanOrEqual(1);
  expect(moved).toBeLessThanOrEqual(2);
});

it('a hair\'s breadth or a swipe sideways is nothing', () => {
  expect(steps([{ y: 0.01, after: 300 }, ...[1, 2, 3].map(() => ({ x: 6 })), { x: 8, y: 6, after: 300 }]).some(Boolean)).toBe(false);
});

it('goes round the belt, and onto it from a tile that is not there', () => {
  expect([nextHotbarSlot(8, 1, 9), nextHotbarSlot(0, -1, 9), nextHotbarSlot(-1, 1, 9)]).toEqual([0, 8, 0]);
});
