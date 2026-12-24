import { describe, expect, it } from 'vitest';
import type { Point } from '../../types/place.ts';
import { catches, drives, EDGE, EYE, gyresNear, lost, walks, WHIRL_S, type Country, type Gyre, type Whirl } from './gyreWay.ts';

const HOME = { x: 0, z: 0 }, desert: Country = (x) => (x > 100 ? 'sand' : null);
const all = (seed: number, day: number, at = HOME, reach = 3000) => { const g = gyresNear(seed, day, HOME, at, reach, desert); for (;;) { const r = g.next(); if (r.done) return r.value; } };
const hill = (x: number, z: number) => 40 + 6 * Math.sin(x * 0.05) + 5 * Math.cos(z * 0.04);

describe('a storm that walks', () => {
  it('is the same for every friend, another every day, and walks only its own country, never over home', () => {
    for (let seed = 1; seed < 6; seed++) {
      const one = all(seed, 3);
      expect(one.length).toBeGreaterThan(1);
      expect(all(seed, 3)).toEqual(one);
      expect(all(seed, 4)).not.toEqual(one);
      expect(one.some((q) => q.key === '3:home'), 'a newcomer has one in reach').toBe(true);
      for (const q of one) for (let t = 0; t < 500; t += 20) {
        const m = walks(q, t);
        expect(m.x, 'out of the desert').toBeGreaterThan(20);
        expect(Math.hypot(m.x, m.z)).toBeGreaterThan(230);
      }
    }
  });
  it('sets whoever steps into it down in its eye, and throws them out of it high up, over any hills', () => {
    const q: Gyre = { key: 'a', kind: 'sand', x: 400, z: 50, turn: 1 }, by: Point = { x: 0, y: 0, z: 0 };
    for (const [way, start] of [['in', 30], ['out', 19]] as const) for (const dt of [1 / 60, 1 / 12]) for (let a = 0; a < 6; a += 1.3) {
      const t0 = 100, m = walks(q, t0), p = { x: m.x + Math.cos(a) * start, y: 0, z: m.z + Math.sin(a) * start };
      p.y = hill(p.x, p.z) + 1.2;
      expect(catches(start, p.y - hill(m.x, m.z))).toBe(way);
      const w: Whirl = { since: t0, way, angle: a, off: start, y: p.y };
      let high = 0, astray = 0;
      for (let t = t0; t < t0 + WHIRL_S[way]; t += dt) {
        drives(q, w, t, p, hill, by);
        p.x += by.x * dt; p.y += by.y * dt; p.z += by.z * dt;
        high = Math.max(high, p.y - hill(p.x, p.z)); astray = Math.max(astray, lost(q, w, t, p, hill));
        expect(p.y, 'under the ground').toBeGreaterThan(hill(p.x, p.z) - 0.4);
      }
      const end = walks(q, t0 + WHIRL_S[way]), off = Math.hypot(p.x - end.x, p.z - end.z);
      expect(astray).toBeLessThan(15);
      if (way === 'in') { expect(off).toBeLessThan(5); expect(p.y - hill(p.x, p.z)).toBeLessThan(5); expect(high).toBeGreaterThan(12); }
      else { expect(off).toBeGreaterThan(EDGE); expect(p.y - hill(p.x, p.z)).toBeGreaterThan(25); }
    }
  });
  it('lets one stand in its eye, and fly over it', () => {
    expect([catches(3, 1), catches(EYE, 1), catches(25, 40), catches(EDGE + 5, 1)]).toEqual([null, null, null, null]);
  });
});
