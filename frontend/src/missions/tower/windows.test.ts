import { expect, test } from 'vitest';
import { ROOMS, inOctagon, type RoomName } from './plan.ts';
import { SUN, WINDOWS, falls, placed, sunlit } from './windows.ts';

test('the sun comes into every room of the tower, through windows in its walls, and falls inside it', () => {
  expect(Math.hypot(...SUN)).toBeCloseTo(1);
  for (const room of Object.keys(ROOMS) as RoomName[]) {
    const { a, n } = ROOMS[room], all = WINDOWS.filter((w) => w.room === room), lit = all.filter(sunlit);
    expect(lit.length, `${room}: windows with the sun before them`).toBeGreaterThanOrEqual(2);
    expect(lit.length, `${room}: and some without`).toBeLessThan(all.length);
    for (const w of all.filter((q) => !q.back)) {
      const { at } = placed(w), tall = w.kind === 'arch' ? w.h : w.h / 2;
      expect(inOctagon(a, at[0], at[2]) && at[1] >= n[0] && at[1] + tall <= n[1], `${room}: ${JSON.stringify(w)}`).toBe(true);
    }
    for (const w of lit) { const p = falls(room, placed(w).at); expect(inOctagon(a, p[0], p[2], 0.05) && p[1] >= n[0] - 1e-6 && p[1] < placed(w).at[1]).toBe(true); }
  }
});
