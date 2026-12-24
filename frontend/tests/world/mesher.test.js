// The cubes' mesh (world/mesher.ts), held to the voxels it was made from: every block's outer faces once, turned outward, wearing the block, the biome and
// the shade of their own place, however many are merged into one quad. On land of the world's own shape, and on a small world of every kind of step.
import { describe, it, expect } from 'vitest';
import { generateMesh } from '../../src/world/mesher.ts';
import { cornerAO } from '../../src/world/vertexAO.ts';
import { land } from '../../scripts/bench/terrain.mjs';
import { BLOCK_ID } from '../../src/world/blockIds.ts';
import { CHUNK_AREA, CHUNK_HEIGHT, CHUNK_SIZE, CHUNK_VOLUME, chunkOf, columnIndex, voxelIndex } from '../../src/world/chunkLayout.ts';

const box = (blocks, block, [x0, x1], [y0, y1], [z0, z1]) => {
  for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) blocks[voxelIndex(x, y, z)] = block;
  return blocks;
};
const slab = (top, block = BLOCK_ID.stone) => box(new Uint8Array(CHUNK_VOLUME), block, [0, 16], [0, top], [0, 16]);

/** Steps, a pillar, a block in the air, water beside, on and inside the stone, and two biomes. */
function steps() {
  const blocks = slab(12);
  box(blocks, BLOCK_ID.grass, [12, 16], [12, 13], [0, 4]);
  box(blocks, BLOCK_ID.grass, [6, 7], [12, 15], [12, 13]);
  box(blocks, BLOCK_ID.gold, [12, 13], [20, 21], [12, 13]);
  box(blocks, BLOCK_ID.water, [0, 8], [12, 14], [0, 8]);
  box(blocks, BLOCK_ID.water, [8, 9], [5, 6], [8, 9]);
  box(blocks, BLOCK_ID.water, [0, 1], [0, 8], [15, 16]);
  return { blocks, biomes: Uint8Array.from({ length: CHUNK_AREA }, (_, i) => (i % 16 < 7 ? 1 : 4)) };
}

const WORLDS = [['steps', steps()], ...[[4, 2], [0, 8], [-7, 2], [12, -9]].map(([cx, cz]) => [`land at ${cx}, ${cz}`, land(cx, cz)])];
const meshed = ({ blocks, biomes }) => generateMesh(0, 0, blocks, biomes);
const quadsOf = (m) => Array.from({ length: m.positions.length / 12 }, (_, q) => {
  const of = (a, n) => [0, 1, 2, 3].map((k) => Array.from(a.slice((q * 4 + k) * n, (q * 4 + k + 1) * n)));
  return { at: of(m.positions, 3), n: of(m.normals, 3), uv: of(m.uvs, 2), look: of(m.colors, 3), ao: of(m.ao, 1).flat(), tris: [0, 3].map((t) => Array.from(m.indices.slice(q * 6 + t, q * 6 + t + 3), (i) => i - q * 4)) };
});
const minus = (a, b) => a.map((v, i) => v - b[i]);
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const dot = (u, v) => u.reduce((s, x, i) => s + x * v[i], 0);

describe.each(WORLDS)('%s', (_, world) => {
  const { blocks, biomes } = world, mesh = meshed(world), quads = quadsOf(mesh);
  const blockAt = ([x, y, z]) => (x < 0 || y < 0 || z < 0 || x > 15 || z > 15 || y >= CHUNK_HEIGHT ? 0 : blocks[voxelIndex(x, y, z)]);
  const solid = (p) => { const b = blockAt(p); return b !== 0 && b !== BLOCK_ID.water; };

  it('draws every face between a block and air or water once, as its own block in its own biome, and none of water', () => {
    const drawn = new Set();
    for (const { at, n: [n], look } of quads) {
      const a = n.findIndex((v) => v), [b, c] = [0, 1, 2].filter((i) => i !== a), span = (i) => [Math.min(...at.map((p) => p[i])), Math.max(...at.map((p) => p[i]))];
      for (let i = span(b)[0]; i < span(b)[1]; i++) for (let j = span(c)[0]; j < span(c)[1]; j++) {
        const cell = [];
        cell[a] = at[0][a] - (n[a] > 0 ? 1 : 0); cell[b] = i; cell[c] = j;
        const face = `${cell} ${n}`;
        if (drawn.has(face) || !solid(cell) || look.some(([block, biome]) => block !== blockAt(cell) || biome !== biomes[columnIndex(cell[0], cell[2])])) throw new Error(`a wrong face: ${face}`);
        drawn.add(face);
      }
    }
    let open = 0;
    for (let y = 0; y < CHUNK_HEIGHT; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      if (solid([x, y, z])) for (const [i, j, k] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) if (!solid([x + i, y + j, z + k])) open++;
    }
    expect(drawn.size).toBe(open);
  });

  it('turns every triangle outward and splits each quad along its brighter diagonal', () => {
    const splits = new Set();
    for (const { at, n, ao, tris } of quads) {
      expect(new Set(n.map(String)).size).toBe(1);
      for (const [i, j, k] of tris) expect(dot(cross(minus(at[j], at[i]), minus(at[k], at[i])), n[0])).toBeGreaterThan(0);
      const [i, j] = tris[0].filter((v) => tris[1].includes(v)).sort(), [k, l] = [0, 1, 2, 3].filter((v) => v !== i && v !== j);
      expect(ao[i] + ao[j]).toBeGreaterThanOrEqual(ao[k] + ao[l]);
      splits.add(`${i}${j}`);
    }
    expect(splits.size).toBe(2);
  });

  it('lays a tile on every block, upright on its sides', () => {
    for (const { at, n: [n], uv } of quads) {
      for (const [i, j] of [[0, 1], [0, 3]]) expect(Math.hypot(...minus(uv[j], uv[i]))).toBeCloseTo(Math.hypot(...minus(at[j], at[i])), 6);
      if (n[1]) continue;
      expect(uv[0][1] - at[0][1], 'a tile starts at the foot of a block').toSatisfy(Number.isInteger);
      for (let k = 1; k < 4; k++) expect(uv[k][1] - uv[0][1]).toBe(at[k][1] - at[0][1]);
    }
  });

  it('shades each corner of the ground by what stands round it, however much is merged', () => {
    const tops = quads.filter(({ n: [n] }) => n[1] === 1);
    let shaded = 0;
    for (const { at, ao, tris } of tops) {
      const xs = at.map((p) => p[0]), zs = at.map((p) => p[2]), y = at[0][1];
      const drawnAt = (x, z) => {
        for (const t of tris) {
          const [a, b, c] = t.map((k) => [at[k][0], at[k][2]]), d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
          const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (z - c[1])) / d, v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (z - c[1])) / d;
          if (u > -1e-9 && v > -1e-9 && u + v < 1 + 1e-9) return u * ao[t[0]] + v * ao[t[1]] + (1 - u - v) * ao[t[2]];
        }
        return NaN;
      };
      for (let x = Math.min(...xs); x < Math.max(...xs); x++) for (let z = Math.min(...zs); z < Math.max(...zs); z++) for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const want = cornerAO(solid([x + i, y, z]), solid([x, y, z + k]), solid([x + i, y, z + k]));
        if (want < 3) shaded++;
        expect(Math.abs(drawnAt(x + (i < 0 ? 0.01 : 0.99), z + (k < 0 ? 0.01 : 0.99)) - want), `${x} ${y} ${z}`).toBeLessThan(0.1);
      }
    }
    expect(shaded).toBeGreaterThan(0);
  });
});

describe('the whole mesh', () => {
  it('merges: a slab is six quads, and land takes a few hundred a chunk; nothing is nothing', () => {
    expect(quadsOf(generateMesh(0, 0, slab(3)))).toHaveLength(6);
    for (const [name, world] of WORLDS) expect(meshed(world).indices.length / 6, name).toBeLessThan(400);
    for (const blocks of [new Uint8Array(CHUNK_VOLUME), slab(8, BLOCK_ID.water)]) expect(generateMesh(0, 0, blocks).indices).toHaveLength(0);
  });

  it('is the same whatever was meshed before', () => {
    const alone = meshed(WORLDS[0][1]);
    meshed(WORLDS[2][1]);
    expect(meshed(WORLDS[0][1])).toEqual(alone);
  });
});

it('every voxel has a place of its own in its chunk: x fastest, then z, then y, as the saves have it', () => {
  const places = new Set();
  for (let y = 0; y < CHUNK_HEIGHT; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) places.add(voxelIndex(x, y, z));
  expect([places.size, Math.min(...places), Math.max(...places)]).toEqual([CHUNK_VOLUME, 0, CHUNK_VOLUME - 1]);
  expect([voxelIndex(1, 0, 0), voxelIndex(0, 0, 1), voxelIndex(0, 1, 0)]).toEqual([1, 16, 256]);
  expect([chunkOf(-0.5), chunkOf(15.99), chunkOf(16)]).toEqual([-1, 0, 1]);
});

it('a corner is as dark as what stands at it: open, one side or the corner, both, and a nook', () => {
  const [o, i] = [false, true];
  expect([[o, o, o], [i, o, o], [o, i, o], [o, o, i], [i, o, i], [o, i, i], [i, i, o], [i, i, i]].map((c) => cornerAO(...c))).toEqual([3, 2, 2, 2, 1, 1, 0, 0]);
});
