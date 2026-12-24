import { Fn, If, Loop, abs, cos, floor, float, fract, int, max, pow, select, sin, smoothstep, uint, vec2, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Float, Vec2, Vec4 } from '../types/nodes.ts';

// The loose stones on a trodden path: worked out where they lie, so they are as sharp as the eye is near, and cost no picture.
// Only the WebGPU path imports this module.

/** Cobbles, pebbles and grit: the cell each is thrown into, metres, and how many cells of them hold one where most lie. */
const SIZES = [[0.23, 0.22], [0.115, 0.7], [0.05, 0.85]] as const;
// three's node types cannot follow whole numbers through their bits.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Bits = any;

/**
 * The stone at `at` (world x and z, metres), where `much` 0 to 1 is how many lie there and `point` the metres a point of the
 * picture covers: vec4(lean in x, lean in z, height 0 to 1, its number 0 to 1). Below 0 the height is the shade at a stone's foot.
 */
export const pebbles = Fn(([at, much, point]: [Vec2, Float, Float]) => {
  const best = vec4(0).toVar(), top = float(0).toVar(), foot = float(0).toVar();
  SIZES.forEach(([cell, share], size) => {
    // A stone finer than two points is not drawn.
    const shown = float(1).sub(smoothstep(0.09, 0.2, point.div(cell))).toVar();
    If(shown.greaterThan(0), () => {
      const q = at.div(cell).toVar(), home = floor(q.sub(0.5)).toVar();
      Loop(4, ({ i }: { i: Node<'int'> }) => {
        const k: Bits = int(i), c = home.add(vec2(float(k.mod(2)), float(k.div(2)))).toVar();
        const seed: Bits = uint(int(c.x) as Bits).mul(uint(1597334677)).bitXor(uint(int(c.y) as Bits).mul(uint(3812015801))).add(uint(size * 7919 + 1)).toVar();
        const h0: Bits = seed.bitXor(seed.shiftRight(uint(15))).mul(uint(2246822519)).toVar(), h1: Bits = h0.bitXor(h0.shiftRight(uint(13))).mul(uint(3266489917)).toVar();
        const h2: Bits = h1.bitXor(h1.shiftRight(uint(16))).mul(uint(668265263)).toVar();
        const part = (h: Bits): Float => float(h.bitAnd(uint(0xffff))).div(65535) as Float;
        const r = vec4(part(h1), part(h1.shiftRight(uint(16))), part(h2), part(h2.shiftRight(uint(16)))).toVar();
        If(r.w.lessThan(much.mul(share)), () => {
          const to = q.sub(c.add(0.5).add(r.xy.sub(0.5).mul(0.5))).toVar(), turn = r.z.mul(6.2832).toVar(), wide = fract(r.w.mul(91.7)).mul(0.2).add(0.17).toVar();
          const C = cos(turn).toVar(), S = sin(turn).toVar();
          const own = vec2(C.mul(to.x).add(S.mul(to.y)), C.mul(to.y).sub(S.mul(to.x)).mul(fract(r.z.mul(37)).mul(0.7).add(1.15))).toVar();
          // Rounder than a square, squarer than a circle: a stone the water has rolled.
          const a = abs(own).div(wide).max(1e-4).toVar(), d = pow(pow(a.x, 2.5).add(pow(a.y, 2.5)), 0.4).toVar();
          foot.assign(max(foot, float(1).sub(smoothstep(0.95, 1.45, d)).mul(shown)));
          const up = float(1).sub(d.mul(d)).max(0).sqrt().toVar(), high = up.mul(wide).mul(cell).mul(shown).toVar();
          If(high.greaterThan(top), () => {
            const lean = own.div(wide).mul(float(1.5).sub(up.mul(0.75))).toVar();
            top.assign(high);
            best.assign(vec4(C.mul(lean.x).sub(S.mul(lean.y)), S.mul(lean.x).add(C.mul(lean.y)), up.mul(shown), fract(r.z.mul(713.3).add(r.w.mul(91)))));
          });
        });
      });
    });
  });
  return select(top.greaterThan(0), best, vec4(0, 0, foot.negate(), 0));
}) as unknown as (at: Vec2, much: Float, point: Float) => Vec4;
