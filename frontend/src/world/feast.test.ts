import { describe, expect, it } from 'vitest';
import { BURNS_S, feastOn, GOES_OUT_S, intoNight, noFeast, SHOW, shellsOf, stepFeast } from './feast.ts';

describe('a feast', () => {
  it('falls on the two nights of the New Year, on the Lunar one, and on every tenth night of a world', () => {
    expect(feastOn(1, new Date(2026, 11, 31, 20))).toBe('newYear');
    expect(feastOn(5, new Date(2027, 0, 1, 9))).toBe('newYear');
    expect([5, 6, 7].map((d) => feastOn(3, new Date(2027, 1, d)))).toEqual(['lunar', 'lunar', null]);
    const plain = new Date(2027, 5, 3);
    expect(Array.from({ length: 32 }, (_, n) => n).filter((n) => feastOn(n, plain))).toEqual([11, 21, 31]);
  });
  it('sends its shells up in order within the night, never more at once than are drawn, and the same for all', () => {
    for (const night of [1, 2, 11, 40]) {
      const all = shellsOf(night);
      expect(all).toEqual(shellsOf(night));
      expect(all.length).toBeGreaterThan(50);
      for (let t = 0; t < 240; t += 0.5) expect(all.filter((s) => t >= s.at && t < s.at + s.climbs + BURNS_S).length, `night ${night} at ${t}`).toBeLessThanOrEqual(14);
      expect(Math.max(...all.map((s) => s.at + s.climbs + BURNS_S))).toBeLessThan(SHOW.until);
    }
  });
  it('counts its seconds from nightfall', () => {
    expect(intoNight(600)).toBe(0); expect(intoNight(1200 * 3 + 625)).toBe(10); expect(intoNight(300)).toBeLessThan(0);
  });
  it('goes by its own seconds: it is asked for once, flies on while the night is held, and goes out softly when the night is won', () => {
    let day = new Date(2026, 11, 31, 23);
    const f = noFeast(), step = (into: number, dt: number, dark = true) => stepFeast(f, { night: 1, into, dark, today: () => day }, dt);
    expect(step(-1, 1).kind).toBeNull();
    expect(step(1, 1)).toMatchObject({ kind: 'newYear', at: 1 });
    // Midnight ends nothing, and a night that is held stops nothing in the air.
    day = new Date(2027, 0, 2);
    for (let s = 2; s <= 60; s++) step(Math.min(s, 40), 1);
    expect(f).toMatchObject({ kind: 'newYear', at: 60, over: null });
    // Won: the game's clock races to the morning in ten seconds, and what flies does not.
    for (let s = 1; s < GOES_OUT_S; s++) expect(step(40 + s * 20, 1, false)).toMatchObject({ kind: 'newYear', at: 60 + s, over: s });
    expect(step(239, 1, false).kind).toBeNull();
    // Another world's first night is one of its own, by the day it is then.
    expect(step(1, 1).kind).toBeNull();
    day = new Date(2027, 0, 1);
    expect(step(2, 1).kind).toBeNull();
    for (let s = 0; s < 10; s++) step(-1, 1, false);
    expect(step(1, 1).kind).toBe('newYear');
    // A save read back in the middle of the same night.
    expect(step(100, 1)).toMatchObject({ kind: 'newYear', at: 100 });
  });
});
