// seeThroughNode.ts: seeThrough.ts's hole as a shader draws it. Thrown away where the
// surface is painted, not as a mask: its shadow stays whole.
import type { Node, NodeBuilder, NodeMaterial } from 'three/webgpu';
import { cameraViewMatrix, clamp, dot, float, frameId, interleavedGradientNoise, length, max, mix, positionView, screenCoordinate, smoothstep, uniform, vec4 } from 'three/tsl';
import { cutaway, FLOOR, HOLE, sightline } from './seeThrough.ts';

export const sight = uniform(sightline.value);
/** An even noise over the screen's dots, 0 to 1: a share of them is thrown away, others in every frame, so that a picture made of many frames has a veil there and not a weave like sacking. */
const grain = () => interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238)));
const cut = uniform(0).onFrameUpdate(() => cutaway.value);
/**
 * True where what stands between the lens and the hero is not drawn. `stands`: what the hero stands on is kept. `short`: how far before the
 * hero the hole ends. `size`: how much of its width it takes. `cuts`: a wall in the way opens it into a cutaway. `near`: how close to the lens nothing is drawn.
 * `ghost`: how much of what is in the hole can still be told. `thin`: how much of the whole of it is not drawn (standAside.ts). `own`: the hero's own body, which has no hole: only what of it comes near the lens goes, the nearer the closer the lens stands.
 */
export function gone({ stands = false, short = HOLE.short, size = 1, cuts = false, own = false, near: nearest = HOLE.near, ghost = HOLE.ghost, thin }: { stands?: boolean; short?: number; size?: number; cuts?: boolean; own?: boolean; near?: number; ghost?: number; thin?: Node<'float'> } = {}): Node<'bool'> {
  const to = sight.xyz, far = max(length(to), 0.001), along = dot(positionView, to).div(far), by = clamp(along.div(far), 0, 1);
  const wide = cuts ? mix(cut.mul(HOLE.lensCut).add(HOLE.lens), cut.mul(HOLE.heroCut).add(HOLE.hero * size), by) : mix(HOLE.lens, HOLE.hero * size, by);
  const off = length(positionView.sub(to.mul(along.div(far))));
  const ends = far.sub(cuts ? mix(short, HOLE.shortCut, cut) : short), soft = cuts ? mix(0.6, 0.2, cut) : float(0.6); // a wall they lean on from the other side goes too
  const rim = cuts ? smoothstep(wide.mul(mix(0.75, 0.9, cut)), wide.mul(mix(1.2, 1.08, cut)), off) : smoothstep(wide.mul(0.75), wide.mul(1.2), off);
  const hole = float(1).sub(rim).mul(float(1).sub(smoothstep(ends.sub(soft), ends, along))).mul(cuts ? cut.oneMinus().mul(ghost).oneMinus() : 1 - ghost); // nothing of a wall is left over the picture
  const reach = own ? clamp(far.mul(0.26), 0.5, 1.6) : float(nearest), near = float(1).sub(smoothstep(reach, reach.mul(1.5), length(positionView)));
  const open = (own ? near : max(hole, near)).mul(sight.w), out = grain().lessThan(thin ? max(open, thin) : open);
  return (stands ? out.and(dot(positionView.sub(to), cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz).greaterThan(FLOOR)) : out) as Node<'bool'>;
}

/** A place that opens round the hero: a pillar, a wall's end, a banner; never its floor. */
export function opens<M extends NodeMaterial>(material: M): M {
  const paint = material.setupDiffuseColor, key = material.customProgramCacheKey();
  material.setupDiffuseColor = function (this: M, builder: NodeBuilder) { gone({ stands: true, cuts: true }).discard(); paint.call(this, builder); };
  material.customProgramCacheKey = () => `${key}|opens`;
  return material;
}
