// ambientLight.ts — the soft light of what stands near: how much sky a point can see, and the one bounce of light it gets from
// what it sees instead. The method is three's SSGI (horizons kept as 32 bits, https://cdrinmatane.github.io/posts/ssaovb-code/)
// with its looks kept and its reading rebuilt. SSGI steps far across the frame at full size, in a direction of each pixel's
// own, and reads depth, light and normal at every step: seventy reads a pixel, nearly none of them in the card's cache. A laptop's
// frame spent 22 ms of 77 there. Here the frame is first laid down small, light and distance in one texel, with smaller and
// smaller copies; a step far out reads a small copy, which one read covers as many would.
import {
  RenderTarget, Vector2, Node, QuadMesh, NodeMaterial, NodeUpdateType, RendererUtils, HalfFloatType, UnsignedByteType, UnsignedInt101111Type, RGBFormat, RedFormat,
  LinearFilter, LinearMipmapNearestFilter, type NodeBuilder, type NodeFrame, type PerspectiveCamera, type TextureNode, type UniformNode,
} from 'three/webgpu';
import {
  uniform, uint, float, vec2, vec3, vec4, Fn, If, Loop, Break, uv, texture, passTexture, screenCoordinate, context, outputStruct, getViewPosition, select, clamp, normalize, dot, cross, max, min,
  abs, sqrt, cos, sin, acos, sign, pow, ceil, fract, rand, luminance, log2, countOneBits, interleavedGradientNoise, projectionDepth, PI, HALF_PI,
} from 'three/tsl';

// three's TSL types do not follow a chain of swizzles and bit operations.
type N = any;

const quad = new QuadMesh(new NodeMaterial()), size = new Vector2();
const TURNS = [60, 300, 180, 240, 120, 0], STARTS = [0, 0.5, 0.25, 0.75]; // Activision's GTAO, over six and four frames
/** The horizon's bits. */
const BITS = 32;
/** How far a point looks, as a share of the frame's width; how thick what it sees is taken to be, metres; how bright a bounce is; and the most it may be. */
const REACH = 0.375, THICK = 1, BRIGHT = 10, MOST = 7;
/** What stands for the distance of the sky, where nothing was drawn: under the most a half float holds. */
const SKY = 6e4;
/** Smaller copies of the frame, and the texels a step may be long before it reads the next smaller one. */
const COPIES = 5, NEAR_TEXELS = 6;

function paints(material: NodeMaterial, builder: NodeBuilder, node: N) {
  material.contextNode = context((builder as N).getSharedContext()) as N;
  // oxlint-disable-next-line crafty/never -- a full-screen pass into its own target, not a surface of the world
  material.fragmentNode = node;
  material.needsUpdate = true;
}

export class AmbientLightNode extends Node {
  /** The share of the canvas's size it is worked out at. */
  resolutionScale = 0.5;
  /** Steps to each side. */
  steps = uniform(8, 'uint');
  private _camera: PerspectiveCamera;
  private _projection: N;
  private _inverse: N;
  private _near: UniformNode<'float', number>;
  private _far: UniformNode<'float', number>;
  private _texels = uniform(new Vector2());
  private _turn = uniform(0);
  private _start = uniform(0);
  private _small = new RenderTarget(1, 1, { depthBuffer: false, count: 2 });
  private _target = new RenderTarget(1, 1, { depthBuffer: false, count: 2 });
  private _lay = new NodeMaterial();
  private _gather = new NodeMaterial();
  private _ao: N;
  private _gi: N;
  private _state: unknown;

  private _light: N;
  private _depth: N;
  private _normal: N;
  private _on: UniformNode<'float', number>;

  /** `on` is its gate: at nought it draws nothing. */
  constructor(light: Node, depth: TextureNode, normal: Node, camera: PerspectiveCamera, on: UniformNode<'float', number>) {
    super('vec4');
    this._light = light;
    this._depth = depth;
    this._normal = normal;
    this._on = on;
    this.updateBeforeType = NodeUpdateType.FRAME;
    this._camera = camera;
    this._projection = uniform(camera.projectionMatrix);
    this._inverse = uniform(camera.projectionMatrixInverse);
    this._near = uniform(camera.near);
    this._far = uniform(camera.far);
    for (const [i, name, type] of [[0, 'light and distance', HalfFloatType], [1, 'facing', UnsignedByteType]] as const) {
      const t = this._small.textures[i]!;
      t.name = `Ambient / ${name}`; t.type = type;
      t.generateMipmaps = true; t.minFilter = LinearMipmapNearestFilter; t.magFilter = LinearFilter;
    }
    const [seen, bounced] = this._target.textures as [N, N];
    seen.name = 'Ambient / sky seen'; seen.type = UnsignedByteType; seen.format = RedFormat;
    bounced.name = 'Ambient / bounce'; bounced.type = UnsignedInt101111Type; bounced.format = RGBFormat;
    this._lay.name = 'Ambient.lay'; this._gather.name = 'Ambient.gather';
    this._ao = passTexture(this as N, seen);
    this._gi = passTexture(this as N, bounced);
  }

  getAONode() { return this._ao; }
  getGINode() { return this._gi; }

  /** R3F's default camera can change after the chain is made. */
  follow(camera: PerspectiveCamera) {
    if (this._camera === camera) return;
    this._camera = camera;
    this._projection.value = camera.projectionMatrix;
    this._inverse.value = camera.projectionMatrixInverse;
  }

  override updateBefore(frame: NodeFrame): undefined {
    if (this._on.value <= 0) return;
    const renderer = frame.renderer!;
    this._state = RendererUtils.resetRendererState(renderer, this._state as never);
    renderer.getDrawingBufferSize(size);
    const width = Math.max(1, Math.round(size.width * this.resolutionScale)), height = Math.max(1, Math.round(size.height * this.resolutionScale));
    this._small.setSize(width, height);
    this._target.setSize(width, height);
    this._texels.value.set(width, height);
    this._near.value = this._camera.near;
    this._far.value = this._camera.far;
    this._turn.value = TURNS[frame.frameId % 6]! / 360;
    this._start.value = STARTS[frame.frameId % 4]!;
    renderer.setClearColor(0xffffff, 1); // where nothing stands, all of the sky is seen
    for (const [material, target] of [[this._lay, this._small], [this._gather, this._target]] as const) {
      quad.material = material;
      quad.name = material.name;
      renderer.setRenderTarget(target);
      quad.render(renderer);
    }
    RendererUtils.restoreRendererState(renderer, this._state as never);
  }

  override setup(builder: NodeBuilder) {
    const at: N = uv(), projection = this._projection, texels: N = this._texels;
    const reversed = (builder.renderer as N).reversedDepthBuffer === true;
    // Of the four points under a small texel the nearest one: a blend of near and far is a surface that is not there.
    const g: N = this._depth.gather().sample(at).toConst();
    const nearest: N = reversed ? max(max(g.x, g.y), max(g.z, g.w)) : min(min(g.x, g.y), min(g.z, g.w));
    const there: N = getViewPosition(at, projectionDepth(nearest, this._near as N, this._far as N) as N, this._inverse);
    paints(this._lay, builder, outputStruct(vec4(this._light.sample(at).rgb.min(64), select(reversed ? nearest.greaterThan(0) : nearest.lessThan(1), there.z.negate().min(5e4), float(SKY))), vec4(this._normal.sample(at).rgb.mul(0.5).add(0.5), 1)));

    const lit: N = texture(this._small.textures[0]!), facing: N = texture(this._small.textures[1]!);
    /** Where the point `p` of the frame stands, `z` metres ahead. */
    const place = (p: N, z: N): N => vec3(
      p.x.mul(2).sub(1).add(projection.element(2).x).mul(z).div(projection.element(0).x),
      p.y.mul(-2).add(1).add(projection.element(2).y).mul(z).div(projection.element(1).y), z.negate());
    const arc = (v: N): N => { const a = abs(v).mul(-0.156583).add(HALF_PI).mul(sqrt(abs(v).oneMinus())).toConst(); return select(v.greaterThanEqual(0), a, float(PI).sub(a)); };

    const gathered: N = Fn(() => {
      const here: N = lit.sample(at).level(0).toConst();
      here.a.greaterThan(5.9e4).discard(); // the sky lies on nothing
      const point: N = place(at, here.a).toConst(), out: N = normalize(point.negate()).toConst();
      const normal: N = normalize(this._normal.sample(at).rgb).toConst();
      const steps: N = this.steps.toConst();
      const angle: N = (interleavedGradientNoise(screenCoordinate as N) as N).add(this._turn).mul(PI).toConst();
      const along: N = vec2(cos(angle), sin(angle)).toConst(), slice: N = vec3(along, 0).toConst();
      const lane: N = float(0.25).mul(float((screenCoordinate as N).y.sub((screenCoordinate as N).x).toInt().bitAnd(3)));
      const first: N = fract(lane.add(this._start)).add((rand(at.add(this._turn.mul(0.02))) as N).mul(2).sub(1)).toConst();
      const reach: N = texels.x.mul(REACH).toConst(), stride: N = float(1).div(float(steps)).toConst();
      const across: N = normalize(cross(slice, out)).toConst(), tangent: N = cross(out, across).toConst();
      const flat: N = normal.sub(across.mul(dot(normal, across))).toConst();
      const lean: N = sign(dot(flat, tangent)).negate().mul(acos(clamp(dot(normalize(flat), out), -1, 1))).toConst();
      const taken: N = uint(0).toVar(), colour: N = vec3(0).toVar();
      const walk = (right: boolean) => Loop({ start: uint(0), end: steps, type: 'uint', condition: '<' }, ({ i }: { i: N }) => {
        const far: N = pow(abs(float(i).add(first).mul(stride)), 2).mul(reach).max(float(i).add(1)).toConst();
        const p: N = at.add(along.mul(far).div(texels).mul(right ? vec2(1, -1) : vec2(-1, 1))).toConst();
        If(p.x.lessThanEqual(0).or(p.y.lessThanEqual(0)).or(p.x.greaterThanEqual(1)).or(p.y.greaterThanEqual(1)), () => { Break(); });
        const copy: N = clamp(log2(far.div(NEAR_TEXELS)), 0, COPIES).toConst();
        const s: N = lit.sample(p).level(copy).toConst(), q: N = place(p, s.a).toConst();
        const to: N = normalize(q.sub(point)).toConst(), behind: N = normalize(q.sub(out.mul(THICK)).sub(point));
        // The arc it hides, from its front edge to its back, as bits of the half circle over the surface.
        const front: N = arc(clamp(dot(to, out), -1, 1)), back: N = arc(clamp(dot(behind, out), -1, 1));
        const turned = (a: N): N => clamp((right ? a.negate() : a).sub(lean.sub(HALF_PI)).div(PI));
        const low: N = turned(right ? back : front).toConst(), high: N = turned(right ? front : back).toConst();
        const wide: N = uint(ceil(high.sub(low).mul(BITS))).toConst();
        const bits: N = select(wide.greaterThan(uint(0)), uint(0xffffffff).shiftRight(uint(BITS).sub(wide)), uint(0)).shiftLeft(uint(low.mul(BITS))).bitAnd(taken.bitNot()).toConst();
        taken.assign(taken.bitOr(bits));
        const share: N = (countOneBits(bits) as N).toConst();
        If(share.greaterThan(uint(0)), () => {
          const faces: N = clamp(dot(normal, to)).toConst();
          If(faces.greaterThan(0.001), () => {
            const its: N = normalize(facing.sample(p).level(copy).rgb.mul(2).sub(1));
            colour.addAssign(s.rgb.mul(float(share).div(BITS).mul(faces).mul(clamp(dot(its, to.negate())))));
          });
        });
      });
      walk(true);
      walk(false);
      colour.mulAssign(BRIGHT);
      const bright: N = luminance(colour).toConst();
      return vec4(colour.mul(select(bright.greaterThan(MOST), float(MOST).div(bright), float(1))), float(countOneBits(taken) as N).div(BITS).oneMinus());
    })();
    paints(this._gather, builder, outputStruct(gathered.w, gathered.xyz));
    return this._ao;
  }

  override dispose() {
    super.dispose();
    this._small.dispose();
    this._target.dispose();
    this._lay.dispose();
    this._gather.dispose();
  }
}
