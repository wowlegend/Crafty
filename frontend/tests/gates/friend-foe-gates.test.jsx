// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../../src/ecs/world';
import { CombatSystem } from '../../src/systems/CombatSystem';
import { GameMethods } from '../../src/GameMethods';
import { makeNpcEntity } from '../../src/world/npcSpawn';
import { MOB_TYPES } from '../../src/game/mobTypes';
import { registerCreatureTypes } from '../../src/game/creatures';
import { canPlayerDamage } from '../../src/combat/targeting';
import { useGameStore } from '../../src/store/useGameStore';
import { useEmberAccrual } from '../../src/world/accrualHooks';

vi.mock('../../src/audio/SoundManager', () => ({
  useGameSounds: () => ({ playHit: () => {} }),
}));

const spawn = (over) => {
  const t = MOB_TYPES[over.type];
  const e = {
    isMob: true,
    health: t.health, maxHealth: t.health, xp: t.xp, damage: t.damage,
    passive: !!t.passive, speed: t.speed, color: t.color,
    knockback: null, isAggro: false, lastHit: 0,
    ...over,
    position: new THREE.Vector3(...(over.pos || [0, 0, 0])),
  };
  delete e.pos;
  return ecs.add(e);
};

const clearWorld = () => {
  for (const e of [...ecs.entities]) ecs.remove(e);
};

afterEach(cleanup);

describe('friend/foe — the hub questgivers are not target practice', () => {
  beforeEach(() => {
    expect(document.body.childElementCount, 'a previous test left a mounted React tree behind').toBe(0);
    clearWorld();
    render(<CombatSystem />);
  });

  it('damageMob CANNOT hurt a hub questgiver — not at 9999 damage, not ever', () => {
    const npc = ecs.add(makeNpcEntity({ role: 'merchant', name: 'Bram the Trader', glyph: 'B', color: '#c9a86a' }, 9001, 0));
    const before = npc.health;

    const hit = GameMethods.damageMob(npc.id, 9999, 'physical', 'player');

    expect(hit).toBeNull();                    // the damage path refuses outright
    expect(npc.health).toBe(before);           // untouched
    expect(mobsQuery.entities).toContain(npc); // still alive, still trading
  });

  it('holding LMB in the hub does not put the questgivers in the melee cone', () => {
    const npc = ecs.add(makeNpcEntity({ role: 'smith', name: 'Mara the Smith', glyph: 'M', color: '#a8703c' }, 9001, 0));
    npc.position.set(0, 0, -2);                    // dead ahead, well inside the cone
    const zombie = spawn({ id: 9002, type: 'zombie', pos: [1, 0, -2] });

    const hits = GameMethods.checkMobsInMeleeCone(
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1), 4.5, Math.PI / 2
    );

    expect(hits).toContain(zombie);      // the hostile still gets hit
    expect(hits).not.toContain(npc);     // the smith does not
  });

  it('livestock stay huntable — protection is for questgivers, not a no-damage world', () => {
    const cow = spawn({ id: 9003, type: 'cow', pos: [0, 0, -2] });

    expect(canPlayerDamage(cow)).toBe(true);
    const hits = GameMethods.checkMobsInMeleeCone(
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1), 4.5, Math.PI / 2
    );
    expect(hits).toContain(cow);

    GameMethods.damageMob(cow.id, 30, 'physical', 'player');
    expect(cow.health).toBeLessThan(cow.maxHealth);   // you can still hunt livestock
  });

  it('an aimed projectile resolves against the NEAREST target, not first-in-ECS', () => {
    // Insertion order is deliberately hostile: the FAR cow goes in first. The old
    // `mobsQuery.entities.find(...)` returned it, so your fireball hit the cow behind the zombie.
    const farCow = spawn({ id: 9004, type: 'cow', pos: [0, 0, -2.8] });
    const nearZombie = spawn({ id: 9005, type: 'zombie', pos: [0, 0, -1.0] });

    const hit = GameMethods.checkMobCollision(new THREE.Vector3(0, 0, 0), 3);

    expect(hit).toBe(nearZombie);
    expect(hit).not.toBe(farCow);
  });

  it('a projectile passes THROUGH a questgiver instead of detonating on them', () => {
    const npc = ecs.add(makeNpcEntity({ role: 'healer', name: 'Sister Wren', glyph: 'W', color: '#d8c7a1' }, 9006, 0));
    npc.position.set(0, 0, -1);
    const zombie = spawn({ id: 9007, type: 'zombie', pos: [0, 0, -2.5] });

    const hit = GameMethods.checkMobCollision(new THREE.Vector3(0, 0, 0), 3);

    expect(hit).toBe(zombie);   // the spell reaches the enemy standing behind the healer
  });
});

// A Settler is NEUTRAL: killable when you aim at one, but killing villagers must never be a way to power up. The kill
// runs through the real damage path and the real kill bus into the ember accrual hook the game mounts.
describe('the NEUTRAL tier banks no Aspect power', () => {
  const Accrual = () => { useEmberAccrual(); return null; };
  beforeEach(() => {
    clearWorld();
    useGameStore.setState({ isDay: true, ember: 0 });
    render(<><CombatSystem /><Accrual /></>);
  });

  it('a Settler killed by day adds no ember, nor does a Husk an ally kills; one by the player adds half at night and all of it by day', () => {
    const settler = spawn({ id: 9201, type: 'villager', pos: [0, 0, -2] });
    GameMethods.damageMob(settler.id, 9999, 'physical', 'player');
    expect(settler.health).toBeLessThanOrEqual(0);
    expect(useGameStore.getState().ember, 'a Settler').toBe(0);
    const allyKill = spawn({ id: 9203, type: 'zombie', pos: [0, 0, -2] });
    GameMethods.damageMob(allyKill.id, 9999, 'physical', 'ally');
    expect(allyKill.health, 'SETUP: the ally did not kill the Husk').toBeLessThanOrEqual(0);
    expect(useGameStore.getState().ember, 'an ally\'s kill banked ember').toBe(0);
    useGameStore.setState({ isDay: false });
    const night = spawn({ id: 9204, type: 'zombie', pos: [0, 0, -3] });
    GameMethods.damageMob(night.id, 9999, 'physical', 'player');
    expect(night.health, 'SETUP: the night Husk did not die').toBeLessThanOrEqual(0);
    expect(useGameStore.getState().ember, 'a night kill').toBe(8);
    useGameStore.setState({ isDay: true, ember: 0 });
    const day = spawn({ id: 9205, type: 'zombie', pos: [0, 0, -4] });
    GameMethods.damageMob(day.id, 9999, 'physical', 'player');
    expect(useGameStore.getState().ember, 'the same instrument cannot see a day kill, so the zero above proves nothing').toBe(16);
  });

  it('a Settler kill drops no XP; a Husk or a Boar kill drops its whole declared worth', () => {
    const orbXP = () => ecs.entities.filter((e) => e.isXPOrb).reduce((sum, e) => sum + e.amount, 0);
    const killFor = (id, type, pos) => {
      const e = spawn({ id, type, pos });
      const before = orbXP();
      GameMethods.damageMob(e.id, 9999, 'physical', 'player');
      expect(e.health, `the ${type} did not die — nothing below is about a kill`).toBeLessThanOrEqual(0);
      return orbXP() - before;
    };
    expect(killFor(9203, 'villager', [0, 0, -2]), 'killing a Settler dropped XP').toBe(0);
    // Presence, same instrument: a hostile, and hunted livestock, still pay what the table declares.
    expect(killFor(9204, 'zombie', [0, 0, -3]), 'a Husk kill dropped less than its declared XP — the orb path is dead')
      .toBeGreaterThanOrEqual(MOB_TYPES.zombie.xp);
    expect(killFor(9205, 'pig', [1, 0, -3]), 'a Boar kill dropped less than its declared XP')
      .toBeGreaterThanOrEqual(MOB_TYPES.pig.xp);
  });

  it('a creature that turned on whoever struck it pays coins by its XP; one felled at a blow, and a Boar, pay none', () => {
    registerCreatureTypes();
    const coins = () => ecs.entities.filter((e) => e.coin).reduce((sum, e) => sum + e.amount, 0);
    const purse = (id, type, blows) => {
      const e = spawn({ id, type, pos: [0, 0, -2] }), before = coins();
      for (let i = 0; i < blows; i++) GameMethods.damageMob(e.id, Math.ceil(e.maxHealth / blows), 'physical', 'player');
      expect(e.health, `SETUP: the ${type} did not die`).toBeLessThanOrEqual(0);
      return coins() - before;
    };
    expect(purse(9206, 'zombie', 1)).toBe(3);
    expect(purse(9207, 'orrery', 4), 'a legendary').toBe(Math.round(MOB_TYPES.orrery.xp / 9));
    expect([purse(9208, 'orrery', 1), purse(9209, 'pig', 4)]).toEqual([0, 0]);
  });
});

describe('fire that burns on is no blow', () => {
  it('hurts and kills, but neither flashes nor pushes', () => {
    clearWorld();
    render(<CombatSystem />);
    const e = spawn({ id: 9100, type: 'zombie', health: 40, maxHealth: 40, pos: [3, 0, 3] });
    GameMethods.damageMob(9100, 5, 'fireball', 'player-dot', true);
    expect([e.health, e.lastHit, e.knockback]).toEqual([35, 0, null]);
    GameMethods.damageMob(9100, 5, 'fireball', 'player-dot');
    expect(e.health).toBe(30);
    expect(e.lastHit).toBeGreaterThan(0);
    GameMethods.damageMob(9100, 50, 'fireball', 'player-dot', true);
    expect(e.dyingUntil).toBeGreaterThan(0);
  });
});
