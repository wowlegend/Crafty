import { describe, expect, it } from 'vitest';
import { newHull, stepSail, type HelmKeys } from '../sail.ts';
import { CAPTAINS, FIRST_SUIT, atStern, charging, foeOf, horizon, hunt, hurtOf, readRaids, rush, suitUp, suitsWon, wholeOf } from './captains.ts';
import { steer } from './helm.ts';

/** A bay of pillars, 16 m deep between them. */
const ROCKS = [[40, 30, 13], [-35, 60, 11], [10, 90, 15], [70, 95, 12], [-60, 10, 14], [-10, -45, 12], [55, -40, 15], [-75, 100, 12]] as const;
const bay = (x: number, z: number) => (Math.hypot(x, z) > 210 || ROCKS.some(([a, b, r]) => Math.hypot(x - a, z - b) < r) ? -3 : 16);

describe('the captains', () => {
  it('come one after another, and then again a little harder', () => {
    for (let n = 1; n < 12; n++) expect(hurtOf(n) * wholeOf(n), `${n}`).toBeGreaterThan(hurtOf(n % 6 ? 0 : n - 6) * 5 - 1);
    expect(foeOf(0).who.name).toBe('raid.custard');
    expect(foeOf(6)).toMatchObject({ who: { name: 'raid.custard' }, round: 1 });
    expect(wholeOf(6)).toBeGreaterThan(wholeOf(0));
    expect(hurtOf(6)).toBeGreaterThan(hurtOf(0));
    expect(hurtOf(500)).toBeLessThan(0.35); // nobody is sunk by three shots however often they won
  });

  it('leave their sails to whoever sank them, and to nobody else', () => {
    expect(suitsWon(0)).toEqual([]);
    expect(suitsWon(2)).toEqual([FIRST_SUIT, FIRST_SUIT + 1]);
    expect(suitsWon(40)).toHaveLength(CAPTAINS.length);
    expect(readRaids({ n: 1, suit: FIRST_SUIT + 3 })).toEqual({ n: 1, suit: 0 });
    expect(readRaids({ n: -4, suit: 'x' })).toEqual({ n: 0, suit: 0 });
    expect(readRaids(undefined)).toEqual({ n: 0, suit: 0 });
    expect(suitUp({ captains: { n: 2, suit: FIRST_SUIT + 1 }, maps: { sail: 3 } })).toBe(FIRST_SUIT + 1);
    expect(suitUp({ captains: { n: 2, suit: 0 }, maps: { sail: 3 } })).toBe(3);
    expect(suitUp(undefined)).toBe(0);
  });

  it('are first seen a long way off over deep water, and nowhere in a pond', () => {
    const at = horizon({ x: 0, z: 0, yaw: 0 }, bay)!;
    expect(Math.hypot(at.x, at.z)).toBeGreaterThan(90);
    expect(bay(at.x, at.z)).toBeGreaterThan(5);
    expect(horizon({ x: 0, z: 0, yaw: 0 }, (x, z) => (Math.hypot(x, z) < 60 ? 16 : -2))).toBeNull();
  });

  it.each([['hunts', hunt], ['rams', rush]] as const)('one that %s finds her way between the rocks to whoever lies there', (_how, way) => {
    for (const [x, z, yaw] of [[0, 150, 0], [-120, 70, 2], [110, 60, 4], [20, -120, 1], [10, 108, 0], [-60, 27, 0]]) {
      const h = newHull({ x, z, yaw }, 32), keys: HelmKeys = {}, prey = { x: 0, z: 10, vx: 0, vz: 0 };
      let near = Infinity, lay = 0, longest = 0, course = way(h, prey, bay);
      for (let t = 0; t < 40; t += 1 / 30) {
        if (Math.floor(t * 30) % 9 === 0) course = way(h, prey, bay);
        stepSail(h, steer(h, course, keys), { face: () => 32, depth: bay }, 1 / 30);
        near = Math.min(near, Math.hypot(h.x - prey.x, h.z - prey.z));
        lay = Math.hypot(h.vx, h.vz) < 1 ? lay + 1 / 30 : 0;
        longest = Math.max(longest, lay);
      }
      expect(near, `from ${x}, ${z}`).toBeLessThan(way === rush ? 12 : 66);
      expect(longest, `from ${x}, ${z}`).toBeLessThan(5);
    }
  });

  it('have plates everywhere but at the stern', () => {
    const h = { x: 10, z: 20, yaw: 0 };
    expect(atStern(h, { x: 10, z: 27 })).toBe(true); // her bow is to -z
    expect(atStern(h, { x: 12, z: 20 })).toBe(false);
    expect(atStern(h, { x: 10, z: 12 })).toBe(false);
  });

  it('go round before they ram, and ram for a while', () => {
    expect(charging(0)).toBe(-1);
    expect(charging(8)).toBeGreaterThan(0);
    expect(charging(8)).toBeLessThan(1);
    expect(charging(14)).toBe(-1);
  });
});
