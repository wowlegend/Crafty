// The edges back that rebuilding takes: a frame shaded at fewer points than the canvas has (nodePostFx.tsx applyRenderScale)
// comes out of the temporal filter a little soft. Each pixel is pushed away from its four neighbours, but only as far as none
// of the five would leave the range they span, so nothing gets a halo (AMD's RCAS, on colours squeezed to 0..1).
import { Fn, clamp, max, min, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { TextureNode, UniformNode } from 'three/webgpu';
import type { Vec2, Vec3 } from '../types/nodes.ts';

/** No more than this of a pixel's four neighbours is ever taken away: past it the sum turns over. */
const MOST = 0.1875;

/** `frame`, crisper by `by`: 0 leaves it, 1 is all that shows no halo. */
export function crisp(frame: TextureNode<'vec4'>, by: UniformNode<'float', number> = uniform(0)) {
  const node = Fn(() => {
    const at = uv(), px = vec2(1).div(vec2((frame as unknown as { size(): Vec2 }).size()));
    const squeezed = (x: number, y: number) => { const c = max(frame.sample(at.add(px.mul(vec2(x, y)))).rgb, 0); return vec4(c.div(max(c.r, max(c.g, c.b)).add(1)), 0).rgb.toVar(); };
    const c = squeezed(0, 0), n = squeezed(0, -1), s = squeezed(0, 1), w = squeezed(-1, 0), e = squeezed(1, 0);
    const low = min(min(n, s), min(w, e)), high = max(max(n, s), max(w, e));
    const down = low.div(high.mul(4).max(1e-4)), up = vec3(1).sub(high).div(low.mul(4).sub(4).min(-1e-4));
    const room = max(down.negate(), up), lobe = clamp(max(room.r, max(room.g, room.b)), -MOST, 0).mul(by);
    const sharp = clamp(n.add(s).add(w).add(e).mul(lobe).add(c).div(lobe.mul(4).add(1)), 0, 0.999);
    return sharp.div(max(sharp.r, max(sharp.g, sharp.b)).oneMinus().max(1e-3));
  })() as unknown as Vec3;
  return { node, by };
}
