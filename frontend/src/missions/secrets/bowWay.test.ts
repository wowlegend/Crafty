import { expect, test } from 'vitest';
import { CYCLE_UNITS } from '../../game/dayNight.ts';
import { borneAlong, bowsNear, footAt, onBow, shows, type Bow } from './bowWay.ts';

const hills = (x: number, z: number) => 60 + 40 * Math.sin(x / 90) * Math.cos(z / 70), home = { x: 0, z: 0 };
const all = (seed: number, day: number, at = home): Bow[] => { const g = bowsNear(seed, day, home, at, 1500, hills, hills); for (;;) { const n = g.next(); if (n.done) return n.value; } };

test('a second day has a bow by home, clear of every hill, the same for everyone', () => {
  for (const seed of [1, 77, 12345]) {
    const bows = all(seed, 1), q = bows.find((b) => b.key === '1:home')!;
    expect(all(seed, 1)).toEqual(bows);
    expect(Math.max(Math.hypot(q.a.x, q.a.z), Math.hypot(q.b.x, q.b.z))).toBeLessThan(420); // it can be reached before it goes
    for (const b of bows) for (let u = 0.12; u < 0.89; u += 0.02) { const p = onBow(b, u); expect(p.y).toBeGreaterThan(hills(p.x, p.z) + 3); }
    expect(all(seed, 0)).toEqual([]);
  }
});
test('it stands for the best part of two minutes, and is gone by night', () => {
  const day = 1, at = (f: number) => shows(12345, (day + f) * CYCLE_UNITS);
  let long = 0;
  for (let f = 0; f < 1; f += 0.002) if (at(f) > 0.5) long += 0.002;
  expect(long * 480).toBeGreaterThan(80);
  expect([at(0.2), at(0.6), at(0.9)]).toEqual([0, 0, 0]);
});
test('who steps in at either foot is set down at the other', () => {
  const [q] = all(77, 1);
  for (const from of [0, 1] as const) {
    const foot = from ? q!.b : q!.a, end = from ? q!.a : q!.b, p = { x: foot.x + 3, y: foot.y + 1, z: foot.z - 2 }, v = { x: 0, y: 0, z: 0 };
    expect(footAt(q!, p, 6)).toBe(from);
    let fast = 0;
    for (let t = 0; t < q!.secs; t += 1 / 30) { borneAlong(q!, from, t, p, v); fast = Math.max(fast, Math.hypot(v.x, v.y, v.z)); p.x += v.x / 30; p.y += v.y / 30; p.z += v.z / 30; }
    expect(Math.hypot(p.x - end.x, p.z - end.z)).toBeLessThan(4);
    expect(Math.abs(p.y - end.y)).toBeLessThan(6);
    expect(fast).toBeLessThan(47);
  }
});
