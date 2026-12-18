import { describe, it, expect } from 'vitest';
import { meadowClumps, blendedGround, MEADOW_LAYERS, ORIGIN_STRIDE, TINT_STRIDE, HIDDEN_LAYER } from './meadow.js';

const SIZE = 16;
const allGrass = () => new Uint8Array(SIZE * SIZE).fill(1);
const flat = () => 41;
const run = (over = {}) => meadowClumps({ grass: allGrass(), size: SIZE, originX: -32, originZ: 48, groundAt: flat, ...over });

const clump = (m, i) => ({ x: m.origins[i * ORIGIN_STRIDE], y: m.origins[i * ORIGIN_STRIDE + 1], z: m.origins[i * ORIGIN_STRIDE + 2], layer: m.origins[i * ORIGIN_STRIDE + 3] });

describe('the meadow\'s clumps', () => {
  it('holds every layer of every grass column, stored layer by layer', () => {
    const m = run();
    expect(m.columns).toBe(SIZE * SIZE);
    expect(m.count).toBe(SIZE * SIZE * MEADOW_LAYERS);
    expect(m.origins).toHaveLength(m.count * ORIGIN_STRIDE);
    expect(m.tints).toHaveLength(m.count * TINT_STRIDE);
    for (let i = 0; i < m.count; i++) expect(clump(m, i).layer).toBe(Math.floor(i / m.columns));
  });

  it('puts the first two layers over the whole chunk: every column has its clumps inside it, no bare rows', () => {
    const m = run();
    const seen = new Uint8Array(SIZE * SIZE);
    for (let i = 0; i < 2 * m.columns; i++) {
      const c = clump(m, i);
      const x = Math.floor(c.x + 32), z = Math.floor(c.z - 48);
      expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(SIZE);
      expect(z).toBeGreaterThanOrEqual(0); expect(z).toBeLessThan(SIZE);
      seen[x + z * SIZE]++;
    }
    expect([...seen].every((n) => n === 2), 'a column holds other than two clumps in the first two layers').toBe(true);
  });

  it('spreads a column\'s first clumps over its square metre, not in one corner', () => {
    const m = run();
    // The first four clumps of one column fall in at least three of its four quarters.
    const quarters = new Set();
    for (let k = 0; k < 4; k++) {
      const c = clump(m, k * m.columns + 37);
      quarters.add(`${Math.floor((c.x - Math.floor(c.x)) * 2)}${Math.floor((c.z - Math.floor(c.z)) * 2)}`);
    }
    expect(quarters.size).toBeGreaterThanOrEqual(3);
  });

  it('grows only on grass columns', () => {
    const grass = new Uint8Array(SIZE * SIZE);
    grass[5] = 1; grass[200] = 1;
    const m = run({ grass });
    expect(m.columns).toBe(2);
    const cols = new Set();
    for (let i = 0; i < m.count; i++) { const c = clump(m, i); cols.add(Math.floor(c.x + 32) + Math.floor(c.z - 48) * SIZE); }
    expect([...cols].sort((a, b) => a - b)).toEqual([5, 200]);
  });

  it('hides the clumps whose ground is unknown and keeps every other clump where it was', () => {
    const groundAt = (lx, lz) => (lx >= 3 && lx < 3.5 && lz >= 0 && lz < 1 ? NaN : 41);
    const m = run({ groundAt });
    const plain = run();
    expect(m.columns).toBe(SIZE * SIZE);
    let hidden = 0;
    for (let i = 0; i < m.count; i++) {
      const c = clump(m, i);
      const unknown = c.x + 32 >= 3 && c.x + 32 < 3.5 && c.z - 48 < 1;
      expect(c.layer, `clump ${i}`).toBe(unknown ? HIDDEN_LAYER : clump(plain, i).layer);
      if (unknown) hidden++;
      else expect([c.x, c.y, c.z]).toEqual([clump(plain, i).x, 41, clump(plain, i).z]);
    }
    expect(hidden, 'SETUP: some clumps fall on the unknown ground').toBeGreaterThan(2);
    expect(hidden).toBeLessThan(MEADOW_LAYERS);
  });

  it('tints each clump by its biome around a spread centred on it', () => {
    const biomeIds = new Uint8Array(SIZE * SIZE).fill(1);
    const m = run({ biomeIds, biomeTint: [1, 1, 1, 1.2, 0.9, 0.6] });
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < m.count; i++) { r += m.tints[i * 3]; g += m.tints[i * 3 + 1]; b += m.tints[i * 3 + 2]; }
    expect(r / m.count).toBeCloseTo(1.2, 1);
    expect(g / m.count).toBeCloseTo(0.9, 1);
    expect(b / m.count).toBeCloseTo(0.6, 1);
    expect(new Set(Array.from(m.tints.subarray(0, 300), (v) => v.toFixed(3))).size).toBeGreaterThan(100);
  });

  it('is the same chunk every time it is built', () => {
    expect(run().origins).toEqual(run().origins);
  });
});

describe('the smooth ground under a clump', () => {
  const heights = (x, z) => 40 + x * 0.5 + z * 0.25;
  it('is the column centres\' heights blended by distance', () => {
    expect(blendedGround(heights, 3.5, 7.5)).toBeCloseTo(heights(3, 7), 6);
    expect(blendedGround(heights, 4, 7.5)).toBeCloseTo((heights(3, 7) + heights(4, 7)) / 2, 6);
    expect(blendedGround(heights, 0.2, 0.3)).toBeCloseTo(40 + -0.3 * 0.5 + -0.2 * 0.25, 6);
  });
  it('is unknown beside an edited column', () => {
    const edited = (x, z) => (x === 4 && z === 7 ? NaN : heights(x, z));
    expect(blendedGround(edited, 4.2, 7.6)).toBeNaN();
    expect(blendedGround(edited, 2.2, 7.6)).not.toBeNaN();
  });
});
