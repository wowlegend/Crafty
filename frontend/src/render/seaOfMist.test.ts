import { describe, expect, it } from 'vitest';
import { SEA_TOP, driveSea, mistSeaAt } from './seaOfMist.ts';

describe('the sea of mist', () => {
  const at = (hour: number, day = 0, grey = 0) => mistSeaAt((((hour - 6) / 24) % 1 + 1) % 1, day, grey);
  it('lies there as a new world opens, and is gone by the middle of the morning', () => {
    expect(at(6)).toBeGreaterThan(0.95); expect(at(7)).toBeGreaterThan(0.9); expect(at(9.5)).toBe(0); expect(at(12)).toBe(0); expect(at(18)).toBe(0); expect(at(22)).toBe(0);
  });
  it('comes back every third morning, and gathers before that dawn, in the night that still counts as the day before', () => {
    expect([0, 1, 2, 3, 4].map((day) => at(6.5, day) > 0.5)).toEqual([true, false, false, true, false]);
    expect([0, 1, 2, 3].map((day) => at(5.5, day) > 0.5)).toEqual([false, false, true, false]);
  });
  it('stays away under a grey sky', () => expect(at(6.5, 0, 0.8)).toBe(0));
  it('has the eye under it only below its top, and sinks as it goes', () => {
    const sea = () => ({ much: 0, top: 0, under: 0, eye: 0 });
    expect(driveSea(1, 53, sea()).under).toBe(0); expect(driveSea(1, 38, sea()).under).toBe(1);
    expect(driveSea(0.5, 53, sea()).top).toBeLessThan(SEA_TOP);
  });
});
