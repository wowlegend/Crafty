// The temporal filter's own step, for a land of grass and leaves: three's TAAU, whose every other part it keeps. three
// rebuilds each pixel with a sharpening kernel, clamps what overshoots to the darkest or brightest pixel about it, and
// then, taking such a pixel for a wire or a twig, locks it in history. In grass that left black dots by the hundred, each
// beside a bright blade. Here the kernel only ever weighs, never subtracts, and history always answers to what is there now.
import TAAUNode from 'three/addons/tsl/display/TAAUNode.js';
// @ts-expect-error -- three ships no types for its temporal helpers
import { clipAABB, flickerReduction, sampleCurrentDepth } from 'three/addons/tsl/utils/TAAUtils.js';
import { Fn, context, convertToTexture, float, ivec2, mix, nodeObject, safeHalfFloat, uv, vec2, vec4 } from 'three/tsl';
import { Matrix4, Vector2, type Camera, type NodeBuilder, type NodeFrame, type WebGPURenderer } from 'three/webgpu';
import { TaauTiles, UNCOVERED, writable } from './taauTiles.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's Fn and three's own node are not typed that far */
type N = any;

const TAPS = [[0, 0], [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
/** How far history may stand from what is round the pixel now, in its spread: held still, and on the move. */
const STILL = 1.2, MOVING = 0.6;
const _size = new Vector2();

class SteadyTAAU extends (TAAUNode as unknown as new (...args: N[]) => N) {
  static get type() { return 'SteadyTAAU'; }
  /** The same step, a tile at a time. */
  tiles = new TaauTiles(STILL, MOVING);
  again = new Matrix4();

  updateBefore(frame: NodeFrame) {
    const me = this as N, renderer = frame.renderer as WebGPURenderer, { _reprojection: past, camera } = me;
    if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) { super.updateBefore(frame); return; }
    const { width, height } = renderer.getDrawingBufferSize(_size), ready = this.tiles.ready(renderer);
    me.setSize(width, height);
    // of another size, or a card that came back: what is remembered is no use, and both ways begin anew
    if ([me._historyRenderTarget, me._resolveRenderTarget].map((target) => writable(renderer, target)).includes(true)) past.previousDepthNode.value.image.width = 0;
    if (!ready) { super.updateBefore(frame); return; }
    // three draws what a picture is made of as that is drawn, and this one is not: so ask for it.
    (frame as N).updateBeforeNode(me.beautyNode.passNode ?? me.beautyNode);
    const picture = me.beautyNode.value, depth = me.depthNode.value;
    if (picture.image.width > width || picture.image.height > height) { super.updateBefore(frame); return; } // more than a tile has room for
    const { _historyRenderTarget: into, _resolveRenderTarget: history } = me, fresh = past.needsHistoryReset();
    me._historyRenderTarget = history;
    me._resolveRenderTarget = into;
    me._historyTextureNode.value = history.texture;
    me._textureNode.value = into.texture;
    this.again.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(past.previousCameraWorldMatrix.value).multiply(past.previousCameraProjectionMatrixInverse.value);
    this.tiles.run(renderer, {
      picture, depth, motion: me.velocityNode.value, history: history.texture, depthBefore: fresh ? depth : past.previousDepthNode.value, into: into.texture,
      jitter: me._jitterOffset.value, edge: me.edgeDepthDiff, gone: me.depthThreshold, weight: me.currentFrameWeight, longest: me.maxVelocityLength, fresh, again: this.again,
    });
    past.update(renderer);
  }

  dispose() {
    this.tiles.dispose();
    super.dispose();
  }

  setup(builder: NodeBuilder) {
    const out = super.setup(builder);
    const { beautyNode, depthNode, _jitterOffset: jitter, _cameraNearFar: nearFar, _reprojection: past, _historyTextureNode: history } = this as N;
    const resolve = Fn(() => {
      const at: N = uv(), size: N = beautyNode.size(), sizeF: N = vec2(size), pixel: N = at.mul(sizeF);
      const tapF: N = pixel.sub(vec2(0.5).add(jitter)).round(), tap: N = ivec2(tapF);
      const depth: N = (sampleCurrentDepth as N)(depthNode, tapF, nearFar);
      const closest = depth.get('closestDepth'), farthest = depth.get('farthestDepth');
      const was: N = past.getHistoryUV(at, depth.get('closestPositionTexel')).toConst();
      const before = past.getPreviousDepth(was, nearFar);
      const inside = was.greaterThanEqual(0).all().and(was.lessThanEqual(1).all());
      const valid: N = inside.and(farthest.sub(closest).greaterThan(this.edgeDepthDiff).or(closest.sub(before).greaterThan(this.depthThreshold).not()));
      const scale: N = valid.select(vec2(history.size()).div(sizeF).min(1.99), vec2(1)).toConst();

      const sum: N = vec4(0).toVar(), weight: N = float(0).toVar(), one: N = vec4(0).toVar(), two: N = vec4(0).toVar();
      let centre: N = null;
      for (const [x, y] of TAPS) {
        const t = tap.add(ivec2(x, y));
        const d = pixel.sub(vec2(t).add(vec2(0.5).add(jitter))).mul(scale), d2 = d.dot(d);
        const taper = d2.mul(0.25).oneMinus().max(0);
        const w = d2.oneMinus().max(0).mul(taper.mul(taper)).mul(taper);
        const c: N = safeHalfFloat(beautyNode.load(t.clamp(ivec2(0), size.sub(1))));
        centre ??= c;
        sum.addAssign(c.mul(w));
        weight.addAssign(w);
        one.addAssign(c);
        two.addAssign(c.mul(c));
      }
      const covered = weight.greaterThan(1e-4);
      const now: N = covered.select(sum.div(weight.max(1e-4)), centre);
      const mean: N = one.div(TAPS.length), moved: N = at.sub(was).mul(sizeF).length().div(this.maxVelocityLength).saturate();
      const spread: N = two.div(TAPS.length).sub(mean.mul(mean)).max(0).sqrt().mul(mix(float(MOVING), float(STILL), moved.oneMinus().pow(2)));
      const kept = (clipAABB as N)(mean, safeHalfFloat(history.sample(was)), mean.sub(spread), mean.add(spread));
      const share: N = covered.select(weight.mul(scale.x.mul(scale.y)), 0).mul(this.currentFrameWeight).add(moved).saturate();
      return (flickerReduction as N)(now, valid.select(kept, mean), valid.select(share, UNCOVERED));
    });
    // oxlint-disable-next-line crafty/never -- a quad over the whole frame, as three draws it, and not a thing in the scene
    (this as N)._resolveMaterial.fragmentNode = (resolve as N)();
    (this as N)._resolveMaterial.contextNode = context((builder as N).getSharedContext());
    return out;
  }
}

/** three's `taau`, steadied. */
export const steadyTaau = (beauty: N, depth: N, velocity: N, camera: Camera): N => nodeObject(new SteadyTAAU(convertToTexture(beauty), depth, velocity, camera));
