import { describe, it, expect, beforeEach } from 'vitest';
import {
  LOADED_MASK_SIZE, buildLoadedMask,
  markChunkLoaded, markChunkUnloaded, loadedChunkSet, loadedChunksVersion, chunkOf,
} from '../../src/world/loadedChunks.js';

/** THE FAR LAND STEPS ASIDE FOR THE NEAR (world/loadedChunks.ts): the mask of loaded chunks it reads marks exactly them, neither mirrored nor shifted, and is built again only when
 *  the set changes. */
const S = LOADED_MASK_SIZE;

describe('buildLoadedMask — which texel is which chunk', () => {
  it('centres on the given chunk and marks exactly the keys inside it', () => {
    const keys = new Set(['-3_5', '0_0', '2_-7', '40_0', '-40_0']); // the last two fall outside the mask at 0,0
    const m = buildLoadedMask(keys, 0, 0);
    expect([m.originX, m.originZ, m.size]).toEqual([-S / 2, -S / 2, S]);
    const at = (cx, cz) => m.data[(cz - m.originZ) * S + (cx - m.originX)];
    expect(at(-3, 5)).toBe(255);
    expect(at(0, 0)).toBe(255);
    expect(at(2, -7)).toBe(255);
    expect(at(5, -3), 'the transpose of a loaded chunk is marked — the axes are swapped').toBe(0);
    let marked = 0;
    for (const v of m.data) if (v) marked++;
    expect(marked, 'a key outside the mask was folded back in, or one inside was dropped').toBe(3);
  });

  it('reuses the caller\'s buffer and clears what was marked before', () => {
    const out = new Uint8Array(S * S);
    buildLoadedMask(new Set(['1_1']), 0, 0, S, out);
    const m = buildLoadedMask(new Set(['4_4']), 10, 10, S, out);
    expect(m.data).toBe(out);
    let marked = 0;
    for (const v of out) if (v) marked++;
    expect(marked).toBe(1);
  });
});

describe('the registry — Terrain\'s mounted set, versioned so the far field rebuilds only on a change', () => {
  beforeEach(() => { for (const k of [...loadedChunkSet()]) markChunkUnloaded(k); });

  it('a real change bumps the version; a repeat does not', () => {
    const v0 = loadedChunksVersion();
    markChunkLoaded('3_4');
    const v1 = loadedChunksVersion();
    expect(v1).toBeGreaterThan(v0);
    markChunkLoaded('3_4');
    expect(loadedChunksVersion(), 'a no-op re-mark bumped the version (a rebuild every frame)').toBe(v1);
    markChunkUnloaded('9_9');
    expect(loadedChunksVersion()).toBe(v1);
    markChunkUnloaded('3_4');
    expect(loadedChunksVersion()).toBeGreaterThan(v1);
    expect(loadedChunkSet().size).toBe(0);
  });

  it('chunkOf is the chunk a coordinate falls in — the one definition both sides of the mask use (R4.9)', () => {
    expect([chunkOf(0), chunkOf(15.99), chunkOf(16), chunkOf(-0.01), chunkOf(-16), chunkOf(-16.01)]).toEqual([0, 0, 1, -1, -1, -2]);
  });
});

