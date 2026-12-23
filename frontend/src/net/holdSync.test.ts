import { afterEach, expect, it, vi } from 'vitest';
import { ecs } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { GameMethods } from '../GameMethods.ts';
import { worldNow } from '../game/worldClock.ts';
import * as THREE from 'three';
import { createHoldSync } from './holdSync.ts';
import { setFriends } from './players.ts';
import type { Message } from './messages.ts';
import { net } from './role.ts';

const mobs: Mob[] = [];
const husk = (id: number, remote = false) => { const e = mobEntity('zombie', id, new THREE.Vector3(id, 10, 0)); if (remote) e.remote = true; ecs.add(e); mobs.push(e); return e; };
afterEach(() => { for (const e of mobs.splice(0)) ecs.remove(e); delete GameMethods.powers; });

function side(others: number[]) {
  const out: { to: number; msg: Message }[] = [];
  const sync = createHoldSync({ find: (id) => mobs.find((e) => e.id === id) ?? null, hearers: (_e, from) => others.filter((o) => o !== from), send: (to, msg) => { out.push({ to, msg }); } });
  return { sync, out };
}

it('what a monster takes up here is told to everyone once, and again only when it ends or grows', () => {
  const { sync, out } = side([1, 2]), e = husk(7);
  sync.step(true);
  expect(out).toEqual([]);
  e.wetUntil = worldNow() + 14000;
  sync.step(false);
  expect(out).toEqual([1, 2].map((to) => ({ to, msg: { t: 'holds', id: 7, h: [0, 0, 14000, 0, 0, 0], z: 1, f: null } })));
  sync.step(false);
  sync.step(true);
  expect(out).toHaveLength(2);
  e.wetUntil = 0;
  sync.step(false);
  expect(out.slice(2).map((m) => m.msg)).toEqual([1, 2].map(() => ({ t: 'holds', id: 7, h: [0, 0, 0, 0, 0, 0], z: 1, f: null })));
});

it('a friend\'s charge is on it here, passed on to the others and not told back; their fire wounds only on their screen', () => {
  const { sync, out } = side([1, 2]), e = husk(8);
  sync.heard(1, { id: 8, h: [5000, 9000, 0, 0, 0, 0], z: 2, f: null });
  const left = e.chargedUntil! - worldNow(); // the clock has run on a little since
  expect(left).toBeGreaterThan(8500);
  expect(left).toBeLessThanOrEqual(9000);
  expect([e.stateSize, e.burnBy]).toEqual([2, 'friend']);
  expect(out.map((m) => m.to)).toEqual([2]);
  sync.step(true);
  expect(out).toHaveLength(1);
});

it('one that a friend lifts or throws is lifted and thrown by the browser that runs it, and by no other', () => {
  const hung = vi.fn(), flung = vi.fn();
  GameMethods.powers = { hung, flung } as unknown as typeof GameMethods.powers;
  const { sync } = side([1]), mine = husk(9), theirs = husk(10, true);
  for (const id of [9, 10]) sync.heard(1, { id, h: [0, 0, 0, 0, 2700, 0], z: 1, f: null });
  expect(hung.mock.calls).toEqual([[mine, 2700]]);
  for (const id of [9, 10]) sync.heard(1, { id, h: [0, 0, 0, 0, 0, 0], z: 1, f: [1, 0, 9] });
  expect(flung.mock.calls).toEqual([[mine, { x: 1, z: 0 }, 3]]);
  expect(theirs.liftedUntil).toBe(0);
});

it('a throw from here says which way', () => {
  const { sync, out } = side([0]), e = husk(11, true);
  e.liftedUntil = worldNow() + 2000;
  sync.step(false);
  net.throws!(e, { x: 0, z: -1 }, 2);
  expect(out.at(-1)!.msg).toMatchObject({ h: [0, 0, 0, 0, 0, 0], f: [0, -1, 2] });
  sync.stop();
  expect(net.throws).toBeNull();
});

it('words that are not a holding change nothing', () => {
  const { sync, out } = side([1, 2]), e = husk(12);
  for (const bad of [{ id: 12 }, { id: 12, h: [1, 2] }, { id: 12, h: ['x', 0, 0, 0, 0, 0] }, { id: 12, h: [-1, 0, 0, 0, 0, 0] }, { id: 999, h: [1, 0, 0, 0, 0, 0] }]) sync.heard(1, bad);
  expect(e.burnUntil ?? 0).toBe(0);
  expect(out).toEqual([]);
});

it("a friend's decoy stands where they stood, for whoever runs the monster", () => {
  const { sync } = side([2]), e = husk(20);
  setFriends([{ id: 1, self: false, alive: true, x: 7, y: 11, z: 3 }]);
  sync.heard(1, { id: 20, h: [0, 0, 0, 0, 0, 1500], z: 1, f: null });
  expect(e.lureAt).toEqual({ x: 7, y: 11, z: 3 });
  setFriends([]);
});
