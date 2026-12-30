// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../../src/ecs/world';
import { CombatSystem } from '../../src/systems/CombatSystem';
import { GameMethods } from '../../src/GameMethods';
import { MOB_TYPES } from '../../src/game/mobTypes';
import { DEATH_DISSOLVE_MS } from '../../src/game/deathFx.js';
import { sweepExpiredCorpses, isRenderableMob } from '../../src/systems/corpseSweep.js';
import { subscribeMobKill } from '../../src/game/mobKillBus.js';

vi.mock('../../src/audio/SoundManager', () => ({ useGameSounds: () => ({ playHit: () => {} }) }));

const clearWorld = () => { for (const e of [...ecs.entities]) ecs.remove(e); };

const spawnMob = (id, health = MOB_TYPES.zombie.health) => ecs.add({
  isMob: true, id, type: 'zombie', passive: false,
  health, maxHealth: MOB_TYPES.zombie.health, xp: MOB_TYPES.zombie.xp,
  position: new THREE.Vector3(0, 0, 0),
});

const liveMob = (id) => [...mobsQuery.entities].find((e) => e.id === id);

beforeEach(() => {
  clearWorld();
  render(<CombatSystem />);
});
afterEach(() => { cleanup(); clearWorld(); });

describe('a kill DEFERS removal behind the dissolve', () => {
  it('the mob is still in the world after the killing blow, with a deadline stamped on it', () => {
    spawnMob(1, 10);
    const before = performance.now();
    GameMethods.damageMob(1, 999, 'physical', 'player');

    const mob = liveMob(1);
    expect(mob, 'the mob was removed on the frame it died — the death beat never plays').toBeTruthy();
    expect(mob.health).toBeLessThanOrEqual(0);
    expect(mob.dyingUntil, 'no dissolve deadline was stamped').toBeGreaterThanOrEqual(before + DEATH_DISSOLVE_MS);
    expect(mob.dyingUntil).toBeLessThanOrEqual(performance.now() + DEATH_DISSOLVE_MS + 50);
  });

  it('the corpse keeps RENDERING while it dissolves, and stops once it is gone', () => {
    spawnMob(1, 10);
    expect(isRenderableMob(liveMob(1)), 'a living mob is not rendered').toBe(true);
    GameMethods.damageMob(1, 999, 'physical', 'player');
    expect(isRenderableMob(liveMob(1)), 'the corpse vanishes on the frame it dies').toBe(true);

    // And the converse, which is the half a `health > 0 || dyingUntil` grep could not check: a dead
    // entity with no deadline must NOT render, or a failed sweep leaves an invisible mob on screen.
    expect(isRenderableMob({ health: 0 })).toBe(false);
    expect(isRenderableMob(null)).toBe(false);
  });

  it('the finisher fires exactly ONCE — a hit on a dissolving corpse cannot re-kill it', () => {
    const kills = [];
    const off = subscribeMobKill((type) => kills.push(type));
    try {
      spawnMob(1, 10);
      GameMethods.damageMob(1, 999, 'physical', 'player');
      expect(kills.length, 'the kill bus did not fire at all').toBe(1);

      GameMethods.damageMob(1, 999, 'physical', 'player');
      GameMethods.damageMob(1, 999, 'physical', 'player');
      expect(kills.length, 'a corpse can be re-killed — every extra hit pays XP and quest credit again').toBe(1);
    } finally { off(); }
  });
});

describe('the sweep retires the corpse, on the deadline and not before', () => {
  it('holds the corpse until the dissolve elapses, then removes it', () => {
    spawnMob(1, 10);
    GameMethods.damageMob(1, 999, 'physical', 'player');
    const deadline = liveMob(1).dyingUntil;

    expect(sweepExpiredCorpses(mobsQuery.entities, deadline - 1, (e) => ecs.remove(e)),
      'the corpse was swept BEFORE its dissolve finished — the animation is cut short').toBe(0);
    expect(liveMob(1), 'swept early').toBeTruthy();

    expect(sweepExpiredCorpses(mobsQuery.entities, deadline, (e) => ecs.remove(e)),
      'the corpse outlived its deadline — an invisible mob stays in mobsQuery, occupying targeter and grass-bend slots').toBe(1);
    expect(liveMob(1), 'the corpse is still in the world after the sweep').toBeFalsy();
  });
});
