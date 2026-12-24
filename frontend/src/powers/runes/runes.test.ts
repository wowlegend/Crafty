import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import type { Mob } from '../../ecs/entity.ts';
import { alliesQuery, ecs } from '../../ecs/world.ts';
import { bound } from '../../game/allegiance.ts';
import { mobEntity } from '../../game/mobTypes.ts';
import { rosterOf } from '../../game/squadRoster.ts';
import { tickWorldClock, worldNow } from '../../game/worldClock.ts';
import { GameMethods } from '../../GameMethods.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { build, wear } from '../build.ts';
import { clearFields, fooled, shade, shades } from '../fields.ts';
import { eye } from '../eye.ts';
import { done, down, meets } from '../moments.ts';
import { clearStage, flights, runDue } from '../stage.ts';
import type { Blow } from './kit.ts';
import { many } from './many.ts';
import { steel } from './steel.ts';

const pass = (seconds: number) => { for (let t = 0; t < seconds; t += 0.05) { vi.advanceTimersByTime(50); tickWorldClock(); runDue(); } };
const stand = (x: number, y: number, z: number) => useGameStore.setState({ playerRigidBodyRef: { current: { translation: () => ({ x, y, z }) } } as never });
const fallen = (type = 'zombie'): Mob => mobEntity(type, 1, new Vector3(3, 20, 4));

beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout'] }); tickWorldClock(); });
afterEach(() => { vi.useRealTimers(); clearStage(); clearFields(); for (const a of [...alliesQuery.entities]) ecs.remove(a); });

it('Rise: what falls gets up on the player\'s side, takes no place in the squad, and falls again when its time is up', () => {
  const e = fallen();
  many.kill.killed!(e, 1);
  pass(1);
  const [up] = alliesQuery.entities;
  expect(up).toMatchObject({ type: 'zombie', isAlly: true });
  expect(up.position.distanceTo(e.position)).toBeLessThan(0.1);
  expect(bound(alliesQuery.entities)).toEqual([]);
  expect(rosterOf(alliesQuery.entities)).toEqual([]);
  pass(10);
  expect(alliesQuery.entities).toHaveLength(1);
  pass(3);
  expect(alliesQuery.entities).toHaveLength(0);
});

it('Rise holds no more at once than its rank gives, and leaves a villager and a mission\'s own be', () => {
  many.kill.killed!(fallen('villager'), 1);
  many.kill.killed!({ ...fallen(), mission: 'rift' } as never, 1);
  many.kill.killed!({ ...fallen(), missionBoss: true } as never, 1);
  pass(1);
  expect(alliesQuery.entities).toEqual([]);
  for (let i = 0; i < 5; i++) many.kill.killed!(fallen(), 1);
  pass(1);
  expect(alliesQuery.entities).toHaveLength(2);
});

it('Decoy: who was near goes for the shade, and the shade bursts the moment it is struck', () => {
  const near = fallen(), far = { ...fallen(), id: 2, position: new Vector3(40, 20, 4) } as Mob;
  for (const e of [near, far]) ecs.add(e);
  stand(2, 20.5, 4);
  many.dodge.rolls!(1);
  expect(near.lureUntil).toBeGreaterThan(worldNow());
  expect(near.lureAt).toMatchObject({ x: 2, z: 4 });
  expect(far.lureUntil).toBeUndefined();
  expect(shades).toHaveLength(1);
  fooled([3, 20, 4]);
  expect(shades[0].until).toBeLessThanOrEqual(worldNow());
  for (const e of [near, far]) ecs.remove(e);
});

it('Decoy: other shades coming up leave it standing', () => {
  stand(2, 20.5, 4);
  many.dodge.rolls!(1);
  const [bait] = shades;
  for (let i = 0; i < 6; i++) shade({ x: i, y: 20, z: 0, act: 'strike', yaw: 0, el: 'fire', ms: 500 });
  expect(shades).toContain(bait);
  expect(shades).toHaveLength(4);
});

it('Chorus: each time it is greater one more casts, and none stands inside another', () => {
  const e = fallen();
  ecs.add(e);
  stand(3, 20.5, 14);
  eye.at.set(3, 21.5, 14); eye.dir.set(0, 0, -1);
  for (const n of [1, 2, 3]) {
    clearFields();
    many.spell.thrown!('fire', n);
    const at = shades.map((s) => Math.round(s.x * 10));
    expect([at.length, new Set(at).size]).toEqual([1 + n, 1 + n]);
  }
  ecs.remove(e);
});

it('Echo: the shade strikes once whom the heavy struck, though that broke what they held', () => {
  const e = fallen(), hurt = vi.fn(() => e);
  ecs.add(e);
  stand(3, 20.5, 6);
  GameMethods.damageMob = hurt;
  wear('many', 'heavy');
  e.burnUntil = worldNow() + 5000;
  down({ heavy: true, finisher: false, step: 0, from: { x: 3, y: 21, z: 6 }, dir: { x: 0, y: 0, z: -1 } } as unknown as Blow);
  meets(e, { x: 0, z: -1 });
  done(true);
  pass(0.4);
  expect(hurt, 'SETUP: the break wounded').toHaveBeenCalled();
  hurt.mockClear();
  pass(0.4);
  expect(hurt).toHaveBeenCalledTimes(1);
  build.worn = {};
  delete GameMethods.damageMob;
  ecs.remove(e);
});

it('Return: an arrow that is parried goes back the way it came', () => {
  stand(0, 20, 0);
  steel.guard.parried!(null, 1, { x: 0, z: 1.2 });
  expect(flights).toHaveLength(1);
  expect(flights[0].vz).toBeGreaterThan(20);
  expect(flights[0].vx).toBeCloseTo(0);
  steel.guard.parried!(null, 1, null);
  expect(flights).toHaveLength(1);
});
