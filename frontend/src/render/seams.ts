// seams.ts: the straight seams between plates of a broken sheet, worked out where they are asked for: cracks in ice, in burnt ground.
import { Fn, If, dot, float, floor, fract, min, vec2, vec4 } from 'three/tsl';
import type { Vec2 } from '../types/nodes.ts';
import { cellHash } from './cellHash.ts';

/** Straight seams between plates, in the cells `at` counts in: how far a point is from the nearest seam, its plate's own number, and which way its plate's middle lies. */
export const seams = Fn(([at]: [Vec2]) => {
  const cell = floor(at).toVar(), here = at.sub(cell).toVar(), first = float(9).toVar(), own = float(0).toVar(), way = vec2(0).toVar(), to: Vec2[] = [];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const c = cell.add(vec2(i, j)), n = cellHash(c).toVar(), q = vec2(i, j).add(vec2(n, fract(n.mul(57.31)))).sub(here).toVar(), d = dot(q, q).toVar();
    to.push(q);
    If(d.lessThan(first), () => { first.assign(d); own.assign(fract(n.mul(311.7))); way.assign(q); });
  }
  const edge = float(9).toVar();
  for (const q of to) { const apart = q.sub(way).toVar(), l = dot(apart, apart).toVar(); If(l.greaterThan(1e-4), () => { edge.assign(min(edge, dot(way.add(q).mul(0.5), apart.div(l.sqrt())))); }); }
  return vec4(edge, own, way);
});
