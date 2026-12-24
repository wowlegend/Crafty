// The Hearts that are won, and what they and Thirst promise on the powers page.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import { alliesQuery, ecs, mobsQuery } from '../ecs/world.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { rosterOf } from '../game/squadRoster.ts';
import { tickWorldClock, worldNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { setNetRole } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { raiseFallen } from '../world/squadPersistence.ts';
import { stepBodies } from './bodies.ts';
import { heartsOf, liveBook, newBook } from './book.ts';
import { awake, build } from './build.ts';
import { world } from './deeds.ts';
import { eye } from './eye.ts';
import { flight, form } from './form.ts';
import { HEARTS_DO } from './hearts.ts';
import { clearMoments, down, stepMoments } from './moments.ts';
import { clearStage, runDue } from './stage.ts';
import { strikes } from './titan.ts';
import { bears, drink, dropWard, ward } from './ward.ts';
import { claim } from './won.ts';

const S = () => useGameStore.getState();
const pass = (seconds: number) => { for (let t = 0; t < seconds; t += 0.05) { vi.advanceTimersByTime(50); tickWorldClock(); runDue(); stepMoments(0.05); stepBodies(0.05, world); } };
const wake = (heart: typeof build.heart) => { build.heart = heart; Object.assign(awake, { heart, from: worldNow(), until: worldNow() + 20000 }); };
let id = 0;
const husk = (z: number): Mob => ecs.add(mobEntity('zombie', ++id, new THREE.Vector3(0, 20.5, z)));
const blow = (heavy: boolean) => ({ heavy, finisher: false, step: 1, moves: {}, from: { x: 0, y: 21, z: 0 }, dir: new THREE.Vector3(0, 0, -1) }) as never;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout'] });
  tickWorldClock();
  useGameStore.setState({ runeBook: newBook(), bossTier: 0, missions: {}, maxHealth: 100, playerHealth: 100, isAlive: true, powers: [],
    playerRigidBodyRef: { current: { translation: () => ({ x: 0, y: 20.9, z: 0 }) } } as never, getMobFloor: (() => 20) as never, getMobGroundLevel: (() => 20) as never });
  GameMethods.damageMob = ((mob: number, damage: number) => { const e = mobsQuery.entities.find((m) => m.id === mob); if (e) e.health -= damage; return e ?? null; }) as never;
});
afterEach(() => {
  clearMoments(); clearStage(); dropWard(); setNetRole('solo');
  for (const e of [...mobsQuery.entities, ...alliesQuery.entities]) ecs.remove(e);
  delete GameMethods.damageMob;
  vi.useRealTimers();
});

it('whoever has beaten the dragon or the giant has its Heart, and keeps it through a save', () => {
  claim(S());
  expect(heartsOf(S().runeBook)).toEqual(['beast']);
  useGameStore.setState({ bossTier: 2, missions: { giant: { beaten: 1, done: true } } });
  claim(S());
  claim(S());
  expect(S().runeBook.won).toEqual(['dragon', 'giant']);
  expect(S().runeBook.heart).toBe('beast'); // which one is worn stays the player's to say
  expect(heartsOf(liveBook(JSON.parse(JSON.stringify(S().runeBook)))!)).toEqual(['beast', 'dragon', 'giant']);
});

it('a visit to a friend who has beaten them gives nothing', () => {
  setNetRole('guest');
  useGameStore.setState({ bossTier: 3, missions: { giant: { beaten: 2 } } });
  claim(S());
  expect(S().runeBook.won).toEqual([]);
});

it('Thirst: too much becomes a shield, which stands between the next blow and the player, and wears off', () => {
  useGameStore.setState({ playerHealth: 96 });
  drink(10);
  expect(S().playerHealth).toBe(100);
  expect(ward.hp).toBeCloseTo(9);
  expect(S().powers).toMatchObject([{ id: 'shield' }]);
  expect(bears(5)).toBe(0);
  expect(bears(10)).toBe(6);
  expect(S().powers).toEqual([]);
  drink(10);
  pass(15);
  expect(bears(5)).toBe(5);
});

it('the giant stands far taller than the hero, sweeps all before it aside, and is itself again after', () => {
  wake('giant');
  pass(1);
  expect(form.tall).toBeGreaterThan(5);
  const near = husk(-8), behind = husk(8), was = near.health;
  expect(down(blow(false))).toBe(true);
  pass(0.5);
  expect(near.health).toBeLessThan(was);
  expect(behind.health).toBe(was);
  awake.until = worldNow();
  pass(2);
  expect(form.tall).toBe(1);
});

it('the pack: the squad comes as giants, falls on who is near, and is its own size again after', () => {
  const pet = raiseFallen('zombie', { x: 2, y: 20.5, z: 0 }, 0)!, foe = husk(-5), was = foe.health;
  delete pet.riseFor;
  wake('pack');
  HEARTS_DO.pack!.wakes!();
  expect(pet.missionSize).toBeGreaterThan(2);
  pass(2);
  expect(foe.health).toBeLessThan(was);
  awake.until = worldNow();
  pass(0.2);
  expect(pet.missionSize).toBeUndefined();
  expect(rosterOf(alliesQuery.entities)).toEqual([{ type: 'zombie' }]);
});

it('the void: who is near goes round the hero, a swing throws one of them away, and a heavy all that are left', () => {
  const ring = [husk(-3), husk(3), husk(-3.5)], far = () => ring.filter((e) => Math.hypot(e.position.x, e.position.z) > 8).length;
  for (const e of ring) e.maxHealth = e.health = 500;
  eye.at.set(0, 21.5, 0); eye.dir.set(0, 0, -1);
  wake('void');
  HEARTS_DO.void!.wakes!();
  pass(1.5);
  expect([ring.every((e) => e.gripped), far()]).toEqual([true, 0]);
  down(blow(false));
  pass(0.6);
  expect(far()).toBe(1);
  down(blow(true));
  pass(0.6);
  expect(far()).toBe(3);
});

it('the dragon goes where it looks, climbs on the jump key, hangs over the ground let alone, and comes down as its time ends', () => {
  const fly = (w: Partial<Parameters<typeof flight>[0]>, pitch: number, under: number, tires = false) => { let v = { x: 0, y: 0, z: 0 }; form.vx = form.vy = form.vz = 0; for (let i = 0; i < 90; i++) v = flight({ ahead: 0, side: 0, up: false, ...w }, 0, pitch, under, { tires, wet: false }, 1 / 60); return v; };
  expect(fly({ ahead: 1 }, 0, 10)).toMatchObject({ x: expect.closeTo(0, 1), y: expect.closeTo(0, 1) });
  expect(fly({ ahead: 1 }, 0, 10).z).toBeLessThan(-14);
  expect(fly({ ahead: 1 }, 0.7, 10).y).toBeGreaterThan(8);
  expect(fly({ up: true }, 0, 10).y).toBeGreaterThan(8);
  expect(fly({}, 0, 0.5).y).toBeGreaterThan(4);
  expect(fly({ up: true }, 0, 98).y, 'over a cliff it neither climbs nor is dragged down').toBeCloseTo(0, 5);
  expect(fly({}, 0, 10, true).y).toBeLessThan(-7);
  expect(strikes(false)).toBe(false);
  wake('dragon');
  expect(strikes(false)).toBe(true);
  expect(form.breathesUntil).toBeGreaterThan(worldNow());
});
