// airLight.ts: the sun and the moon on the air itself. Where leaves, roofs and rocks stand in the light's way, the air behind them stays dark
// and the light comes through the gaps in shafts. Each point of a small picture walks from the eye to what it sees, asks the sun's own shadow maps at every
// step whether light is there, and adds up what the air throws back. The steps begin at a place of their own for each point and each
// frame, and the filter over time (nodePostFx.tsx) makes a smooth beam of them.
import { DepthTexture, GreaterEqualCompare, HalfFloatType, LessEqualCompare, LinearFilter, LinearMipmapNearestFilter, MathUtils, Matrix4, RGFormat, Vector2, Vector3, type PerspectiveCamera } from 'three';
import { Node, NodeMaterial, NodeUpdateType, QuadMesh, RenderTarget, RendererUtils, type NodeBuilder, type NodeFrame, type TextureNode, type UniformNode } from 'three/webgpu';
import { Fn, If, Loop, context, dot, exp, float, getViewPosition, interleavedGradientNoise, ivec2, length, max, min, mix, passTexture, pow, projectionDepth, screenCoordinate, step, texture, uniform, uv, vec2, vec4 } from 'three/tsl';
import { CASCADE_COUNT } from './sunCascades.ts';
import { sunMaps } from './sunCascadesNode.ts';
import type { SkyFrame } from './mood.ts';

// three's TSL types do not follow a chain of swizzles.
type N = any;

const quad = new QuadMesh(new NodeMaterial()), size = new Vector2();
/** Steps along each way, how far it goes, metres, how much closer the first of them lie, and how much of the light each metre of air takes away again. */
const STEPS = 12, REACH = 64, NEARER = 1.5, THINS = 0.016;
/** How much brighter the air is toward the light than away from it, and how narrow that glow is. */
const TOWARD = 1.6, NARROW = 5;
/** What a shadow on the air leaves of what is behind it, at the least. */
const DARKEST = 0.72;
/** How much of it lies over the open sky, which has its own light on the air already. */
const SKY = 0.2;

export class AirLightNode extends Node {
  /** The share of the canvas's size it is worked out at. */
  resolutionScale = 0.5;
  /** The light on it: what it adds, for a whole way of lit air. */
  readonly shows = uniform(0).setName('airLightOn');
  private _on: UniformNode<'float', number>;
  private _camera: PerspectiveCamera;
  private _depth: N;
  private _inverse: N;
  private _world: N;
  private _near: UniformNode<'float', number>;
  private _far: UniformNode<'float', number>;
  private _to = uniform(new Vector3(0, 1, 0));
  private _turn = uniform(0);
  private _maps: { map: N; at: N; size: N }[] = [];
  private _target = new RenderTarget(1, 1, { depthBuffer: false });
  private _walk = new NodeMaterial();
  private _seen: N;
  private _state: unknown;

  constructor(depth: TextureNode, camera: PerspectiveCamera, on: UniformNode<'float', number>) {
    super('vec4');
    this._depth = depth; this._camera = camera; this._on = on;
    this.updateBeforeType = NodeUpdateType.FRAME;
    this._inverse = uniform(camera.projectionMatrixInverse);
    this._world = uniform(camera.matrixWorld);
    this._near = uniform(camera.near); this._far = uniform(camera.far);
    const t = this._target.texture;
    t.name = 'Air light'; t.type = HalfFloatType; t.format = RGFormat; t.magFilter = LinearFilter; t.minFilter = LinearMipmapNearestFilter; t.generateMipmaps = true; // the last copy is the whole picture in one point
    this._walk.name = 'Air light';
    this._seen = passTexture(this as N, t);
  }

  /** The frame with the light on its air. The eye is used to the air it stands in, so where most of the view is lit only what is lighter or darker than most shows: a shadow
   *  through a bright morning, with a clear sky behind it. In a dark wood nearly all of a beam shows. */
  on(seen: N, colour: N): N {
    const here: N = this._seen.toConst(), all: N = this._seen.sample(vec2(0.5)).level(12).toConst(), open: N = all.r.div(max(all.g, 0.001)).toConst();
    return max(seen.mul(DARKEST), seen.add(colour.mul(here.r.sub(here.g.mul(open).mul(open)).mul(this.shows))));
  }

  /** `to` is the way to the light. R3F's default camera can change after the chain is made. */
  follow(camera: PerspectiveCamera, to: readonly number[]) {
    this._to.value.fromArray(to as number[]);
    if (this._camera === camera) return;
    this._camera = camera;
    this._inverse.value = camera.projectionMatrixInverse; this._world.value = camera.matrixWorld;
  }

  override updateBefore(frame: NodeFrame): undefined {
    const lights = sunMaps.node?.lights;
    this.shows.value = 0;
    if (this._on.value <= 0 || !lights || lights.length < CASCADE_COUNT || this._maps.length < CASCADE_COUNT || !lights.every((l) => l.shadow?.map?.depthTexture)) return;
    this.shows.value = this._on.value;
    this._maps.forEach((m, i) => { const { shadow } = lights[i]!; m.map.value = shadow!.map!.depthTexture; m.at.value.copy(shadow!.matrix); m.size.value = shadow!.map!.width; });
    const renderer = frame.renderer!;
    this._state = RendererUtils.resetRendererState(renderer, this._state as never);
    renderer.getDrawingBufferSize(size);
    this._target.setSize(Math.max(1, Math.round(size.width * this.resolutionScale)), Math.max(1, Math.round(size.height * this.resolutionScale)));
    this._near.value = this._camera.near; this._far.value = this._camera.far;
    this._turn.value = (frame.frameId % 16) * 5.588238;
    quad.material = this._walk; quad.name = this._walk.name;
    renderer.setRenderTarget(this._target);
    quad.render(renderer);
    RendererUtils.restoreRendererState(renderer, this._state as never);
  }

  override setup(builder: NodeBuilder) {
    const at: N = uv(), reversed = (builder.renderer as N).reversedDepthBuffer === true;
    this._maps = Array.from({ length: CASCADE_COUNT }, () => {
      const none = new DepthTexture(1, 1);
      none.compareFunction = reversed ? GreaterEqualCompare : LessEqualCompare; // the kind the shadow maps are
      return { map: texture(none), at: uniform(new Matrix4()), size: uniform(1) };
    });
    const walked: N = Fn(() => {
      // Of the four points under a small texel the farthest one: a beam goes on behind a leaf's edge and does not end in a bright rim there.
      const g: N = this._depth.gather().sample(at).toConst(), last: N = reversed ? min(min(g.x, g.y), min(g.z, g.w)) : max(max(g.x, g.y), max(g.z, g.w));
      const there: N = getViewPosition(at, projectionDepth(last, this._near as N, this._far as N) as N, this._inverse).toConst(), far: N = length(there).toConst();
      const way: N = this._world.mul(vec4(there.div(far), 0)).xyz.toConst(), eye: N = this._world.mul(vec4(0, 0, 0, 1)).xyz.toConst(), reach: N = min(far, REACH).toConst();
      const first: N = (interleavedGradientNoise((screenCoordinate as N).xy.add(this._turn) as N) as N).toConst(), sum: N = vec2(0).toVar();
      Loop(STEPS, ({ i }: { i: N }) => {
        const k: N = float(i).add(first).div(STEPS).toConst(), t: N = pow(k, NEARER).mul(reach).toConst(), p: N = eye.add(way.mul(t)).toConst(), lit: N = float(1).toVar();
        const ask = (n: number): void => {
          const m = this._maps[n]!, q: N = m.at.mul(vec4(p, 1)).xyz.toConst(), off: N = max(max(q.x.sub(0.5).abs(), q.y.sub(0.5).abs()), 0).toConst();
          const inside = If(off.lessThan(0.49), () => {
            const texel: N = ivec2((vec2(q.x, q.y.oneMinus()) as N).mul(m.size) as N);
            lit.assign(step(q.z.sub(0.0004), m.map.load(texel).r));
          });
          if (n + 1 < CASCADE_COUNT) (inside as N).Else(() => ask(n + 1));
        };
        ask(0);
        sum.addAssign(vec2(lit, 1).mul(pow(k, NEARER - 1)).mul(exp(t.mul(-THINS))));
      });
      const glow: N = pow(max(dot(way, this._to as N), 0), NARROW).mul(TOWARD).add(1);
      return vec4(sum.mul(NEARER / STEPS).mul(reach.div(REACH)).mul(glow).mul(mix(1, SKY, step(this._far.mul(0.98) as N, there.z.negate() as N) as N) as N), 0, 1);
    })();
    this._walk.contextNode = context((builder as N).getSharedContext()) as N;
    // oxlint-disable-next-line crafty/never -- a full-screen pass into its own target, not a surface of the world
    this._walk.fragmentNode = walked;
    this._walk.needsUpdate = true;
    return this._seen;
  }

  override dispose() { super.dispose(); this._target.dispose(); this._walk.dispose(); }
}

/** How thick the air is with what light shows on: under trees always, by how many stand near; in the open only while the light is low; not in a storm,
 *  whose clouds let no beam through, nor under the ground. At nought nothing is worked out. */
export function airThick({ keyDir, storm, daylight }: Pick<SkyFrame, 'keyDir' | 'storm' | 'daylight'>, trees: number, under: number): number {
  const held = (globalThis as { __craftyAir?: number }).__craftyAir;
  if (held !== undefined) return held;
  const low = 1 - MathUtils.smoothstep(keyDir[1]!, 0.12, 0.45), woods = MathUtils.smoothstep(trees, 4, 16);
  return (0.36 * woods + 0.08 * low * (1 - woods)) * MathUtils.lerp(0.6, 1, daylight) * (1 - storm) * (1 - under);
}
