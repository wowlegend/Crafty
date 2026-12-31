import { describe, expect, it } from 'vitest';
import { CELL, GOES_S, lateEnough, Round, shyOf, STANDS_S, stagIn, WALKS, type Land } from './lightStag.ts';

const wood = (): Land => ({ biome: 'forest', isWater: false }), some = (n: number) => (n * 0.618) % 1;

describe('the stag of light', () => {
  it('walks at a stag\'s pace, stands with its feet still, and never jumps', () => {
    const r = new Round('a', 500, -300, some), dt = 0.05;
    let was = r.when(0), stood = 0;
    for (let t = dt; t < 180; t += dt) {
      const s = r.when(t), step = Math.hypot(s.x - was.x, s.z - was.z);
      expect(step).toBeLessThan(WALKS * dt * 1.03);
      expect(Math.abs(s.gone - was.gone - step)).toBeLessThan(0.004); // its stride is told from the way it went, or its feet would slide
      if (s.walks === 0 && was.walks === 0) { stood += dt; expect(step).toBeLessThan(1e-6); }
      was = s;
    }
    expect(stood).toBeGreaterThan((180 / (GOES_S + STANDS_S) - 1) * STANDS_S * 0.9);
  });
  it('is the same one for all who play that night, and another the next', () => {
    const of = (night: number) => [...Array(40).keys()].map((i) => stagIn(i, 3, 12345, night, wood)?.key ?? '-').join();
    expect(of(2)).toBe(of(2));
    expect(of(2)).not.toBe(of(3));
  });
  it('is met in most woods, in no desert and in no water, and leaves the village be', () => {
    const met = (land: () => Land) => [...Array(200).keys()].filter((i) => stagIn(i + 2, 1, 7, 1, land)).length;
    expect(met(wood)).toBeGreaterThan(140);
    expect(met(() => ({ biome: 'desert', isWater: false }))).toBe(0);
    expect(met(() => ({ biome: 'forest', isWater: true }))).toBe(0);
    for (let n = 0; n < 60; n++) { const r = stagIn(0, 0, n, 1, wood); if (r) expect(Math.hypot(r.x, r.z)).toBeGreaterThan(100); }
    expect(CELL).toBeGreaterThan(200);
  });
  it('comes late and is gone by the first grey, and lets whoever stands still come close', () => {
    expect([0.3, 0.55, 0.97].map(lateEnough)).toEqual([0, 0, 0]);
    expect(lateEnough(0.75)).toBe(1);
    expect(shyOf(0)).toBeLessThan(shyOf(2));
    expect(shyOf(2)).toBeLessThan(shyOf(6));
  });
});
