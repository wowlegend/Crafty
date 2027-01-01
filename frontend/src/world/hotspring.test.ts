import { expect, it } from 'vitest';
import { COURT_M, crustAt, gours, hillAt, poolAt, pools, SIDES, stoneOf, VENT, WADE_M, waterOf } from './hotspring.ts';
import { ERUPTS, JET_M, roundOf, throwsUp } from './hotspringClock.ts';

/** What a hero's jump gets them up, metres, with a little to spare, and across. */
const UP_M = 1.6, OVER_M = 1.9;

it('can be climbed from the clear ground to the vent, a jump at a time', () => {
  const all = pools(), rim = (a: (typeof all)[number], b: (typeof all)[number]) => Math.hypot(a.x - b.x, a.z - b.z) - a.wide - b.wide;
  const seen = new Set(all.filter((p) => p.y < UP_M)), todo = [...seen];
  for (let p = todo.pop(); p; p = todo.pop()) for (const q of all) if (!seen.has(q) && q.y - (p.y - WADE_M) < UP_M + WADE_M && rim(p, q) < OVER_M) { seen.add(q); todo.push(q); }
  expect(seen.has(all[0]!), 'the highest').toBe(true);
  expect(Math.hypot(all[0]!.x - VENT.x, all[0]!.z - VENT.z)).toBeLessThan(0.1);
  expect(all.filter((p) => !seen.has(p)).length).toBeLessThan(all.length * 0.05);
  expect(Math.max(...Array.from({ length: 24 }, (_, k) => hillAt(Math.cos(k) * (COURT_M - 1), Math.sin(k) * (COURT_M - 1)))), 'the court is clear').toBeLessThan(0.3);
});

it('knows who stands in its water', () => {
  for (const p of pools().slice(0, 40)) expect(poolAt(p.x, p.y - WADE_M, p.z), `${p.x} ${p.z}`).toBeTruthy();
  expect(poolAt(0, 0, 0)).toBe(null);
  expect(poolAt(VENT.x, VENT.y + 5, VENT.z)).toBe(null);
});

it('lays a floor of shallow pools before it, each on the crust and none over a step high', () => {
  const all = gours();
  expect(all.length).toBeGreaterThan(80);
  for (const p of all) {
    expect(p.y).toBeLessThan(0.3);
    for (let k = 0; k < SIDES; k += 4) { const a = (k / SIDES) * Math.PI * 2; expect(crustAt(p.x + Math.cos(a) * p.out[k]!, p.z + Math.sin(a) * p.out[k]!)).toBeGreaterThan(0.1); }
  }
  expect(crustAt(0, 40), 'the grass begins').toBe(0);
});

it('is light enough to draw, and every number of it is one', () => {
  const [near, far, solid] = [stoneOf(0), stoneOf(1), stoneOf(2)] as const, water = waterOf(), count = (s: typeof near) => s.index.length / 3;
  expect([count(near) < 45000, count(far) < 4200, count(solid) < 16000, count(water) < 18000]).toEqual([true, true, true, true]);
  for (const s of [near, far, solid, water]) { expect(s.position.every(Number.isFinite) && s.normal.every(Number.isFinite) && s.own.every(Number.isFinite)).toBe(true); expect(Math.max(...s.index.slice(0, 5000))).toBeLessThan(s.position.length / 3); }
});

it('throws whoever stands on the vent once a round, high, and nobody else', () => {
  let y = VENT.y - 0.9, vy = 0, top = 0;
  for (let into = 0; into < ERUPTS.for; into += 1 / 60) { const up = throwsUp(into, VENT.x, y, VENT.z); vy = up ? vy + (up - vy) * (2.6 / 60) : vy - 25 / 60; y = Math.max(VENT.y - 0.9, y + vy / 60); top = Math.max(top, y); }
  expect(top - VENT.y).toBeGreaterThan(JET_M * 0.8);
  expect(top - VENT.y).toBeLessThan(JET_M + 6);
  expect(throwsUp(20, VENT.x, VENT.y, VENT.z)).toBe(0);
  expect(throwsUp(2, VENT.x + 5, VENT.y, VENT.z)).toBe(0);
  expect(roundOf(1000, 40, 8)).toBeCloseTo(roundOf(1000 + ERUPTS.every, 40, 8), 5);
});
