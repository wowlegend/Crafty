import { describe, expect, it } from 'vitest';
import { Follow } from '../../src/fight/follow.ts';

const run = (f: Follow, view: { x: number; y: number }, foe: { x: number; z: number } | null, thumb: boolean, seconds: number, fps = 60, hand = 0) => {
  for (let t = 0; t < seconds; t += 1 / fps) { view.y += hand / fps; view.y += f.step(view, foe, thumb, 1 / fps); }
  return view.y;
};

describe('the view in a fight', () => {
  it('turns after a foe who has gone round the hero, and stops with them in the picture', () => {
    for (const fps of [20, 60, 120]) {
      const y = run(new Follow(), { x: 0, y: 0 }, { x: -3, z: 0 }, true, 2.5, fps); // a quarter turn to the left
      expect([fps, y > 1.2 && y < Math.PI / 2]).toEqual([fps, true]);
    }
  });
  it('takes the short way round', () => { expect(run(new Follow(), { x: 0, y: 3 }, { x: 0.4, z: 3 }, true, 2)).toBeGreaterThan(2.99); });
  it('never pulls against the hand that looks', () => {
    const free = run(new Follow(), { x: 0, y: 0 }, null, true, 1, 60, -1), pulled = run(new Follow(), { x: 0, y: 0 }, { x: -3, z: 0 }, true, 1, 60, -1);
    expect(pulled).toBeCloseTo(free);
  });
  it('leaves a foe ahead where they are, and does little under a mouse', () => {
    expect(run(new Follow(), { x: 0, y: 0 }, { x: 0.4, z: -3 }, true, 2)).toBe(0);
    expect(run(new Follow(), { x: 0, y: 0 }, { x: -3, z: 0 }, false, 1)).toBeLessThan(0.35);
  });
});
