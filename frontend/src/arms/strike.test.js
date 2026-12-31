// The blows themselves, through the real store, the real mob list and a damage path that only takes health off.
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../ecs/world';
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { damageableInCone } from '../combat/targeting.js';
import { isPointInCone } from '../combat/cone.js';
import { bossCombat } from '../game/bossCombat.js';
import { net } from '../net/role.js';
import { worldNow } from '../game/worldClock.js';
import { isFrozen, shatter } from '../game/frost.js';
import { weaponMoves, ALL_WEAPONS } from '../game/weapons.js';
import { G, builtLand, hut } from '../../tests/_support/builtLand.js';
import { bladeSwings, blowsOf, landNova, landStrike } from './strike.js';
import { fightLine } from '../audio/fightLine.ts';
import { flights, resetArms, stepArms, throwShards } from './armsWorld.js';

const camera = { getWorldDirection: (v) => v.set(0, 0, -1), position: new THREE.Vector3(0, 1, 0) };
const body = { translation: () => ({ x: 0, y: 1, z: 0 }) };
const env = (reach = 100) => ({ camera, body, wallAt: (_d, r) => Math.min(r, reach) });
let id = 0;
const stand = (x, z, extra) => ecs.add({ id: ++id, isMob: true, type: 'zombie', health: 100, maxHealth: 100, position: new THREE.Vector3(x, 1, z), ...extra });
const swing = (name, { heavy = false, step = 1, dealt = 20 } = {}) => {
  const moves = weaponMoves(name);
  return { moves, shape: moves.shapes[heavy ? 1 : step], heavy: heavy ? moves.heavy : null, dealt, isCrit: false, sparkType: 'physical', last: true };
};
const hurt = () => mobsQuery.entities.filter((e) => e.health < e.maxHealth);

beforeEach(() => {
  resetArms();
  GameMethods.checkMobsInMeleeCone = (p, d, r, a) => damageableInCone(mobsQuery.entities, p, d, r, a, useGameStore.getState().getMobFloor);
  GameMethods.damageMob = (mobId, damage) => {
    const e = mobsQuery.entities.find((m) => m.id === mobId);
    if (!e || e.health <= 0) return null;
    if (isFrozen(e, worldNow())) { e.health -= shatter(e, damage); throwShards(e.position, e.maxHealth, () => true); } else e.health -= damage;
    return e;
  };
  useGameStore.setState({ frostCharge: 0, bossActive: false });
});
afterEach(() => {
  for (const e of [...mobsQuery.entities]) ecs.remove(e);
  delete GameMethods.damageMob;
  delete GameMethods.checkMobsInMeleeCone;
});

describe('each kind of weapon reaches its own way', () => {
  it('a spear strikes past a sword, in a narrower line', () => {
    const far = stand(0, -6.2);
    const side = stand(1.9, -2.6);
    landStrike(swing('Militia Sword'), env());
    expect(hurt()).toEqual([side]);
    side.health = 100;
    landStrike(swing('Hunting Spear'), env());
    expect(hurt()).toEqual([far]);
  });

  it('a beast\'s blow, a rider\'s and a swimmer\'s break a crate open too, and the hero\'s own blade does it once', () => {
    const at = vi.fn(); GameMethods.strikeCrates = at;
    onTestFinished(() => { delete GameMethods.strikeCrates; });
    landStrike(swing(null), env());
    expect(at.mock.calls).toEqual([[0, 0, expect.closeTo(Math.PI, 5)]].map(([x, z, yaw]) => [expect.closeTo(x, 5), expect.closeTo(z, 5), yaw]));
    bladeSwings(swing('Militia Sword'), env());
    expect(at).toHaveBeenCalledTimes(1);
  });

  it('a beast\'s blow sounds on each it meets, with the last breath of the one it kills', () => {
    const [near, weak] = [stand(0, -2), stand(0.6, -2.4, { health: 5 })], heard = [];
    fightLine.hear = { strikes: (type, at, killed) => { heard.push([at[0], killed]); } };
    try { landStrike({ ...swing(null), sparkType: 'arcane' }, env()); } finally { fightLine.hear = null; }
    expect(heard.sort()).toEqual([[near.position.x, false], [weak.position.x, true]]);
  });

  it('a great sword held spins through what stands behind', () => {
    stand(0, -3); stand(0, 3); stand(-3, 0);
    landStrike(swing('Gravecleaver', { heavy: true }), env());
    expect(hurt()).toHaveLength(3);
  });

  it('a spear held goes through the whole line', () => {
    stand(0, -2); stand(0.2, -6); stand(-0.2, -10); stand(4, -6);
    landStrike(swing('Hunting Spear', { heavy: true }), env());
    expect(hurt()).toHaveLength(3);
  });

  it('a hammer lands when its weight does, and staggers', () => {
    const e = stand(0, -2.5);
    expect(blowsOf(swing("Mason's Maul"))[0].at).toBeGreaterThan(100);
    landStrike(swing("Mason's Maul"), env());
    expect(e.staggerUntil).toBeGreaterThan(worldNow());
  });

  it('knives held are a flurry, the last blow the one that staggers', () => {
    const e = stand(0, -1.2, { health: 1000, maxHealth: 1000 }), staggers = [];
    for (const { s } of blowsOf(swing('Twin Knives', { heavy: true }))) { e.staggerUntil = 0; landStrike(s, env()); staggers.push(e.staggerUntil > worldNow()); }
    expect(e.health, 'SETUP: the knives met nobody').toBeLessThan(1000);
    expect(staggers).toEqual([false, false, false, false, true]);
  });

  it('a thrown axe hits on the way out and again on the way back, and stops at a wall', () => {
    const e = stand(0, -8, { health: 1000, maxHealth: 1000 });
    const beyond = stand(0, -12.5);
    landStrike(swing('Wood Axe', { heavy: true }), env(9));
    expect(flights).toHaveLength(1);
    for (let i = 0; i < 200 && flights.length; i++) stepArms(1 / 60, { x: 0, y: 1, z: 0 });
    expect(flights).toHaveLength(0);
    expect(1000 - e.health).toBe(2 * Math.round(20 * weaponMoves('Wood Axe').heavy.mult));
    expect(beyond.health).toBe(100);
  });

  it('a thrown axe is heard in the hand it comes back to, wherever that has gone meanwhile', () => {
    const heard = [], was = useGameStore.getState().playSpatialSound;
    useGameStore.setState({ playSpatialSound: (name, at) => heard.push([name, ...at]) });
    landStrike(swing('Wood Axe', { heavy: true }), env());
    for (let i = 0; i < 300 && flights.length; i++) stepArms(1 / 60, { x: 0, y: 1, z: 15 });
    useGameStore.setState({ playSpatialSound: was });
    expect(heard.filter(([name]) => name === 'pickup')).toEqual([['pickup', 0, 1, 15]]);
  });
});

describe('a wall stops every weapon', () => {
  afterEach(() => { useGameStore.setState({ getMobFloor: null }); bossCombat.active = false; });
  /** Every weapon, swung and thrown with its full charge from against the north wall: the ones that hurt what stands outside it. */
  const through = (ground) => {
    useGameStore.setState({ getMobFloor: ground.floorAt });
    const body = { translation: () => ({ x: 0.5, y: G + 0.95, z: -0.55 }) };
    const hit = [];
    for (const { name } of ALL_WEAPONS) {
      for (const heavy of [false, true]) {
        const e = ecs.add({ id: ++id, isMob: true, type: 'zombie', health: 1000, maxHealth: 1000, position: new THREE.Vector3(0.6, G + 0.5, -2.6) });
        for (const { s } of blowsOf(swing(name, { heavy }))) landStrike(s, { camera, body, wallAt: () => 1 });
        for (let i = 0; i < 200 && flights.length; i++) stepArms(1 / 60, body.translation(), ground.floorAt);
        if (e.health < 1000) hit.push(`${name}${heavy ? ' held' : ''}`);
        ecs.remove(e);
      }
    }
    return hit;
  };
  it('from inside a sealed room none of them reaches what stands outside, and all of them do in the open', () => {
    expect(ALL_WEAPONS.length).toBeGreaterThan(16);
    expect(through(builtLand())).toHaveLength(ALL_WEAPONS.length * 2);
    expect(through(builtLand(hut()))).toEqual([]);
  });
  it('nor does chain lightning leap through it', () => {
    const chainName = ALL_WEAPONS.find((w) => w.art === 'chain').name;
    const far = (ground) => {
      useGameStore.setState({ getMobFloor: ground.floorAt });
      const at = (x, z) => ecs.add({ id: ++id, isMob: true, type: 'zombie', health: 1000, maxHealth: 1000, position: new THREE.Vector3(x, G + 0.5, z) });
      const near = at(0.5, -0.9), next = at(0.6, -3.4);
      landStrike(swing(chainName, { heavy: true }), { camera, body: { translation: () => ({ x: 0.5, y: G + 0.95, z: 1.2 }) }, wallAt: () => 1 });
      expect(near.health, 'SETUP: the blow itself missed').toBeLessThan(1000);
      ecs.remove(near); ecs.remove(next);
      return next.health < 1000;
    };
    expect(far(builtLand())).toBe(true);
    expect(far(builtLand(hut()))).toBe(false);
  });
  it('nor a blow at the dragon', () => {
    let dealt = 0;
    const land = (ground) => {
      dealt = 0;
      Object.assign(bossCombat, { active: true, health: 500 });
      bossCombat.position.x = 0.5; bossCombat.position.y = G + 1.4; bossCombat.position.z = -3.4;
      for (const p of bossCombat.hitPoints) Object.assign(p, bossCombat.position);
      useGameStore.setState({ getMobFloor: ground.floorAt, bossActive: true, getBossPosition: () => [0.5, G + 1.4, -3.4], damageBoss: (n) => { dealt += n; } });
      landStrike(swing('Hunting Spear'), { camera, body: { translation: () => ({ x: 0.5, y: G + 0.95, z: -0.55 }) }, wallAt: () => 1 });
      return dealt > 0;
    };
    expect(land(builtLand())).toBe(true);
    expect(land(builtLand(hut({ high: 3 })))).toBe(false);
  });
  it('nor does old stone, which is no ground: no weapon hurts the dragon through it, however long the frames, and every one does past its edge', () => {
    let dealt = 0, stone = true;
    // A slab as thin as a sheet, two metres before the hero, as the way to `b` crosses it.
    GameMethods.wallBetween = (a, b) => (stone && a.z > -2 && b.z <= -2 ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * ((a.z + 2) / (a.z - b.z)) : null);
    Object.assign(bossCombat, { active: true, health: 500 });
    Object.assign(bossCombat.position, { x: 0, y: 1.2, z: -3.4 });
    for (const p of bossCombat.hitPoints) Object.assign(p, bossCombat.position);
    useGameStore.setState({ bossActive: true, getBossPosition: () => [0, 1.2, -3.4], damageBoss: (n) => { dealt += n; } });
    const hurting = (frame) => ALL_WEAPONS.filter(({ name }) => {
      dealt = 0;
      for (const { s } of blowsOf(swing(name, { heavy: true }))) landStrike(s, env());
      for (let i = 0; i < 200 && flights.length; i++) stepArms(frame, body.translation());
      useGameStore.setState({ frostCharge: 1 });
      if (name === 'Everfrost') landNova(swing(name, { heavy: true }), env());
      useGameStore.setState({ frostCharge: 0 });
      return dealt > 0;
    }).map((w) => w.name);
    try {
      expect([hurting(1 / 60), hurting(1 / 8)]).toEqual([[], []]);
      stone = false;
      expect(hurting(1 / 60)).toEqual(ALL_WEAPONS.map((w) => w.name));
    } finally { delete GameMethods.wallBetween; }
  });
});

describe('every heavy reaches more than monsters', () => {
  const HEAVIES = ['Militia Sword', 'Twin Knives', 'Hunting Spear', 'Wood Axe', 'Gravecleaver', "Mason's Maul"];
  afterEach(() => { GameMethods.mission = null; net.swing = null; });

  // A thrown axe left before it was asked, so the bell's Toll and the shrine's flash never came with an axe in hand.
  it('and answers the blow that lets a full Everfrost\'s cold go, before the frost has anyone', () => {
    const near = stand(0, -3), asked = [];
    GameMethods.mission = { swing: (_at, _dir, heavy) => { asked.push([heavy, isFrozen(near, worldNow())]); return false; } };
    useGameStore.setState({ frostCharge: 1 });
    landNova(swing('Everfrost', { heavy: true }), env());
    expect(asked).toEqual([[true, false]]);
    expect(isFrozen(near, worldNow())).toBe(true);
  });
  it('the power a mission gave answers it, whatever the weapon', () => {
    const asked = [];
    GameMethods.mission = { swing: (_at, _dir, heavy) => { asked.push(heavy); return false; } };
    for (const name of HEAVIES) landStrike(swing(name, { heavy: true }), env());
    expect(asked).toEqual(HEAVIES.map(() => true));
  });

  // A spear's line and a hammer's ring were asked as a cone of no width, so neither ever touched a friend.
  it('and in a friendly battle it lands on a friend who stands in front', () => {
    const friend = { x: 0.3, y: 1, z: -3 };
    const hits = HEAVIES.filter((name) => {
      let hit = false;
      net.swing = (at, dir, reach, arc, kind) => (hit = kind === 'heavy' && isPointInCone(at, dir, friend, reach, arc));
      landStrike(swing(name, { heavy: true }), env());
      return hit;
    });
    expect(hits).toEqual(HEAVIES);
  });
});

describe('Everfrost', () => {
  it('gathers its charge from blows that land on monsters, not on air or a pig', () => {
    landStrike(swing('Everfrost'), env());
    stand(0, -2, { passive: true });
    landStrike(swing('Everfrost'), env());
    expect(useGameStore.getState().frostCharge).toBe(0);
    stand(0, -2);
    landStrike(swing('Everfrost'), env());
    expect(useGameStore.getState().frostCharge).toBeGreaterThan(0.05);
  });

  it('freezes everything near, the giant twice as far, and spends the charge', () => {
    useGameStore.setState({ frostCharge: 1 });
    const near = stand(5, 5), far = stand(0, 20);
    landNova(swing('Everfrost', { heavy: true }), env());
    expect([near, far].map((e) => isFrozen(e, worldNow()))).toEqual([true, false]);
    expect(useGameStore.getState().frostCharge).toBe(0);
    landNova(swing('Giant Everfrost', { heavy: true }), env());
    expect(isFrozen(far, worldNow())).toBe(true);
  });

  it('one hit then breaks the crowd, one after another', () => {
    const crowd = [stand(0, -2), stand(0, -5), stand(0, -8), stand(0, -11)];
    landNova(swing('Everfrost', { heavy: true }), env());
    landStrike(swing('Everfrost'), env());
    expect(crowd.filter((e) => e.health <= 0)).toHaveLength(1);
    const t0 = worldNow();
    while (worldNow() - t0 < 900) stepArms(1 / 60, { x: 0, y: 1, z: 0 });
    expect(crowd.filter((e) => e.health <= 0)).toHaveLength(4);
  });
});
