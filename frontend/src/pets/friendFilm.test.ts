import { expect, it } from 'vitest';
import { friendCut } from './friendFilm.ts';

it('the film of one that joins begins before its face and ends where it and the hero are both in view', () => {
  const at = { x: 10, y: 50.5, z: 4 }, hero = { x: 10, y: 50.9, z: 6 }, way = { x: 0, z: 1 };
  for (const side of [1, -1]) {
    const { from, to, look, lookTo } = friendCut('joined', hero, at, way, 0.6, side);
    expect(from.z - at.z).toBeGreaterThan(0.7); // on the side it looks to
    expect(look).toMatchObject({ x: at.x, z: at.z });
    const ahead = { x: lookTo!.x - to!.x, z: lookTo!.z - to!.z }, l = Math.hypot(ahead.x, ahead.z);
    for (const p of [at, hero]) { const x = p.x - to!.x, z = p.z - to!.z; expect((x * ahead.x + z * ahead.z) / l / Math.hypot(x, z)).toBeGreaterThan(0.88); }
  }
});
it('one that has become another is filmed from before it, from further off the greater it is', () => {
  const at = { x: 0, y: 0, z: 0 }, far = (size: number) => { const { to } = friendCut('grown', { x: 3, y: 0, z: 3 }, at, { x: 0, z: -1 }, size); expect(to!.z).toBeLessThan(0); return Math.hypot(to!.x, to!.z); };
  expect(far(3)).toBeGreaterThan(far(1) * 2.5);
});
