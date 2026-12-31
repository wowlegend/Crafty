import { describe, expect, it } from 'vitest';
import { BURNS_S, feastOn, intoNight, SHOW, shellsOf } from './feast.ts';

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
});
