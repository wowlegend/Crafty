// The great ring never stands in what a player built: a save from before it finds it other ground at home.
import { afterEach, expect, it } from 'vitest';
import { columnSurface } from './columnSurface.js';
import { landBeforeMissions } from './heightAt.js';
import { HOME_RING, HUB_BUILDINGS, RING_AHEAD } from './hubLayout.js';
import { findRing, liveRing, ringSpot, standRing } from './ringSpot.ts';
import { outpostDistance } from './homeAnchor.js';
import { makeWorldNoise } from './worldNoise.js';

const AHEAD = [RING_AHEAD.x, RING_AHEAD.y, RING_AHEAD.z] as const;
afterEach(() => standRing(AHEAD));
const landOf = (seed: number) => makeWorldNoise(seed).noise2D;
const house = (x: number, z: number, y = 52, m = 3) => { const b = new Map<string, number>(); for (let i = -m; i <= m; i++) for (let k = -m; k <= m; k++) b.set(`${x + i}_${y}_${z + k}`, 5); return b; };

it('stands straight ahead unless something was built there', () => {
  const land = landBeforeMissions(landOf(12345));
  expect(findRing(new Map(), land)).toEqual(AHEAD);
  expect(findRing(house(60, 60), land)).toEqual(AHEAD);
  expect(findRing(house(0, -17, 20), land)).toEqual(AHEAD); // a cellar far under it
  expect(findRing(new Map([['1_51_-17', 0]]), land)).toEqual(AHEAD); // a hole dug is not a building
});

it.each([12345, 7, 90210, 4242])('finds clear, level ground for it round the Hearth of world %i', (seed) => {
  const noise = landOf(seed), land = landBeforeMissions(noise);
  const built = new Map([...house(3, -20), ...house(-30, -30, 50, 6), ...house(28, 20, 49, 5)]);
  const before = new Map([...built.keys()].map((k) => { const [x, , z] = k.split('_').map(Number); standRing([500, 50, 500]); return [k, columnSurface(noise, x, z).groundY]; }));
  standRing(findRing(built, land));
  expect(ringSpot()).not.toEqual(AHEAD);
  for (const [k, y] of before) {
    const [x, , z] = k.split('_').map(Number);
    expect(Math.hypot(x - HOME_RING.x, z - HOME_RING.z)).toBeGreaterThan(HOME_RING.level);
    expect(columnSurface(noise, x, z).groundY).toBeCloseTo(y, 5); // and the ground under what stands is as it was
  }
  for (const b of HUB_BUILDINGS) expect(Math.hypot(b.pos[0] - HOME_RING.x, b.pos[1] - HOME_RING.z)).toBeGreaterThan(14);
  for (let a = 0; a < 6.2; a += 0.4) expect(columnSurface(noise, HOME_RING.x + Math.cos(a) * 7 - 0.5, HOME_RING.z + Math.sin(a) * 7 - 0.5).groundY).toBeCloseTo(HOME_RING.y - RING_AHEAD.over, 5);
  // Its front is turned to the Hearth.
  const d = Math.hypot(HOME_RING.x, HOME_RING.z);
  expect(Math.sin(HOME_RING.yaw)).toBeCloseTo(-HOME_RING.x / d, 5);
  expect(Math.cos(HOME_RING.yaw)).toBeCloseTo(-HOME_RING.z / d, 5);
  expect(liveRing(JSON.parse(JSON.stringify(ringSpot())))).toEqual(ringSpot());
});

it('sees a build on low ground, which the ring\'s own level would bury', () => {
  expect(findRing(new Map([['-8_44_-21', 5], ['-8_45_-21', 5]]), landBeforeMissions(landOf(39595)))).not.toEqual(AHEAD);
});

it('takes the ground with the least built on it when home is built over on every side', () => {
  const land = landBeforeMissions(landOf(12345)), built = new Map<string, number>();
  const spare = { x: -34, z: 20 };
  for (let x = -80; x <= 80; x++) for (let z = -80; z <= 80; z++) if (Math.hypot(x - spare.x, z - spare.z) > 14) built.set(`${x}_${Math.floor(land(x, z)) + 1}_${z}`, 5);
  const [x, , z] = findRing(built, land);
  expect(Math.hypot(x - spare.x, z - spare.z)).toBeLessThan(3);
});

it('grows no grass and lays no boulder where it stands', () => {
  standRing([29, 55.05, 0]);
  expect(outpostDistance(29, 5)).toBe(0);
  expect(outpostDistance(29 + HOME_RING.level + 3, 0)).toBeCloseTo(3);
});

it('takes no place a save cannot mean', () => {
  for (const bad of [undefined, null, {}, [0, 1], [0, 52, 4000], ['0', 52, 0], [0, Infinity, 0]]) expect(liveRing(bad)).toBe(null);
});
