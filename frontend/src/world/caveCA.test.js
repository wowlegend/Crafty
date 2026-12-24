// The smoothing of the caves (world/caveCA.ts), which must treat a chunk's border as it treats its middle: past the edge a cell is unknown, not wall.
import { describe, it, expect } from 'vitest';
import { applyCaveCA } from './caveCA.ts';

const SIZE = 16, H = 20;
const idx = (x, y, z) => x + z * SIZE + y * SIZE * SIZE;
const chunk = (block, others = {}, passes = 1) => {
  const b = new Uint8Array(SIZE * SIZE * H).fill(block);
  for (const [at, v] of Object.entries(others)) b[idx(...at.split(',').map(Number))] = v;
  applyCaveCA(b, SIZE, H, passes);
  return (x, y, z) => b[idx(x, y, z)];
};

describe('applyCaveCA', () => {
  it('fills a pocket in rock, carves a block in the open, and leaves water and the lowest and highest layers alone', () => {
    expect(chunk(3, { '8,8,8': 0 })(8, 8, 8)).toBe(3);
    expect(chunk(3, { '8,8,8': 9 })(8, 8, 8)).toBe(9);
    const open = chunk(0, { '8,8,8': 3, '5,0,5': 3, [`5,${H - 1},5`]: 3 });
    expect([open(8, 8, 8), open(5, 0, 5), open(5, H - 1, 5)]).toEqual([0, 3, 3]);
  });

  it('a tunnel three wide runs on through the chunk\'s edge, and an open cave gets no wall there', () => {
    const bore = {};
    for (let x = 0; x < SIZE; x++) for (const y of [7, 8, 9]) for (const z of [7, 8, 9]) bore[`${x},${y},${z}`] = 0;
    const cut = chunk(3, bore, 2);
    expect([0, 8, 15].map((x) => cut(x, 8, 8))).toEqual([0, 0, 0]);
    const open = chunk(0, {}, 2);
    for (let y = 1; y < H - 1; y++) for (let z = 0; z < SIZE; z++) expect(open(0, y, z) + open(SIZE - 1, y, z)).toBe(0);
  });

  it('a cell at the edge with 10 solids of the 18 it has stays open: nine more past the edge would have closed it', () => {
    const cave = Object.fromEntries(['0,8,8', '0,7,8', '0,9,8', '0,8,7', '0,8,9', '1,8,8', '1,7,8', '1,9,8', '1,8,9'].map((k) => [k, 0]));
    expect(chunk(3, cave)(0, 8, 8)).toBe(0);
  });
});
