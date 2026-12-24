import { describe, it, expect } from 'vitest';
import { makeGroupPlacer, fitToCap } from './groupPlacement.js';
import { makeSpawnMob } from '../systems/spawnMob.js';
import { scaledStats } from './encounters.js';
import { MOB_TYPES } from '../game/mobTypes.js';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The real door over a flat world (or a ground `at` decides), and a placer on it; the clock is moved by hand. */
function world({ isDay = true, nightCount = 0, ground = () => 10, seed = 1, creature = null } = {}) {
  const added = [];
  let t = 0;
  const state = {
    isDay, nightCount, hearthLit: true, hearthFlame: 1, lanterns: [], getMobGroundLevel: (x, z) => ground(x, z),
    getMobFloor: null, creatureSpawn: creature,
  };
  const rng = seeded(seed);
  const door = makeSpawnMob({
    getState: () => state, add: (e) => added.push(e), liveCount: () => added.filter((e) => e.health > 0).length,
    liveTypes: () => added.map((e) => e.type), player: () => ({ x: 0, z: 0 }), now: () => t, rng,
  });
  const placer = makeGroupPlacer({ getState: () => state, spawn: door.spawnMob, mobs: () => added, rng });
  return { ...placer, door, added, state, tick: () => { t += 1000; } };
}

const FAR = [40, 0];

describe('groups through the spawn door (W3-A N2/N3)', () => {
  it('cuts a group to the free slots, leader kept', () => {
    const g = [{ type: 'moss_brute' }, { type: 'zombie' }, { type: 'zombie' }];
    expect(fitToCap(g, 3)).toBe(g);
    expect(fitToCap(g, 1)).toEqual([{ type: 'moss_brute' }]);
    expect(fitToCap(g, 0)).toEqual([]);
  });

  it('stands a group together, near its anchor, under one name in the log', () => {
    const w = world();
    let placed = 0;
    for (let i = 0; i < 40 && placed === 0; i++) placed = w.place(...FAR, { source: 'ambient' }) ?? 0;
    expect(placed).toBeGreaterThan(0);
    const log = w.door.recent();
    expect(new Set(log.map((e) => e.group)).size).toBe(1);
    for (const e of log) expect(Math.hypot(e.x - FAR[0], e.z - FAR[1])).toBeLessThanOrEqual(3 * Math.SQRT2 + 1e-9);
    expect(log[0]).toMatchObject({ x: FAR[0], z: FAR[1] });
  });

  it('holds a group too big for the tick whole until the next, and never splits it', () => {
    const w = world({ seed: 4 }), after = new Set();
    let waited = 0;
    for (let i = 0; i < 200; i++) {
      w.tick();
      w.added.forEach((e) => { e.health = 0; });
      const before = w.door.recent().length;
      const n = w.place(...FAR, { source: 'ambient', tickLeft: 1 });
      if (n === null) {
        waited += 1;
        expect(w.door.recent().length).toBe(before);
        const whole = w.place(...FAR, { source: 'ambient', tickLeft: 3 });
        expect(whole).toBeGreaterThan(1);
        w.added.forEach((e) => { e.health = 0; });
        w.place(...FAR, { source: 'ambient', tickLeft: 3 });
        after.add(w.door.recent().at(-1).group.split('#')[0]);
      } else {
        expect(n).toBe(1);
      }
    }
    expect(waited).toBeGreaterThan(0);
    expect(after.size, 'whoever waited once comes again for ever').toBeGreaterThan(2);
  });

  it('draws only passives at an anchor inside a lit light\'s ward, so every such anchor stands a group', () => {
    const w = world({ seed: 2 });
    for (let i = 0; i < 300; i++) {
      w.tick();
      w.added.forEach((e) => { e.health = 0; });
      expect(w.place(HEARTH_BRAZIER.x + 4, HEARTH_BRAZIER.z, { source: 'ambient' }), 'an anchor in the ward stood nothing')
        .not.toBeNull();
    }
    for (const e of w.added) expect(MOB_TYPES[e.type].passive, e.type).toBe(true);
  });

  it('gives each member its zone tier\'s health and damage', () => {
    const w = world({ isDay: false, nightCount: 2, seed: 9 });
    const at = [600, 0]; // tier 2
    for (let i = 0; i < 40; i++) {
      w.tick();
      w.added.forEach((e) => { e.health = 0; });
      const had = w.added.length;
      w.place(...at, { source: 'ambient' });
      for (const e of w.added.slice(had)) {
        const want = scaledStats(e.type, 2, e.elite);
        expect([e.health, e.maxHealth, e.damage], e.type).toEqual([want.health, want.health, want.damage]);
      }
    }
    expect(w.added.length).toBeGreaterThan(20);
  });

  it('places nothing when the leader finds no ground', () => {
    const w = world({ ground: (x, z) => (x === FAR[0] && z === FAR[1] ? 10 : null) });
    w.state.getMobGroundLevel = () => null;
    for (let i = 0; i < 20; i++) expect(w.place(...FAR, { source: 'ambient' })).toBeNull();
    expect(w.added).toHaveLength(0);
  });

  it('lets the creature roster place its own, alone, ahead of the table', () => {
    const w = world({ creature: () => 'cow' });
    expect(w.place(...FAR, { source: 'ambient' })).toBe(1);
    expect(w.door.recent()).toEqual([expect.objectContaining({ type: 'cow', group: 'creature' })]);
  });

  it('cuts a group to the free slots under the cap, leader kept', () => {
    const w = world({ seed: 6 });
    const MULTI = ['skitter_pair', 'boar_herd', 'ox_pair'];
    let cut = 0;
    for (let i = 0; i < 300; i++) {
      w.tick();
      w.added.forEach((e) => { e.health = 0; });
      const before = w.added.length;
      w.place(...FAR, { source: 'ambient', capFree: 1 });
      expect(w.added.length - before).toBeLessThanOrEqual(1);
      const last = w.door.recent().at(-1);
      if (w.added.length > before && MULTI.some((id) => last.group.startsWith(`${id}#`))) cut += 1;
    }
    expect(cut, 'no multi-member group was drawn to cut').toBeGreaterThan(0);
  });
});
