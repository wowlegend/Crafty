import { Vector3 } from 'three';
import { BONES, STEP, poseSpine, skinGeometry, wrapSkin, headGeometry } from './serpentShape.js';
import { takeBait } from './fish.js';
import { describe, it, expect } from 'vitest';
import { FISH } from './fish.js';
import { fishGeometry, wriggle } from './fishModel.js';

describe('every fish has a body that can be drawn', () => {
  for (const f of FISH) it(f.id, () => {
    const g = fishGeometry(f.body), p = g.getAttribute('position'), n = g.getAttribute('normal');
    wriggle(g, 3, 0.2);
    for (const a of [p, n, g.getAttribute('color')]) for (const v of a.array) expect(Number.isFinite(v)).toBe(true);
    expect(Math.max(...g.index.array)).toBeLessThan(p.count);
    g.computeBoundingBox();
    expect(g.boundingBox.max.z - g.boundingBox.min.z).toBeGreaterThan(0.9);
    // The skin faces out: the rings' normals point away from the spine.
    let out = 0, all = 0;
    for (let i = 14 * 4; i < 14 * 14; i++) { all++; if (p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) > 0) out++; }
    expect(out / all).toBeGreaterThan(0.9);
  });
});

describe('the Tidewyrm', () => {
  const spine = Array.from({ length: BONES }, () => new Vector3());
  const at = { x: 0, z: 0, face: 28, dx: 1, dz: 0, sunk: 0, speed: 1 };
  it('stands over its angler when it rears, and is whole in every pose', () => {
    const g = skinGeometry();
    for (const rear of [0, 0.4, 1]) for (let time = 0; time < 6; time += 0.7) {
      poseSpine(spine, { ...at, rear, time });
      wrapSkin(g, spine);
      expect(g.getAttribute('position').array.every(Number.isFinite)).toBe(true);
      for (let i = 1; i < BONES; i++) expect(spine[i].distanceTo(spine[i - 1])).toBeLessThan(STEP * 4);
      if (rear === 1) expect(spine[0].y - at.face).toBeGreaterThan(8);
    }
    const h = headGeometry();
    for (const part of [h.skull, h.eyes, h.jaw]) expect(part.getAttribute('position').count).toBeGreaterThan(100);
  });
  it('takes a hook only in the deep', () => {
    expect(takeBait({ depth: 5 }, () => 0.06).monster).toBeUndefined();
    expect(takeBait({ depth: 12 }, () => 0.06).monster).toBe(true);
    expect(takeBait({ depth: 12 }, () => 0.5).monster).toBeUndefined();
  });
});
