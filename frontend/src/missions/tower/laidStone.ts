// laidStone.ts: cut stone in courses, worked out where it is drawn: blocks of many lengths, each its own piece of one photograph, worn along their edges, a hair out
// of true, with the joints dark between them.
import { dFdx, dFdy, cross, dot, float, floor, fract, min, mix, normalize, select, sin, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import type { Texture } from 'three';

// three's node types cannot follow a graph this size.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** What the photograph's bands are paled toward: as strong as in it they are wood's. */
export const PALE = [0.72, 0.68, 0.61] as const;

interface Laid {
  /** A photograph of the stone and its relief. */
  map: Texture; relief: Texture;
  /** The point and the way its wall faces, in the building's own frame, and what turns such a way to the eye's. */
  at: N; faces: N; toEye: (n: N) => N;
  /** The height of a course in metres; how far each block stands out of true; how far its edges are worn. */
  course?: number; rough?: number; worn?: number;
  /** How unlike each other the blocks are. */
  mixed?: number;
  /** How deep the relief is cut, and how far it eats into the blocks' edges, in metres. */
  cut?: number; chipped?: number;
}
export function laidStone({ map, relief, at: own, faces: n, toEye, course: H = 0.5, rough = 0.05, worn: W = 0.035, mixed = 0.22, cut = 0.8, chipped = 0 }: Laid): { colour: N; normal: N; rough: N; block: N; bump: N } {
  const hash = (v: N): N => fract(sin(v).mul(43758.5453)), side: N = normalize(cross(vec3(0, 1, 0), n).add(vec3(1e-5, 0, 0)));
  const s: N = dot(own, side), row: N = floor(own.y.div(H).add(0.002)), long: N = mix(float(H * 1.6), float(H * 2.7), hash(row.mul(12.9898).add(3.1))), x: N = s.div(long).add(row.mul(0.5)).add(hash(row.mul(78.233)));
  const block: N = hash(row.mul(17.13).add(floor(x).mul(131.7))), other: N = hash(block.mul(917.3)), fx: N = fract(x).mul(long), fy: N = fract(own.y.div(H).add(0.002)).mul(H);
  const lean = (v: N, all: N): N => select(v.lessThan(all.mul(0.5)), smoothstep(W, W * 0.11, v).negate(), smoothstep(W, W * 0.11, all.sub(v)));
  const base: N = vec2(s, own.y).div(2.1), at = base.add(vec2(block, other).mul(7)), dx = dFdx(base), dy = dFdy(base);
  const photo: N = (texture(map, at) as N).grad(dx, dy).rgb, bump: N = (texture(relief, at) as N).grad(dx, dy).xyz.mul(2).sub(1);
  const edge: N = min(min(fx, long.sub(fx)), min(fy, float(H).sub(fy))).sub(bump.y.abs().mul(chipped)), joint = smoothstep(W * 0.34, W * 0.11, edge);
  const tilt = side.mul(lean(fx, long).mul(0.7).add(bump.x.mul(cut)).add(block.sub(0.5).mul(rough))).add(vec3(0, 1, 0).mul(lean(fy, float(H)).mul(0.7).add(bump.y.mul(cut)).add(other.sub(0.5).mul(rough))));
  return {
    colour: mix(photo, vec3(...PALE), 0.58).mul(mix(vec3(1.05, 0.99, 0.9), vec3(0.97, 0.98, 1), other)).mul(block.sub(0.5).mul(mixed).add(0.97)).mul(joint.mul(0.62).oneMinus()),
    normal: normalize(toEye(normalize(n.add(tilt)))), rough: block.mul(0.2).add(0.62), block, bump,
  };
}
