import { describe, it, expect } from 'vitest';
import { MOB_TYPES, mobEntity } from '../../src/game/mobTypes.js';
import { makeSpawnMob } from '../../src/systems/spawnMob.js';

// S3-M3: MOB_TYPES lives in its own pure module, so the registry contract asserts LIVE. The wiring is driven through the
// spawn door (systems/spawnMob.js): the mob it adds carries its type's legs, and its pick is weighted, so a 220 hp brute
// is rare.
const door = (rng = Math.random) => {
  const added = [];
  const d = makeSpawnMob({
    getState: () => ({ isDay: true, nightCount: 0, getMobGroundLevel: () => 10, getMobFloor: null }),
    add: (e) => added.push(e), liveCount: () => 0, liveTypes: () => [], player: () => ({ x: 0, z: 0 }), now: () => 0, rng,
  });
  return { ...d, added };
};

describe('the mob-variety pass: the registry contract (LIVE)', () => {
  it('the three new types exist with their design stats', () => {
    expect(MOB_TYPES.skitterling).toMatchObject({ color: '#5B4FA8', health: 30, speed: 3.8 });
    expect(MOB_TYPES.duskhound).toMatchObject({ color: '#4A3A50', health: 70, speed: 3.2 });
    expect(MOB_TYPES.moss_brute).toMatchObject({ color: '#3D5A3A', health: 220, speed: 1.2 });
  });
  it('the skitterling carries spider legs, and the mob the spawn door adds wears them', () => {
    expect(MOB_TYPES.skitterling.legMode).toBe('spider');
    const at = { x: 1, y: 2, z: 3 };
    expect('legMode' in mobEntity('zombie', 2, at), 'a type with no legMode got one').toBe(false);
    const d = door();
    d.spawnMob(40, 0, 'skitterling');
    expect(d.added[0].legMode, 'the spawned skitterling lost its spider legs').toBe('spider');
  });
  it('spawning is WEIGHTED: the brute carries a low weight, and the door rolls it that rarely', () => {
    expect(MOB_TYPES.moss_brute.weight).toBe(0.25);
    let a = 1;
    const d = door(() => { a = (a * 16807) % 2147483647; return a / 2147483647; });
    // Past the first ring: nearer home the brute is held off (MOB_TYPES minTier), so tier 0 rolls none at all.
    for (let i = 0; i < 20000; i++) d.spawnMob(300, 0);
    const total = Object.values(MOB_TYPES).reduce((s, m) => s + (m.weight ?? 1), 0);
    const brutes = d.added.filter((e) => e.type === 'moss_brute').length / d.added.length;
    expect(Math.abs(brutes - 0.25 / total)).toBeLessThan(0.006);
  });
});
