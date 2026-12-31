// Tansy in the running store: she comes out by day, copies this player's blow and leap, talks when she is looked at, and is indoors in a fight.
import { expect, it, vi } from 'vitest';
import { advance } from '../game/clock.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { clearBetween } from '../world/villageGround.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { DOOR } from './childLife.ts';
import { forgetTansy, stepTansy, talkToTansy, tansy, tansyOffer, tansySees } from './villageChild.ts';

function stand(x: number, z: number, dx: number, dz: number, over = 0) {
  const d = Math.hypot(dx, dz) || 1, elements = [1, 0, 0, 0, 0, 1, 0, 0, -dx / d, 0, -dz / d, 0, x, 53, z, 1], at = { x, y: 52 + over + 0.9 + EYE_HEIGHT_M, z };
  useGameStore.setState({ isAlive: true, playerPosition: at, gameCamera: { position: at, matrixWorld: { elements } } } as never);
}
let wall = 0;
const run = (s: number, each?: (t: number) => void) => { for (let t = 0; t < s; t += 0.05) { wall += 50; advance(wall, wall, false, 1); each?.(t); stepTansy(0.05, []); } };

it('comes out of her door for the first time only while you look the other way', () => {
  useGameStore.setState({ isDay: true, siege: null, coach: null, getMobFloor: () => 52, getMobGroundLevel: () => 52 } as never);
  stand(DOOR.x - 4, DOOR.z, 1, 0);
  run(2);
  expect(tansy.out).toBe(false);
  stand(DOOR.x - 4, DOOR.z, -1, 0);
  run(0.2);
  expect(tansy.out).toBe(true);
  forgetTansy();
});

it('is there for you by day and copies you, and indoors in a fight', () => {
  const says = vi.fn();
  useGameStore.setState({ isDay: true, siege: null, coach: null, nightCount: 1, pup: null, getMobFloor: () => 52, getMobGroundLevel: () => 52, playSpatialSound: vi.fn(), addNotification: says } as never);
  stand(300, 300, 0, 1);
  run(0.2);
  expect(tansy.out).toBe(false);
  stand(-20, 0, -1, 0);
  run(1);
  expect(tansy.out).toBe(true);
  expect(tansy.y).toBeGreaterThan(51.9);
  // Up to her, looking at her.
  const x = tansy.x - 2, z = tansy.z;
  stand(x, z, 1, 0);
  run(2);
  expect(tansy.with).not.toBe(null);
  stand(x, z, tansy.x - x, tansy.z - z);
  expect(tansyOffer()).toBe('act.tansy');
  tansySees();
  run(1.5);
  expect(tansy.plays).toBe('slash');
  run(0.5, (t) => stand(x, z, tansy.x - x, tansy.z - z, 5 * t));
  run(1.5, () => stand(x, z, tansy.x - x, tansy.z - z));
  expect(tansy.plays).toBe('leap');
  run(2);
  const heard: string[] = [];
  for (let i = 0; i < 3; i++) { run(7.5); stand(x, z, tansy.x - x, tansy.z - z); expect(talkToTansy()).toBe(true); heard.push(says.mock.lastCall![0]); }
  expect(new Set(heard).size).toBe(3);
  expect(heard[0]).toBe('tansy.keeper');
  stand(x, z, x - tansy.x, z - tansy.z);
  expect(tansyOffer()).toBe(null);

  // Once she has spoken, another press soon after asks her to play. With your back to her she is off, and she is found where she squats.
  stand(x, z, tansy.x - x, tansy.z - z);
  expect(tansyOffer()).toBe('act.hide');
  vi.spyOn(Math, 'random').mockReturnValueOnce(0.4);
  expect(talkToTansy()).toBe(true);
  expect(says.mock.lastCall![0]).toBe('hide.count');
  stand(-19, 0, -1, 0);
  run(20);
  expect(says.mock.lastCall![0]).toBe('hide.ready');
  expect(tansy.doing).toBe('sit');
  const beside = [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]].map(([dx, dz]) => ({ x: tansy.x + dx, z: tansy.z + dz })).find((p) => clearBetween(p, tansy))!, coins = useGameStore.getState().coins;
  stand(beside.x, beside.z, tansy.x - beside.x, tansy.z - beside.z);
  run(0.2);
  expect(says.mock.calls.slice(-2).map(([line]) => line)).toEqual(['hide.found', 'notice.coins']);
  expect(useGameStore.getState().coins).toBe(coins + 5);
  expect(tansy.plays).toBe('leap');
  useGameStore.setState({ siege: { wave: 1 } } as never);
  run(16);
  expect(tansy.out).toBe(false);
  expect(tansyOffer()).toBe(null);
  forgetTansy();
});
