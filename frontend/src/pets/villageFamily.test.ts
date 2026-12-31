// Fern and Odo in the running store: out by day, talking to whoever looks at them, and at dusk Odo's call has Tansy in before the night.
import { expect, it, vi } from 'vitest';
import { advance } from '../game/clock.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { GAME_UNITS_PER_SECOND, HALF_CYCLE_UNITS } from '../game/dayNight.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { stepTansy, tansy } from './villageChild.ts';
import { calledIn, familyOffer, forgetFamily, parents, stepParents, talkToFamily } from './villageFamily.ts';

const [fern, odo] = parents;
function stand(x: number, z: number, dx: number, dz: number) {
  const d = Math.hypot(dx, dz) || 1, elements = [1, 0, 0, 0, 0, 1, 0, 0, -dx / d, 0, -dz / d, 0, x, 53, z, 1], at = { x, y: 52.9 + EYE_HEIGHT_M, z };
  useGameStore.setState({ isAlive: true, playerPosition: at, gameCamera: { position: at, matrixWorld: { elements } } } as never);
}
let wall = 0;
const run = (s: number, each?: () => void) => { for (let t = 0; t < s; t += 0.05) { wall += 50; advance(wall, wall, false, 1); each?.(); stepParents(0.05); stepTansy(0.05, [], calledIn()); } };

it('they are there by day, have words of their own, and nobody is left out at dusk', () => {
  const says = vi.fn(), plays = vi.fn();
  useGameStore.setState({ isDay: true, gameTime: 100, siege: null, coach: null, nightCount: 1, pup: null, getMobFloor: () => 52, getMobGroundLevel: () => 52, playSpatialSound: plays, addNotification: says } as never);
  stand(300, 300, 0, 1);
  run(0.2);
  expect(fern.out).toBe(false);
  stand(-20, 0, -1, 0);
  run(16);
  expect([fern.out, odo.out, fern.doing, odo.doing]).toEqual([true, true, 'work', 'feed']);
  // Tansy may well be with them: she is moved off, so that it is her father who is looked at.
  const by = () => { tansy.x = -9; tansy.z = 9; stand(odo.x - 1.6, odo.z, 1, 0); };
  by();
  expect(familyOffer()).toBe('act.odo');
  const heard: string[] = [];
  for (let i = 0; i < 3; i++) { by(); expect(talkToFamily()).toBe(true); heard.push(says.mock.lastCall![0]); }
  expect(heard).toEqual(['odo.new', 'odo.hens', 'odo.fern']);
  expect(odo.doing).toBe('feed');
  stand(odo.x - 1.6, odo.z, -1, 0);
  expect(familyOffer()).toBe(null);

  stand(-20, 0, -1, 0);
  useGameStore.setState({ gameTime: HALF_CYCLE_UNITS - 40 * GAME_UNITS_PER_SECOND } as never);
  run(22);
  expect(plays.mock.calls.filter(([what]) => what === 'whistleHome')).toHaveLength(1);
  expect([tansy.out, fern.out, odo.out]).toEqual([false, false, false]);
  useGameStore.setState({ gameTime: HALF_CYCLE_UNITS * 2 + 5 } as never);
  run(1);
  expect([tansy.out, fern.out, odo.out]).toEqual([true, true, true]);
  forgetFamily();
});
