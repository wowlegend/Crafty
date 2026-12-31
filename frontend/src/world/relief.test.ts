import { describe, expect, it } from 'vitest';
import { carveCliffs } from './relief.ts';
import type { LandMesh } from './mesher.ts';
import { SMOOTH_CUT, SMOOTH_WHOLE } from './smoothSurface.ts';

/** A hillside of one slope over a chunk, `up` metres a metre, its corners a metre apart, facing +x. */
function hill(up: number, cx = 0, cz = 0, mark = SMOOTH_WHOLE): LandMesh {
  const P: number[] = [], N: number[] = [], C: number[] = [], I: number[] = [], l = Math.hypot(up, 1);
  for (let z = 0; z <= 16; z++) for (let x = 0; x <= 16; x++) { P.push(x, 300 - up * (x + cx * 16), z); N.push(up / l, 1 / l, 0); C.push(3, 0, mark); }
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) { const a = z * 17 + x; I.push(a, a + 17, a + 1, a + 1, a + 17, a + 18); }
  return { positions: Float32Array.from(P), normals: Float32Array.from(N), colors: Float32Array.from(C), uvs: new Float32Array(P.length / 3 * 2), ao: new Float32Array(P.length / 3).fill(3), indices: Uint32Array.from(I) };
}
const corners = (c: { positions: Float32Array }) => Array.from({ length: c.positions.length / 3 }, (_, i) => Array.from(c.positions.subarray(i * 3, i * 3 + 3)));

describe('a cliff cut from beds', () => {
  it('leaves alone what feet can stand on, and what was dug', () => {
    expect(carveCliffs(hill(0.98), 0, 0)).toBeNull();
    expect(carveCliffs(hill(4, 0, 0, SMOOTH_CUT), 0, 0)).toBeNull();
  });
  it('is cut into the hill and never stands out of it, and each corner knows its way back', () => {
    const c = carveCliffs(hill(4), 0, 0)!;
    expect(c.indices.length / 3).toBeGreaterThan(512);
    let deepest = 0;
    corners(c).forEach(([x, y], i) => {
      const back = c.uvs[i * 2]!;
      expect(back).toBeGreaterThanOrEqual(0);
      expect(300 - 4 * (x! + back)).toBeCloseTo(y!, 1);
      deepest = Math.max(deepest, back);
    });
    expect(deepest).toBeGreaterThan(0.6);
    expect(deepest).toBeLessThanOrEqual(1.25);
  });
  it('meets the chunk beside it, corner for corner', () => {
    const seam = (of: number[][], z: number, to: number) => of.filter((p) => Math.abs(p[2]! - z) < 1e-4).map((p) => [p[0]!.toFixed(2), p[1]!.toFixed(2), to].join()).sort();
    const a = seam(corners(carveCliffs(hill(4, 0, 0), 0, 0)!), 16, 0), b = seam(corners(carveCliffs(hill(4, 0, 1), 0, 1)!), 0, 0);
    expect(new Set(a)).toEqual(new Set(b));
    expect(a.length).toBeGreaterThan(20);
  });
  it('takes the place of the steep triangles alone', () => {
    const land = hill(4), c = carveCliffs(land, 0, 0)!;
    expect(c.plain).toBe(0);
    expect([...c.surface].sort((p, q) => p - q)).toEqual([...land.indices].sort((p, q) => p - q));
  });
});
