import * as THREE from 'three';
import { Break, Fn, If, Loop, abs, atan, clamp, cos, exp, float, floor, fract, int, length, max, mix, pow, select, sign, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import type { Tier } from './tierGovernor.ts';
import { buildAhead } from './buildAhead.ts';
import { onGraphicsBack } from './graphicsBack.ts';
import { standIn } from './standIn.ts';

// The northern lights: curtains that hang over the snow country. A curtain is a line that wanders over the land, and it hangs from a height of 1 upward.
// They change slowly, so they are painted into one picture of the sky a few columns a frame, each laid softly over what stood there, and the dome and the
// water read that: a look costs a texture and not a walk through four curtains.

type F = Node<'float'>;
type V3 = Node<'vec3'>;
const times = Loop as unknown as (n: number, body: (at: { i: Node<'int'> }) => void) => void;
const hash = (n: F): F => fract(sin(n.mul(127.1)).mul(43758.5453));
/** Soft noise along a line, 0 to 1. */
const soft = (x: F): F => { const i = floor(x).toVar(), f = smoothstep(0, 1, fract(x)); return mix(hash(i), hash(i.add(1)), f); };

/** The picture's size: all round, and from the horizon to right overhead. */
const SIZES: Readonly<Record<Tier, readonly [wide: number, high: number]>> = { high: [2048, 256], med: [1536, 192], low: [1024, 160] };
/** The frames it takes to go once round, and how much of what stood there each going round leaves. */
const FRAMES = 16, LEAVES = 0.6;
const TAU = Math.PI * 2, HIGH = Math.PI / 2;
/** Below 1 the horizon has more rows than the zenith. */
const CROWD = 0.75;
const atOf = (d: V3) => vec2(atan(d.z, d.x).div(TAU).add(0.5), pow(clamp(atan(d.y, length(d.xz)).div(HIGH), 0, 1), CROWD));

/** The curtains: how far off each hangs in heights of its own, which way it runs, its first number, and how bright it is. */
const CURTAINS = [[3.1, 0.3, 0, 1], [-2.7, -0.4, 40, 1.1], [-5.4, 0.5, 90, 1.1], [6.2, -0.9, 130, 1]] as const;
/** How high a curtain is, how thick, the most steps a look takes through one, and the least and the most it goes with each. */
const TALL = 2.6, THICK = 0.075, STEPS = 110, LEAST = TALL / 160, MOST = 0.06;
/** How far a curtain wanders from its line at most, and how steeply it may turn from it: the sums of the three waves in `across`. */
const WANDERS = 1.44, TURNS = 2.02;
const HEM = vec3(0.4, 0.55, 0.36), BODY = vec3(0.06, 1, 0.42), CROWN = vec3(0.5, 0.3, 1.5), TIP = vec3(1.3, 0.2, 0.8);
/** What `of` says of curtain `i`. */
const each = (i: Node<'int'>, of: (c: (typeof CURTAINS)[number]) => number): F => CURTAINS.reduceRight<F>((rest, c, k) => (k === CURTAINS.length - 1 ? rest : select(i.equal(k), float(of(c)), rest)), float(of(CURTAINS[CURTAINS.length - 1]!)));

/** The lights along `dir`, a unit vector, at `t` seconds; `px` a point's width as an angle, `begins` 0 to 1 where in its first step a look begins. */
const lights = Fn(([dir, t, px, begins]: [V3, F, F, F]) => {
  const glow = vec3(0).toVar(), h = max(dir.y, 0.03);
  times(CURTAINS.length, ({ i }) => {
    const n = int(i).toVar(), off = each(n, (q) => q[0]).toVar(), c = each(n, (q) => Math.cos(q[1])).toVar(), s = each(n, (q) => Math.sin(q[1])).toVar(), own = each(n, (q) => q[2]).toVar(), bright = each(n, (q) => q[3]).toVar();
    /** Over the land, for each height gained: along the curtain and across it. */
    const way = vec2(dir.x.mul(c).add(dir.z.mul(s)), dir.z.mul(c).sub(dir.x.mul(s))).div(h).toVar(), stride = way.length().toVar();
    // Low over the land one step along a look goes past a whole small fold: there it hangs smooth.
    const small = smoothstep(6.5, 3, stride).mul(0.12).toVar(), broad = smoothstep(14, 7, stride).mul(0.42).toVar();
    /** How far past the curtain a look has come at height `a`, and how fast that changes. */
    const across = (a: F) => {
      const x = way.x.mul(a).toVar(), p = x.mul(0.62).add(t.mul(0.035)).add(own).toVar(), q = x.mul(1.7).sub(t.mul(0.06)).add(own.mul(2)).toVar(), o = x.mul(1.3).sub(t.mul(0.05)).toVar(), r = x.mul(4.1).add(t.mul(0.13)).add(sin(o).mul(1.6)).toVar();
      return vec2(
        way.y.mul(a).sub(off).sub(sin(p).mul(0.9)).sub(sin(q).mul(broad)).sub(sin(r).mul(small)),
        way.y.sub(way.x.mul(cos(p).mul(0.558).add(cos(q).mul(broad).mul(1.7)).add(cos(r).mul(cos(o).mul(2.08).add(4.1)).mul(small)))),
      );
    };
    // Most looks pass a curtain by, and are not asked to go through its heights at all.
    const toward = way.y.mul(sign(off)).toVar();
    If(toward.mul(1 + TALL).greaterThan(abs(off).sub(WANDERS)).and(toward.lessThan(abs(off).add(WANDERS))), () => {
      const pace = float(1).div(abs(way.y).add(abs(way.x).mul(TURNS))).toVar(), at = begins.mul(LEAST).add(1).toVar();
      times(STEPS, () => {
        If(at.greaterThan(1 + TALL), () => { Break(); });
        const is = across(at).toVar(), clear = abs(is.x).sub(THICK * 2).toVar();
        // A curtain turns toward a look only so fast: how far it surely is, so far goes one stride.
        If(clear.greaterThan(0), () => { at.addAssign(max(clear.mul(pace), LEAST)); }).Else(() => {
          const goes = clamp(float(THICK * 0.4).div(max(abs(is.y), 0.01)), LEAST, MOST).toVar();
          // A look that goes along a fold passes many rays with each step, and sees them as one glow.
          const x = way.x.mul(at).add(own.mul(7)).toVar(), far = stride.mul(at).toVar(), wide = px.mul(far).mul(1.5).add(goes.mul(abs(way.x)).mul(0.35)).toVar();
          const rays = mix(float(0.5), soft(x.mul(21).add(t.mul(0.23))), smoothstep(0.05, 0.02, wide)).mul(0.6).add(mix(float(0.5), soft(x.mul(57).sub(t.mul(0.31))), smoothstep(0.018, 0.008, wide)).mul(0.4)).toVar();
          const wave = soft(x.mul(0.9).sub(t.mul(0.11))).mul(soft(x.mul(2.3).add(t.mul(0.17))).mul(0.6).add(0.4)).toVar();
          const v = at.sub(1).div(rays.mul(0.9).add(0.4).mul(wave.mul(0.9).add(0.6))).toVar();
          const lit = smoothstep(0, 0.08, v).mul(exp(v.mul(-2.1))).mul(rays.mul(rays).mul(2.6).add(0.2)).mul(wave.mul(2.6).add(0.25));
          const hue = mix(mix(HEM, BODY, smoothstep(0.02, 0.12, v)), mix(CROWN, TIP, smoothstep(0.9, 1.7, v)), smoothstep(0.3, 1.05, v));
          // As bright as the way through it is long.
          const within = is.x.div(THICK), deep = exp(within.mul(within).negate()).mul(goes).mul(stride).mul(1.1 / (THICK * Math.sqrt(Math.PI)));
          glow.addAssign(hue.mul(lit).mul(deep).mul(bright).mul(smoothstep(22, 8, far)));
          at.addAssign(goes);
        });
      });
    });
    // What the curtain lights of the thin air round it.
    glow.addAssign(BODY.mul(exp(abs(way.y.mul(1.35).sub(off).sub(sin(way.x.mul(0.84).add(t.mul(0.035)).add(own)).mul(0.9))).mul(-1.1)).mul(bright.mul(0.055))));
  });
  return glow;
}) as unknown as (dir: V3, t: F, px: F, begins: F) => V3;

/** How much of them is in the sky this frame, 0 to 1 (skyDriver.ts), for them, for the light they throw on the snow and for their image in the water. */
export const auroraNow = uniform(0);

class Aurora {
  private target: THREE.RenderTarget | null = null;
  private quad: QuadMesh | null = null;
  private own: NodeMaterial | null = null;
  private blank = standIn([0, 0, 0, 0], THREE.RepeatWrapping);
  private seen = texture(this.blank);
  private size = uniform(new THREE.Vector2(1, 1));
  private time = uniform(0);
  private turn = uniform(0);
  private share = uniform(1);
  private tier: Tier | null = null;
  private column = 0;
  /** Columns still to paint for the first time. */
  private owed = 0;
  private building = false;
  /** The last tier's, shown until this one's is whole, so a step of quality never empties the sky. */
  private before: THREE.RenderTarget | null = null;
  /** They gather once there is a picture of them, 0 to 1. */
  private risen = 0;

  constructor() {
    onGraphicsBack(() => { this.tier = null; this.seen.value = this.blank; this.risen = 0; });
  }

  private begin(tier: Tier, renderer: WebGPURenderer, now: boolean) {
    const [wide, high] = SIZES[tier];
    this.own?.dispose();
    // Two steps in a row: the one that is seen stays till a whole one can take its place.
    if (this.before) this.target?.dispose(); else this.before = this.target;
    this.tier = tier;
    this.target = new THREE.RenderTarget(wide, high, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
    this.target.texture.colorSpace = THREE.NoColorSpace; this.target.texture.name = 'Northern lights';
    this.target.scissorTest = true;
    const m = this.own = new NodeMaterial();
    m.name = 'northern lights';
    // Each look is a little beside the last one's of the same point, so what is laid over it smooths it.
    const own = fract(sin(uv().x.mul(wide).floor().mul(12.9898).add(uv().y.mul(high).floor().mul(78.233)).add(this.turn)).mul(43758.5453)).toVar();
    const az = uv().x.add(own.sub(0.5).div(wide)).sub(0.5).mul(TAU), el = pow(uv().y, 1 / CROWD).mul(HIGH);
    // oxlint-disable-next-line crafty/never -- a full-screen pass into its own target, not a surface of the world
    m.fragmentNode = vec4(lights(vec3(cos(az).mul(cos(el)), sin(el), sin(az).mul(cos(el))), this.time, float(TAU / wide), fract(own.mul(7.13))), this.share);
    m.transparent = true; m.depthTest = false; m.depthWrite = false;
    this.quad = new QuadMesh(m);
    this.column = 0; this.owed = wide;
    if (now) return;
    this.building = true;
    void buildAhead(renderer, () => this.paint(renderer, 0, 1)).then(() => { this.building = false; });
  }

  private paint(renderer: WebGPURenderer, from: number, to: number) {
    const { target, quad } = this, was = renderer.getRenderTarget(), { autoClear } = renderer;
    target!.scissor.set(from, 0, to - from, target!.height);
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    quad!.render(renderer);
    renderer.setRenderTarget(was);
    renderer.autoClear = autoClear;
  }

  /** One frame, at `seconds`; `now` has all of them painted in it. Where none are in the sky nothing is done. */
  update(renderer: WebGPURenderer, tier: Tier, seconds: number, now = false) {
    if (auroraNow.value <= 0.004) { this.risen = 0; if (this.target) this.owed = this.target.width; return; }
    if (this.tier !== tier) this.begin(tier, renderer, now);
    const gone = THREE.MathUtils.clamp(seconds - this.time.value, 0, 0.1);
    this.time.value = seconds;
    if (!this.building || now) {
      const { texture: made, width, height } = this.target!, from = now ? 0 : this.column, to = now ? width : Math.min(width, from + Math.ceil(width / FRAMES));
      this.turn.value = (this.turn.value + 1.618) % 97;
      this.share.value = now || this.owed > 0 ? 1 : 1 - LEAVES;
      this.paint(renderer, from, to);
      this.column = to % width;
      this.owed = now ? 0 : Math.max(0, this.owed - (to - from));
      if (this.owed === 0 && this.seen.value !== made) { this.seen.value = made; this.size.value.set(width, height); this.before?.dispose(); this.before = null; }
    }
    this.risen = now ? 1 : this.seen.value === this.blank ? 0 : Math.min(1, this.risen + gone / 2);
    auroraNow.value *= this.risen;
  }

  /** Them along `dir`: the picture's points are some of the screen's, so it is read as a smooth surface (four reads). */
  node(dir: V3): V3 {
    const p = atOf(dir).mul(this.size).sub(0.5).toVar(), cell = floor(p).toVar(), f = p.sub(cell).toVar(), f2 = f.mul(f).toVar(), f3 = f2.mul(f).toVar(), one = f.oneMinus().toVar();
    const w0 = one.mul(one).mul(one).div(6).toVar(), w1 = f3.mul(0.5).sub(f2).add(2 / 3).toVar(), w3 = f3.div(6), right = w0.add(w1).oneMinus().toVar();
    const lo = cell.sub(0.5).add(w1.div(w0.add(w1))).div(this.size).toVar(), hi = cell.add(1.5).add(w3.div(right)).div(this.size).toVar();
    const read = (x: F, y: F) => this.seen.sample(vec2(x, y)).level(0).rgb;
    return mix(mix(read(lo.x, lo.y), read(hi.x, lo.y), right.x), mix(read(lo.x, hi.y), read(hi.x, hi.y), right.x), right.y) as V3;
  }

  /** Their image in water that is never quite still: drawn out up and down. */
  inWater(dir: V3): V3 {
    const seen = vec3(0).toVar();
    If(auroraNow.greaterThan(0.004), () => {
      for (const up of [0.62, 0.85, 1.15, 1.6]) seen.addAssign(this.seen.sample(atOf(vec3(dir.x, dir.y.mul(up).add(0.02), dir.z))).level(0).rgb);
      seen.mulAssign(auroraNow.mul(0.25));
    });
    return seen;
  }
}
export const aurora = new Aurora();
