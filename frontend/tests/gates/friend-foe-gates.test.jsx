// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render, renderHook, act, cleanup } from '@testing-library/react';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../../src/ecs/world';
import { CombatSystem } from '../../src/systems/CombatSystem';
import { GameMethods } from '../../src/GameMethods';
import { makeNpcEntity } from '../../src/world/npcSpawn';
import { MOB_TYPES } from '../../src/game/mobTypes';
import { registerCreatureTypes } from '../../src/game/creatures';
import { isProtected, isHostile, canPlayerDamage } from '../../src/combat/targeting';
import { useGameStore } from '../../src/store/useGameStore';
import { SPARED_MS, isSpared, snareTakes } from '../../src/game/allegiance.ts';
import { stepSquad } from '../../src/game/squadAI.ts';
import { worldNow } from '../../src/game/worldClock.ts';
import { useEmberAccrual } from '../../src/world/accrualHooks';
import { useQuestSystem } from '../../src/quests/useQuestSystem';
import { EVENTS, on } from '../../src/game/eventBus.js';

// B1 — FRIEND/FOE. The 18-domain review's #1 CRITICAL: the player could permanently kill all four hub
// questgivers (merchant / smith / healer / guide) with 2.7 seconds of holding left-click, deleting
// trading, the Forge, healing and the entire quest chain for the rest of the run. There is no respawn.
//
// Root cause: hub NPCs carry `isMob: true` (to reuse the MobModel renderer + the minimap mirror) so they
// sit in `mobsQuery`. The AI tick gates them out with `!isStatic`. COMBAT NEVER DID.
//
// These gates drive the REAL CombatSystem seam with the REAL hub-NPC entity shape (`makeNpcEntity`) —
// not a mock — so they cannot drift away from what the game actually spawns.
//
// MUTATION-PROOF: drop the `canPlayerDamage` guard in CombatSystem's damageMob, or swap
// `damageableInCone` back to a bare `mobsQuery.entities.filter(isPointInCone)`, and these go RED.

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

// UNMOUNT BETWEEN TESTS. This suite rendered <CombatSystem> in a beforeEach and never tore it down, and
// RTL's own auto-cleanup is INACTIVE here: it registers only `if (typeof afterEach === 'function')`, and
// vitest.config.js sets no `globals` and no `setupFiles`, so that branch never runs. Six mounted trees
// accumulated in document.body across the file. Same shape as tests/gates/modal-a11y.test.jsx.
afterEach(cleanup);

describe('B1 friend/foe — the hub questgivers are not target practice', () => {
  beforeEach(() => {
    expect(document.body.childElementCount, 'a previous test left a mounted React tree behind').toBe(0);
    clearWorld();
    render(<CombatSystem />);
  });

  it('the REAL hub NPC entity is in mobsQuery — this is the trap, and it is intended', () => {
    const npc = ecs.add(makeNpcEntity({ role: 'merchant', name: 'Bram the Trader', glyph: 'B', color: '#c9a86a' }, 9001, 0));
    // If this ever becomes false the renderer/minimap break. The NPC MUST stay a "mob" for rendering —
    // which is exactly why the protection has to live in the damage path, not in the query.
    expect(mobsQuery.entities).toContain(npc);
    expect(isProtected(npc)).toBe(true);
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

describe('a wild one that could be bound', () => {
  beforeAll(() => { registerCreatureTypes(); });
  beforeEach(() => { clearWorld(); render(<CombatSystem />); useGameStore.setState({ binds: 2 }); });
  afterEach(() => useGameStore.setState({ binds: 0 }));

  it.each(['cow', 'coilet'])('%s: no sword is too good, no friend too eager: the first blow leaves it weak, the squad leaves it to the player for a while, and it can be bound', (type) => {
    const e = spawn({ id: 9101, type });
    GameMethods.damageMob(9101, 999, 'physical', 'player');
    expect(snareTakes(e), 'one blow took it from healthy to dead, or left it too strong').toBe(true);
    GameMethods.damageMob(9101, 999, 'physical', 'ally');
    GameMethods.damageMob(9101, 999, 'fireball', 'player-dot', true);
    expect(e.health, 'the squad or the fire took the catch').toBe(1);
    expect(stepSquad([{ id: 1, type: 'zombie', position: { x: 1, y: 0, z: 0 } }], [e], { x: 0, z: 0 }, 10, true, { spares: (foe) => isSpared(foe, worldNow(), null) }).attacks).toEqual([]);
    e.ripeAt = worldNow() - SPARED_MS;
    expect(isSpared(e, worldNow(), null), 'they stand by for ever').toBe(false);
    expect(GameMethods.captureMob(9101), 'the thread would not take it').toBe(e);
    ecs.remove(e);
  });

  it('is only what lives in the wild, and only for who can bind: a husk falls to one good blow, and so does an ox before level 4', () => {
    const husk = spawn({ id: 9102, type: 'zombie' });
    GameMethods.damageMob(9102, 999, 'physical', 'player');
    expect(husk.health).toBeLessThanOrEqual(0);
    useGameStore.setState({ binds: 0 });
    const ox = spawn({ id: 9103, type: 'cow' });
    GameMethods.damageMob(9103, 999, 'physical', 'player');
    expect(ox.health).toBeLessThanOrEqual(0);
  });
});

describe('B1 friend/foe — auto-targeters may not pick their own victims', () => {
  it('the auto-target predicate is the one that draws the line', () => {
    expect(isHostile({ id: 1, passive: false })).toBe(true);
    expect(isHostile({ id: 2, passive: true })).toBe(false);               // livestock
    expect(isHostile({ id: 3, passive: true, isNPC: true })).toBe(false);  // questgiver
  });

  it('a PROTECTED-but-hostile entity is still refused — the guard is isNPC, not "passive" luck', () => {
    // The questgivers happen to be `passive: true`, so a `!passive` filter excludes them BY ACCIDENT.
    // This pins the real rule: protection comes from isNPC. Delete `isProtected` from `isHostile` and
    // this goes red while every other test stays green.
    expect(isHostile({ id: 9, passive: false, isNPC: true })).toBe(false);
    expect(canPlayerDamage({ id: 9, passive: false, isNPC: true })).toBe(false);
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

  it('a deliberate day kill of a Settler leaves every bank where it was; a Husk kill fills them', () => {
    const settler = spawn({ id: 9201, type: 'villager', pos: [0, 0, -2] });
    GameMethods.damageMob(settler.id, 9999, 'physical', 'player');
    expect(settler.health, 'the Settler did not die — nothing below is about a kill').toBeLessThanOrEqual(0);
    expect(useGameStore.getState().ember, 'killing a Settler banked Aspect power').toBe(0);

    // The same instrument, same frame of mind: a hostile day kill does bank, so a zero above is not a dead bus.
    const husk = spawn({ id: 9202, type: 'zombie', pos: [0, 0, -3] });
    GameMethods.damageMob(husk.id, 9999, 'physical', 'player');
    expect(husk.health).toBeLessThanOrEqual(0);
    expect(useGameStore.getState().ember, 'a Husk kill banked no ember — the accrual path is dead').toBeGreaterThan(0);
  });

  // EMBER (DECISIONS 2026-10-28 W1-H item 5): bank by day, by your own hand. The same Husk kill through the same bus,
  // made by an ally, or made by the player at night, adds nothing; the day kill above is the presence it is read against.
  it('a Husk kill by an ally adds no ember, one by the player at night half, by day all of it', () => {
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

  it('a captain you fought is your kill, whoever strikes last; one you never touched is not', () => {
    const killers = [];
    const off = on(EVENTS.mobKill, (_type, _at, source) => killers.push(source));
    for (const [id, touched] of [[9206, true], [9207, false]]) {
      const captain = spawn({ id, type: 'zombie', pos: [0, 0, -2], elite: 'captain' });
      if (touched) GameMethods.damageMob(id, 1, 'physical', 'player');
      GameMethods.damageMob(id, 9999, 'physical', 'ally');
      expect(captain.health, 'SETUP: the ally did not kill it').toBeLessThanOrEqual(0);
    }
    off();
    expect(killers).toEqual(['player', 'ally']);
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

// The XP a kill drops, the kill-quest credit it earns and the kill it counts all read one value, the worth the mob's
// TYPE declares. A mob carrying its own `xp` field cannot split them: here a Settler carries 40 and a Husk carries 0,
// and every channel follows the type.
describe('a kill pays XP and earns kill credit from one reading', () => {
  beforeEach(() => {
    clearWorld();
    useGameStore.setState({ questState: { quests: [
      { id: 'hunter', title: 'Hunter', type: 'kill', target: 50, progress: 0, completed: false, claimed: false },
    ], completedQuestIds: [] } });
    render(<CombatSystem />);
  });

  it('a Settler carrying xp 40 pays and counts nothing; a Husk carrying xp 0 pays its declared worth and counts', () => {
    const { result } = renderHook(() => useQuestSystem());
    const orbXP = () => ecs.entities.filter((e) => e.isXPOrb).reduce((sum, e) => sum + e.amount, 0);
    const killOne = (id, type, ownXP, pos) => {
      const e = spawn({ id, type, xp: ownXP, pos });
      const before = orbXP();
      act(() => { GameMethods.damageMob(e.id, 9999, 'physical', 'player'); });
      expect(e.health, `the ${type} did not die — nothing below is about a kill`).toBeLessThanOrEqual(0);
      const hunter = result.current.quests.find((q) => q.id === 'hunter');
      return { xp: orbXP() - before, kills: result.current.stats.kills, credit: hunter.progress };
    };
    expect(killOne(9301, 'villager', 40, [0, 0, -2]), 'a Settler paid or counted through a field on the entity')
      .toEqual({ xp: 0, kills: 0, credit: 0 });
    const husk = killOne(9302, 'zombie', 0, [0, 0, -3]);
    expect(husk.kills, 'the Husk kill was not counted — the kill bus never reached the quest system').toBe(1);
    expect(husk.credit, 'the Husk kill earned no quest credit').toBe(1);
    expect(husk.xp, 'the Husk paid what its entity field says, not what its type declares')
      .toBeGreaterThanOrEqual(MOB_TYPES.zombie.xp);
  });
});

// Every tick of fire used to land as a blow does: the monster flashed white, was pushed off and cried out, and a real cut among the ticks was lost.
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
