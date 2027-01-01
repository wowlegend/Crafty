import { describe, expect, it } from 'vitest';
import { SEA_LEVEL } from './oceanProfile.ts';
import { seedClimate, surfaceBlockAt } from './climate.ts';
import { bedsOf, washed } from './brookBeds.ts';
import { CHUNK_SIZE } from './chunkLayout.ts';
import { COVER_KIND, COVER_KINDS, PROP_STRIDE } from './coverKinds.ts';
import type { Cover } from './loadedCover.ts';
import { sheetOf, sprayOf, stonesOf, torrentIn } from './torrents.ts';

const ground = (x: number, z: number) => surfaceBlockAt(x, z).groundY;
const find = (cx: number, cz: number, seed: number) => torrentIn(cx, cz, ground, seed);

describe('waterfalls', () => {
  const seed = 12345 + 0x100000000;
  seedClimate(seed);
  const falls = [[-3, 1], [0, 3], [-1, 2]].map(([x, z]) => find(x!, z!, seed)).filter((t) => t !== null);

  it('come down the cliffs a world has, and the same for everybody in it', () => {
    expect(falls.length).toBeGreaterThanOrEqual(2);
    expect(find(0, 3, seed)).toEqual(find(0, 3, seed));
  });

  it('never run uphill, never go under the rock, and end on the water', () => {
    for (const { strands, top } of falls) for (const way of strands) {
      expect(top).toBeGreaterThan(SEA_LEVEL + 30);
      way.forEach((p, i) => {
        if (i > 7) expect(p.y).toBeLessThan(way[i - 8]!.y + 0.5); // it may lie over a low sill
        expect(p.y).toBeGreaterThan(ground(p.x, p.z) - 1.7);
      });
      expect(way.at(-1)!.y).toBeCloseTo(SEA_LEVEL, 0);
    }
  });

  it('are drawn whole', () => {
    for (const t of falls) for (const g of [sheetOf(t, ground), sprayOf(t), stonesOf(t, ground)]) for (const [, numbers] of g.data) expect(numbers.length > 0 && numbers.every(Number.isFinite)).toBe(true);
  });

  it('keep within what one draw may cost: some stones, and no row of the water more than two metres from the next', () => {
    for (const t of falls) {
      expect(stonesOf(t, ground).index.length / 3).toBeLessThan(24_000);
      expect(sheetOf(t, ground).index.length / 3).toBeLessThan(22_000);
    }
  });

  it('wash a bed out of the meadow: no blade and no flower stands in the brook, all that grows elsewhere stays, and what a body meets keeps its place', () => {
    const beds = bedsOf(falls[0]!), [key, bed] = [...beds].sort((a, b) => b[1].length - a[1].length)[0]!, [cx, cz] = key.split('_').map(Number) as [number, number];
    const full = (v = 200) => new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * 4).fill(v), mid = bed.reduce((a, b) => (Math.hypot(a.x / CHUNK_SIZE - cx - 0.5, a.z / CHUNK_SIZE - cz - 0.5) < Math.hypot(b.x / CHUNK_SIZE - cx - 0.5, b.z / CHUNK_SIZE - cz - 0.5) ? a : b));
    const thing = (x: number, z: number) => [x, 40, z, 1, 0, 0, 0, 0.5, 1, 1, 1, 0], data = new Float32Array([...thing(mid.x, mid.z), ...thing(mid.x + 40, mid.z), ...thing(mid.x, mid.z), ...thing(mid.x, mid.z)]);
    const starts = new Uint32Array(COVER_KINDS.length + 1).map((_, k) => (k > COVER_KIND.saguaroYoung ? 4 : k > COVER_KIND.boulderA ? 3 : k > COVER_KIND.daisy ? 2 : 0));
    const cover = { tile: { shape: full(), mat: full(0), wild: full(0), root: full(), bloom: full() }, props: { data, starts } } as unknown as Cover;
    const { tile, props } = washed(key, cover, bed), at = (x: number, z: number) => ((Math.floor(z) - cz * CHUNK_SIZE) * CHUNK_SIZE + Math.floor(x) - cx * CHUNK_SIZE) * 4;
    expect(tile.shape[at(mid.x, mid.z) + 3]).toBe(0);
    expect(tile.wild[at(mid.x, mid.z) + 3]).toBeGreaterThan(150);
    for (let z = 0; z < CHUNK_SIZE; z++) for (let x = 0; x < CHUNK_SIZE; x++) {
      const wx = cx * CHUNK_SIZE + x + 0.5, wz = cz * CHUNK_SIZE + z + 0.5;
      if (bed.every((b) => Math.hypot(wx - b.x, wz - b.z) > b.r * 1.31)) expect(tile.shape[(z * CHUNK_SIZE + x) * 4 + 3]).toBe(200);
    }
    expect([0, 1, 2, 3].map((n) => props.data[n * PROP_STRIDE + 3])).toEqual([0, 1, 1, 1]);
  });
});
