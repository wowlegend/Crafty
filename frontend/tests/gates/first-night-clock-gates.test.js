import { describe, it, expect } from 'vitest';
import { settledAfter, paidRate, ticksToDay } from '../e2e/_firstNightClock.js';

/**
 * HOW BEATS (c), (d) AND (e) READ TIME ON A SLOW PAGE (tests/e2e/first-night.spec.js through
 * tests/e2e/_firstNightClock.js). Driven on logs built here, at a real device's pace and at CI's: a second of wall time
 * holding one frame is not a settled return, a stall is read for the time the game pays for it, and a rush is counted
 * in the day clock's ticks.
 *
 * NOT CHECKED HERE: the game itself (the beats read it there).
 */

describe('settledAfter (c)', () => {
  const end = { at: 0, sim: 10, n: 100 };
  it('a wall second that held one long frame is not past the return; the frames after it are', () => {
    const log = [{ at: 1200, sim: 10.25, n: 101 }, { at: 1300, sim: 10.5, n: 102 }, { at: 1400, sim: 10.75, n: 103 },
      { at: 1500, sim: 11, n: 104 }, ...Array.from({ length: 8 }, (_, i) => ({ at: 1600 + i * 16, sim: 11.02 + i * 0.016, n: 105 + i }))];
    expect(settledAfter(log, end, 1, 8)).toEqual(log[7]);
  });
  it('a real device reads it at the first frame a second on', () => {
    const log = Array.from({ length: 70 }, (_, i) => ({ at: (i + 1) * 16.7, sim: 10 + (i + 1) * 0.0167, n: 101 + i }));
    expect(settledAfter(log, end, 1, 8).n - end.n).toBe(60);
  });
  it('no world clock is no reading', () => {
    expect(settledAfter([{ at: 2000, sim: 12, n: 200 }], { at: 0, sim: null, n: null }, 1, 8)).toBeNull();
  });
});

/** Readings every `everyMs` of world time for `ms` after a hit, health credited at 6 HP/s of calm on ticks every `tickMs`. */
const regen = ({ everyMs, tickMs, ms, stall = null, max = 100, from = 50 }) => {
  const first = { at: 0, health: from, max };
  const out = [];
  let health = from, lastTick = 0, carry = 0;
  for (let t = everyMs; t <= ms; t += everyMs) {
    if (stall && t > stall[0] && t < stall[1]) continue; // the page drew nothing
    if (t - lastTick >= tickMs) {
      const span = Math.min(t - Math.max(lastTick, 4000), 2000);
      if (span > 0) {
        const earned = carry + (span * 6) / 1000;
        const whole = Math.floor(earned);
        carry = earned - whole;
        health = Math.min(max, health + whole);
      }
      lastTick = t;
    }
    out.push({ at: t, health, max });
  }
  return { first, calm: out };
};

describe('paidRate (d)', () => {
  it('reads 6 HP/s at a real device pace', () => {
    const { first, calm } = regen({ everyMs: 100, tickMs: 500, ms: 9000 });
    expect(paidRate(calm, first, 4.1, 2000).rate).toBeCloseTo(6, 0);
  });
  it('reads 6 HP/s on late ticks, where the window ends read a tick short', () => {
    const { first, calm } = regen({ everyMs: 150, tickMs: 1500, ms: 11000 });
    const { rate } = paidRate(calm, first, 4.1, 2000);
    expect(rate).toBeGreaterThanOrEqual(5.5);
    expect(rate).toBeLessThanOrEqual(6.5);
  });
  it('reads a stall for the 2 s a tick pays, not the 4 s it lasted', () => {
    const { first, calm } = regen({ everyMs: 100, tickMs: 500, ms: 12000, stall: [6000, 10000] });
    expect(paidRate(calm, first, 4.1, 2000).rate).toBeGreaterThanOrEqual(5.5);
  });
  it('a bar that does not move has no rate, and a short window has none either', () => {
    const flat = Array.from({ length: 80 }, (_, i) => ({ at: (i + 1) * 100, health: 50, max: 100 }));
    expect(paidRate(flat, { at: 0, health: 50 }, 4.1, 2000).rate).toBeNull();
    const { first, calm } = regen({ everyMs: 100, tickMs: 500, ms: 5500 });
    expect(paidRate(calm, first, 4.1, 2000).rate).toBeNull();
  });
  it('a full bar ends the window: the tick the room clips is not read', () => {
    const { first, calm } = regen({ everyMs: 100, tickMs: 2000, ms: 20000, from: 71 });
    const { rate } = paidRate(calm, first, 4.1, 2000);
    expect(rate).toBeGreaterThanOrEqual(5.5);
    expect(rate).toBeLessThanOrEqual(6.5);
  });
});

describe('ticksToDay (e)', () => {
  it('counts the night steps after the kill, the dawn included, and none by day', () => {
    const clock = [{ at: 50, dayBefore: false }, { at: 1500, dayBefore: false }, { at: 3200, dayBefore: false },
      { at: 4800, dayBefore: false }, { at: 6900, dayBefore: false }, { at: 8000, dayBefore: true }];
    expect(ticksToDay(clock, 100)).toBe(4);
  });
});
