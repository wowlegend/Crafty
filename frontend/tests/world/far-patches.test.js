import { describe, it, expect } from 'vitest';
import { FAR_LEVELS, FAR_STEP, FAR_BLOCKS, FAR_REACH, FAR_N, farCell, levelOrigin, makeLevel, moveLevel, LEVEL_ARRAYS } from '../../src/world/farLevels.js';
import { MAX_PATCHES, PATCH_STRIDE, RING_CELLS, MORPH_FROM, MORPH_TO, selectPatches } from '../../src/world/farPatches.js';
import { makeWorldNoise } from '../../src/world/worldNoise.js';

const EVERYWHERE = Array.from({ length: 6 }, () => ({ normal: { x: 0, y: 1, z: 0 }, constant: 1e6 }));
const mapsAt = (x, z) => Array.from({ length: FAR_LEVELS }, (_, l) => ({
  ox: levelOrigin(x, l), oz: levelOrigin(z, l), bounds: new Float32Array(FAR_BLOCKS * FAR_BLOCKS * 2),
}));
const none = { data: new Uint8Array(4), originX: 1e6, originZ: 1e6, size: 2 };
function patchesAt(x, z, maps = mapsAt(x, z), mask = none) {
  const edge = new Float32Array(MAX_PATCHES * PATCH_STRIDE), open = new Float32Array(MAX_PATCHES * PATCH_STRIDE);
  const count = selectPatches({ x, z, planes: EVERYWHERE, maps, mask, edge, open });
  const list = (a, n) => Array.from({ length: n }, (_, i) => ({ x: a[i * 4], z: a[i * 4 + 1], cell: a[i * 4 + 2], level: a[i * 4 + 3], size: a[i * 4 + 2] * FAR_STEP }));
  return { edge: list(edge, count.edge), open: list(open, count.open) };
}
const PLACES = [[0, 0], [-1500.3, 600.7], [31.9, -32.1], [2047.5, -1023.5]];

describe('the far land\'s patches', () => {
  it('cover the land round the eye once, with no hole and no overlap, in as many patches as a frame holds', () => {
    for (const [x, z] of PLACES) {
      const { open } = patchesAt(x, z);
      expect(open.length).toBeLessThan(MAX_PATCHES * 0.8);
      for (let i = 0; i < 4000; i++) {
        const a = i * 2.39996, r = Math.sqrt(i / 4000) * FAR_REACH;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        const on = open.filter((p) => px >= p.x && pz >= p.z && px < p.x + p.size && pz < p.z + p.size);
        expect(on.length, `${px}, ${pz}`).toBe(1);
      }
    }
  });

  it('meet without a crack: where a fine patch touches a coarse one, the fine has slid and the coarse has not begun to', () => {
    for (const [x, z] of PLACES) {
      const { open } = patchesAt(x, z);
      let shared = 0;
      for (const f of open) {
        for (const c of open) {
          if (c.level <= f.level) continue;
          const x0 = Math.max(f.x, c.x), x1 = Math.min(f.x + f.size, c.x + c.size), z0 = Math.max(f.z, c.z), z1 = Math.min(f.z + f.size, c.z + c.size);
          if (x1 < x0 || z1 < z0 || (x1 === x0 && z1 === z0)) continue;
          shared += 1;
          expect(c.level, 'a patch beside one two sizes finer').toBe(f.level + 1);
          for (let t = 0; t <= 1; t += 1 / 32) {
            const d = Math.hypot(x0 + (x1 - x0) * t - x, z0 + (z1 - z0) * t - z);
            expect(d / (f.cell * RING_CELLS)).toBeGreaterThanOrEqual(MORPH_TO);
            expect(d / (c.cell * RING_CELLS)).toBeLessThanOrEqual(MORPH_FROM);
          }
        }
      }
      expect(shared).toBeGreaterThan(20);
    }
  });

  it('draw coarse ground, not none, while the fine maps are still on their way', () => {
    const maps = mapsAt(10, 10);
    maps[0] = maps[1] = null;
    const { open } = patchesAt(10, 10, maps);
    expect(Math.min(...open.map((p) => p.level))).toBe(2);
  });

  it('leave loaded ground to the loaded chunks, and cut only the patches that share it', () => {
    const size = 64, data = new Uint8Array(size * size);
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) data[(j + 32) * size + i + 32] = 255;
    const { edge, open } = patchesAt(8, 8, mapsAt(8, 8), { data, size, originX: -32, originZ: -32 });
    const over = (p) => p.x < 80 && p.z < 80 && p.x + p.size > -64 && p.z + p.size > -64;
    expect(edge.length).toBeGreaterThan(0);
    expect(edge.every(over)).toBe(true);
    expect(open.some(over)).toBe(false);
    // The loaded ground stops short of its far sides: far ground lies under that strip, or the sky shows through it.
    const under = (x, z) => edge.some((p) => x >= p.x && z >= p.z && x < p.x + p.size && z < p.z + p.size);
    for (let t = -63; t < 80; t += 4) for (const [x, z] of [[t, 79], [t, -63], [79, t], [-63, t]]) expect(under(x, z), `${x}, ${z}`).toBe(true);
    expect(under(8, 8)).toBe(false);
  });
});

describe('the far land\'s maps', () => {
  it('moved are the maps built afresh', () => {
    const { noise2D } = makeWorldNoise(12345);
    const seed = 12345, outer = makeLevel(1), a = makeLevel(0), b = makeLevel(0);
    moveLevel(outer, null, noise2D, seed, levelOrigin(-1500, 1), levelOrigin(600, 1));
    const ox = levelOrigin(-1500, 0), oz = levelOrigin(600, 0);
    moveLevel(a, outer, noise2D, seed, ox, oz);
    const moved = moveLevel(a, outer, noise2D, seed, ox + FAR_STEP, oz - FAR_STEP);
    moveLevel(b, outer, noise2D, seed, ox + FAR_STEP, oz - FAR_STEP);
    expect(moved).toBeLessThan(FAR_N * FAR_N * 0.2);
    for (const name of LEVEL_ARRAYS) {
      const k = a[name].length / (FAR_N * FAR_N);
      let off = 0;
      // The outermost texels' normals are one-sided and nothing is drawn from them.
      for (let j = 2; j < FAR_N - 2; j++) for (let i = 2 * k; i < (FAR_N - 2) * k; i++) if (a[name][j * FAR_N * k + i] !== b[name][j * FAR_N * k + i]) off += 1;
      expect(off, name).toBeLessThan(100); // of half a million: a crown on the seam
    }
    expect(farCell(FAR_LEVELS - 1) * RING_CELLS).toBeGreaterThan(FAR_REACH);
  });
});
