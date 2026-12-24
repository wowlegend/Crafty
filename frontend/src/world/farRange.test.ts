import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { hoursOf } from './farRange.ts';
import { cragTexture } from './farCrags.ts';
import { sunArcDirection } from '../render/sunArc.ts';

const NOON = [-55, 48, -52] as const, at = (f: number) => hoursOf(sunArcDirection([...NOON], f), new THREE.Vector4()).toArray();

describe('the light on the great range', () => {
  it('goes from the morning picture to the evening one, and never takes more or less than one', () => {
    const lit = Array.from({ length: 41 }, (_, i) => at(0.005 + (i / 40) * 0.49));
    for (const w of lit) expect(w.reduce((a, b) => a + b)).toBeCloseTo(1, 6);
    expect(lit[0]![0]).toBeCloseTo(1, 6);
    expect(lit.at(-1)![3]).toBeCloseTo(1, 6);
    const hour = lit.map((w) => w[1]! + 2 * w[2]! + 3 * w[3]!);
    for (let i = 1; i < hour.length; i++) expect(hour[i]).toBeGreaterThanOrEqual(hour[i - 1]!);
    expect(at(0.25)[1]).toBeCloseTo(0.5, 2); // noon lies half way between the two middle ones
  });
});

describe('the gullies of a high flank', () => {
  it('run down it, and the tile repeats without a seam', () => {
    const n = 128, t = cragTexture(n), bed = (i: number, j: number) => t[(((j + n) % n) * n + ((i + n) % n)) * 4 + 2]!;
    const differs = (di: number, dj: number) => { let s = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) s += Math.abs(bed(i, j) - bed(i + di, j + dj)); return s; };
    expect(differs(0, 4)).toBeLessThan(differs(4, 0) * 0.85);
    let seam = 0, inside = 0;
    for (let i = 0; i < n; i++) { seam += Math.abs(bed(i, n - 1) - bed(i, 0)); inside += Math.abs(bed(i, 63) - bed(i, 64)); }
    expect(seam).toBeLessThan(inside * 1.6);
  });
});
