import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { driveWave, frontAt, sendFrom } from './goldWave.ts';
import { wind } from './wind.ts';

vi.mock('three/tsl', async (all) => ({ ...(await all<object>()), Fn: () => () => null }));

it('a wave runs out from the fire that takes before one\'s eyes, and from a shrine that is lit, and none from those a world brings', () => {
  const camera = new THREE.PerspectiveCamera(), passes = vi.fn(), me = { x: 0, z: 30 }, strongest = () => Math.max(...wind.blasts.map((b) => b[3]));
  const go = (seconds: number, fire: boolean | null, lit: readonly string[]) => { let most = 0; for (let t = 0; t < seconds; t += 0.05) { driveWave(camera, 0.05, fire, lit, me, passes); most = Math.max(most, strongest()); wind.blasts.forEach((b) => { b[3] = 0; }); } return most; };
  const none: string[] = [], one = ['4_4'], two = ['4_4', '0_2'];
  expect(go(3, null, none)).toBe(0);
  expect(go(3, true, one), 'a world that is loaded').toBe(0);
  expect(go(3, true, two), 'a shrine is lit').toBeGreaterThan(1);
  expect(passes).toHaveBeenCalledTimes(1);
  go(9, true, two);
  expect(go(3, true, two), 'it has gone by').toBe(0);
  expect(go(3, false, two)).toBe(0);
  expect(go(3, true, two), 'the Hearth takes again').toBeGreaterThan(1);
  expect(frontAt(9)).toBeGreaterThan(150);
});

it('the great mountain\'s wave comes from its side of the land and goes by whoever stands there', () => {
  const camera = new THREE.PerspectiveCamera(), passes = vi.fn(), me = { x: 40, z: 30 }, lit: string[] = [];
  driveWave(camera, 0.05, true, lit, me, passes);
  sendFrom(me.x, me.z, [-0.24, 0.26, -0.94]);
  let at = 0;
  for (let t = 0; t < 9 && !passes.mock.calls.length; t += 0.05) { driveWave(camera, 0.05, true, lit, me, passes); at = t; }
  expect(at).toBeGreaterThan(4);
  expect(at).toBeLessThan(7.5);
});
