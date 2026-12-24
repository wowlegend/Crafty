import { expect, test } from 'vitest';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { torrentIn, type Torrent } from '../../world/torrents.ts';
import { behind, borneUp, enters, gateOf, leapAt } from './carpWay.ts';

// A mountain of 110 metres that drops into a lake on every side.
const at = (x: number, z: number) => { const d = Math.hypot(x - 200, z - 200); return d < 60 ? 118 - d * 0.12 : Math.max(SEA_LEVEL - 6, 111 - (d - 60) * 2.6); };
const fall = (): Torrent => { const g = torrentIn(0, 0, at, 5); for (;;) { const n = g.next(); if (n.done) return n.value!; } };

test('whoever swims in at the foot of a fall is taken to its top and over it, off the cliff all the way', () => {
  const g = gateOf('0_0', fall())!, p = { x: g.foot.x + g.out.x * 3, y: SEA_LEVEL, z: g.foot.z + g.out.z * 3 }, v = { x: 0, y: 0, z: 0 };
  expect(enters(g, p)).toBe(true);
  expect(enters(g, { ...p, x: p.x + 20 })).toBe(false);
  let fast = 0;
  for (let t = 0; t < g.secs; t += 1 / 60) {
    borneUp(g, t, p, v); fast = Math.max(fast, Math.hypot(v.x, v.y, v.z));
    p.x += v.x / 60; p.y += v.y / 60; p.z += v.z / 60;
    if (t > 1.5) expect(behind(g, t, p)).toBeLessThan(2.5);
    if (t > 1) expect(p.y).toBeGreaterThan(at(p.x, p.z) - 0.2);
  }
  expect(p.y).toBeGreaterThan(at(p.x, p.z) + 4);
  expect(fast).toBeLessThan(56);
  expect(g.secs).toBeLessThan(7.01);
});
test('it gathers itself, and is fastest at the top', () => {
  const g = gateOf('0_0', fall())!, pace = (t: number) => { const a = leapAt(g, t), b = leapAt(g, t + 0.05); return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.05; };
  expect(pace(g.secs - 0.2)).toBeGreaterThan(pace(0.1) * 2.5);
});
test('water that never comes down to a lake is no gate', () => {
  expect(gateOf('x', { strands: [Array.from({ length: 20 }, (_, i) => ({ x: i, y: 80 - i, z: 0, wide: 1, air: 0, strikes: 0, along: i }))] })).toBeNull();
});
