// seeThroughNode.ts: seeThrough.ts's hole as nodes, for what three's WebGPURenderer draws (it never runs onBeforeCompile). Thrown away where the
// surface is painted, not as a mask: its shadow stays whole.
import type { Node, NodeBuilder, NodeMaterial } from 'three/webgpu';
import { cameraViewMatrix, clamp, dot, float, fract, length, max, mix, positionView, screenCoordinate, smoothstep, uniform, vec2, vec4 } from 'three/tsl';
import { FLOOR, HOLE, sightline } from './seeThrough.ts';

export const sight = uniform(sightline.value);
/** True where a body or a place between the lens and the hero is not drawn; `stands`: what the hero stands on is kept;
 *  `short`: how far before the hero the hole ends; `size`: how much of its width it takes. */
export function gone(stands = false, short: number = HOLE.short, size = 1): Node<'bool'> {
  const to = sight.xyz, far = max(length(to), 0.001), along = dot(positionView, to).div(far), wide = mix(HOLE.lens, HOLE.hero * size, clamp(along.div(far), 0, 1));
  const off = length(positionView.sub(to.mul(along.div(far))));
  const hole = float(1).sub(smoothstep(wide.mul(0.75), wide.mul(1.2), off)).mul(float(1).sub(smoothstep(far.sub(short + 0.6), far.sub(short), along))).mul(1 - HOLE.ghost);
  const near = float(1).sub(smoothstep(HOLE.near, HOLE.near * 1.5, length(positionView)));
  const out = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).lessThan(max(hole, near).mul(sight.w));
  return (stands ? out.and(dot(positionView.sub(to), cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz).greaterThan(FLOOR)) : out) as Node<'bool'>;
}

/** A place that opens round the hero: a pillar, a wall's end, a banner; never its floor. */
export function opens<M extends NodeMaterial>(material: M): M {
  const paint = material.setupDiffuseColor, key = material.customProgramCacheKey();
  material.setupDiffuseColor = function (this: M, builder: NodeBuilder) { gone(true).discard(); paint.call(this, builder); };
  material.customProgramCacheKey = () => `${key}|opens`;
  return material;
}
