// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest';
import { twoFriends } from '../_support/friendsInMissions.js';
import { HARDEST } from '../../src/game/traits.ts';

/** What a friend's page that someone has changed can do to the host with monsters. */
let g, hurt;
beforeEach(async () => {
  g = await twoFriends();
  hurt = [];
  g.host.store.setState({ damagePlayer: (...a) => hurt.push(a) });
}, 60000);
afterEach(() => g.stop());

const mob = (id, more = {}, y = 'zombie') => ({ id, y, f: { maxHealth: 100, speed: 2, damage: 10, passive: false, ...more } });

it('a blow lands only from a monster that is there, near, and no harder than it hits', () => {
  for (let i = 0; i < 20; i++) g.send({ t: 'strike', id: 1000100 + i, to: 0, y: 'leap', d: 500, p: [0, 40, 0] });
  g.run(300);
  expect(hurt).toEqual([]);

  g.guest.stand(90, 31, 0);
  g.guest.mob('zombie', 1000001, 88, 0);
  g.run(1000);
  for (const y of ['melee', 'leap']) g.send({ t: 'strike', id: 1000001, to: 0, y, d: 500, p: [0, 40, 0] });
  g.run(300);
  expect(hurt, 'one 88 m away').toEqual([]);

  g.host.stand(85, 40, 0);
  g.guest.stand(86, 40, 0);
  g.run(100);
  g.send({ t: 'strike', id: 1000001, to: 0, y: 'melee', d: 500, p: [88, 40, 0] });
  g.run(100);
  expect(hurt).toHaveLength(1);
  expect(hurt[0][0]).toBe(10 * HARDEST);
});

it('an arrow flies only from an archer that is there, and hits as hard as it does', () => {
  const flown = [];
  g.host.store.setState({ spawnEnemyProjectile: (from, to, { damage }) => flown.push(damage) });
  g.send({ t: 'arrow', p: [3, 40, 0], q: [0, 40, 0], o: 1000200, d: 500 });
  g.guest.stand(90, 31, 0);
  g.guest.mob('skeleton', 1000002, 88, 0);
  g.run(1000);
  g.send({ t: 'arrow', p: [3, 40, 0], q: [0, 40, 0], o: 1000002, d: 500 });
  g.run(300);
  expect(flown).toEqual([]);
  g.send({ t: 'arrow', p: [88, 31, 0], q: [0, 40, 0], o: 1000002, d: 500 });
  g.run(300);
  expect(flown).toEqual([15 * HARDEST]);
});

it('a mark on the ground comes only from a monster that is there, and burns no hotter than it hits', () => {
  g.guest.stand(90, 31, 0);
  g.guest.mob('moss_brute', 1000003, 88, 0);
  g.run(1000);
  const { damage } = g.host.mobsQuery.entities.find((e) => e.id === 1000003);
  const slam = (p, o) => g.send({ t: 'hazard', k: 'slam', p, r: 4, w: 900, d: 500, o, f: null, b: 500 });
  slam([3, 40, 0], 1000003);
  slam([88, 31, 0], 1000200);
  g.run(200);
  expect(g.host.hazards).toEqual([]);
  slam([88, 31, 0], 1000003);
  g.run(200);
  expect(g.host.hazards.map((h) => [h.x, h.damage])).toEqual([[88, damage * HARDEST]]);
});

it('brings so many monsters and no more, whoever is made to run them, and none stronger than its kind', () => {
  for (let i = 0; i < 600; i++) {
    const m = mob(1000100 + i, { maxHealth: 60000, damage: 500, speed: 20 }), p = [30, 40, i % 40];
    if (i % 2) g.send({ t: 'mob', o: 1, m, p });
    g.send({ t: 'give', to: 0, m, p, r: 0, h: 60000, a: true, w: 0 });
    if (i % 5 === 0) g.run(32);
  }
  g.run(500);
  const here = [...g.host.mobsQuery.entities];
  expect(here.length).toBeGreaterThan(20);
  expect(here.every((e) => e.id % 2), 'one handed over that was never told of').toBe(true);
  expect(here.length).toBeLessThanOrEqual(120);
  for (const e of here) {
    expect(e.health).toBeLessThanOrEqual(800);
    expect(e.damage).toBeLessThanOrEqual(20);
    expect(e.speed).toBeLessThanOrEqual(6);
  }
  // One that dies makes room for another.
  g.host.ecs.remove(here[0]);
  g.send({ t: 'mob', o: 1, m: mob(1002000), p: [30, 40, 0] });
  g.send({ t: 'give', to: 0, m: mob(1002000), p: [30, 40, 0], r: 0, h: 100, a: true, w: 0 });
  g.run(300);
  expect(g.host.mobsQuery.entities.some((e) => e.id === 1002000)).toBe(true);
});

it('a creature this page has not met yet is as strong as its kind, once that is known', () => {
  g.send({ t: 'mob', m: mob(1000400, { maxHealth: 60000, speed: 3, damage: 18 }, 'latecomer'), p: [5, 40, 0] });
  g.run(300);
  g.host.kinds.latecomer = { ...g.host.kinds.zombie, health: 200, speed: 3, damage: 18 };
  g.run(300);
  expect(g.host.mobsQuery.entities.find((e) => e.id === 1000400)).toMatchObject({ health: 200, maxHealth: 200, speed: 3, damage: 18 });
});

it('makes no guardian, and one the host lent comes back as strong as it was', () => {
  g.send({ t: 'mob', m: mob(1000300, { mission: 'bell', warden: true, crusted: true }), p: [5, 40, 0] });
  g.run(300);
  const fake = g.host.mobsQuery.entities.find((e) => e.id === 1000300);
  for (const k of ['mission', 'warden', 'crusted']) expect(fake, k).not.toHaveProperty(k);

  g.guest.stand(150, 31, 0);
  const lent = g.host.mob('zombie', 9, 148, 0, { mission: 'another', keeper: true, crusted: true, maxHealth: 5000, health: 4000 });
  g.run(1500);
  expect(lent.remote).toBe(true);
  g.host.stand(150, 40, 0);
  g.run(1500);
  expect(lent.remote).toBeUndefined();
  expect(lent).toMatchObject({ mission: 'another', keeper: true, crusted: true, maxHealth: 5000, health: 4000 });
});

it('breaks no chest that holds something, by its cell\'s name or by another for the same cell', () => {
  const ground = [];
  g.host.store.setState({
    terrainWorker: { postMessage: (m) => { if (m.type === 'friend_edits') ground.push(...m.payload.cells); } },
    worldBlocks: new Map([['3_52_4', 7], ['5_52_4', 7]]), chests: new Map([['3_52_4', { inventory: { Diamond: 5 }, name: 'Wooden Chest' }]]),
  });
  g.host.stand(0, 53, 0);
  g.guest.stand(1, 53, 0);
  g.run(300);
  ground.length = 0;
  g.send({ t: 'dig', c: [['3_52_4', 0], ['03_52_4', 0], ['3_052_4', 0], ['5_52_4', 0]] });
  g.run(300);
  expect(ground, 'only the block beside it').toEqual([[5, 52, 4, 0]]);
  expect([...g.host.store.getState().worldBlocks]).toEqual([['3_52_4', 7], ['5_52_4', 0]]);
});

it('takes away no lord, no guardian and no lamp of a lord\'s, by binding it or by lifting it', () => {
  const near = [['zombie', { missionLord: 'stone', elite: 'captain' }], ['zombie', { mission: 'another', keeper: true }], ['zombie', { mission: 'lord', missionLamp: true, isStatic: true }]];
  const all = near.map(([type, more], i) => g.host.mob(type, 20 + i, 4 + i, 0, { maxHealth: 5000, health: 5000, ...more }));
  g.guest.stand(6, 40, 0);
  g.run(500);
  for (const e of all) { g.send({ t: 'bound', id: e.id }); g.send({ t: 'take', id: e.id }); g.send({ t: 'gone', id: e.id }); }
  g.run(500);
  for (const e of all) { expect(e.health, e.mission ?? e.missionLord).toBe(5000); expect(g.host.mobsQuery.entities).toContain(e); expect(e.remote).toBeUndefined(); }
});

it('hears that the night let a monster go, however far from the host it runs it', () => {
  g.guest.stand(150, 31, 0);
  const e = g.host.mob('zombie', 30, 148, 0, { siegeRole: 'wave', siegeWave: 1, hunts: true, isAggro: true });
  g.run(1500);
  const there = () => g.guest.mobsQuery.entities.find((m) => m.id === 30);
  expect([e.remote, there()?.siegeRole], 'SETUP: the friend runs it').toEqual([true, 'wave']);
  for (const k of ['siegeRole', 'siegeWave', 'hunts']) delete e[k];
  e.letGo = true;
  g.run(1500);
  expect([there()?.siegeRole ?? null, there()?.letGo]).toEqual([null, true]);
});
