import { expect, it } from 'vitest';
import { drape } from './veil.ts';

// A beast of dots: a long back a metre up, a head ahead of it, four legs.
const beast = () => {
  const p: number[] = [];
  for (let z = -1; z <= 1; z += 0.04) for (let a = 0; a < Math.PI * 2; a += 0.3) p.push(Math.sin(a) * 0.3, 0.9 + Math.cos(a) * 0.25 * (z > 0.7 ? 1.6 : 1), z);
  for (const x of [-0.25, 0.25]) for (const z of [-0.7, 0.5]) for (let y = 0; y < 0.8; y += 0.1) p.push(x, y, z);
  return p;
};

it('the veil lies on the back of what it is laid over, hangs at its sides and leaves the face free', () => {
  const g = drape(beast()), at = g.attributes.position, over = (x: number, z: number) => {
    let best = Infinity, y = NaN;
    for (let i = 0; i < at.count; i++) { const d = Math.hypot(at.getX(i) - x, at.getZ(i) - z); if (d < best) { best = d; y = at.getY(i); } }
    return y;
  };
  expect(over(0, 0)).toBeGreaterThan(1.15); // on the back, and not in it
  expect(over(0, 0)).toBeLessThan(1.4);
  expect(over(0.38, 0)).toBeLessThan(1.05); // down the side
  g.computeBoundingBox();
  expect(g.boundingBox!.max.z).toBeLessThan(0.7);
  expect([...at.array].every(Number.isFinite)).toBe(true);
  g.dispose();
});
it('what is sewn on it keeps its shape: a step along the cloth is as long as one across it', () => {
  const { position: p, uv } = drape(beast()).attributes, far = (a: number, b: number) => Math.hypot(p.getX(a) - p.getX(b), p.getY(a) - p.getY(b), p.getZ(a) - p.getZ(b)) / Math.hypot(uv.getX(a) - uv.getX(b), uv.getY(a) - uv.getY(b));
  const mid = 15 * 29 + 14;
  expect(far(mid, mid + 1) / far(mid, mid + 29)).toBeCloseTo(1, 1);
});
