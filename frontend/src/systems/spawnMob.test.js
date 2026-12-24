import { describe, it, expect } from 'vitest';
import { makeSpawnMob, SPAWNS_PER_SECOND, KINDLE_CALM_M, ROOM_HEADROOM, homeCalm } from './spawnMob.js';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { siegeParams } from '../game/dayNight.js';
import { MOB_TYPES } from '../game/mobTypes.js';
import { PACK } from '../night/firstFight.js';
import { floorInColumn } from '../game/mobFloor.ts';
import { climateNoise } from '../world/climate.ts';
import { landBeforeMissions } from '../world/heightAt.ts';
import { overRock, riftSite } from '../missions/rift/site.ts';
import { toLocal } from '../missions/sites.ts';

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A flat world at height 10 and a fake clock, driven only through the spawnMob that the store would publish. */
function world({ hearthLit = true, isDay = true, nightCount = 0, rng = () => 0.5 } = {}) {
  const added = [];
  let t = 0;
  const state = { isDay, nightCount, hearthLit, hearthFlame: 1, lanterns: [], getMobGroundLevel: () => 10, getMobFloor: null };
  const door = makeSpawnMob({
    getState: () => state,
    add: (e) => added.push(e),
    liveCount: () => added.filter((e) => e.health > 0).length,
    liveTypes: () => added.map((e) => e.type),
    player: () => ({ x: 0, z: 0 }),
    now: () => t,
    rng,
  });
  return { ...door, added, state, at: (ms) => { t = ms; } };
}

const FAR = [40, 0];
const NEAR_HEARTH = [HEARTH_BRAZIER.x + 3, HEARTH_BRAZIER.z];

describe('the spawn door (W3-A N2)', () => {
  it('returns the new mob\'s id, always truthy, and null when nothing is placed', () => {
    const w = world();
    const id = w.spawnMob(...FAR, 'zombie');
    expect(id).toBeGreaterThanOrEqual(1);
    expect(w.added[0].id).toBe(id);
    expect(w.spawnMob(...FAR, 'no_such_type')).toBeNull();
    w.state.getMobGroundLevel = () => null;
    expect(w.spawnMob(...FAR, 'zombie')).toBeNull();
    expect(w.takeId()).toBe(id + 1);
  });

  it('holds one budget of 3 a second across every game source, and none on a dev placement', () => {
    const w = world({ isDay: false, nightCount: 1 });
    expect(w.spawnMob(...FAR, 'zombie', null, { source: 'ambient' })).not.toBeNull();
    expect(w.spawnMob(...FAR, 'zombie', null, { source: 'siege' })).not.toBeNull();
    expect(w.spawnMob(...FAR, 'zombie', null, { source: 'ambient' })).not.toBeNull();
    expect(w.spawnMob(...FAR, 'zombie', null, { source: 'siege' })).toBeNull();
    expect(w.spawnMob(...FAR, 'zombie')).not.toBeNull();
    w.at(500);
    expect(w.spawnMob(...FAR, 'zombie', null, { source: 'siege' })).not.toBeNull();
    expect(w.spawnMob(...FAR, 'zombie', null, { source: 'siege' })).toBeNull();
    w.at(1500);
    for (let i = 0; i < SPAWNS_PER_SECOND; i++) expect(w.spawnMob(...FAR, 'zombie', null, { source: 'siege' })).not.toBeNull();
    expect(w.spawnMob(...FAR, 'zombie', null, { source: 'ambient' })).toBeNull();
  });

  it('marks a natural spawn as the day\'s own, and the night\'s and a dev placement as not', () => {
    const w = world({ isDay: false, nightCount: 1 });
    w.spawnMob(...FAR, 'zombie', null, { source: 'ambient' });
    w.spawnMob(...FAR, 'zombie', null, { source: 'boot' });
    w.spawnMob(...FAR, 'zombie', null, { source: 'siege' });
    w.spawnMob(...FAR, 'zombie');
    expect(w.added.map((e) => e.natural === true)).toEqual([true, true, false, false]);
  });

  it('keeps a hostile out of a lit light\'s ward for a natural spawn, and lets the siege in', () => {
    const w = world();
    expect(w.spawnMob(...NEAR_HEARTH, 'zombie', null, { source: 'ambient' })).toBeNull();
    expect(w.spawnMob(...NEAR_HEARTH, 'zombie', null, { source: 'boot' })).toBeNull();
    expect(w.spawnMob(...NEAR_HEARTH, 'pig', null, { source: 'ambient' })).not.toBeNull();
    expect(w.spawnMob(...NEAR_HEARTH, 'zombie', null, { source: 'siege' })).not.toBeNull();
    // A doused Hearth (lit, its flame at 0: H1) wards nothing.
    w.at(2000);
    w.state.hearthFlame = 0;
    expect(w.spawnMob(...NEAR_HEARTH, 'zombie', null, { source: 'ambient' })).not.toBeNull();
  });

  it('keeps a cold Hearth calm until the kindle: no natural hostile within KINDLE_CALM_M of it, and the kindle\'s own admitted', () => {
    const cold = world({ hearthLit: false });
    const inside = [HEARTH_BRAZIER.x + KINDLE_CALM_M - 2, HEARTH_BRAZIER.z];
    const outside = [HEARTH_BRAZIER.x + KINDLE_CALM_M + 2, HEARTH_BRAZIER.z];
    expect(cold.spawnMob(...inside, 'zombie', null, { source: 'ambient' })).toBeNull();
    expect(cold.spawnMob(...inside, 'zombie', null, { source: 'boot' })).toBeNull();
    expect(cold.spawnMob(...inside, 'cow', null, { source: 'ambient' })).not.toBeNull();
    expect(cold.spawnMob(...outside, 'zombie', null, { source: 'ambient' })).not.toBeNull();
    expect(cold.spawnMob(...inside, 'emberhusk', null, { source: 'kindle' })).not.toBeNull();
    // Lit by day, the calm holds; lit at night only the ward is left, and a doused Hearth keeps nothing.
    const lit = world({ hearthLit: true });
    cold.at(5000);
    expect(lit.spawnMob(...inside, 'zombie', null, { source: 'ambient' }), 'a kindled Hearth by day').toBeNull();
    expect(lit.spawnMob(...outside, 'zombie', null, { source: 'ambient' })).not.toBeNull();
    const night = world({ hearthLit: true, isDay: false, nightCount: 1 });
    expect(night.spawnMob(...inside, 'zombie', null, { source: 'ambient' }), 'past the ward at night').not.toBeNull();
    const doused = world({ hearthLit: true });
    doused.state.hearthFlame = 0;
    expect(doused.spawnMob(...inside, 'zombie', null, { source: 'ambient' }), 'a doused Hearth').not.toBeNull();
  });

  it('holds the Hearth\'s calm while it is cold, and by day while it burns', () => {
    expect(homeCalm({ hearthLit: false })).toBe(true);
    expect(homeCalm({ hearthLit: true, isDay: true, hearthFlame: 1 })).toBe(true);
    expect(homeCalm({ hearthLit: true, isDay: false, hearthFlame: 1 })).toBe(false);
    expect(homeCalm({ hearthLit: true, isDay: true, hearthFlame: 0 })).toBe(false);
    expect(homeCalm({ hearthLit: undefined, isDay: true, hearthFlame: 1 }), 'no Hearth in this world').toBe(false);
  });

  it('never takes the live count past the cap, the boot ring included', () => {
    const w = world();
    const cap = siegeParams(0, 0).maxMobs;
    let placed = 0;
    for (let i = 0; i < cap + 6; i++) if (w.spawnMob(40 + i, 0, 'pig', null, { source: 'boot' }) !== null) placed += 1;
    expect(placed).toBe(cap);
    w.at(5000);
    expect(w.spawnMob(...FAR, 'pig', null, { source: 'ambient' })).toBeNull();
    w.added[0].health = 0;
    expect(w.spawnMob(...FAR, 'pig', null, { source: 'ambient' })).not.toBeNull();
  });

  it('stands a room\'s guardians past a cap the refill filled, by one room\'s group and no more', () => {
    const w = world();
    const cap = siegeParams(0, 0).maxMobs;
    for (let i = 0; i < cap; i++) w.spawnMob(40 + i, 0, 'pig', null, { source: 'boot' });
    let stood = 0;
    for (let i = 0; i < ROOM_HEADROOM + 4; i++) {
      w.at(i * 1000);
      expect(w.spawnMob(...FAR, 'pig', null, { source: 'ambient' }), 'the refill passed a full cap').toBeNull();
      if (w.spawnMob(60 + i, 0, 'zombie', null, { source: 'dungeon' }) !== null) stood += 1;
    }
    expect(stood).toBe(ROOM_HEADROOM);
  });

  it('stands a new player\'s whole first fight in a world already full, whatever the refill has spent', () => {
    const w = world({ hearthLit: false });
    const cap = siegeParams(0, 0).maxMobs;
    for (let i = 0; i < cap; i++) w.spawnMob(40 + i, 0, 'pig', null, { source: 'boot' });
    expect(w.spawnMob(...FAR, 'pig', null, { source: 'ambient' }), 'SETUP: the world is not full').toBeNull();
    for (const type of ['zombie', ...PACK, 'moss_brute']) expect(w.spawnMob(9, 0, type, null, { source: 'kindle' }), type).not.toBeNull();
  });

  it('logs every game spawn, the last 64, and no dev placement', () => {
    const w = world();
    w.spawnMob(...FAR, 'zombie');
    for (let i = 0; i < 70; i++) {
      w.at(i * 1000);
      w.added.forEach((e) => { e.health = 0; });
      w.spawnMob(40 + i, 0, 'pig', null, { source: 'ambient' });
    }
    const log = w.recent();
    expect(log).toHaveLength(64);
    expect(log[0]).toMatchObject({ source: 'ambient', type: 'pig', x: 46, isDay: true, tier: 0 });
    expect(log.at(-1).x).toBe(109);
  });

  it('stands those who come for a light under the Ember Rift\'s island on the land there, not on the island over it', () => {
    const w = world({ isDay: false, nightCount: 1 }), noise = climateNoise(), rift = riftSite(noise, landBeforeMissions(noise));
    const faces = (x, z) => { const p = toLocal(rift, x + 0.1, z + 0.1); return overRock(p.x, p.z) ? [98, 90, 46] : [46]; };
    Object.assign(w.state, { getMobGroundLevel: (x, z) => faces(x, z)[0], getMobFloor: (x, z, feet, room, reach) => floorInColumn(faces(x, z), feet, room, reach) });
    let t = 0;
    for (const [x, z] of [[rift.x, rift.z], [rift.x + 9, rift.z - 9], [rift.x + 21.5, rift.z]]) for (const source of ['shrine', 'siege']) {
      w.added.length = 0;
      w.at(t += 1000);
      w.spawnMob(x, z, 'zombie', null, { source });
      expect(w.added.map((m) => m.position.y), `${source} at ${x}, ${z}`).toEqual([46.5]);
    }
  });

  it('draws the night\'s hostile share and its cap from siegeParams', () => {
    const w = (t) => MOB_TYPES[t].weight ?? 1;
    const types = Object.keys(MOB_TYPES);
    const weightShare = types.filter((t) => !MOB_TYPES[t].passive).reduce((s, t) => s + w(t), 0)
      / types.reduce((s, t) => s + w(t), 0);
    const share = (isDay, nightCount) => {
      const v = world({ isDay, nightCount, rng: seeded(nightCount + 1) });
      for (let i = 0; i < 20000; i++) v.spawnMob(...FAR);
      return v.added.filter((e) => !MOB_TYPES[e.type].passive).length / v.added.length;
    };
    expect(Math.abs(share(true, 3) - weightShare)).toBeLessThan(0.015);
    for (const n of [1, 4]) {
      const h = siegeParams(n, 0).hostileChance;
      expect(Math.abs(share(false, n) - (h + (1 - h) * weightShare)), `night ${n}`).toBeLessThan(0.015);
    }
    const night = world({ isDay: false, nightCount: 3 });
    let placed = 0;
    for (let i = 0; i < 60; i++) if (night.spawnMob(40 + i, 0, 'pig', null, { source: 'boot' }) !== null) placed += 1;
    expect(placed).toBe(siegeParams(3, 0).maxMobs);
  });
});

// The door's verdict on a hostile, placing nothing (the DEV hook ambientAttempts reads it for beat (g)): the same ward
// and kindle calm as a game spawn, the same pick, no budget spent and nothing added.
describe('the refill\'s own pick keeps the tier floor', () => {
  // Before the night chunk's encounter table is in, the refill picks alone, and a brute stood beside the Hearth (CI, the
  // e2e encounter-groups kid-safety check).
  const picks = (x, z, isDay) => {
    const w = world({ isDay, nightCount: 3, rng: seeded(7) });
    for (let i = 0; i < 3000; i++) w.spawnMob(x, z);
    return new Set(w.added.map((e) => e.type));
  };

  it('stands no moss brute at zone tier 0, by day or by night', () => {
    expect(picks(...FAR, true).has('moss_brute')).toBe(false);
    expect(picks(...FAR, false).has('moss_brute')).toBe(false);
    expect(picks(...FAR, false).has('zombie')).toBe(true);
  });

  it('stands one past the first ring', () => {
    expect(picks(300, 0, false).has('moss_brute')).toBe(true);
  });
});

describe('hostileAt: where the door would stand a hostile, placing nothing', () => {
  const LANTERN = { x: 60, y: 10, z: 0 };
  it('answers [x, z] for a hostile on open ground at night, and spends no budget and adds nothing', () => {
    const w = world({ isDay: false, nightCount: 1, rng: () => 0.01 });
    for (let i = 0; i < 10; i++) expect(w.hostileAt(...FAR)).toEqual(FAR);
    expect(w.added).toEqual([]);
    for (let i = 0; i < SPAWNS_PER_SECOND; i++) expect(w.spawnMob(...FAR, 'zombie', null, { source: 'ambient' }), 'the verdicts spent the budget').not.toBeNull();
  });
  it('answers null inside a lantern\'s ward, at its edge too, and [x, z] just outside it', () => {
    const w = world({ isDay: false, nightCount: 1, rng: () => 0.01 });
    w.state.lanterns = [LANTERN];
    expect(w.hostileAt(LANTERN.x + 0.5 + 8, 0.5)).toBeNull();
    expect(w.hostileAt(LANTERN.x + 0.5 + 15.9, 0.5)).toBeNull();
    expect(w.hostileAt(LANTERN.x + 0.5 + 16.2, 0.5)).toEqual([LANTERN.x + 0.5 + 16.2, 0.5]);
    w.state.lanterns = [];
    expect(w.hostileAt(LANTERN.x + 0.5 + 8, 0.5), 'with the lantern mined the ground is open again').toEqual([LANTERN.x + 0.5 + 8, 0.5]);
  });
  it('answers null for the cold Hearth\'s calm, for a passive pick, and where no ground answers; the siege is not warded', () => {
    const w = world({ hearthLit: false, isDay: false, nightCount: 1, rng: () => 0.01 });
    expect(w.hostileAt(HEARTH_BRAZIER.x + 10, HEARTH_BRAZIER.z)).toBeNull();
    const day = world({ isDay: true, rng: () => 0.01 });
    const pickedPassive = MOB_TYPES[Object.keys(MOB_TYPES).find((k) => MOB_TYPES[k].passive)];
    expect(pickedPassive, 'SETUP: no passive mob type').toBeTruthy();
    const passives = Array.from({ length: 200 }, (_, i) => world({ isDay: true, rng: seeded(i) }).hostileAt(...FAR));
    expect(passives.some((v) => v === null), 'a day of picks never picked a passive').toBe(true);
    day.state.getMobGroundLevel = () => null;
    expect(day.hostileAt(...FAR)).toBeNull();
    const siege = world({ isDay: false, nightCount: 1, rng: () => 0.01 });
    expect(siege.hostileAt(...NEAR_HEARTH, 'siege')).toEqual(NEAR_HEARTH);
    expect(siege.hostileAt(...NEAR_HEARTH, 'ambient')).toBeNull();
  });
});
