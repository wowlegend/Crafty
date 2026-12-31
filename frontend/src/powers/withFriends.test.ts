// The powers with another player in the world: a friendly battle, and a monster the other's browser runs.
import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ecs } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { GameMethods } from '../GameMethods.ts';
import { deeds } from '../game/playerDeeds.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { worldNow } from '../game/worldClock.ts';
import { setActive } from '../input/inputState.ts';
import { setAway, setFriends } from '../net/players.ts';
import { net } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';
import { dropBodies, stepBodies } from './bodies.ts';
import { world } from './deeds.ts';
import { CAST, type Cast } from './elements.ts';
import { eye } from './eye.ts';
import { carryStep, clearSpells, hand, QUICK, press, release, spikes, stepFlights, stepHeld } from './spells.ts';
import { lightBlade } from './caster.ts';
import { circling } from '../arms/armsWorld.ts';
import { bearer, forget, shows, tellAgain, tells, theirs, type Told } from './mirror.ts';
import { clearFields, mantle, orbs, pillars, raise, stepFields, twisters, whirl } from './fields.ts';
import { coat } from './bondDeeds.ts';
import { build } from './build.ts';
import { NOTE } from './notes.ts';
import { CRATE_WEAPONS } from '../game/weapons.ts';
import { swingGreat } from './runes/steel.ts';
import { awaken, clearMoments } from './moments.ts';
import { aside, clearStage, flights, patches, runDue, show, WAKING } from './stage.ts';
import { clearLeft, left, makeSmall, stepLeft, stepSmall, WONDER_DEEDS } from './wonders.ts';
import { makeSunstone } from '../missions/sunstone.ts';
import { rung, theirFlash } from '../missions/thrown.ts';

const mobs: Mob[] = [], was = useGameStore.getState();
const feet = { x: 0, y: 0.9, z: 0 };
beforeEach(() => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(5000);
  eye.at.set(0, 1.6, 0); eye.dir.set(0, 0, -1); eye.hand.set(-0.3, 1.3, -0.7);
  setActive(true);
  useGameStore.setState({ isAlive: true, useMana: () => true, getMobFloor: () => 0, getMobGroundLevel: () => 0, playerRigidBodyRef: { current: { translation: () => feet } } } as never);
  GameMethods.carry = (() => {}) as typeof GameMethods.carry;
});
afterEach(() => {
  clearSpells(); dropBodies(); forget(); clearStage(); setFriends([], 0);
  for (const e of mobs.splice(0)) ecs.remove(e);
  net.boltHits = net.swing = net.takes = net.throws = null;
  delete GameMethods.carry;
  useGameStore.setState({ useMana: was.useMana, getMobFloor: was.getMobFloor, getMobGroundLevel: was.getMobGroundLevel, playerRigidBodyRef: was.playerRigidBodyRef });
  setActive(false);
  vi.useRealTimers();
});
/** The powers as PowersRig steps them. */
const pass = (ms: number) => { for (let t = 0; t < ms; t += 20) { vi.advanceTimersByTime(20); carryStep(); stepHeld(0.02); stepFlights(0.02); stepBodies(0.02, world); runDue(); } };
const husk = (z: number, more: Partial<Mob> = {}) => { const e = Object.assign(mobEntity('zombie', 900 + mobs.length, new THREE.Vector3(0, 0.5, z)), more); ecs.add(e); mobs.push(e); return e; };

it('every spell of the four elements, quick and great, counts on the friend they battle, once', () => {
  const rival = { x: 0, y: 1, z: -7 };
  let hits = 0;
  net.boltHits = (at: Point, r: number) => { const met = Math.hypot(at.x - rival.x, at.y - rival.y, at.z - rival.z) <= r; if (met) hits += 1; return met; };
  net.swing = (at, _dir, range) => { const met = Math.hypot(at.x - rival.x, at.z - rival.z) <= range; if (met) hits += 1; return met; };
  const cast = (el: Cast, ms: number) => { hits = 0; press(el); pass(ms); release(el); pass(2200); return hits; };
  expect(CAST.map((el) => cast(el, 40))).toEqual([1, 1, 1, 1]);
  // Held, the quick one goes first; the fire burns for as long as it is held.
  expect(cast('fire', 1400)).toBeGreaterThanOrEqual(3);
  expect(['frost', 'void'].map((el) => cast(el as Cast, 400))).toEqual([2, 2]);
  rival.z = -16; // where the bolt lands
  expect(cast('storm', 400)).toBe(2);
  rival.x = 9;
  expect(CAST.map((el) => cast(el, 40)), 'and not one that is out of the way').toEqual([0, 0, 0, 0]);
});

it('a friend sees the hand go up for each spell that leaves it, and for none that is refused', () => {
  const { casts } = deeds;
  press('fire'); release('fire'); pass(400);
  press('frost'); pass(500); release('frost'); // the quick one, and the ridge
  pass(400);
  expect(deeds.casts - casts).toBe(3);
  useGameStore.setState({ useMana: () => false });
  press('fire'); release('fire'); pass(400);
  expect(deeds.casts - casts).toBe(3);
});

/** A friend beside this player, and what this page tells theirs, each time it is asked. */
const FRIEND = 3;
function company() {
  const friend = { id: FRIEND, self: false, x: 2, y: 1.6, z: 2, yaw: 0, pitch: 0, alive: true };
  setFriends([friend]);
  tells(); // there is someone to tell from here on
  return friend;
}
/** `ms` of play, and every note told in it. */
const telling = (ms: number) => { const all: Told[] = []; for (let t = 0; t < ms; t += 60) { pass(60); const told = tells(); if (told) all.push(told); } return all; };
const of = (all: ReturnType<typeof telling>, kind: number) => all.flatMap((t) => t.a).filter((n) => n[0] === kind);

it('a friend is shown each spell, quick and great, once: what flies, the ice, the stream of fire, the bolt', () => {
  company();
  press('fire'); release('fire');
  let all = telling(2400);
  expect(of(all, NOTE.flight)).toHaveLength(1);
  expect(of(all, NOTE.picture).filter((n) => n[1] === 1), 'the ring of its burst: their own page makes it').toHaveLength(0);
  expect(of(all, NOTE.patch)).toHaveLength(1);
  press('frost'); pass(300); release('frost');
  all = telling(1500);
  expect(of(all, NOTE.spike).length).toBeGreaterThan(6);
  press('fire');
  all = telling(1800);
  expect(of(all, NOTE.held)).toEqual([[NOTE.held, 1, 1, 0, 0]]);
  release('fire');
  expect(of(telling(120), NOTE.held)).toEqual([[NOTE.held, 0]]);
  press('storm'); pass(300); release('storm');
  all = telling(600);
  expect(of(all, NOTE.picture).filter((n) => n[1] === 0).length, 'the bolt they became').toBeGreaterThan(0);
  expect(JSON.stringify(all).length, 'a storm step is small on the line').toBeLessThan(1500);
});

it('a friend knows that a Heart has woken by its light, and by no other', () => {
  company();
  show('arrive', 'storm', { x: 0, y: 0, z: 0 }, 520, WAKING.m); // a step that ends, or a fall
  shows(FRIEND, tells()!);
  expect(theirs.get(FRIEND)?.wokeAt ?? 0).toBe(0);
  useGameStore.setState({ ember: 100 });
  build.heart = 'blade';
  expect(awaken(), 'SETUP: it wakes').toBe(true);
  shows(FRIEND, tells()!);
  expect(theirs.get(FRIEND)?.wokeAt).toBe(performance.now());
  clearMoments();
});

it('what a friend told stands here as theirs, where they put it, harms nothing and goes when they do', () => {
  company();
  const hurts = vi.fn(() => ({}));
  GameMethods.damageMob = hurts as never;
  raise('storm', { x: 1.5, y: 0, z: -3 }, 5000, 2);
  QUICK.fire();
  Object.assign(mantle, { el: 'frost', until: performance.now() + 8000, n: 2 });
  orbs.push({ el: 'fire', since: 0, touched: new Map(), x: 0, y: 0, z: 0 });
  swingGreat('fire', 1);
  const told = tells()!;
  forget(); clearSpells(); pillars.length = orbs.length = 0; mantle.el = null; clearStage();
  hurts.mockClear();
  const e = husk(-6);
  shows(FRIEND, told);
  expect(pillars).toMatchObject([{ el: 'storm', x: 1.5, z: -3, theirs: FRIEND }]);
  expect(flights).toMatchObject([{ kind: 'ball', worth: 0, theirs: FRIEND }]);
  expect(theirs.get(FRIEND)).toMatchObject({ mantle: { el: 'frost' }, orbs: [{ el: 'fire' }], great: { el: 'fire', reach: 8 } });
  expect(bearer(FRIEND)!.dir.z).toBeCloseTo(-1);
  pass(1500);
  expect(flights).toHaveLength(0);
  expect(patches, 'it left no fire of ours').toEqual([]);
  expect([hurts.mock.calls.length, e.burnUntil]).toEqual([0, undefined]);
  expect(tells()?.a.filter(([k]) => k < NOTE.held) ?? [], 'nor is it told on').toEqual([]);
  forget(FRIEND);
  expect([pillars.length, theirs.size]).toEqual([0, 0]);
  delete GameMethods.damageMob;
});

it('notes that make no sense are nothing, and nobody near means nothing is told', () => {
  const friend = company();
  shows(FRIEND, { o: [0, 0, 0], a: [[NOTE.flight, 99, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0], [NOTE.pillar, 0], [77, 1, 2], [NOTE.sky, 9, 0, 0, 0], [NOTE.held, 7]] });
  expect([flights.length, pillars.length, theirs.get(FRIEND)?.held]).toEqual([0, 0, null]);
  friend.x = 400;
  press('fire'); release('fire');
  pass(100);
  expect(tells()).toBeNull();
});

it('a friend\'s ridge of ice stands here as it does there', () => {
  company();
  press('frost'); pass(300); release('frost'); pass(700);
  const told = tells()!, stood = spikes.map((s) => [s.x, s.y, s.z].map((v) => Math.round(v * 10)));
  clearSpells();
  shows(FRIEND, told);
  expect(spikes.map((s) => [s.x, s.y, s.z].map((v) => Math.round(v * 10)))).toEqual(stood);
});

it('the great hand waits for a monster a friend\'s browser runs, holds it once it is here, and throws it', () => {
  const e = husk(-5, { remote: true }), asked = vi.fn();
  net.takes = asked;
  press('void');
  pass(400);
  expect([asked.mock.calls, hand.mob, hand.rock]).toEqual([[[e]], null, null]);
  delete e.remote;
  pass(400);
  expect(hand.mob).toBe(e);
  expect(e.position.y).toBeGreaterThan(1);
  release('void');
  const z = e.position.z;
  pass(200);
  expect(e.position.z).toBeLessThan(z - 2);
});

it('let go before it came, it throws the monster as it comes; and one that never comes leaves a stone to throw', () => {
  const e = husk(-5, { remote: true });
  net.takes = () => {};
  press('void'); pass(300); release('void'); pass(60);
  delete e.remote;
  const z = e.position.z;
  pass(200);
  expect(e.position.z).toBeLessThan(z - 2);
  e.remote = true;
  pass(1500);
  press('void'); pass(1100);
  expect(hand.rock).not.toBeNull();
});

it('a monster in the hand when this page was left, and another browser took it, is free when it comes back', () => {
  const e = husk(-5);
  press('void'); pass(400);
  expect(e.gripped).toBe(true);
  e.remote = true;
  pass(40);
  expect(e.gripped).toBe(false);
  delete e.remote;
  release('void');
  pass(100);
  expect(e.gripped).toBeFalsy();
});

it('a note that makes no sense stands nothing up, one told again nothing twice, and a passing one nothing on a page nobody looks at', () => {
  const o: Told['o'] = [0, 0, 0], wall = [NOTE.spike, 20, 0, -30, 0, 15, 90];
  shows(3, { o, a: [[NOTE.spike, 20, 1e19, -30, 0, 15, 90], [NOTE.pillar, 1, 1e300, 0, 0, 50, 1], [NOTE.flight, 99, 99], [777, 1]] });
  expect([spikes.length, pillars.length, flights.length]).toEqual([0, 0, 0]);
  shows(3, { o, a: [wall] }); shows(3, { o, a: [wall] }); shows(4, { o, a: [wall] });
  expect(spikes.map((s) => s.theirs)).toEqual([3, 4]);
  setAway(true);
  shows(3, { o, a: [[NOTE.flight, 0, 0, 0, 10, -20, 0, 0, -200, 200, 5, 5, 0], [NOTE.spike, 60, 0, -30, 0, 15, 90]] });
  setAway(false);
  expect([flights.length, spikes.length]).toEqual([0, 3]);
});

it('a friend sees the blade in this hand take fire, and go out', () => {
  company();
  lightBlade('fire', 1000);
  const lit = telling(600);
  expect(of(lit, NOTE.lit)).toEqual([[NOTE.lit, 1, 0]]);
  shows(FRIEND, lit[0]);
  expect(theirs.get(FRIEND)!.lit).toMatchObject({ el: 'fire', glow: 1 });
  const out = telling(600);
  expect(of(out, NOTE.lit)).toEqual([[NOTE.lit, 0, 0]]);
  shows(FRIEND, out.find((t) => t.a.some((n) => n[0] === NOTE.lit))!);
  expect(theirs.get(FRIEND)!.lit).toBeNull();
  tellAgain();
  expect(of([tells()!], NOTE.lit), 'and one who comes back is told that it is out').toEqual([[NOTE.lit, 0, 0]]);
});

it('a Toll and a flash of the sunstone are seen and heard beside whoever made them, on their friends\' screens', () => {
  const heard: unknown[] = [], had = useGameStore.getState();
  useGameStore.setState({ playSpatialSound: ((name: string, at: number[]) => { heard.push([name, at.map(Math.round)]); }) as never, triggerCameraShake: () => {}, triggerGPUSparks: () => {} });
  setFriends([{ id: 4, self: false, x: 6, y: 1.6, z: 0, alive: true }]);
  tells(); // somebody is near, so what is made from now on is told
  const at = { x: 3, y: 1.5, z: -2 };
  aside(() => [NOTE.toll, at.x, at.y, at.z]);
  makeSunstone({ getState: useGameStore.getState, now: () => 9000, mobs: () => [], methods: GameMethods } as never, () => []).flash(at, { x: 0, y: 0, z: -1 });
  const told = JSON.parse(JSON.stringify(tells())) as Told;
  rung.length = 0; heard.length = 0;
  shows(4, told);
  expect(rung).toMatchObject([at]);
  expect(theirFlash).toMatchObject({ at, dir: { x: 0, y: 0, z: -1 } });
  expect(heard).toEqual([['toll', [3, 2, -2]], ['sunFlash', [3, 2, -2]]]);
  expect(tells(), 'and is not told on').toBe(null);
  useGameStore.setState({ playSpatialSound: had.playSpatialSound, triggerCameraShake: had.triggerCameraShake, triggerGPUSparks: had.triggerGPUSparks });
});

it('a friend sees the blades that circle who wears the Ghost Blades, as they come, reach wider and go', () => {
  company();
  const { own } = circling, sees = () => { for (const t of telling(600)) shows(FRIEND, t); const c = circling.theirs.get(FRIEND); return c && { ...c }; };
  const seen = [[2, false], [8, true], [0, false]].map(([n, wide]) => { Object.assign(own, { n, wide }); return sees(); });
  expect(seen).toEqual([{ n: 2, wide: false }, { n: 8, wide: true }, undefined]);
  shows(FRIEND, { o: [0, 0, 0], a: [[NOTE.blades, 1e9, 0]] });
  pass(600);
  expect(circling.theirs.get(FRIEND)!.n, 'a page of another build fills nobody\'s sky').toBe(10);
  forget(FRIEND);
  expect(circling.theirs.size).toBe(0);
});

it('a friend sees which bonds are awake in this hero, what they have caught fire with, and the whirlwind they left, which walks and harms nobody', () => {
  company();
  const e = husk(-9, { health: 80 });
  build.bonds = ['steel-many', 'weave-pull'];
  Object.assign(coat, { el: 'fire', until: Infinity });
  whirl('storm', { x: 2, y: 0, z: -3 }, 5000);
  const told = tells()!;
  clearFields();
  shows(FRIEND, told);
  expect(theirs.get(FRIEND)).toMatchObject({ bonds: ['steel-many', 'weave-pull'], coat: 'fire' });
  expect(twisters).toMatchObject([{ el: 'storm', theirs: FRIEND }]);
  for (let i = 0; i < 40; i++) { pass(20); stepFields(0.02); }
  expect(twisters[0].z).toBeLessThan(-4);
  expect(e.health).toBe(80);
  build.bonds = [];
  coat.el = null;
  shows(FRIEND, telling(800).find((t) => t.a.some((n) => n[0] === NOTE.bonds))!);
  pass(400);
  expect(theirs.get(FRIEND)).toMatchObject({ bonds: [], coat: null });
});

it('a friend\'s hound runs with them for as long as it does on their own page', () => {
  company();
  husk(-9);
  flights.push({ kind: 'beast', el: 'fire', x: 0, y: 0.5, z: -1, vx: 0, vy: 0, vz: -13, born: worldNow(), life: 6000, r: 0.85, hit: new Set(), worth: 0.4, by: 'player', size: 0.8 });
  const told = tells()!;
  clearStage();
  shows(FRIEND, told);
  pass(5000);
  expect(flights).toMatchObject([{ kind: 'beast', theirs: FRIEND }]);
  pass(1200);
  expect(flights).toEqual([]);
});

it('a friend sees the wave, the blades and the small ones that a wonder of this player\u2019s made, and the wave runs on there by itself', () => {
  company();
  const e = husk(-2);
  const heavy = { heavy: true, finisher: false, step: 0, dir: { x: 0, y: 0, z: -1 } } as never;
  WONDER_DEEDS.riptide.done!(heavy, true, 1);
  WONDER_DEEDS.irongarden.killed!(husk(-5), 1);
  WONDER_DEEDS.smallwonder.met!(e, { x: 0, z: -1 } as never, heavy, 1); WONDER_DEEDS.smallwonder.done!(heavy, true, 1);
  const told = tells()!;
  WONDER_DEEDS.smallwonder.clear!();
  expect(e.smallUntil).toBeUndefined();
  clearLeft(); clearStage();
  shows(FRIEND, told);
  expect(new Set(left.map((l) => l.kind))).toEqual(new Set(['wave', 'blade']));
  expect(left.every((l) => l.theirs === FRIEND)).toBe(true);
  const crest = left.find((l) => l.kind === 'wave')!, z = crest.z;
  for (let i = 0; i < 10; i++) { pass(20); stepLeft(0.02); }
  expect(crest.z).toBeLessThan(z - 2);
  expect(e.health).toBe(e.maxHealth);
  // The small one was out of their reach, or is small there too, and grows back there on its own.
  makeSmall(e, 100);
  for (let i = 0; i < 400; i++) { pass(20); stepSmall(); }
  expect(e.smallUntil).toBeUndefined();
  forget(FRIEND);
  expect(left).toEqual([]);
});

it('a crate that breaks is told with its place, its blows and what is in it', () => {
  company();
  const seen = vi.fn(); GameMethods.friendCrate = seen;
  aside(() => [NOTE.crate, 1.5, 0, -2.2, 0.5, 3, 12, 1]);
  shows(FRIEND, tells()!);
  const [of, at, spin, n, weapon, made] = seen.mock.calls[0]!;
  expect([of, spin, n, weapon, made]).toEqual([FRIEND, 0.5, 3, CRATE_WEAPONS[12], 'sea']);
  expect([at.x, at.y, at.z].map((v) => Math.round(v * 10))).toEqual([15, 0, -22]);
  shows(FRIEND, { o: [0, 0, 0], a: [[NOTE.crate, 0, 0, 0, 0, 3, 99]] });
  expect(seen, 'a weapon there is none of').toHaveBeenCalledTimes(1);
  shows(FRIEND, { o: [0, 0, 0], a: [[NOTE.crate, 0, 0, 0, 0, 3, 9]] });
  expect(seen.mock.calls[1]![5], 'a page of the week before').toBe('oak');
  delete GameMethods.friendCrate;
});
