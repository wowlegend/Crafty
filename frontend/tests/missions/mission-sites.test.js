import { describe, it, expect } from 'vitest';
import { makeWorldNoise } from '../../src/world/worldNoise.ts';
import { computeHeight, landBeforeMissions } from '../../src/world/heightAt.ts';
import { columnSurface } from '../../src/world/columnSurface.ts';
import { findSite, missionSites, missionPlan, shape, toLocal, toWorld } from '../../src/missions/sites.ts';
import { DOWN_H } from '../../src/missions/tower/plan.ts';
import { isLandmarkChunk } from '../../src/world/landmarks.ts';
import { CHUNK_SIZE, chunkOf } from '../../src/world/chunkLayout.ts';
import { SEA_LEVEL } from '../../src/world/oceanProfile.ts';
import { SEA_APART, seaPlace } from '../../src/sea/seaColumn.ts';

/** A mission must have a place in ANY world: dry, level, off the shrines, in walking reach, and the same on every ask. */
describe('mission sites in any world', () => {
  const seeds = [12345, ...Array.from({ length: 80 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 0)];

  it('every seed has a dry, level place for the bell within 260 m of the Hearth, clear of the shrines', () => {
    let checked = 0;
    for (const seed of seeds) {
      const { noise2D } = makeWorldNoise(seed);
      const site = missionSites(noise2D, landBeforeMissions(noise2D)).bell;
      const { box } = missionPlan('bell');
      expect(site.dry, `seed ${seed}`).toBe(true);
      expect(Math.hypot(site.x, site.z), `seed ${seed}`).toBeLessThan(260);
      expect(site.floor, `seed ${seed}: the hall stands under the sea`).toBeGreaterThan(SEA_LEVEL);
      for (let x = box.x0; x <= box.x1; x += 4) {
        for (let z = box.z0; z <= box.z1; z += 4) {
          const w = toWorld(site, x, z);
          const inBowl = Math.hypot(x, z) < 15;
          const h = computeHeight(noise2D, Math.floor(w.x), Math.floor(w.z)).baseHeight;
          if (!inBowl) expect(Math.abs(h - site.y), `seed ${seed}: the land at (${x}, ${z})`).toBeLessThan(1.6);
          expect(isLandmarkChunk(chunkOf(w.x), chunkOf(w.z)) && Math.hypot(((chunkOf(w.x) + 0.5) * CHUNK_SIZE) - w.x, ((chunkOf(w.z) + 0.5) * CHUNK_SIZE) - w.z) < 3, `seed ${seed}: a shrine on the site`).toBe(false);
          checked++;
        }
      }
      expect(columnSurface(noise2D, site.x, site.z).surfaceY, `seed ${seed}: the bowl's floor`).toBe(site.y - 3);
    }
    expect(checked).toBeGreaterThan(10000);
  });

  it('every seed has a dry place for the tower, clear of the other missions, with rock enough under it for its second copy', () => {
    for (const seed of seeds) {
      const { noise2D } = makeWorldNoise(seed), all = missionSites(noise2D, landBeforeMissions(noise2D)), site = all.tower;
      expect(site.dry, `seed ${seed}`).toBe(true);
      expect(site.floor - DOWN_H - 2, `seed ${seed}: its deepest stone`).toBeGreaterThan(1);
      for (const [id, s] of Object.entries(all)) if (id !== 'tower' && Number.isFinite(s?.x)) expect(Math.hypot(s.x - site.x, s.z - site.z), `seed ${seed}: ${id}`).toBeGreaterThan(60);
    }
  });

  it('two worlds bury it in different places, and one world always in the same one', () => {
    const where = new Set(seeds.map((seed) => { const s = missionSites(makeWorldNoise(seed).noise2D, landBeforeMissions(makeWorldNoise(seed).noise2D)).bell; return `${s.x},${s.z}`; }));
    expect(where.size).toBeGreaterThan(12);
    const again = (n) => missionSites(n, landBeforeMissions(n)).bell;
    expect(again(makeWorldNoise(7).noise2D)).toEqual(again(makeWorldNoise(7).noise2D));
  });

  it('an island finds deep water in any world, rises dry out of it and is sea again past its shore', () => {
    const isle = { id: 'isle', salt: 9, sea: true, rings: Array.from({ length: 25 }, (_, i) => 360 + i * 60), box: { x0: -30, x1: 30, z0: -30, z1: 30 }, rise: 6, blend: 40, clear: [], bare: -Infinity, depth: 0 };
    for (const seed of seeds) {
      const { noise2D } = makeWorldNoise(seed), landAt = landBeforeMissions(noise2D);
      const lies = seaPlace(noise2D, landAt);
      const site = findSite(isle, noise2D, landAt, [...Object.values(missionSites(noise2D, landAt)), { x: lies.x, z: lies.z, apart: SEA_APART }]);
      expect(site.afloat, `seed ${seed}`).toBe(true);
      const bed = (x, z) => columnSurface(noise2D, x, z).groundY;
      expect(shape(isle, site, bed(site.x, site.z), site.x, site.z), `seed ${seed}`).toBeCloseTo(SEA_LEVEL + 6.5, 1);
      expect(shape(isle, site, bed(site.x + 72, site.z), site.x + 72, site.z)).toBe(null);
      expect(bed(site.x + 72, site.z), `seed ${seed}: past its shore`).toBeLessThan(SEA_LEVEL - 1);
    }
  });

  it('the local frame turns back on itself for every quarter turn', () => {
    for (const turn of [0, 1, 2, 3]) {
      const site = { x: 40, z: -70, turn };
      const w = toWorld(site, 3.5, -11.5);
      const p = toLocal(site, w.x, w.z);
      expect([p.x, p.z]).toEqual([3.5, -11.5]);
    }
  });
});
