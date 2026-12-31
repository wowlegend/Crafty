// Every night ends. The siege, its lord and the clock run together as they do in the game (night/siegeRun.ts, run.ts, game/useDayNightClock.ts), over
// flat ground, with bodies that only stand or walk to where they are sent, through each way a player may leave a lord standing.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ecs, mobsQuery } from '../../ecs/world.ts';
import type { Mob } from '../../ecs/entity.ts';
import { GameMethods } from '../../GameMethods.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { registerCreatureTypes } from '../../game/creatures.ts';
import { mobEntity } from '../../game/mobTypes.ts';
import { clockStep, HALF_CYCLE_UNITS } from '../../game/dayNight.ts';
import { keptSiege, liveSiege } from '../../game/cutSiege.ts';
import { darkHour, fireRoad } from '../../game/fireOut.ts';
import { buildSaveData } from '../../game/saveSchema.ts';
import { setActive } from '../../input/inputState.ts';
import { startSiegeDirector } from '../siegeRun.ts';
import { book, installLords } from './run.ts';
import { lordsUp } from './fight.ts';

registerCreatureTypes();
const s = () => useGameStore.getState(), set = (patch: object) => useGameStore.setState(patch as never);
let id = 9000, stop = () => {}, room = true;

beforeEach(() => {
  vi.useFakeTimers();
  vi.advanceTimersByTime(5000);
  room = true;
  useGameStore.setState(useGameStore.getInitialState(), true);
  set({ worldSeed: 11, isAlive: true, gameStarted: true, atTitle: false, gameTime: HALF_CYCLE_UNITS - 10, hearthLit: true, hearthFlame: 1, playerPosition: { x: 0, y: 52.5, z: 12 }, getMobFloor: () => 51, addNotification: vi.fn(), addCoins: vi.fn(), grantXP: vi.fn(),
    spawnMob: (x: number, z: number, type: string, _y: unknown, { tag, onAdd }: { tag?: Partial<Mob>; onAdd?: (m: Mob) => void }) => {
      if (tag?.missionLord && !room) return null;
      const e = ecs.add({ ...mobEntity(type, ++id, new THREE.Vector3(x, 51.5, z), 0), ...tag } as never) as Mob;
      onAdd?.(e);
      return e.id;
    } });
  GameMethods.takeRelic = vi.fn() as never;
  setActive(true);
  stop = startSiegeDirector({ lord: installLords() });
  vi.advanceTimersByTime(1000);
});
afterEach(() => { stop(); vi.clearAllTimers(); for (const e of [...mobsQuery.entities]) ecs.remove(e); vi.useRealTimers(); });

/** Seconds of the world, at each of which the clock ticks, bodies go where they are sent and the spawner drops the far ones, till `until`. How many. */
function runs(most: number, until: () => boolean, each: (second: number) => void = () => {}) {
  for (let i = 0; i < most; i++) {
    if (until()) return i;
    each(i);
    vi.advanceTimersByTime(1000);
    const p = s().playerPosition;
    for (const e of [...mobsQuery.entities]) {
      if (!(e.health > 0) || Math.hypot(e.position.x - p.x, e.position.z - p.z) > 100) { ecs.remove(e); continue; }
      const x = (e.marchX ?? e.position.x) - e.position.x, z = (e.marchZ ?? e.position.z) - e.position.z, k = Math.min(1, 3 / (Math.hypot(x, z) || 1));
      if (!e.isAggro) { e.position.x += x * k; e.position.z += z * k; }
    }
    if (s().isAlive && !GameMethods.lords!.holdsDawn()) s().setGameTime((t: number) => t + clockStep(s(), 1));
  }
  return Infinity;
}
const stands = () => lordsUp().length > 0, dawn = () => s().nightCount > 0 && s().isDay;
const goes = (x: number, z: number) => set({ playerPosition: { x, y: 52.5, z } });

it.each<[string, () => void, ((second: number) => void)?]>([
  ['hides from it, in a sealed box or under the ground', () => {}],
  ['is a way off, with the fire burning', () => { set({ hearthFlame: 1 }); goes(70, 12); }],
  ['is a way off, with the fire out', () => { set({ hearthFlame: 0 }); goes(70, 12); }],
  ['is far away', () => goes(300, 0)],
  ['falls to it, and rises', () => set({ isAlive: false }), (i) => { if (i === 5) set({ isAlive: true }); }],
  ['sees it fall into the sea each time it comes', () => {}, (i) => { if (i % 6 === 5) for (const e of lordsUp()) ecs.remove(e); }],
  ['has it where it cannot come back', () => { room = false; for (const e of lordsUp()) ecs.remove(e); }],
  ['closes the page and opens the world again', () => {
    for (const e of [...mobsQuery.entities]) ecs.remove(e);
    set({ siege: liveSiege(JSON.parse(JSON.stringify(keptSiege(s().siege))), { isDay: false, nightCount: 1, worldSeed: 11 }), dawnRush: null });
  }],
])('dawn comes when the player %s', (_how, does, each) => {
  expect(runs(240, stands)).toBeLessThan(200);
  runs(30, () => false);
  does();
  expect(runs(1200, dawn, each)).toBeLessThan(180);
  expect(stands()).toBe(false);
  expect(GameMethods.takeRelic).not.toHaveBeenCalled();
  expect(book().coming).toMatchObject({ night: 2 });
});

it.each([['that comes', true], ['but not for ever', false]])('the page is opened anew in the dark hour, and the night still waits for a light, %s', (_how, brought) => {
  set({ litShrines: ['11_3'] });
  runs(240, stands);
  set({ hearthFlame: 1 }); runs(2, () => false); // nobody kept it till now
  set({ hearthFlame: 0 }); runs(20, () => false);
  expect(darkHour(s()), 'SETUP').toBe(true);
  stop(); vi.clearAllTimers(); for (const e of [...mobsQuery.entities]) ecs.remove(e);
  s().loadWorldData(JSON.parse(JSON.stringify(buildSaveData(s()))));
  set({ atTitle: false });
  stop = startSiegeDirector({ lord: installLords() });
  expect(runs(60, () => !darkHour(s())), 'the night was over with the reload').toBe(Infinity);
  expect(fireRoad(s(), null)?.line).toBe('road.light.fetch');
  if (brought) set({ hearthFlame: 1 });
  expect(runs(400, dawn)).toBeLessThan(brought ? 60 : 240);
});

it('waits for whoever is still at it, however long it takes them, and one that was never fought out comes back no wiser and says so', () => {
  runs(240, stands);
  const was = book().coming!, [e] = lordsUp();
  expect(runs(600, dawn, (i) => { if (i % 40 === 0) e.health -= 5; })).toBe(Infinity); // a friend's blow, or a pet's
  expect(runs(300, dawn, (i) => { if (i % 40 === 0) GameMethods.lords!.takes(e, 9, 'fireball', 'player', false); })).toBe(Infinity); // it is not hurt by this one
  expect(runs(300, dawn)).toBeLessThan(120);
  vi.advanceTimersByTime(6000);
  expect(book().coming).toEqual({ ...was, night: 2 });
  expect(s().addNotification).toHaveBeenCalledWith('lord.lost.left', 'quest', expect.anything());
});
