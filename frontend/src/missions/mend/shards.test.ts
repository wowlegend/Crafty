import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { breakDisc, fallen } from './shards.ts';

describe('a broken stone and its gold', () => {
  const R = 2.4, { shards, seams } = breakDisc(R, 0.6, 13, 1);
  it('the pieces together are the whole disc, none a sliver', () => {
    const area = shards.map(({ geometry: g }) => { const box = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute), s = box.getSize(new THREE.Vector3()); return Math.min(s.x, s.y); });
    expect(Math.min(...area)).toBeGreaterThan(0.45);
    // The front faces' areas add up to the disc's.
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let front = 0;
    for (const { geometry: g } of shards) {
      const p = g.getAttribute('position'), ix = g.getIndex()!;
      for (let i = 0; i < ix.count; i += 3) {
        v.forEach((e, k) => e.fromBufferAttribute(p, ix.getX(i + k)));
        const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
        if (n.z / n.length() > 0.5 && v.every((e) => e.z > 0.1)) front += n.z / 2;
      }
    }
    expect(front / (Math.PI * R * R)).toBeGreaterThan(0.88);
    expect(front / (Math.PI * R * R)).toBeLessThan(1.06);
  });
  it('the gold runs from the lowest crack up', () => {
    const p = seams.getAttribute('position'), ix = seams.getIndex()!;
    const mean = (a: number, b: number) => { let s = 0; for (let i = a; i < b; i++) s += p.getY(ix.getX(i)); return s / (b - a); };
    expect(mean(0, Math.floor(ix.count * 0.1))).toBeLessThan(-R * 0.4);
    expect(mean(Math.floor(ix.count * 0.9), ix.count)).toBeGreaterThan(R * 0.1);
  });
  it('broken, no piece hangs in the air or lies under what it fell on', () => {
    const lie = fallen(shards, R, 0.3, 1, () => -R), v = new THREE.Vector3();
    expect(lie.length).toBe(shards.length);
    shards.forEach((s, i) => {
      if (s.at.y <= R * 0.02) return; // it stands where it stood
      const g = s.geometry.getAttribute('position');
      let low = Infinity;
      for (let k = 0; k < g.count; k++) low = Math.min(low, v.fromBufferAttribute(g, k).applyQuaternion(lie[i].turn).add(lie[i].at).y);
      expect(low, `piece ${i}`).toBeGreaterThan(-R - 0.1);
      expect(low, `piece ${i}`).toBeLessThan(-R);
    });
  });
});
