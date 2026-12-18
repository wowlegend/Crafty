import { describe, it, expect } from 'vitest';
import { columnTops, GRASS_CODE } from './grassField.js';

describe('columnTops (each column\'s top block, for the meadow)', () => {
  it('GRASS_CODE is the grass block id (1)', () => {
    expect(GRASS_CODE).toBe(1);
  });

  it('leaves an all-air column 0 and reads a column topped by a placed block as that block', () => {
    const SIZE = 2; const HEIGHT = 3;
    const index = (x, y, z) => x + z * SIZE + y * SIZE * SIZE;
    const blocks = new Uint8Array(SIZE * SIZE * HEIGHT);
    blocks[index(0, 1, 0)] = GRASS_CODE;
    blocks[index(1, 1, 0)] = GRASS_CODE; blocks[index(1, 2, 0)] = 7; // a block placed on the grass
    const { topCodes, topYs } = columnTops(blocks, index, SIZE, HEIGHT);
    expect([...topCodes]).toEqual([GRASS_CODE, 7, 0, 0]);
    expect([...topYs]).toEqual([1, 2, 0, 0]);
  });
});
