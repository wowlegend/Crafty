import { abs, clamp, float, floor, fract, int, max, mix, select, smoothstep, uint } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { BED_FOOT, BED_THICK, BED_THIN, BED_THREAD, COURSE, FIRST_COURSE, MASSIVE, PACK, THREADS } from './relief.ts';

// The beds a near cliff is cut from (relief.ts), painted on the far land's cliffs: the same numbers, so a bed runs on where the near land ends.

type F = Node<'float'>;
type I = Node<'int'> | number;
const hash = (a: I, b: I, c: I = 0): F => {
  const u = (n: I) => uint(int(n as number));
  const h = u(a).mul(uint(374761393)).bitXor(u(b).mul(uint(668265263))).bitXor(u(c).mul(uint(1274126177))).toVar();
  const k = h.bitXor(h.shiftRight(uint(13))).mul(uint(1103515245)).toVar();
  return float(k.bitXor(k.shiftRight(uint(16)))).div(4294967296);
};
function soft(x: F, z: F, k: I): F {
  const i = int(floor(x)).toVar(), j = int(floor(z)).toVar(), u = smoothstep(0, 1, fract(x)), v = smoothstep(0, 1, fract(z));
  return mix(mix(hash(i, j, k), hash(i.add(1), j, k), u), mix(hash(i, j.add(1), k), hash(i.add(1), j.add(1), k), u), v);
}

/** How dark the beds leave a cliff at `p`, 1 on a hard bed's face to 0 in a worn slot, and their mean where a pixel holds many. Call it inside a branch; `dx`, `dy` are the point's steps from pixel to pixel. */
export function bedShade(p: Node<'vec3'>, dx: Node<'vec3'>, dy: Node<'vec3'>): F {
  const h = p.y.add(soft(p.x.div(23), p.z.div(23), 5).sub(0.5).mul(6)).add(soft(p.x.div(7), p.z.div(7), 6).sub(0.5).mul(1.1)).add(p.x.mul(0.07)).toVar();
  const wide = max(abs(dx.y).add(abs(dy.y)), 0.03).toVar();
  const j = int(floor(h.div(COURSE))).toVar(), up = h.sub(float(j).mul(COURSE)).toVar();
  const thick = select(hash(j, 14).lessThan(THREADS), float(BED_THREAD), hash(j, 13).pow(1.5).mul(BED_THICK).add(BED_THIN)).toVar(), foot = hash(j, 12).mul(float(COURSE - BED_FOOT).sub(thick)).add(BED_FOOT).toVar();
  // How much of the pixel's height the slot fills.
  const share = clamp(up.add(wide.mul(0.5)).min(foot.add(thick)).sub(up.sub(wide.mul(0.5)).max(foot)).div(wide), 0, 1);
  // A great bed has a slot at its foot alone.
  const pack = int(floor(float(j).div(PACK))).toVar(), slots = select(hash(pack, 15).lessThan(MASSIVE).and(j.notEqual(pack.mul(PACK))), float(0), float(1));
  const there = slots.mul(smoothstep(0.28, 0.56, soft(p.x.div(6.5), p.z.div(6.5), j.sub(FIRST_COURSE).mul(62).add(38))));
  // Its brow shades the stone below, and a hard bed is darker at its foot.
  const under = smoothstep(0.5, 0, abs(up.sub(foot.add(thick)))).mul(thick.mul(0.5));
  const mean = ((BED_THIN + BED_THICK * 0.4) * (1 - THREADS) + BED_THREAD * THREADS) / COURSE * 0.8 * (1 - MASSIVE * (1 - 1 / PACK));
  return mix(share.mul(there).add(under.mul(there)), float(mean), smoothstep(0.5, 1.4, wide)).oneMinus();
}
