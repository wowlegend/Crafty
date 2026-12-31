import { expect, it } from 'vitest';
import { HUB_FIRE } from '../../world/hubLayout.ts';
import { AHEAD_M, aheadOf, homely, meant, placesFor, standAt, type Ground } from './rules.ts';

const open: Ground = { floor: () => 40, clear: () => true, taken: () => false };
const at = { x: 100, y: 40, z: 100 }, north = { x: 0, z: -1 };
const from = (p: { x: number; z: number }) => Math.hypot(p.x - at.x, p.z - at.z);

it('on open ground three come up ahead, an arm\'s reach from one another', () => {
  const all = placesFor(at, north, open)!;
  expect(all).toHaveLength(3);
  for (const p of all) { expect(from(p)).toBeCloseTo(AHEAD_M); expect(p.z).toBeLessThan(at.z - 3); }
  expect(all[0].x).toBeLessThan(all[1].x); // left to right, as they are read
  expect(Math.hypot(all[0].x - all[1].x, all[0].z - all[1].z)).toBeGreaterThan(1.8);
});
it('a wall, water or a drop ahead turns them aside, and where nothing will have them there are none', () => {
  const wall = placesFor(at, north, { ...open, clear: (_a, b) => b.z > at.z - 2 })!;
  for (const p of wall) expect(p.z).toBeGreaterThan(at.z - 2);
  const water = placesFor(at, north, { ...open, floor: (x) => (x > at.x + 0.5 ? null : 40) })!;
  for (const p of water) expect(p.x).toBeLessThan(at.x);
  expect(placesFor(at, north, { ...open, floor: (x, z) => (from({ x, z }) > 2 ? 34 : 40) })).toBeNull();
  expect(placesFor(at, north, { ...open, taken: () => true })).toBeNull();
});
it('a hillside has room for them, a cliff has none', () => {
  const slope = (k: number) => placesFor(at, north, { ...open, floor: (_x, z) => 40 + (at.z - z) * k }, false);
  expect(slope(0.45)).toHaveLength(3);
  expect(slope(1.4)).toBeNull();
});
it('whoever runs has them further on, as far apart as ever', () => {
  const m = aheadOf(6), all = placesFor(at, north, open, false, m)!;
  expect(m).toBeGreaterThan(AHEAD_M + 6);
  for (const p of all) expect(from(p)).toBeCloseTo(m);
  expect(Math.hypot(all[0].x - all[1].x, all[0].z - all[1].z)).toBeCloseTo(2.3, 0);
  expect(aheadOf(40)).toBeLessThan(15);
});
it('never at the fire, nor against a house', () => {
  expect(homely(HUB_FIRE)).toBe(true);
  for (const x of [-8, 0, 8]) for (const p of placesFor({ x, y: 40, z: 0 }, north, open) ?? []) expect(homely(p)).toBe(false);
});
it('the one that is looked at is meant, or the one beside the player; and none when they look away', () => {
  const s = placesFor(at, north, open)!, eye = { x: at.x + 0.6, y: at.y + 1.8, z: at.z + 3.4 };
  s.forEach((p, i) => { const x = p.x - eye.x, y = p.y + 1 - eye.y, z = p.z - eye.z, d = Math.hypot(x, y, z); expect(meant(s, at, eye, { x: x / d, y: y / d, z: z / d })).toBe(i); });
  expect(meant(s, at, eye, { x: 0, y: 0, z: 1 })).toBe(-1);
  expect(meant(s, { ...at, z: at.z + 20 }, eye, { x: 0, y: 0, z: -1 })).toBe(-1);
});

it('one stone stands in the middle of the view, and two on either side of it', () => {
  const three = ['left', 'ahead', 'right'];
  expect([1, 2, 3].map((n) => standAt(three, n))).toEqual([['ahead'], ['left', 'right'], three]);
});
