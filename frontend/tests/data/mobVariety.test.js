import { it, expect } from 'vitest';
import { MOB_TYPES } from '../../src/game/mobTypes.ts';
import { makeSpawnMob } from '../../src/systems/spawnMob.ts';

const door = (rng = Math.random) => {
  const added = [];
  const d = makeSpawnMob({
    getState: () => ({ isDay: true, nightCount: 0, getMobGroundLevel: () => 10, getMobFloor: null }),
    add: (e) => added.push(e), liveCount: () => 0, liveTypes: () => [], player: () => ({ x: 0, z: 0 }), now: () => 0, rng,
  });
  return { ...d, added };
};

it('a skitterling comes into the world on a spider\'s legs', () => {
  const d = door();
  d.spawnMob(40, 0, 'skitterling');
  expect(d.added[0].legMode).toBe('spider');
});

it('a moss brute is as rare as its weight, past the first ring', () => {
  let a = 1;
  const d = door(() => { a = (a * 16807) % 2147483647; return a / 2147483647; });
  for (let i = 0; i < 20000; i++) d.spawnMob(300, 0);
  const total = Object.values(MOB_TYPES).reduce((s, m) => s + (m.weight ?? 1), 0);
  const brutes = d.added.filter((e) => e.type === 'moss_brute').length / d.added.length;
  expect(Math.abs(brutes - MOB_TYPES.moss_brute.weight / total)).toBeLessThan(0.006);
});
