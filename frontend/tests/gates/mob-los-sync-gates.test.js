import { describe, it, expect } from 'vitest';
import { hasLineOfSight } from '../../src/game/mobLineOfSight.ts';

describe('mob LOS — off-grid endpoints are clamped', () => {
  it('the pure reference clamps an off-grid endpoint so a wall still blocks (no false clear)', () => {
    const g = new Array(81).fill(0); g[4 + 4 * 9] = 5; // tall column at (4,4)
    expect(hasLineOfSight(g, 0, 0, 15, 15)).toBe(false); // (15,15) off-grid -> clamped to (8,8)
  });

  it('a wall between two on-grid endpoints blocks, and open ground does not', () => {
    const wall = new Array(81).fill(0); wall[4 + 4 * 9] = 5;
    expect(hasLineOfSight(wall, 0, 4, 8, 4)).toBe(false); // straight through the tall column
    expect(hasLineOfSight(new Array(81).fill(0), 0, 4, 8, 4)).toBe(true); // flat ground is clear
  });

});
