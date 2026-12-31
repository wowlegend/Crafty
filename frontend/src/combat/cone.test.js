import { it, expect } from 'vitest';
import { isPointInCone } from './cone.js';

it('a blow reaches what stands before the hero, within its arm and its arc and about their height, and nothing else', () => {
  const met = (x, y, z) => isPointInCone({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, { x, y, z }, 4.5, Math.PI / 2); // 45 degrees to a side
  expect([met(0, 0, -3), met(1, 0, -3), met(0, 2.2, -3)]).toEqual([true, true, true]);
  expect([met(0, 0, 3), met(4, 0, -0.2), met(0, 0, -9), met(0, 3, -3), met(0, -3, -3)], 'behind, beside, too far, above, below').toEqual([false, false, false, false, false]);
});
