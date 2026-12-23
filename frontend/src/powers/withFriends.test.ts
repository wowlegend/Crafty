// The powers with another player in the world: a friendly battle, and a monster the other's browser runs.
import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ecs } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { GameMethods } from '../GameMethods.ts';
import { deeds } from '../game/playerDeeds.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { setActive } from '../input/inputState.ts';
import { net } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';
import { dropBodies, stepBodies } from './bodies.ts';
import { world } from './deeds.ts';
import { CAST, type Cast } from './elements.ts';
import { eye } from './eye.ts';
import { carryStep, clearSpells, hand, hooks, press, release, stepFlights, stepHeld } from './spells.ts';
import { clearStage, runDue } from './stage.ts';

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
  clearSpells(); dropBodies(); clearStage();
  for (const e of mobs.splice(0)) ecs.remove(e);
  net.cast = net.boltHits = net.swing = net.takes = net.throws = null;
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

it('a friend is shown the bolt that leaves the hand, and none for a spell that a rune kept', () => {
  const shown = vi.fn(), { thrown } = hooks;
  net.cast = shown;
  press('fire'); release('fire'); pass(400);
  expect(shown.mock.calls.map(([spell]) => spell)).toEqual(['fireball']);
  hooks.thrown = () => true;
  press('fire'); release('fire'); pass(400);
  hooks.thrown = thrown;
  expect(shown).toHaveBeenCalledTimes(1);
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
