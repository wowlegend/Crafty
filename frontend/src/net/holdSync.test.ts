import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ecs } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { shatter } from '../game/frost.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { GameMethods } from '../GameMethods.ts';
import { tickWorldClock, worldNow } from '../game/worldClock.ts';
import * as THREE from 'three';
import { createHoldSync, type Held } from './holdSync.ts';
import { setFriends } from './players.ts';
import { hang, stepBodies } from '../powers/bodies.ts';
import type { World } from '../powers/states.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Message } from './messages.ts';
import { net } from './role.ts';

const mobs: Mob[] = [];
let wall = 0; // the world's clock goes on from one test to the next, and never back
const husk = (id: number, remote = false) => { const e = mobEntity('zombie', id, new THREE.Vector3(id, 10, 0)); if (remote) e.remote = true; ecs.add(e); mobs.push(e); return e; };
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); for (const e of mobs.splice(0)) ecs.remove(e); delete GameMethods.powers; });

/** One browser's part of it. `far` are the mobs it has only heard of, `deaf` the players it does not heed. */
function side(others: number[], far: Record<number, { held?: Held | null }> = {}, deaf: number[] = []) {
  const out: { to: number; msg: Message }[] = [];
  const sync = createHoldSync({ find: (id) => mobs.find((e) => e.id === id) ?? null, record: (id) => far[id as number], heeds: (from) => !deaf.includes(from), hearers: () => others, send: (to, msg) => { out.push({ to, msg }); } });
  return { sync, out };
}

it('what a monster takes up here is told to everyone once, and again only when it ends or grows', () => {
  const { sync, out } = side([1, 2]), e = husk(7);
  sync.step(true);
  expect(out).toEqual([]);
  e.wetUntil = worldNow() + 14000;
  sync.step(false);
  expect(out).toEqual([1, 2].map((to) => ({ to, msg: { t: 'holds', id: 7, h: [0, 0, 14000, 0, 0, 0], z: 1, i: 1, f: null } })));
  sync.step(false);
  sync.step(true);
  expect(out).toHaveLength(2);
  e.wetUntil = 0;
  sync.step(false);
  expect(out.slice(2).map((m) => m.msg)).toEqual([1, 2].map(() => ({ t: 'holds', id: 7, h: [0, 0, 0, 0, 0, 0], z: 1, i: 1, f: null })));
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

it('what friends do to a monster too far off to be drawn here goes on to the one who runs it, a throw with its way', () => {
  const far: Record<number, { held?: Held | null }> = { 20: {} };
  const { sync, out } = side([1, 2], far);
  sync.heard(1, { id: 20, h: [0, 0, 14000, 0, 2000, 0], z: 2, i: 1, f: null });
  sync.heard(1, { id: 20, h: [0, 0, 14000, 0, 0, 0], z: 2, i: 1, f: [1, 0, 2] });
  expect(out.map((m) => [m.to, m.msg])).toEqual([[2, { t: 'holds', id: 20, h: [0, 0, 14000, 0, 2000, 0], z: 2, i: 1, f: null }], [2, { t: 'holds', id: 20, h: [0, 0, 14000, 0, 0, 0], z: 2, i: 1, f: [1, 0, 2] }]]);
  // Drawn here at last, it is as wet as they left it, and whoever comes next hears so.
  const e = husk(20, true);
  sync.wear(e, far[20].held!);
  expect(Math.round(e.wetUntil! - worldNow())).toBe(14000);
  sync.greet(3, 20);
  expect(out.at(-1)).toEqual({ to: 3, msg: { t: 'holds', id: 20, h: [0, 0, 14000, 0, 0, 0], z: 2, i: 1, f: null } });
});

it('one that a friend throws is thrown the same way by the third player who runs it', () => {
  const { sync, out } = side([1, 2]);
  husk(21, true);
  sync.heard(1, { id: 21, h: [0, 0, 0, 0, 0, 0], z: 1, i: 1, f: [0, 1, 2] });
  expect(out).toEqual([{ to: 2, msg: { t: 'holds', id: 21, h: [0, 0, 0, 0, 0, 0], z: 1, i: 1, f: [0, 1, 2] } }]);
});

it('ice of a friend\'s breaks for as much as it does on their own screen', () => {
  const { sync } = side([1]), e = husk(22);
  sync.heard(1, { id: 22, h: [0, 0, 0, 3000, 0, 0], z: 1, i: 0.5, f: null });
  e.maxHealth = e.health = 300;
  expect(shatter(e, 10)).toBe(160);
});

it('the village\'s people take nothing up at a friend\'s word, nor any monster at the word of one who is nowhere near', () => {
  const { sync, out } = side([1, 2], {}, [2]), smith = husk(23), e = husk(24);
  smith.isStatic = true;
  sync.heard(1, { id: 23, h: [30000, 0, 0, 30000, 0, 0], z: 1, i: 1, f: null });
  sync.heard(2, { id: 24, h: [30000, 0, 0, 30000, 0, 0], z: 1, i: 1, f: null });
  expect([smith.burnUntil, smith.frozenUntil, e.burnUntil, e.frozenUntil].map((t) => t ?? 0)).toEqual([0, 0, 0, 0]);
  expect(out).toEqual([]);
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

it('a crowd that a page freezes and thaws, lights and puts out at every word turns twice a second at most, and the last word stands', () => {
  const { sync, out } = side([1, 2]), crowd = Array.from({ length: 5 }, (_, i) => husk(30 + i));
  const was = crowd.map(() => false), turns = crowd.map(() => 0);
  const see = () => crowd.forEach((e, i) => { const on = (e.frozenUntil ?? 0) > worldNow(); if (on !== was[i]) { turns[i] += 1; was[i] = on; } });
  for (let t = 0; t < 4000; t += 50) {
    const on = t % 100 === 0;
    for (const e of crowd) sync.heard(1, { id: e.id, h: on ? [5000, 0, 0, 5000, 0, 0] : [0, 0, 0, 0, 0, 0], z: 1, i: 1, f: null });
    see(); vi.advanceTimersByTime(50); tickWorldClock(wall += 50); sync.step(false); see();
  }
  for (const n of turns) { expect(n).toBeGreaterThan(3); expect(n).toBeLessThanOrEqual(9); }
  const told = out.filter((m) => m.to === 2 && m.msg.t === 'holds' && m.msg.id === 30).map((m) => (m.msg as { h: number[] }).h[3] > 0);
  expect(told.filter((on, i) => i > 0 && on !== told[i - 1]).length).toBeLessThanOrEqual(9);
  sync.heard(1, { id: 30, h: [0, 0, 0, 5000, 0, 0], z: 1, i: 1, f: null });
  pass(600, sync);
  expect(crowd[0].frozenUntil).toBeGreaterThan(worldNow() + 3000);
  expect(out.at(-1)!.msg).toMatchObject({ id: 30, h: [0, 0, 0, expect.any(Number), 0, 0] });
});

/** So long of the world. */
function pass(ms: number, sync: ReturnType<typeof side>['sync']) { for (let t = 0; t < ms; t += 50) { vi.advanceTimersByTime(50); tickWorldClock(wall += 50); sync.step(false); } }
const has = (e: Mob) => (['burnUntil', 'chargedUntil', 'wetUntil', 'frozenUntil'] as const).filter((k) => (e[k] ?? 0) > worldNow() + 500).join();

it('a fire that was put out and lit again too soon can still be put out', () => {
  const { sync } = side([1, 2]), e = husk(40), burn = (ms: number) => { sync.heard(1, { id: 40, h: [ms, 0, 0, 0, 0, 0], z: 1, i: 1, f: null }); pass(100, sync); };
  for (const ms of [9000, 0, 9500, 0]) burn(ms);
  pass(1000, sync);
  expect(has(e)).toBe('');
});

it('what two friends do to one monster while a word waits is all on it, and whoever lacks a part of it is told', () => {
  const { sync, out } = side([1, 2, 3]), e = husk(41), say = (from: number, h: number[], f: [number, number, number] | null = null) => sync.heard(from, { id: 41, h, z: 1, i: 1, f });
  say(1, [0, 0, 8000, 0, 0, 0]);
  pass(200, sync);
  say(1, [0, 0, 7800, 6000, 0, 0]); // ice, which waits, and which the second does not know of
  pass(100, sync);
  say(2, [0, 8000, 7700, 0, 0, 0]);
  expect(has(e)).toBe('wetUntil');
  out.length = 0;
  pass(500, sync);
  expect(has(e)).toBe('chargedUntil,wetUntil,frozenUntil');
  expect(out.map((m) => m.to)).toEqual([1, 2, 3]);
  // What the second then does that begins nothing is done at once, and takes nothing from what waits.
  say(1, [0, 0, 7000, 5000, 0, 0]);
  say(2, [0, 20000, 7000, 5000, 0, 0]);
  expect(e.chargedUntil! - worldNow()).toBeGreaterThan(19000);
  pass(600, sync);
  expect(e.chargedUntil! - worldNow(), 'and is the last word on that').toBeGreaterThan(19000);
});

it('one that is thrown while a word on it waits is thrown at once, and only once', () => {
  const flung = vi.fn();
  GameMethods.powers = { hung: vi.fn(), flung } as unknown as typeof GameMethods.powers;
  const { sync } = side([1, 2]), e = husk(42);
  sync.heard(1, { id: 42, h: [0, 0, 0, 0, 2700, 0], z: 1, i: 1, f: null });
  pass(100, sync);
  sync.heard(1, { id: 42, h: [0, 0, 0, 5000, 2600, 0], z: 1, i: 1, f: null });
  sync.heard(2, { id: 42, h: [0, 0, 0, 0, 0, 0], z: 1, i: 1, f: [1, 0, 2] });
  expect([flung.mock.calls.length, has(e)]).toEqual([1, '']);
  pass(600, sync);
  expect([flung.mock.calls.length, has(e), e.liftedUntil]).toEqual([1, 'frozenUntil', 0]);
});

it('one that a friend\'s blade throws up flies as high as by one\'s own, and is the void\'s again when the void lifts it after', () => {
  const store = useGameStore.getState(), nothing = { blow: () => 1, hurt() {} } as unknown as World;
  useGameStore.setState({ getMobFloor: () => 9.5, getMobGroundLevel: () => 9.5 } as never);
  GameMethods.powers = { hung: (e: Mob, ms: number) => { hang(e, ms, 'friend'); } } as unknown as typeof GameMethods.powers;
  const { sync: friend, out } = side([0]), { sync } = side([]), copy = husk(50, true), run = husk(51);
  /** How high it goes where it is run, once the friend has lifted their copy of it: by a blade, or by the void. */
  const lifts = (up: boolean) => {
    out.length = 0;
    if (hang(copy, 1900, 'player', up)) copy.liftedUntil = worldNow() + 1900;
    friend.step(false);
    sync.heard(1, { ...out.find(({ msg }) => msg.t === 'holds' && msg.id === copy.id)!.msg, id: run.id } as never);
    let top = 0;
    for (let i = 0; i < 90; i++) { vi.advanceTimersByTime(33); tickWorldClock(wall += 33); stepBodies(0.033, nothing); top = Math.max(top, run.position.y - 10); }
    return top;
  };
  expect(lifts(true)).toBeGreaterThan(2.7);
  expect(lifts(false)).toBeLessThan(2);
  expect(copy.thrownUp).toBe(false);
  useGameStore.setState({ getMobFloor: store.getMobFloor, getMobGroundLevel: store.getMobGroundLevel });
});
