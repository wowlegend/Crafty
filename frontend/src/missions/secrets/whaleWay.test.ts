import { describe, expect, test } from 'vitest';
import type { Statue } from './statues.ts';
import { carried, LAP_S, lapOf, letsGo, makeWay, swimAt, takes } from './whaleWay.ts';

const s: Statue = { key: 'w', kind: 'whale', x: 400, y: 120, z: -900, yaw: 0.9 }, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
/** A peak: level about the bones, and falling away. */
const ground = (x: number, z: number) => s.y - 0.5 - Math.max(0, Math.hypot(x - s.x, z - s.z) - 28) * 0.9;
const way = makeWay(s, ground), home = (x: number, z: number) => ({ x: s.x + x * c + z * n, z: s.z - x * n + z * c });

describe('the way of the sky whale', () => {
  test('it fits its bones once a lap, lying as they lie, and is over the land all the rest of it', () => {
    const swim = swimAt(way, LAP_S * 3, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, bend: 0, fits: 0 });
    expect(Math.hypot(swim.x - s.x, swim.y - s.y, swim.z - s.z)).toBeLessThan(0.01);
    expect(Math.abs(swim.yaw - s.yaw)).toBeLessThan(0.12);
    expect(swim.fits).toBeGreaterThan(0.99);
    for (let t = 0; t < LAP_S; t += 0.5) { const p = way.at(t); expect(p.y).toBeGreaterThan(ground(p.x, p.z)); }
  });
  for (const [x, z, early] of [[0, 0, -1.2], [-7, -14, 0], [8, 12, 2.4]] as const) test(`who stands at ${x}, ${z} in its ribs goes out under its jaws, round on its back, and is set down beside it`, () => {
    let t = LAP_S * 5 + early;
    const p = { ...home(x, z), y: s.y + 1 }, v = { x: 0, y: 0, z: 0 }, since = t, dt = 1 / 30;
    expect(takes(s, t, p)).toBe(true);
    let high = 0, fast = 0;
    while (!letsGo(t, since) && t < since + 100) {
      carried(way, t, p, z, t - since < 20, v);
      p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt; t += dt;
      const ahead = (p.x - s.x) * n + (p.z - s.z) * c, side = (p.x - s.x) * c - (p.z - s.z) * n;
      // Between its ribs and under its skull there is head room to about 5 m; nothing else of it is met.
      if (Math.abs(side) < 9 && ahead > -30 && ahead < 38 && t - since < 25) expect(p.y - s.y).toBeLessThan(3);
      if (t - since > 25 && Math.abs(side) < 12 && ahead > -34 && ahead < 40) expect(p.y - s.y).toBeGreaterThan(Math.abs(side) < 5 ? 18.6 : 13);
      expect(p.y).toBeGreaterThan(ground(p.x, p.z) + 0.3);
      high = Math.max(high, p.y - s.y); fast = Math.max(fast, Math.hypot(v.x, v.y, v.z));
    }
    expect(high).toBeGreaterThan(60);
    expect(fast).toBeLessThanOrEqual(24.01);
    expect(lapOf(t)).toBeLessThan(0);
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    expect(d).toBeGreaterThan(12); expect(d).toBeLessThan(27);
    expect(p.y - s.y).toBeLessThan(6);
  });
});
