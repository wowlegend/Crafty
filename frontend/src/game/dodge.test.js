import { it, expect } from 'vitest';
import { moveVector } from './locomotion.js';
import { dodgeDirection, dodgeSpeed, isDodgeInvincible } from './dodge.js';

it('a dodge goes the way the same keys walk, whichever way the camera looks, straight down too', () => {
  const KEYS = [{ moveF: true }, { moveB: true }, { moveL: true }, { moveR: true }, { moveF: true, moveR: true }, { moveB: true, moveL: true }];
  for (const level of [0, 0.0315, 0.0317, 1]) for (let a = 0.1; a < 6.3; a += 0.4) for (const keys of KEYS) { // about 0.0316 the camera counts as looking straight down
    const cx = Math.cos(a) * level, cz = Math.sin(a) * level;
    const walk = moveVector(cx, cz, keys, 1), dodge = dodgeDirection(cx, cz, keys);
    expect(walk.moving).toBe(true);
    expect(Math.hypot(walk.x - dodge.x, walk.z - dodge.z), `${level} ${a.toFixed(1)} ${JSON.stringify(keys)}`).toBeLessThan(1e-9);
  }
});

it('the way of the key: ahead, back, left, right', () => {
  const went = (key, x = 0, z = -1) => { const d = dodgeDirection(x, z, { [key]: true }); return [Math.round(d.x) + 0, Math.round(d.z) + 0]; };
  expect(['moveF', 'moveB', 'moveL', 'moveR'].map((k) => went(k))).toEqual([[0, -1], [0, 1], [-1, 0], [1, 0]]);
  expect(['moveF', 'moveR'].map((k) => went(k, 1, 0)), 'looking along x').toEqual([[1, 0], [0, 1]]);
});

it('it bursts and slows, and only its first moments keep the player safe', () => {
  const pace = [0, 0.5, 1, 1.2].map(dodgeSpeed);
  expect(pace[0]).toBeGreaterThan(pace[1]);
  expect(pace[1]).toBeGreaterThan(pace[2]);
  expect(pace[2]).toBeGreaterThan(0);
  expect(pace[3]).toBe(pace[2]);
  expect([isDodgeInvincible(true, 0.1, 0.2), isDodgeInvincible(true, 0.3, 0.2), isDodgeInvincible(false, 0.1, 0.2)]).toEqual([true, false, false]);
});

it('and straight ahead with no key held, or with two that undo each other', () => {
  for (const keys of [{}, { moveF: true, moveB: true }]) expect(dodgeDirection(0, -1, keys)).toMatchObject({ x: 0, z: -1 });
});
