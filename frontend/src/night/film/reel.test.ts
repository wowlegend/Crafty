import { expect, it } from 'vitest';
import { joined, Reel, upright } from './reel.ts';

it('a reel keeps its last seconds, and begins with a picture that is whole', () => {
  const reel = new Reel(9);
  for (let i = 0; i < 30 * 60; i++) reel.add({ data: new Uint8Array(1), key: i % 60 === 0, at: i / 30 });
  const first = reel.packed[0]!, last = reel.packed.at(-1)!;
  expect(first.key).toBe(true);
  expect(last.at - first.at).toBeGreaterThanOrEqual(9);
  expect(last.at - first.at).toBeLessThan(11.1);
});

it('the sound dies away where it ends, not in the silence of the last picture', () => {
  const [left] = joined([{ at: 0, sides: [new Float32Array(10).fill(1)] }], 0, 2, 10, 0.5);
  expect(left!.slice(4, 10).map((v) => Math.round(v * 10) / 10)).toEqual(new Float32Array([1, 1, 0.8, 0.6, 0.4, 0.2]));
});

it('what is filmed is the middle of the picture, nine to sixteen, whatever the window is', () => {
  expect(upright(1920, 1080)).toEqual({ x: 656.25, y: 0, w: 607.5, h: 1080 });
  expect(upright(400, 1000)).toEqual({ x: 0, y: (1000 - 400 * 16 / 9) / 2, w: 400, h: 400 * 16 / 9 });
});

it('the sound stands where it was heard, with silence where a piece is missing, and dies away', () => {
  const one = (at: number) => ({ at, sides: [new Float32Array(10).fill(1)] }), [left, right] = joined([one(-0.5), one(1)], 0, 3, 10, 0);
  expect([...left!]).toEqual([1, 1, 1, 1, 1, 0, 0, 0, 0, 0, ...Array(10).fill(1), ...Array(10).fill(0)]);
  expect(right).toEqual(left);
  expect(joined([one(0)], 0, 1, 10, 1)[0]!.at(-1)).toBeCloseTo(0.1);
});
