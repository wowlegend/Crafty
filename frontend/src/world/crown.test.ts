import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CROWN, crownLive, crownShape, toward, wayToCrown } from './crown.ts';
import { fallsShape } from './crownFalls.ts';

describe('the crown of the great mountain', () => {
  const g = crownShape(1000), home = g.getAttribute('position'), apart = g.getAttribute('apart'), piece = g.getAttribute('piece'), a = new THREE.Vector3(), b = new THREE.Vector3();
  it('hangs apart over the break, and each piece has a share of the ring that brings it home before the last is mended', () => {
    for (let i = 0; i < home.count; i++) {
      expect(a.fromBufferAttribute(apart, i).length()).toBeCloseTo(1000, 0);
      expect(a.angleTo(b.fromBufferAttribute(home, i))).toBeLessThan(0.17);
      expect(piece.getX(i)).toBeGreaterThan(0.16);
      expect(piece.getX(i)).toBeLessThanOrEqual(1);
    }
  });
  it('closes on the break: at home its under edge is the very line the mountain is cut along', () => {
    const line = CROWN.cut.map((p) => new THREE.Vector3(...toward(p, 1000)));
    for (const p of line) {
      let near = Infinity;
      for (let i = 0; i < home.count; i++) if (piece.getZ(i) === 0) near = Math.min(near, a.fromBufferAttribute(home, i).distanceTo(p));
      expect(near).toBeLessThan(0.01);
    }
  });
  it('brings one of its six home for each place that is mended, and says where each one is', () => {
    const homes = new Set<number>();
    for (let i = 0; i < home.count; i++) if (piece.getZ(i) === 0) homes.add(Math.round(piece.getX(i) * 6 * 100) / 100);
    expect([...homes].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    const high = (k: number) => wayToCrown(k)[1], hung = [0, 1, 2, 3, 4, 5].map(high);
    try { crownLive.mended = 2 / 6; expect([0, 1, 2, 3, 4, 5].map((k) => high(k) < hung[k]!)).toEqual([true, true, false, false, false, false]); } finally { crownLive.mended = 0; }
  });
  it('lets water fall from the broken lips themselves, down and never out past the mountain\'s foot, and one river stays when all is whole', () => {
    const f = fallsShape(1000), at = f.getAttribute('position'), own = f.getAttribute('fall'), way = f.getAttribute('way'), lips = CROWN.cut.map((p) => new THREE.Vector3(...toward(p, 1000))), stay = new Set<number>(), all = new Set<number>();
    for (let i = 0; i < at.count; i++) {
      a.fromBufferAttribute(at, i); all.add(own.getX(i));
      if (own.getZ(i)) stay.add(own.getX(i));
      expect(a.y).toBeGreaterThan(40);
      if (way.getX(i) === 0 && !own.getW(i)) expect(Math.min(...lips.map((l) => l.distanceTo(a)))).toBeLessThan(5);
    }
    expect([all.size, stay.size]).toEqual([5, 1]);
  });
});
