import { beforeEach, expect, it } from 'vitest';
import { _resetShake, decayShake, shakeDir, shakeTrauma } from '../../src/game/cameraShakeChannel.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';

const shake = (...hit) => { useGameStore.getState().triggerCameraShake(...hit); return shakeTrauma(); };
beforeEach(() => _resetShake());

it('a hit adds to the shake there is, never cuts it short, and no number of them goes past the whole', () => {
  const one = shake(0.4);
  expect(one).toBeGreaterThan(0);
  expect(shake(0.4)).toBeGreaterThan(one);
  const roar = shake(1.8);
  expect(shake(0.1)).toBeGreaterThanOrEqual(roar);
  for (let i = 0; i < 20; i++) shake(1.8);
  expect(shakeTrauma()).toBe(1);
});

it('dies away as fast at any frame rate, keeps the way of the blow, and ends', () => {
  const left = [60, 120].map((frames) => {
    _resetShake();
    for (let i = 0; i < 3; i++) shake(1.8, 0.6, -0.8);
    for (let i = 0; i < frames / 5; i++) decayShake(1 / frames);
    return shakeTrauma();
  });
  expect(left[0]).toBeGreaterThan(0);
  expect(left[1]).toBeCloseTo(left[0], 5);
  shake(0.1); // a hit from nowhere in particular
  expect(shakeDir()).toEqual([0.6, -0.8]);
  for (let i = 0; i < 300; i++) decayShake(1 / 60);
  expect(shakeTrauma()).toBe(0);
});
