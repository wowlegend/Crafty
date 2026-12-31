// bringLight.test.ts: with the last fire out, a lit shrine has a light for it, and what happens to who carries it and to the dark round the fire (game/fireOut.ts).
import { beforeEach, expect, test, vi } from 'vitest';
import type { Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import { darkBefore, fireRoad, LOW_FLAME, wantsLight } from '../game/fireOut.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';

const NEAR = { x: 180, z: 60 }, FAR = { x: 900, z: 0 };
vi.mock('../game/frontier.ts', () => ({ SHRINE_START_M: 9, shrinePoint: (key: string) => (key === 'near' ? { ...NEAR } : key === 'far' ? { ...FAR } : null) }));
const { makeBringLight, WAVE_M } = await import('./bringLight.ts');

let s: Record<string, unknown>, here: { x: number; y: number; z: number; alive: boolean }, mobs: Mob[], hurt: Map<unknown, number>, asked: number, done: number, t: number;
const told: string[] = [], paid: number[] = [];
const S = () => s as unknown as GameState;
const mob = (id: number, x: number, z: number, more: object = {}) => ({ id, type: 'zombie', health: 100, maxHealth: 100, isAggro: false, position: { x, y: HEARTH_Y, z }, ...more }) as unknown as Mob;
const make = () => makeBringLight({
  store: { getState: S, setState: ((p: object) => { Object.assign(s, p); }) as never }, me: () => here, mobs: () => mobs, hostile: (e) => e.type !== 'villager',
  ask: () => { asked++; }, hurt: (e, n) => { hurt.set(e.id, n); }, done: () => { done++; }, now: () => t,
});
beforeEach(() => {
  s = { hearthLit: true, hearthFlame: 0, isDay: false, litShrines: ['near'], lightCarried: false, nightCount: 4, addNotification: (k: string) => told.push(k), grantXP: (n: number) => paid.push(n), addCoins: (n: number) => paid.push(n) };
  here = { x: NEAR.x + 2, y: 20, z: NEAR.z, alive: true }; mobs = []; hurt = new Map(); asked = done = t = 0; told.length = paid.length = 0;
});

test('the road leads to the nearest shrine that burns, then home, and to the brazier where no shrine is near enough', () => {
  expect(fireRoad(S(), here)).toEqual({ line: 'road.light.fetch', to: NEAR });
  s.lightCarried = true;
  expect(fireRoad(S(), here)?.line).toBe('road.light.home');
  s.lightCarried = false; s.litShrines = ['far'];
  expect(fireRoad(S(), here)?.line).toBe('road.night.out');
  s.hearthFlame = LOW_FLAME;
  expect(fireRoad(S(), here)).toBe(null);
  expect(wantsLight(S())).toBe(true);
  s.dawnRush = { night: 4, startedAt: 0 };
  expect(wantsLight(S()), 'the morning is seconds away').toBe(false);
  Object.assign(s, { dawnRush: null, isDay: true, lightCarried: true });
  expect([wantsLight(S()), fireRoad(S(), here)?.line]).toEqual([false, 'road.light.day']);
});

test('a light is taken only at a shrine that burns, while the fire wants one', () => {
  const light = make();
  here.x = NEAR.x + 40;
  expect(light.take()).toBe(false);
  here.x = NEAR.x + 2; s.hearthFlame = 1;
  expect(light.take()).toBe(false);
  s.hearthFlame = 0;
  expect(light.take()).toBe(true);
  expect(s.lightCarried).toBe(true);
  expect(light.take()).toBe(false);
});

test('everything near sees who carries it, and a fall loses it', () => {
  const light = make();
  mobs = [mob(1, here.x + 20, here.z), mob(2, here.x + 60, here.z), mob(3, here.x + 2, here.z, { type: 'villager' })];
  light.take(); light.tick();
  expect(mobs.map((e) => e.isAggro)).toEqual([true, false, false]);
  here.alive = false; light.tick();
  expect([s.lightCarried, told]).toEqual([false, ['light.lost']]);
});

test('at the brazier it needs no press: the fire is whole, and what stands round it burns, a great one the least', () => {
  const light = make();
  light.take();
  Object.assign(here, { x: HEARTH_BRAZIER.x + 1, y: HEARTH_Y + 1, z: HEARTH_BRAZIER.z });
  light.tick(); light.tick();
  expect(asked).toBe(1);
  mobs = [mob(1, 5, 5), mob(2, WAVE_M + 20, 0), mob(3, 4, 0, { missionLord: 1, maxHealth: 1000, health: 1000 })];
  expect(light.give(here)).toBe(true);
  expect([s.hearthFlame, done, [...hurt]]).toEqual([1, 1, [[1, 60], [3, 120]]]);
  light.home();
  expect([s.lightCarried, paid]).toEqual([false, [90, 25]]);
  s.hearthFlame = 0;
  expect(light.give(here), 'nobody walks there and back so soon').toBe(false);
  t = 60_000; s.litShrines = ['far'];
  expect(light.give(here), 'no shrine near enough had one').toBe(false);
});

test('a fire that is whole without it puts the light out, and says so', () => {
  const light = make();
  light.take(); s.hearthFlame = 1;
  light.tick(); t = 1000; light.tick();
  expect(s.lightCarried, 'whose it was is told in a moment').toBe(true);
  t = 2000; light.tick(); light.home();
  expect([s.lightCarried, told, paid]).toEqual([false, ['light.spent'], []]);
});

test('the day after, and only that one, the village speaks of it', () => {
  Object.assign(s, { isDay: true, hearthFlame: 1, fireOutOn: 4 });
  expect(darkBefore(S())).toBe(true);
  s.nightCount = 5;
  expect(darkBefore(S())).toBe(false);
});
