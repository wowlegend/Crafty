import { describe, expect, it } from 'vitest';
import { crownOn, FALL_S, struck, TEAR_S, THUNDER_S, thunderOf } from './crownFall.ts';

/** `seconds` of play at so many frames a second, with what the ring says at each moment; the crown at its end. */
function play(from: number, seconds: number, ring: (t: number) => number, fps = 60) {
  let at = from;
  for (let i = 1; i <= seconds * fps; i++) at = crownOn(at, ring(i / fps), 1 / fps);
  return at;
}
const over = (from: number, to: number) => (t: number) => from + (to - from) * Math.min(1, t / 1.5);

describe('the crown of the great mountain comes home', () => {
  it('a piece falls for some seconds and lands once, with its thunder after it, at any frame rate', () => {
    for (const fps of [20, 60, 120]) {
      play(0, 0.1, () => 0, fps); Object.assign(struck, { since: Infinity, heard: true });
      const half = play(0, FALL_S * 0.6, over(0, 1 / 6), fps);
      expect(half).toBeGreaterThan(0.05); expect(half).toBeLessThan(0.14);
      expect(struck.since).toBe(Infinity);
      expect(play(half, FALL_S, () => 1 / 6, fps)).toBeCloseTo(1 / 6);
      expect(struck).toMatchObject({ piece: 0, all: false, heard: false });
      expect(struck.since).toBeGreaterThan(THUNDER_S);
      expect(thunderOf()?.piece).toBe(0);
      expect(thunderOf()).toBeNull();
      const since = struck.since;
      play(1 / 6, 1, () => 1 / 6, fps);
      expect(struck.since).toBeGreaterThan(since); // it does not land again
    }
  });
  it('a world that was begun before has its pieces home at once, and in silence', () => {
    play(0, 0.1, () => 0); Object.assign(struck, { since: Infinity, heard: true });
    expect(crownOn(0, 0.5, 1 / 60)).toBe(0.5);
    expect(play(0.5, 10, () => 0.5)).toBe(0.5);
    expect(struck.since).toBe(Infinity);
    expect(crownOn(0.5, 0, 1 / 60)).toBe(0); // and another world begins without them
    expect(struck.since).toBe(Infinity);
  });
  it('a whole crown is torn off in the opening film', () => {
    expect(crownOn(0, 1, 1 / 60)).toBe(1);
    const at = crownOn(1, 0, 1 / 60);
    expect(at).toBeGreaterThan(0.95);
    expect(struck).toMatchObject({ all: true, since: 0 });
    expect(play(at, TEAR_S, () => 0)).toBeCloseTo(0);
  });
});
