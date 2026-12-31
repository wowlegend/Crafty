// trodden.ts: what feet have pressed into snow and sand (scatter/tracks.ts), in two pictures of the ground round the player seen from above: a fine one for the prints by one's
// feet, and a wide one for the ways that lead off over the snow. The wind fills them again. A point holds not how deep it is but the moment at which it will be full,
// so nothing is painted where nobody walks: a new tread is laid over with the later of the two, and the ground reads how much is left of it.
import * as THREE from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { Fn, If, abs, attribute, exp, float, length, max, positionGeometry, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Float, Vec2, Vec4 } from '../types/nodes.ts';
import type { Tread } from '../scatter/tracks.ts';
import { painted } from './ahead/ahead.ts';
import { FEET, REACH, SIDE } from './ahead/tracksSheet.ts';
import { buildAhead } from './buildAhead.ts';
import { onGraphicsBack } from './graphicsBack.ts';
import { standIn } from './standIn.ts';
import type { Tier } from './tierGovernor.ts';

/** Metres a side of each picture, and its points by the tier. */
const SPANS = [24, 96] as const, POINTS: Readonly<Record<Tier, number>> = { high: 1024, med: 1024, low: 512 };
/** Seconds in which the wind fills the deepest. */
const FILLS_S = 95;
/** Each picture is kept in squares, this many along its side: one that the player has left behind is wiped as it comes in on the other side. */
const SQUARES = 12;
/** How deep the deepest are, metres. */
export const HOLLOW_M = 0.11;
/** The most treads and wiped squares in one painting. */
const MOST = 160;
/** What is painted round a tread, for its rim: so many times its own size. */
const ROUND = 1.8;
/** The most that wait for their picture. */
const WAIT = 1200;
/** The clock is set back once it says this, or the picture's numbers would grow coarse. */
const LATE = 4;

const now = uniform(0), any = uniform(0), middle = uniform(new THREE.Vector2());
/** Before anybody treads anything. What is read off one edge of a picture stands at the other. */
const blanks = SPANS.map(() => standIn([0, 0, 0, 0], THREE.RepeatWrapping, THREE.RepeatWrapping));
const seen = blanks.map((t) => texture(t)), wide = uniform(1 / 1024);

/** Where the sun or the moon is, seen from a hollow: how far off (x, z) the edge stands that shades its middle, and how high it has to be for that. */
const shades = uniform(new THREE.Vector3());

/** The ground's: how deep it is pressed at `xz` (0 to 1), how that slopes (two numbers), and how much light lies there beside flat ground: more on the rim, less under its edge. */
export const troddenAt = Fn(([xz]: [Vec2]) => {
  const out = vec4(0).toVar();
  If(any.greaterThan(0), () => {
    const off = max(abs(xz.x.sub(middle.x)), abs(xz.y.sub(middle.y))).toVar();
    const read = (i: 0 | 1, share: Float) => {
      const at = xz.div(SPANS[i]).toVar(), stepM = wide.mul(SPANS[i]), look = (u: number, v: number) => {
        const s = seen[i]!.sample(at.add(vec2(wide.mul(u), wide.mul(v)))).level(0).rg.sub(now).max(0) as unknown as Vec2;
        return vec3(s.x.min(1), s.y.min(1), s.y.mul(0.45).sub(s.x));
      };
      const c = look(0, 0).toVar(), r = look(1, 0), t = look(0, 1);
      const over = seen[i]!.sample(xz.add(shades.xy).div(SPANS[i])).level(0).rg.sub(now).max(0) as unknown as Vec2, shade = smoothstep(0.05, 0.5, over.y.min(1).mul(0.45).sub(over.x.min(1)).sub(c.z).sub(shades.z));
      out.assign(vec4(c.x, r.z.sub(c.z).div(stepM), t.z.sub(c.z).div(stepM), c.y.mul(c.x.oneMinus()).mul(0.1).sub(shade.mul(0.5))).mul(share));
    };
    If(off.lessThan(SPANS[0] * 0.44), () => { read(0, float(1)); }).ElseIf(off.lessThan(SPANS[1] * 0.45), () => { read(1, smoothstep(SPANS[1] * 0.45, SPANS[1] * 0.36, off)); });
  });
  return out;
});

const quad = new THREE.PlaneGeometry(2, 2);
/** One draw of up to MOST quads into a picture: `aAt` where each lies and how it is turned, `aHow` its half length, half width, depth, and whose foot of `sheet` it is, or -1. */
function stamps(sheet: THREE.Texture | null) {
  const wipes = !sheet;
  const g = new THREE.InstancedBufferGeometry(), at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4), how = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  g.index = quad.index; g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('aAt', at); g.setAttribute('aHow', how);
  const m = new NodeMaterial(), own = attribute('aHow', 'vec4') as unknown as Vec4, place = attribute('aAt', 'vec4') as unknown as Vec4, q = varying(positionGeometry.xy.mul(wipes ? 1 : ROUND)), size = varying(own);
  m.name = wipes ? 'smooth snow' : 'treads'; m.depthTest = m.depthWrite = false; m.side = THREE.DoubleSide;
  // Every number is already a share of the picture's side. `place.zw`: the way it points.
  const x = positionGeometry.x.mul(own.y).mul(wipes ? 1 : ROUND), y = positionGeometry.y.mul(own.x).mul(wipes ? 1 : ROUND);
  m.vertexNode = vec4(place.x.add(x.mul(place.w)).add(y.mul(place.z)).mul(2).sub(1), place.y.sub(x.mul(place.z)).add(y.mul(place.w)).mul(-2).add(1), 0.5, 1);
  if (wipes) {
    // oxlint-disable-next-line crafty/never -- a pass into a target of its own, not a surface of the world
    m.fragmentNode = vec4(-9, -9, 0, 1);
    m.blending = THREE.NoBlending;
  } else {
    const r = length(q), round = vec2(smoothstep(1.02, 0.6, r), exp(r.sub(1.24).div(0.2).pow(2).negate()).mul(smoothstep(ROUND, 1.5, r)));
    const foot = texture(sheet, vec2(size.w.add(q.x.div(REACH).clamp(-0.98, 0.98).mul(0.5).add(0.5)).div(FEET.length), q.y.div(REACH).mul(0.5).add(0.5))).rg.mul(step(q.x.abs().max(q.y.abs()), REACH)), held = size.w.lessThan(-0.5).select(round, foot).mul(size.z);
    // oxlint-disable-next-line crafty/never -- a pass into a target of its own, not a surface of the world
    m.fragmentNode = vec4(held.add(now), 0, 1);
    m.transparent = true; m.blending = THREE.CustomBlending; m.blendEquation = THREE.MaxEquation; m.blendSrc = m.blendDst = THREE.OneFactor;
  }
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return { mesh, at, how, n: 0 };
}
type Stamps = ReturnType<typeof stamps>;

/** Sets the picture's clock back by what `now` says: every point of it by as much. */
function setBack() {
  const m = new NodeMaterial();
  m.name = 'the clock of what is trodden'; m.depthTest = m.depthWrite = false; m.transparent = true;
  m.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
  // oxlint-disable-next-line crafty/never -- a pass into a target of its own, not a surface of the world
  m.fragmentNode = vec4(now, now, 0, 0);
  m.blending = THREE.CustomBlending; m.blendEquation = THREE.ReverseSubtractEquation; m.blendSrc = m.blendDst = THREE.OneFactor;
  const mesh = new THREE.Mesh(quad, m);
  mesh.frustumCulled = false;
  return mesh;
}

class Trodden {
  private pictures: { target: THREE.RenderTarget; span: number; owner: Int32Array }[] = [];
  private tier: Tier | null = null;
  private readonly waits: Tread[] = [];
  private readonly camera = new THREE.OrthographicCamera();
  private made: { treads: Stamps; wipes: Stamps; back: THREE.Mesh; sheet: THREE.Texture } | null = null;
  private building = false;
  /** Seconds since the last tread: once all are full nothing is read for them. */
  private quiet = 1e9;

  constructor() { onGraphicsBack(() => { this.drop(); }); }

  private drop() { for (const p of this.pictures) p.target.dispose(); this.pictures = []; this.tier = null; this.quiet = 1e9; any.value = 0; seen.forEach((s, i) => { s.value = blanks[i]!; }); }

  /** Something has trodden here. It shows from the next frame on. */
  press(t: Tread) { if (this.waits.length < WAIT) this.waits.push(t); }

  private begin(tier: Tier) {
    this.drop();
    this.tier = tier;
    const points = POINTS[tier];
    wide.value = 1 / points; now.value = 0;
    this.pictures = SPANS.map((span, i) => {
      const target = new THREE.RenderTarget(points, points, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      target.texture.colorSpace = THREE.NoColorSpace; target.texture.name = i ? 'Trodden afar' : 'Trodden close by';
      seen[i]!.value = target.texture;
      return { target, span, owner: new Int32Array(SQUARES * SQUARES * 2).fill(1 << 30) };
    });
  }

  private put(s: Stamps, span: number, x: number, z: number, fx: number, fz: number, long: number, breadth: number, deep: number, foot: number) {
    const u = x / span - Math.floor(x / span), v = z / span - Math.floor(z / span), reach = Math.max(long, breadth) * ROUND / span;
    // One that lies over the picture's edge is laid at its other side too.
    for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      if (s.n >= MOST || u + i + reach < 0 || u + i - reach > 1 || v + j + reach < 0 || v + j - reach > 1) continue;
      s.at.setXYZW(s.n, u + i, v + j, fx, fz); s.how.setXYZW(s.n, long / span, breadth / span, deep, foot); s.n++;
    }
  }

  private paint(renderer: WebGPURenderer, target: THREE.RenderTarget, mesh: THREE.Object3D) {
    const was = renderer.getRenderTarget(), { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(mesh as THREE.Scene, this.camera);
    renderer.setRenderTarget(was);
    renderer.autoClear = autoClear;
  }
  private lay(renderer: WebGPURenderer, target: THREE.RenderTarget, s: Stamps) {
    if (!s.n) return;
    (s.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = s.n;
    s.at.needsUpdate = s.how.needsUpdate = true;
    this.paint(renderer, target, s.mesh);
    s.n = 0;
  }

  /** One frame of `seconds`, round (x, z), with the light from `sun`. */
  update(renderer: WebGPURenderer, tier: Tier, seconds: number, x: number, z: number, sun: ArrayLike<number>) {
    this.quiet += seconds;
    any.value = this.quiet < FILLS_S && this.pictures.length ? 1 : 0;
    if (!this.waits.length && !any.value) return;
    if (!this.made) {
      const sheet = painted('tracks', SIDE * FEET.length, SIDE);
      sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter; sheet.generateMipmaps = true;
      const made = this.made = { treads: stamps(sheet), wipes: stamps(null), back: setBack(), sheet };
      this.building = true;
      this.begin(tier);
      const all = new THREE.Group(); all.add(made.wipes.mesh, made.treads.mesh, made.back);
      void buildAhead(renderer, () => { this.paint(renderer, this.pictures[0]!.target, all); }).then(() => { all.clear(); this.building = false; for (const p of this.pictures) p.owner.fill(1 << 30); });
    }
    if (this.building || this.made.sheet.version < 2) return; // its sheet is painted elsewhere, and is blank until then
    if (this.tier !== tier) this.begin(tier);
    const { treads, wipes, back } = this.made;
    now.value += seconds / FILLS_S;
    if (now.value > LATE) { for (const { target } of this.pictures) this.paint(renderer, target, back); now.value = 0; }
    middle.value.set(x, z);
    const flat = Math.max(Math.hypot(sun[0]!, sun[2]!), 1e-3), far = Math.min(0.13, HOLLOW_M * 0.6 * flat / Math.max(sun[1]!, 0.05));
    shades.value.set(sun[0]! / flat * far, sun[2]! / flat * far, far * Math.max(sun[1]!, 0.05) / flat / HOLLOW_M);
    for (const { target, span, owner } of this.pictures) {
      const side = span / SQUARES, cx = Math.floor(x / side), cz = Math.floor(z / side), half = SQUARES / 2;
      for (let i = -half; i < half; i++) for (let j = -half; j < half; j++) {
        const sx = cx + i, sz = cz + j, k = (((sz % SQUARES) + SQUARES) % SQUARES * SQUARES + ((sx % SQUARES) + SQUARES) % SQUARES) * 2;
        if (owner[k] === sx && owner[k + 1] === sz) continue;
        if (wipes.n >= MOST - 1) this.lay(renderer, target, wipes);
        owner[k] = sx; owner[k + 1] = sz;
        this.put(wipes, span, (sx + 0.5) * side, (sz + 0.5) * side, 0, 1, side / 2, side / 2, 0, -1);
      }
      this.lay(renderer, target, wipes);
      const least = (span / target.width) * 1.3;
      for (const t of this.waits) if (Math.abs(t.x - x) < span * 0.48 && Math.abs(t.z - z) < span * 0.48) {
        if (treads.n > MOST - 5) this.lay(renderer, target, treads);
        const long = Math.max(t.long, least), wide = Math.max(t.wide, least);
        // Too small a print for this picture is a round one, and no deeper than it was broad.
        this.put(treads, span, t.x, t.z, t.fx, t.fz, long, wide, t.deep * Math.min(1, t.wide / wide), t.foot && t.long > least * 2 ? FEET.indexOf(t.foot) : -1);
      }
      this.lay(renderer, target, treads);
    }
    if (this.waits.length) { this.quiet = 0; this.waits.length = 0; any.value = 1; }
  }
}
export const trodden = new Trodden();
