import { describe, it, expect } from 'vitest';
import { cubeBlocks, mergeMeshes, groundMask, isGround, clearGround, fieldInputs, slotOf, chunkSurface, chunkColumns } from '../../src/world/smoothChunk.js';
import { makeWorldNoise } from '../../src/world/worldNoise.js';
import { SPAN, APRON, SMOOTH, CUBE, AIR, fieldIndex } from '../../src/world/smoothMesher.js';
import { CHUNK_SIZE, CHUNK_HEIGHT, voxelIndex, CHUNK_VOLUME } from '../../src/world/chunkLayout.js';

// World W2 U2: which cells are ground, what the cube mesher is left with, and what a chunk assumes of a neighbour not
// yet built. The worker's own gate (tests/gates/smooth-ground-worker-gates.test.js) drives the whole of it.
const GRASS = 1, STONE = 3, WOOD = 6, WATER = 9;
const TOP = 40;

/** A flat chunk: stone to TOP - 1, grass at TOP, all of it natural ground. */
function flat() {
  const blocks = new Uint8Array(CHUNK_VOLUME);
  for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
    for (let y = 0; y < TOP; y++) blocks[voxelIndex(x, y, z)] = STONE;
    blocks[voxelIndex(x, TOP, z)] = GRASS;
  }
  return { blocks, ground: groundMask(blocks, blocks) };
}
/** Cell (x, y, z) set to `b`, as an edit does: no longer ground. */
const edit = (c, x, y, z, b) => { const i = voxelIndex(x, y, z); c.blocks[i] = b; clearGround(c.ground, i); };
const columnsAt = (top = TOP) => ({ topY: new Int16Array(SPAN * SPAN).fill(top), top: new Uint8Array(SPAN * SPAN).fill(GRASS), second: new Uint8Array(SPAN * SPAN).fill(2) });

describe('natural ground', () => {
  it('is a solid cell still holding the terrain pass block; air, water and a stamped cell are not', () => {
    const blocks = Uint8Array.from([GRASS, STONE, 0, WATER, STONE, 0, 0, 0, GRASS]);
    const pass = Uint8Array.from([GRASS, GRASS, 0, WATER, 0, 0, 0, 0, GRASS]); // cell 4: stamped (cleared in the pass)
    const g = groundMask(blocks, pass);
    expect([0, 1, 2, 3, 4, 8].map((i) => isGround(g, i))).toEqual([1, 0, 0, 0, 0, 1]);
  });

  it('an edit takes a cell from the ground, even one that puts the same block back', () => {
    const c = flat();
    const i = voxelIndex(3, TOP, 3);
    expect(isGround(c.ground, i)).toBe(1);
    edit(c, 3, TOP, 3, GRASS);
    expect(isGround(c.ground, i)).toBe(0);
    expect(isGround(c.ground, i + 1), 'its neighbour in the byte keeps its bit').toBe(1);
  });
});

describe('the cube mesher is left only cubes, each with its foot', () => {
  it('ground cells are air to it, and the ground cell under a trunk takes the trunk block', () => {
    const c = flat();
    for (let y = TOP + 1; y <= TOP + 4; y++) edit(c, 5, y, 5, WOOD);
    const out = cubeBlocks(c.blocks, c.ground, new Uint8Array(CHUNK_VOLUME));
    expect(out[voxelIndex(5, TOP, 5)], 'the foot').toBe(WOOD);
    expect(out[voxelIndex(5, TOP - 1, 5)], 'one cell, no deeper').toBe(0);
    for (let y = TOP + 1; y <= TOP + 4; y++) expect(out[voxelIndex(5, y, 5)]).toBe(WOOD);
    let solid = 0;
    for (let i = 0; i < out.length; i++) if (out[i]) solid++;
    expect(solid, 'nothing else is left').toBe(5);
  });

  it('a cube over a dug cell, or a stamped cube on stamped ground, gets no foot; water is no cube', () => {
    const c = flat();
    edit(c, 2, TOP, 2, 0); // dug
    edit(c, 2, TOP + 1, 2, WOOD);
    edit(c, 8, TOP, 8, GRASS); // not ground: a cube already
    edit(c, 8, TOP + 1, 8, STONE);
    edit(c, 11, TOP + 1, 11, WATER);
    const out = cubeBlocks(c.blocks, c.ground, new Uint8Array(CHUNK_VOLUME));
    expect(out[voxelIndex(2, TOP, 2)]).toBe(0);
    expect(out[voxelIndex(8, TOP, 8)], 'a cell that is not ground is a cube in its own right').toBe(GRASS);
    expect(out[voxelIndex(11, TOP, 11)], 'water stands on ground with no foot').toBe(0);
  });
});

describe('the apron: a neighbour as it is, or as generation leaves it when it is not built', () => {
  it('reads it as generation leaves it: ground to the natural top, air above', () => {
    const own = flat();
    const { kind, synthetic } = fieldInputs(columnsAt(), (dx, dz) => (dx === 0 && dz === 0 ? own : null));
    expect(synthetic, 'all eight neighbours').toBe(0b111101111);
    expect(kind[fieldIndex(-1, TOP, 3)]).toBe(SMOOTH);
    expect(kind[fieldIndex(-1, TOP + 1, 3)]).toBe(AIR);
    expect(kind[fieldIndex(CHUNK_SIZE, 0, CHUNK_SIZE)]).toBe(SMOOTH);
  });

  it('reads a built neighbour as it is: its trunk a cube, its dug cell air', () => {
    const own = flat();
    const west = flat();
    edit(west, CHUNK_SIZE - 1, TOP, 4, 0);
    edit(west, CHUNK_SIZE - 1, TOP + 1, 6, WOOD);
    const { kind, synthetic } = fieldInputs(columnsAt(), (dx, dz) => (dx === 0 && dz === 0 ? own : dx === -1 && dz === 0 ? west : null));
    expect(synthetic & (1 << slotOf(-1, 0)), 'the west is built').toBe(0);
    expect(kind[fieldIndex(-1, TOP, 4)]).toBe(AIR);
    expect(kind[fieldIndex(-1, TOP + 1, 6)]).toBe(CUBE);
    expect(kind[fieldIndex(-1, TOP, 5)]).toBe(SMOOTH);
  });
});

describe('the two meshes are one geometry', () => {
  it('concatenates every array and moves the second mesh indices past the first mesh vertices', () => {
    const m = (n, base) => ({
      positions: new Float32Array(n * 3).fill(base), normals: new Float32Array(n * 3), colors: new Float32Array(n * 3).fill(base),
      uvs: new Float32Array(n * 2), ao: new Float32Array(n), indices: Uint32Array.from({ length: n }, (_, i) => i),
    });
    const out = mergeMeshes(m(4, 1), m(3, 2));
    expect(out.positions.length).toBe(21);
    expect(out.uvs.length).toBe(14);
    expect(out.ao.length).toBe(7);
    expect([...out.indices]).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(out.colors[12]).toBe(2);
    expect(out.indices).toBeInstanceOf(Uint32Array);
  });
});

it('SETUP: the apron is two cells (one for the surface, one for its occlusion)', () => {
  expect(APRON).toBe(2);
  expect(CHUNK_HEIGHT).toBe(256);
});

describe("the field's scale on real ground", () => {
  it('two chunks give every column they share the same scale, on the apron rim too, so the seam stays closed', () => {
    const { noise2D } = makeWorldNoise(12345);
    // A jungle hillside 1.1 km west climbing three metres a metre, where a one-sided rim would read another slope.
    const cx = -68, cz = 29;
    const columns = (cx, cz) => {
      const near = Array.from({ length: 9 }, (_, slot) => chunkSurface(noise2D, cx + (slot % 3) - 1, cz + Math.floor(slot / 3) - 1));
      return chunkColumns((dx, dz) => near[slotOf(dx, dz)]);
    };
    const pairs = [[columns(cx, cz), columns(cx + 1, cz), 1, 0], [columns(cx, cz), columns(cx, cz + 1), 0, 1]];
    let shared = 0, steep = 0;
    for (const [a, b, dx, dz] of pairs) {
      for (let z = -APRON; z < CHUNK_SIZE + APRON; z++) {
        for (let x = -APRON; x < CHUNK_SIZE + APRON; x++) {
          const bx = x - dx * CHUNK_SIZE, bz = z - dz * CHUNK_SIZE;
          if (bx < -APRON || bz < -APRON || bx >= CHUNK_SIZE + APRON || bz >= CHUNK_SIZE + APRON) continue;
          const ka = a.scale[(z + APRON) * SPAN + (x + APRON)], kb = b.scale[(bz + APRON) * SPAN + (bx + APRON)];
          expect(kb, `column (${x}, ${z})`).toBe(ka);
          shared++;
          if (ka < 0.6) steep++;
        }
      }
    }
    expect(shared).toBe(2 * 4 * SPAN);
    expect(steep, 'SETUP: the shared columns include steep ground').toBeGreaterThan(10);
  });
});
