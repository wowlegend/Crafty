import { expect, it } from 'vitest';
import { slipRound } from './slip.ts';

/** A world of one upright trunk at (tx, tz) with the body's own width in its `r`: rapier's castShape, on the ground plane. */
const trunk = (tx: number, tz: number, r = 0.8) => ({ world: { castShape(from: { x: number; z: number }, _q: unknown, way: { x: number; z: number }, _s: unknown, _t: number, far: number) {
  for (let d = 0; d <= far; d += 0.02) if (Math.hypot(from.x + way.x * d - tx, from.z + way.z * d - tz) < r) return { time_of_impact: d };
  return null;
} }, rapier: { QueryFilterFlags: { EXCLUDE_DYNAMIC: 1 } }, body: { current: undefined }, others: () => true }) as never;
const north = (at: never, now: number) => Math.sign(slipRound(at, {} as never, { x: 0, y: 0, z: 0 }, 0, -1, now)?.x ?? 0);

it('a trunk is passed by its nearer side, also right after another that had the other one; between two as good the side once taken is kept', () => {
  expect(north(trunk(-0.4, -0.75), 10)).toBe(1);
  expect(north(trunk(0.4, -0.75), 14), 'four seconds of running free, and the next').toBe(-1);
  expect(north(trunk(0, -0.85), 14.1)).toBe(-1);
});
