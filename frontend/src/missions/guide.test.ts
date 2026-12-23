import { describe, expect, it } from 'vitest';
import { makeGuide, STUCK_MS } from './guide.ts';
import { cutAt, lengthOf } from './shotFrames.ts';

it('help comes only once the same step has stood too long, and goes when it moves on', () => {
  let t = 0;
  const g = makeGuide(() => t), here = () => ({ x: 1, z: 2 });
  expect(g.help('a', here)).toBe(null);
  t = STUCK_MS - 1; expect(g.help('a', here)).toBe(null);
  t = STUCK_MS + 1; expect(g.help('a', here)).toEqual({ x: 1, z: 2 });
  expect(g.help('b', here)).toBe(null);
});

describe('a film', () => {
  const p = { x: 0, y: 0, z: 0 }, shot = { at: 0, cuts: [{ from: p, look: p, ms: 100 }, { from: p, look: p, ms: 300 }] };
  it('runs its cuts one after another, and ends', () => {
    expect(lengthOf(shot)).toBe(400);
    expect(cutAt(shot, 50)).toMatchObject({ cut: shot.cuts[0], k: 0.5 });
    expect(cutAt(shot, 250)).toMatchObject({ cut: shot.cuts[1], k: 0.5 });
    expect(cutAt(shot, 400)).toBe(null);
  });
});
