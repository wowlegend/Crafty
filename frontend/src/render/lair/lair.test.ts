import { describe, expect, it } from 'vitest';
import { GREAT, blades, crown } from './crown.ts';
import { FLOOR_M, HOT, floor } from './fields.ts';
import { rnd } from './shards.ts';
import { bones, chains, snags } from './remains.ts';

describe('the lair', () => {
  it('rolls the dice its walls were rolled with', () => {
    // scripts/art/placekit.py rnd(3, 1) and rnd(5, 2): where the drawn blades stand is where a player walks into one.
    expect(rnd(3, 1)).toBeCloseTo(0.40380660593598305, 12);
    expect(rnd(5, 2)).toBeCloseTo(0.20547867617697424, 12);
  });
  it('leaves the floor and the way in open, and its great blades their height', () => {
    const { position: p } = crown(), top = GREAT.map(() => 0);
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
      if (y > 0.4) expect(Math.hypot(x, z), 'something to walk into on the floor').toBeGreaterThan(18);
      if (y > 0.4 && y < 2.5 && z > 26) expect(Math.abs(x), 'something in the way in').toBeGreaterThan(5);
      GREAT.forEach(([gx, gz, , r, lx, lz], k) => { if (Math.hypot(x - gx - lx, z - gz - lz) < r) top[k] = Math.max(top[k], y); });
    }
    GREAT.forEach(([, , h], k) => { expect(top[k]).toBeGreaterThan(h * 0.8); });
    expect(blades().length).toBeGreaterThan(35);
  });
  it('has a number for every corner', () => {
    for (const s of [bones(), chains(), snags()]) { expect(s.position.every(Number.isFinite) && s.normal.every(Number.isFinite)).toBe(true); expect(Math.max(...s.index.slice(-300))).toBeLessThan(s.position.length / 3); }
    expect(crown().position.every(Number.isFinite)).toBe(true);
  });
  it('has a floor that is whole where one fights and broken off at the walls, and burns least in its middle', () => {
    const n = 256, { split, plates } = floor(n), at = (x: number, z: number) => Math.floor((z / FLOOR_M + 0.5) * n) * n + Math.floor((x / FLOOR_M + 0.5) * n);
    let heat = 0, middle = 0;
    for (let a = 0; a < 6.28; a += 0.1) {
      for (const r of [0, 8, 16, 24]) expect(plates.data[at(Math.cos(a) * r, Math.sin(a) * r)]).toBeGreaterThan(0);
      expect(plates.data[at(Math.cos(a) * 41, Math.sin(a) * 41)]).toBe(0);
      heat += split.data[at(Math.cos(a) * 28, Math.sin(a) * 28) * 4 + 2]; middle += split.data[at(Math.cos(a) * 4, Math.sin(a) * 4) * 4 + 2];
    }
    expect(heat).toBeGreaterThan(middle * 2);
    const hot = split.data.filter((_, i) => i % 4 === 0 && split.data[i] < (HOT[0] / (HOT[0] + HOT[1])) * 255).length / (n * n);
    expect(hot).toBeGreaterThan(0.01); expect(hot).toBeLessThan(0.12);
  });
});
