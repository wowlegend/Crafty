import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { boxesGeometry } from './boxesGeometry.js';

describe('boxesGeometry', () => {
  it('holds every box where it stands, facing out, in its own colour', () => {
    const boxes = [{ at: [0, 1, 0], size: [2, 2, 2], color: '#ff0000' }, { at: [5, 0.5, -3], size: [1, 1, 4], color: '#6B4A2F' }];
    const g = boxesGeometry(boxes);
    expect(g.index.count).toBe(72);
    expect(new Set(g.index.array).size, 'a box has no triangle').toBe(48);
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color');
    boxes.forEach((b, k) => {
      const box = new THREE.Box3(), v = new THREE.Vector3();
      for (let i = k * 24; i < (k + 1) * 24; i++) box.expandByPoint(v.fromBufferAttribute(p, i));
      expect(box.getCenter(new THREE.Vector3()).toArray()).toEqual(b.at);
      expect(box.getSize(new THREE.Vector3()).toArray()).toEqual(b.size);
      expect(new THREE.Color(c.getX(k * 24), c.getY(k * 24), c.getZ(k * 24)).getHexString()).toBe(b.color.slice(1).toLowerCase());
    });
    // Materials cull back faces: every triangle must be wound toward its own normal.
    const [a, b, d] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < 72; i += 3) {
      [a, b, d].forEach((v, j) => v.fromBufferAttribute(p, g.index.getX(i + j)));
      const face = b.sub(a).cross(d.sub(a)).normalize();
      expect(face.dot(new THREE.Vector3().fromBufferAttribute(n, g.index.getX(i)))).toBeCloseTo(1, 5);
    }
  });
});
