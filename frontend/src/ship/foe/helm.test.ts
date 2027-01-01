import { describe, expect, it } from 'vitest';
import { makeWorldNoise } from '../../world/worldNoise.js';
import { landBeforeMissions } from '../../world/heightAt.js';
import { columnSurface } from '../../world/columnSurface.js';
import { pirateSea } from '../../sea/pirateSea.js';
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import { newHull, stepSail, headway, type HelmKeys } from '../sail.ts';
import { BLOWS } from '../../missions/maps/rules.ts';
import { FLIGHT_S, LEASH_M, RING_M, SHIP_HIT_M, broadside, lookOut, nearestShot, shotsOf, steer, type Course, type Mark } from './helm.ts';

const DT = 1 / 20;
interface Sea { x: number; z: number; islands: readonly { id: string; x: number; z: number }[] }
function waters(seed: number) {
  const noise = makeWorldNoise(seed).noise2D;
  const sea = pirateSea(noise, landBeforeMissions(noise)) as unknown as Sea;
  // The ground on a metre grid, asked once each: five minutes of sailing asks for a few thousand columns.
  const known = new Map<number, number>();
  const depth = (x: number, z: number) => {
    const X = Math.round(x), Z = Math.round(z), k = X * 1e6 + Z;
    let d = known.get(k);
    if (d === undefined) known.set(k, d = SEA_LEVEL - (columnSurface(noise, X, Z).groundY as number));
    return d;
  };
  return { depth, reef: sea.islands.find((i) => i.id === 'reef')!, w: { face: () => SEA_LEVEL, depth } };
}

describe('the ghost ship\'s helmsman', () => {
  it('goes round the reef and after a ship for five minutes in ten worlds, and never touches ground', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { depth, reef, w } = waters(seed * 7919);
      const a = seed * 0.7;
      const h = newHull({ x: reef.x + Math.cos(a) * RING_M, z: reef.z + Math.sin(a) * RING_M, yaw: a });
      const keys: HelmKeys = {};
      const prey: Mark = { x: reef.x + 60, z: reef.z + 90, vx: 0, vz: 0 };
      let course: Course = { yaw: 0, pace: 0, ahead: 0 }, knock = 0, where = '', went = 0, sides = 0, far = 0;
      for (let t = 0; t < 300; t += DT) {
        // A player who wanders: round the reef too, in and out, sometimes stopped.
        const chase = t > 60 && t < 260;
        const pa = a + 1 + t * 0.09, pr = 110 + 40 * Math.sin(t * 0.13);
        const nx = reef.x + Math.cos(pa) * pr, nz = reef.z + Math.sin(pa) * pr;
        prey.vx = (nx - prey.x) / DT; prey.vz = (nz - prey.z) / DT;
        if (t === 0) prey.vx = prey.vz = 0;
        prey.x = nx; prey.z = nz;
        if (Math.round(t / DT) % 2 === 0) course = lookOut(h, reef, chase ? prey : null, depth); // as often as in play (ghost.ts)
        steer(h, course, keys);
        const news = stepSail(h, keys, w, DT);
        if (news.bump > knock) { knock = news.bump; where = `${t.toFixed(0)} s, ${(h.x - reef.x).toFixed(0)}, ${(h.z - reef.z).toFixed(0)}`; }
        went += Math.abs(headway(h)) * DT;
        if (chase && broadside(h, prey)) sides += DT;
        far = Math.max(far, Math.hypot(h.x - reef.x, h.z - reef.z));
      }
      expect(knock, `world ${seed}: she ran aground at ${knock.toFixed(1)} m/s (${where})`).toBeLessThan(0.5);
      expect(went, `world ${seed}: she lay still`).toBeGreaterThan(1200);
      expect(far).toBeLessThan(LEASH_M + 60);
      expect(sides, `world ${seed}: she hardly ever brought her guns to bear`).toBeGreaterThan(30);
    }
  }, 60000);
});

describe('a volley', () => {
  const from = { x: 0, z: 0 };
  it('hits a ship that lies still, every time', () => {
    for (let n = 0; n < 40; n++) for (let shots = 3; shots <= 3 + BLOWS; shots++) {
      const at = { x: 30 + n, z: 20 - n, vx: 0, vz: 0 };
      expect(nearestShot(shotsOf({ n, at, from, shots }), at)).toBeLessThan(SHIP_HIT_M);
    }
  });
  it('misses a ship that holds her course, whichever way it lies, and lands near enough to thrill', () => {
    for (let n = 0; n < 40; n++) for (let k = 0; k < 24; k++) for (const v of [5, 9, 14, 20, 30]) for (const shots of [3, 5]) {
      const c = (k / 24) * Math.PI * 2, at = { x: 40, z: 10, vx: Math.cos(c) * v, vz: Math.sin(c) * v };
      const then = { x: at.x + at.vx * FLIGHT_S, z: at.z + at.vz * FLIGHT_S }, list = shotsOf({ n, at, from, shots });
      expect(nearestShot(list, then), `volley ${n}, ${v} m/s at ${c.toFixed(1)}`).toBeGreaterThan(SHIP_HIT_M);
      expect(list).toHaveLength(shots);
      for (const s of list) expect(Math.hypot(s.x - at.x, s.z - at.z)).toBeLessThan(20);
    }
  });
});
