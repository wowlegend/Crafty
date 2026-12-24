import { it, expect } from 'vitest';
import { moveVector } from './locomotion.js';
import { dodgeDirection } from './dodge.js';

it('a dodge goes the way the same keys walk, whichever way the camera looks, straight down too', () => {
  const KEYS = [{ moveF: true }, { moveB: true }, { moveL: true }, { moveR: true }, { moveF: true, moveR: true }, { moveB: true, moveL: true }];
  for (const level of [0, 0.0315, 0.0317, 1]) for (let a = 0.1; a < 6.3; a += 0.4) for (const keys of KEYS) { // about 0.0316 the camera counts as looking straight down
    const cx = Math.cos(a) * level, cz = Math.sin(a) * level;
    const walk = moveVector(cx, cz, keys, 1), dodge = dodgeDirection(cx, cz, keys);
    expect(walk.moving).toBe(true);
    expect(Math.hypot(walk.x - dodge.x, walk.z - dodge.z), `${level} ${a.toFixed(1)} ${JSON.stringify(keys)}`).toBeLessThan(1e-9);
  }
});

it('and straight ahead with no key held, or with two that undo each other', () => {
  for (const keys of [{}, { moveF: true, moveB: true }]) expect(dodgeDirection(0, -1, keys)).toMatchObject({ x: 0, z: -1 });
});
