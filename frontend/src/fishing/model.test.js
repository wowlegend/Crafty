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
