// airLight.ts: the sun and the moon on the air itself. Where leaves, roofs and rocks stand in the light's way, the air behind them stays dark
// and the light comes through the gaps in shafts. Each point of a small picture walks from the eye to what it sees, asks the sun's own shadow maps at every
// step whether light is there, and adds up what the air throws back. The steps begin at a place of their own for each point and each
// frame, and the filter over time (nodePostFx.tsx) makes a smooth beam of them.
//
// A phone has it too (`still`), from the one shadow map it has and laid over the finished picture: its steps begin at one of four places, the same in every frame,
// and the picture is read with a filter that takes two by two of them together, so nothing swims and no pass is added but the walk itself.
import { DepthTexture, GreaterEqualCompare, HalfFloatType, LessEqualCompare, LinearFilter, LinearMipmapNearestFilter, MathUtils, Matrix4, RGBAFormat, Vector2, Vector3, type Color, type PerspectiveCamera } from 'three';
import { Node, NodeMaterial, NodeUpdateType, QuadMesh, RenderTarget, RendererUtils, type NodeBuilder, type NodeFrame, type TextureNode, type UniformNode } from 'three/webgpu';
import { Break, Fn, If, Loop, context, dot, exp, float, fract, getViewPosition, interleavedGradientNoise, ivec2, length, max, min, mix, passTexture, pow, projectionDepth, screenCoordinate, select, sin, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4, vertexStage } from 'three/tsl';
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
/** What a shadow on the air leaves of what is behind it, at the least, and the most of it that lit air covers: air takes away as much as it adds, so a sunny land seen through
 *  it pales a little and never burns out. */
const DARKEST = 0.72, COVERS = 0.5, DENSE = 1.5;
/** Past its reach a view has the land's own haze (countryAir.ts), so there it thins to this share, by so many metres. */
const FAR_SHARE = 0.4, FAR_M = 260;
/** A wood's roof has holes that no shadow map is fine enough for. They lie in the plane of its leaves, one at most in each square of `HOLES` metres, and each lets a round shaft through:
 *  how wide the narrowest and the widest, how many of the squares have one, how many squares a look goes through, how bright a metre of a shaft is, and how much brighter it makes
 *  what it falls on. */
const HOLES = 2.6, NARROWEST = 0.2, WIDEST = 0.75, HOLED = 0.5, SQUARES = 14, SHAFT = 0.065, SPOT = 2.6;
/** A shaft is the sun's own colour, so many times as bright as the wood it stands in, whatever colour that wood is. It covers so much of what is behind it at the most, and never darkens it: a cloud, or a leaf
 *  in the sun, is brighter than any air. By night it is the moon's own light, so many times. */
const GOLD = new Vector3(7.2, 6.2, 3.9), MOON = 4.6, SHAFT_COVERS = 0.36;
/** And what its foot does to the ground it falls on. */
const WARM = new Vector3(1.08, 1, 0.8), COLD = new Vector3(0.8, 1, 1.15);
/** The leaves' plane, metres over the ground the eye stands on, and how far that ground may rise or fall before the holes are cut anew in another plane. */
const LEAVES = 13, HOLD = 7;
/** How much of it lies over the open sky, which has its own light on the air already. */
const SKY = 0.2;

export class AirLightNode extends Node {
  /** The share of the canvas's size it is worked out at. */
  resolutionScale = 0.42;
  /** How thick the air is, 0 to 1. */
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
  /** The height of the leaves' plane, and how much of the shafts through it shows. */
  private _leaves = uniform(0);
  private _shafts = uniform(0).setName('airShafts');
  /** The colour of a shaft, and of its foot. */
  private _colour = uniform(new Vector3());
  private _foot = uniform(WARM.clone());
  private _time = uniform(0);
  private _maps: { map: N; at: N; size: N }[] = [];
  private _target = new RenderTarget(1, 1, { depthBuffer: false });
  private _walk = new NodeMaterial();
  private _seen: N;
  private _state: unknown;
  private readonly _still: boolean;
  private readonly _one: N = uniform(new Vector2());

  constructor(depth: TextureNode, camera: PerspectiveCamera, on: UniformNode<'float', number>, still = false) {
    super('vec4');
    this._depth = depth; this._camera = camera; this._on = on; this._still = still;
    this.updateBeforeType = NodeUpdateType.FRAME;
    this._inverse = uniform(camera.projectionMatrixInverse);
    this._world = uniform(camera.matrixWorld);
    this._near = uniform(camera.near); this._far = uniform(camera.far);
    const t = this._target.texture;
    t.name = 'Air light'; t.type = HalfFloatType; t.format = RGBAFormat; t.magFilter = LinearFilter; t.minFilter = still ? LinearFilter : LinearMipmapNearestFilter; t.generateMipmaps = !still; // the last copy is the whole picture in one point
    this._walk.name = 'Air light';
    this._seen = passTexture(this as N, t);
  }

  /** The frame with the light on its air. The eye is used to the air it stands in, so where most of the view is lit only what is lighter or darker than most shows: a shadow
   *  through a bright morning, with a clear sky behind it. In a dark wood nearly all of a beam shows. */
  on(seen: N, light: N): N {
    const from = (at: N): N => this._seen.sample(at).level(0), laid = (here: N, all: N): N => {
      const open: N = all.r.div(max(all.g, 0.001)).toConst();
      // Shafts are for a wood that is dark all round: among trees that stand apart they would be streaks painted on a bright day.
      const roof: N = smoothstep(0.5, 0.22, open).toConst();
      const over: N = here.r.sub(here.g.mul(open).mul(open)).mul(this.shows).toConst(), covers: N = min(exp(max(over, 0).mul(-DENSE)).oneMinus(), COVERS).toConst();
      const air: N = mix(seen.mul(max(over.mul(DENSE).add(1), DARKEST).min(1)).mul((this._foot as N).mul(here.b.mul(SPOT).mul(roof)).add(1)), light, covers);
      return mix(air, max(air, this._colour as N), min(exp(here.a.mul(roof).negate()).oneMinus(), SHAFT_COVERS));
    };
    const one: N = this._one, dual: N = one.mul(vec2(1, -1));
    // A point of this small picture is some points of the finished one wide, and over the open sky it has a fifth of the air (SKY). Where the two meet the finished picture's own depth says
    // which of them a point is: a dark spire before the night sky ended in a staircase.
    const fitted = (own: N, four: readonly N[], at: N): N => {
      const gs = four.map((v) => v.g), least: N = gs.reduce((a, b) => min(a, b)).toConst(), most: N = gs.reduce((a, b) => max(a, b)).toConst(), edge: N = least.lessThan(most.mul(0.45));
      // How much air, and no more: the light in it and the beams stay as smooth as they were. And only where one of the four is open sky, or the leaves of a wood are strewn with bright tiles.
      const much: N = float(1).toVar();
      If(edge, () => {
        const here: N = this._bare(at).toConst(), sky: N = [one, one.negate(), dual, dual.negate()].map((d) => this._bare(at.add(d))).reduce((a, b) => a.or(b));
        much.assign(select(here, least, select(sky, most, own.g)).div(max(own.g, 0.0001)));
      });
      return vec4(own.rg.mul(much), own.ba);
    };
    const four = (at: N): N[] => [one, one.negate(), dual, dual.negate()].map((d) => from(at.add(d)).toConst());
    // A phone takes it as it is: five looks a point in place of one were some 2 ms of its sixteen, and its moonlit air is too thin to show the steps.
    if (!this._still) return laid(this._seen.toConst(), this._seen.sample(vec2(0.5)).level(12).toConst());
    // The whole picture in one point is two dozen places in it, looked at once a corner of the screen and not once a point.
    const whole: N = vertexStage(Array.from({ length: 24 }, (_, i) => from(vec2((i % 6 + 0.5) / 6, (Math.floor(i / 6) + 0.5) / 4))).reduce((sum, one) => sum.add(one)).div(24) as N);
    return Fn(() => {
      const out: N = vec3(seen).toVar();
      If(this.shows.greaterThan(0), () => {
        const at: N = uv(), near4 = four(at);
        out.assign(laid(fitted(near4[0].add(near4[1]).add(near4[2]).add(near4[3]).div(4).toConst(), near4, at).toConst(), whole));
      });
      return out;
    })();
  }

  /** Whether nothing stands at a place of the picture but the sky. */
  private _bare = (at: N): N => Fn(([p]: N[], builder: NodeBuilder) => {
    const d: N = this._depth.sample(p).level(0).r;
    return (builder.renderer as N).reversedDepthBuffer === true ? d.lessThanEqual(1e-7) : d.greaterThanEqual(0.9999999);
  })(at);

  /** `to` is the way to the light, `light` what it gives the air, `moon` whether it is the moon's, `shafts` 0 to 1 how much of a wood's roof is over the eye. R3F's default camera can change after the chain is made. */
  follow(camera: PerspectiveCamera, to: readonly number[], light: Color, moon: boolean, shafts = 0, seconds = 1) {
    this._to.value.fromArray(to as number[]);
    if (moon) this._colour.value.set(light.r, light.g, light.b).multiplyScalar(MOON); else this._colour.value.copy(GOLD).multiplyScalar(0.2126 * light.r + 0.7152 * light.g + 0.0722 * light.b);
    this._foot.value.copy(moon ? COLD : WARM);
    this._time.value = (this._time.value + seconds) % 1000;
    // The shafts of one plane go before those of the next come, or they would all jump.
    const plane = camera.matrixWorld.elements[13]! + LEAVES, off = Math.abs(plane - this._leaves.value) > HOLD, shown = this._shafts.value;
    if (off && shown < 0.02) this._leaves.value = plane;
    this._shafts.value = MathUtils.damp(shown, off ? 0 : shafts, 3, seconds);
    if (this._camera === camera) return;
    this._camera = camera;
    this._inverse.value = camera.projectionMatrixInverse; this._world.value = camera.matrixWorld;
  }

  override updateBefore(frame: NodeFrame): undefined {
    const lights = this._still ? sunMaps.one : sunMaps.node?.lights;
    this.shows.value = 0;
    if (this._on.value <= 0 || !lights || !this._maps.length || lights.length < this._maps.length || !lights.every((l) => l.shadow?.map?.depthTexture)) return;
    this.shows.value = this._on.value;
    this._maps.forEach((m, i) => { const { shadow } = lights[i]!; m.map.value = shadow!.map!.depthTexture; m.at.value.copy(shadow!.matrix); m.size.value = shadow!.map!.width; });
    const renderer = frame.renderer!;
    this._state = RendererUtils.resetRendererState(renderer, this._state as never);
    renderer.getDrawingBufferSize(size);
    this._target.setSize(Math.max(1, Math.round(size.width * this.resolutionScale)), Math.max(1, Math.round(size.height * this.resolutionScale)));
    this._one.value.set(0.5 / this._target.width, 0.5 / this._target.height);
    this._near.value = this._camera.near; this._far.value = this._camera.far;
    this._turn.value = (frame.frameId % 16) * 5.588238;
    quad.material = this._walk; quad.name = this._walk.name;
    renderer.setRenderTarget(this._target);
    quad.render(renderer);
    RendererUtils.restoreRendererState(renderer, this._state as never);
  }

  override setup(builder: NodeBuilder) {
    const at: N = uv(), reversed = (builder.renderer as N).reversedDepthBuffer === true;
    this._maps = Array.from({ length: this._still ? 1 : CASCADE_COUNT }, () => {
      const none = new DepthTexture(1, 1);
      none.compareFunction = reversed ? GreaterEqualCompare : LessEqualCompare; // the kind the shadow maps are
      return { map: texture(none), at: uniform(new Matrix4()), size: uniform(1) };
    });
    const walked: N = Fn(() => {
      // Of the four points under a small texel the farthest one: a beam goes on behind a leaf's edge and does not end in a bright rim there.
      const g: N = this._depth.gather().sample(at).toConst(), last: N = reversed ? min(min(g.x, g.y), min(g.z, g.w)) : max(max(g.x, g.y), max(g.z, g.w));
      const there: N = getViewPosition(at, projectionDepth(last, this._near as N, this._far as N) as N, this._inverse).toConst(), far: N = length(there).toConst();
      const way: N = this._world.mul(vec4(there.div(far), 0)).xyz.toConst(), eye: N = this._world.mul(vec4(0, 0, 0, 1)).xyz.toConst(), reach: N = min(far, REACH).toConst();
      const cell: N = (screenCoordinate as N).xy.mod(2).floor().toConst();
      const there3 = (t: N): N => eye.add(way.mul(t));
      const first: N = (this._still ? cell.x.mul(2).add(cell.y.mul(3)).mod(4).add(0.5).div(4) : interleavedGradientNoise((screenCoordinate as N).xy.add(this._turn) as N) as N).toConst(), sum: N = vec2(0).toVar();
      const litAt = (p: N): N => {
        const lit: N = float(1).toVar(), ask = (n: number): void => {
          const m = this._maps[n]!, q: N = m.at.mul(vec4(p, 1)).xyz.toConst(), off: N = max(max(q.x.sub(0.5).abs(), q.y.sub(0.5).abs()), 0).toConst();
          const inside = If(off.lessThan(0.49), () => {
            const texel: N = ivec2((vec2(q.x, q.y.oneMinus()) as N).mul(m.size) as N);
            lit.assign(step(q.z.sub(0.0004), m.map.load(texel).r));
          });
          if (n + 1 < this._maps.length) (inside as N).Else(() => ask(n + 1));
        };
        ask(0);
        return lit;
      };
      Loop(STEPS, ({ i }: { i: N }) => {
        const k: N = float(i).add(first).div(STEPS).toConst(), t: N = pow(k, NEARER).mul(reach).toConst(), lit = litAt(there3(t).toConst());
        sum.addAssign(vec2(lit, 1).mul(pow(k, NEARER - 1)).mul(exp(t.mul(-THINS))));
      });
      const bare: N = (mix(1, SKY, step(this._far.mul(0.98) as N, there.z.negate() as N) as N) as N).toConst();
      const spot: N = float(0).toVar(), beams: N = float(0).toVar();
      If(this._shafts.greaterThan(0.01), () => {
        // Along the light every shaft is one round hole in the leaves' plane, so there the look is a straight line past round holes: how long it is in each is known exactly.
        const to: N = this._to, slant: N = to.xz.div(max(to.y, 0.2)).toConst(), over = (p: N): N => p.xz.add(slant.mul(float(this._leaves as N).sub(p.y)));
        const hole = (cell: N, at: N): { in: N; wide: N; bright: N } => {
          const h: N = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))).mul(43758.5453)).toConst();
          const has: N = step(h.z, HOLED), breath: N = sin(float(this._time as N).mul(h.x.add(0.7)).add(h.y.mul(6.28))).mul(0.12).add(1);
          const wide: N = mix(NARROWEST, WIDEST, fract(h.z.mul(17.31))).mul(has).mul(breath).toConst();
          const from: N = cell.add(0.5).mul(HOLES).add(h.xy.sub(0.5).mul(HOLES - 2 * WIDEST)).sub(at).toConst();
          return { in: from, wide, bright: mix(0.45, 1.7, fract(h.z.mul(91.7))) };
        };
        const shaded = (p: N): N => litAt(p).oneMinus();
        const low = (y: N): N => smoothstep(0.5, 3.5, float(this._leaves as N).sub(y));
        const g: N = over(eye).toConst(), d: N = way.xz.sub(slant.mul(way.y)).toConst(), dd: N = max(dot(d, d), 0.02).toConst(), long: N = dd.sqrt().toConst();
        const turn: N = vec2(select(d.x.lessThan(0), -1, 1), select(d.y.lessThan(0), -1, 1)).toConst(), pace: N = vec2(HOLES).div(max(d.abs(), 0.0001)).toConst();
        const cell: N = g.div(HOLES).floor().toVar(), next: N = cell.add(max(turn, 0)).mul(HOLES).sub(g).div(max(d.abs(), 0.0001).mul(turn)).toVar(), gone: N = float(0).toVar();
        Loop(SQUARES, () => {
          If(gone.greaterThan(min(far, REACH * 0.6)), () => { Break(); });
          const h = hole(cell, g), t: N = dot(h.in, d).div(dd).toConst(), past: N = h.in.sub(d.mul(t)).toConst(), deep: N = h.wide.mul(h.wide).sub(dot(past, past)).toConst();
          If(deep.greaterThan(0).and(t.greaterThan(0)).and(t.lessThan(far)), () => {
            const p: N = eye.add(way.mul(t)).toConst(), metres: N = pow(deep, 1.5).div(h.wide.mul(h.wide)).mul(1.33).div(long);
            // Whether leaves shade it is asked in its middle, which is one place of the shadow map all along it: asked where the look goes, a shaft by a crown's edge was cut into steps and dashes.
            // Leaves stand in the hole too: a shaft is a sheaf of thinner ones.
            const aside: N = past.x.mul(d.y).sub(past.y.mul(d.x)).div(long).toConst(), sheaf: N = sin(aside.mul(17).add(h.bright.mul(40))).mul(0.1).add(sin(aside.mul(7.3).add(h.bright.mul(90))).mul(0.2)).add(0.8);
            beams.addAssign(min(metres, 3).mul(h.bright).mul(sheaf).mul(low(p.y)).mul(shaded(p.add(vec3(past.x, 0, past.y)))).mul(smoothstep(1.5, 6, t)).mul(smoothstep(REACH * 0.6, REACH * 0.3, t)).mul(smoothstep(0, 0.6, far.sub(t))));
          });
          If(next.x.lessThan(next.y), () => { gone.assign(next.x); next.x.addAssign(pace.x); cell.x.addAssign(turn.x); }).Else(() => { gone.assign(next.y); next.y.addAssign(pace.y); cell.y.addAssign(turn.y); });
        });
        const ground: N = over(there3(far)).toConst(), h = hole(ground.div(HOLES).floor(), ground);
        spot.assign(max(float(1).sub(dot(h.in, h.in).div(max(h.wide.mul(h.wide), 0.001))), 0).mul(low(there3(far).y)).mul(shaded(there3(far.sub(0.15)))).mul(smoothstep(REACH, REACH * 0.4, far)).mul(this._shafts));
        beams.mulAssign(float(this._shafts as N).mul(SHAFT).mul(bare));
      });
      const glow: N = pow(max(dot(way, this._to as N), 0), NARROW).mul(TOWARD).add(1);
      const all: N = vec2(sum.mul(NEARER / STEPS).mul(reach.div(REACH)).mul(mix(1, FAR_SHARE, smoothstep(REACH, FAR_M, far) as N) as N).mul(glow).mul(bare as N)).toConst();
      return vec4(all, spot, beams);
    })();
    this._walk.contextNode = context((builder as N).getSharedContext()) as N;
    // oxlint-disable-next-line crafty/never -- a full-screen pass into its own target, not a surface of the world
    this._walk.fragmentNode = walked;
    this._walk.needsUpdate = true;
    return this._seen;
  }

  override dispose() { super.dispose(); this._target.dispose(); this._walk.dispose(); }
}

/** How thick the air is with what light shows on: under trees always, by how many stand near; among a few only while the light is low, and where none stands to cut it into beams not at all; not in a storm,
 *  whose clouds let no beam through, nor under the ground. At nought nothing is worked out. */
export function airThick({ keyDir, storm, daylight }: Pick<SkyFrame, 'keyDir' | 'storm' | 'daylight'>, trees: number, under: number): number {
  const held = (globalThis as { __craftyAir?: number }).__craftyAir;
  if (held !== undefined) return held;
  const low = 1 - MathUtils.smoothstep(keyDir[1]!, 0.12, 0.45), woods = MathUtils.smoothstep(trees, 4, 16);
  return (0.36 * woods + 0.08 * low * MathUtils.smoothstep(trees, 0, 4) * (1 - woods)) * MathUtils.lerp(0.6, 1, daylight) * (1 - storm) * (1 - under);
}

/** How much of a wood's roof is over the eye: how many trees spread their crowns there (world/roofOver.ts), by a light high enough to come through it. In a clearing, or before a cliff, there is none:
 *  the shade there is not one with holes in it. */
export const roofed = ({ keyDir, storm, daylight }: Pick<SkyFrame, 'keyDir' | 'storm' | 'daylight'>, over: number, under: number): number =>
  MathUtils.smoothstep(over, 1.4, 3.4) * MathUtils.smoothstep(keyDir[1]!, 0.18, 0.4) * MathUtils.lerp(0.5, 1, daylight) * (1 - storm) * (1 - under);
