// mirrors.ts: what metal, glass and wet skin mirror of a painted sky, blurred by how rough they are. three has the card blur it into a cube, with three
// programs of its own, half a second each for a Mac, and one kind of picture more to read for every program that mirrors, a seventh of a second each.
// These skies are 64 dots wide: here the page blurs them, in a millisecond or two, into one flat picture of six panes, from a mirror to chalk.
import { DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, RGBAFormat, SRGBColorSpace, type Texture } from 'three';
import { PMREMNode, type Node, type NodeBuilder } from 'three/webgpu';
import { abs, array, clamp, float, floor, int, mix, step, texture, vec2 } from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';

/** The panes, from roughness 0 to 1 in even steps: how many dots wide each is, the whole of what can be seen folded into a square (an octahedron laid flat). */
export const PANES = [64, 40, 32, 24, 20, 16] as const;
const STEPS = PANES.length - 1, HIGH = PANES[0] + 2, FROM = PANES.map((_, i) => PANES.slice(0, i).reduce((a, n) => a + n + 2, 0)), WIDE = FROM[STEPS]! + PANES[STEPS]! + 2;

type Way = [x: number, y: number, z: number];
/** Where in the world a dot of the square looks, from -1 to 1 each way; past its rim, over the edge. */
export function wayOf(u: number, v: number): Way {
  let x = u, z = v;
  if (Math.abs(x) > 1) { x = 2 * Math.sign(x) - x; z = -z; }
  if (Math.abs(z) > 1) { z = 2 * Math.sign(z) - z; x = -x; }
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) { const a = x; x = (1 - Math.abs(z)) * (a < 0 ? -1 : 1); z = (1 - Math.abs(a)) * (z < 0 ? -1 : 1); }
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}
/** The way a dot of an equirect picture looks. */
function wayInSky(x: number, y: number, w: number, h: number): Way {
  const up = (y + 0.5) / h * Math.PI - Math.PI / 2, round = ((x + 0.5) / w - 0.5) * 2 * Math.PI, flat = Math.cos(up);
  return [Math.cos(round) * flat, Math.sin(up), Math.sin(round) * flat];
}

/** For each dot of a pane, which dots of a sky so wide it gathers, and how much of each. */
interface Gather { from: Uint32Array; dots: Uint16Array; share: Float32Array; wide: number }
/** The sky each pane is gathered from: a rough one asks for no fine one. */
const SKY = [0, 64, 32, 16, 16, 16];
const LEAST = 0.004;
function gatherOf(pane: number): Gather {
  const n = PANES[pane]!, w = SKY[pane]!, h = w / 2, all = w * h, a2 = (pane / STEPS) ** 4, X = new Float32Array(all), Y = new Float32Array(all), Z = new Float32Array(all), size = new Float32Array(all);
  for (let k = 0; k < all; k++) { const [x, y, z] = wayInSky(k % w, Math.floor(k / w), w, h); X[k] = x; Y[k] = y; Z[k] = z; size[k] = Math.hypot(x, z); }
  // GGX as three's own blur has it, seen from straight above: the half way between. What would add less than LEAST of the brightest is left out.
  const near = Math.max(0, a2 < 1 ? 2 * (1 - a2 / Math.sqrt(LEAST)) / (1 - a2) - 1 : 0);
  const from = new Uint32Array((n + 2) ** 2 + 1), dots = new Uint16Array((n + 2) ** 2 * all), share = new Float32Array(dots.length);
  let o = 0;
  for (let d = 0; d < from.length - 1; d++) {
    const [x, y, z] = wayOf((d % (n + 2) - 0.5) / n * 2 - 1, (Math.floor(d / (n + 2)) - 0.5) / n * 2 - 1), began = o;
    let sum = 0;
    for (let k = 0; k < all; k++) {
      const cos = x * X[k]! + y * Y[k]! + z * Z[k]!;
      if (cos <= near) continue;
      const m = (1 + cos) / 2 * (a2 - 1) + 1, much = cos * size[k]! / (m * m);
      dots[o] = k; share[o++] = much; sum += much;
    }
    for (let k = began; k < o; k++) share[k]! /= sum;
    from[d + 1] = o;
  }
  return { from, dots: dots.slice(0, o), share: share.slice(0, o), wide: w };
}
const gathers: (Gather | undefined)[] = [];

type Painted = DataTexture & { image: { data: Uint8Array | Uint16Array | Float32Array; width: number; height: number } };
/** The picture's light, three numbers a dot, linear. */
function lightOf({ image: { data }, type, colorSpace }: Painted) {
  const out = new Float32Array(data.length / 4 * 3), read = type === HalfFloatType ? (v: number) => DataUtils.fromHalfFloat(v) : type === FloatType ? (v: number) => v
    : colorSpace === SRGBColorSpace ? (v: number) => (v <= 10.31475 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4) : (v: number) => v / 255;
  for (let i = 0, o = 0; i < data.length; i += 4) { out[o++] = read(data[i]!); out[o++] = read(data[i + 1]!); out[o++] = read(data[i + 2]!); }
  return out;
}
/** `from`, `w` by `w / 2`, in dots so many times larger. */
function coarser(from: Float32Array, w: number, times: number) {
  const n = w / times, h = n / 2, out = new Float32Array(n * h * 3);
  for (let y = 0; y < h; y++) {
    let all = 0;
    for (let b = 0; b < times; b++) {
      const row = y * times + b, much = Math.cos((row + 0.5) / (w / 2) * Math.PI - Math.PI / 2);
      all += much;
      for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) out[(y * n + Math.floor(x / times)) * 3 + c]! += from[(row * w + x) * 3 + c]! * much;
    }
    for (let i = y * n * 3; i < (y + 1) * n * 3; i++) out[i]! /= all * times;
  }
  return out;
}
/** `sky` as a mirror `wide` dots across shows it. */
function mirrored(sky: Float32Array, w: number, h: number, put: (dot: number, r: number, g: number, b: number) => void) {
  const n = PANES[0], c = [0, 0, 0];
  for (let j = 0; j < n + 2; j++) for (let i = 0; i < n + 2; i++) {
    const [x, y, z] = wayOf((i - 0.5) / n * 2 - 1, (j - 0.5) / n * 2 - 1);
    const u = (Math.atan2(z, x) / (2 * Math.PI) + 0.5) * w - 0.5, v = Math.min(h - 1, Math.max(0, (Math.asin(y) / Math.PI + 0.5) * h - 0.5));
    const x0 = Math.floor(u), y0 = Math.min(h - 2, Math.floor(v)), fx = u - x0, fy = v - y0, a = ((x0 + w) % w) * 3, b = ((x0 + 1 + w) % w) * 3, r = y0 * w * 3, s = r + w * 3;
    for (let k = 0; k < 3; k++) c[k] = (sky[r + a + k]! * (1 - fx) + sky[r + b + k]! * fx) * (1 - fy) + (sky[s + a + k]! * (1 - fx) + sky[s + b + k]! * fx) * fy;
    put(j * WIDE + i, c[0]!, c[1]!, c[2]!);
  }
}

/** Paints all that `of` is as a mirror, dots of a picture WIDE by HIGH. */
export function panesOf(of: Painted, data: Uint16Array) {
  const { width: w, height: h } = of.image, half = DataUtils.toHalfFloat, light = lightOf(of), skies = new Map([[w, light]]);
  const put = (dot: number, r: number, g: number, b: number) => { const o = dot * 4; data[o] = half(r); data[o + 1] = half(g); data[o + 2] = half(b); };
  mirrored(light, w, h, put);
  for (let pane = 1; pane <= STEPS; pane++) {
    const { from, dots, share, wide } = gathers[pane] ??= gatherOf(pane), n = PANES[pane]! + 2;
    let sky = skies.get(wide);
    if (!sky) skies.set(wide, sky = coarser(light, w, w / wide));
    for (let d = 0; d < n * n; d++) {
      let r = 0, g = 0, b = 0;
      for (let k = from[d]!; k < from[d + 1]!; k++) { const at = dots[k]! * 3, much = share[k]!; r += sky[at]! * much; g += sky[at + 1]! * much; b += sky[at + 2]! * much; }
      put(Math.floor(d / n) * WIDE + FROM[pane]! + d % n, r, g, b);
    }
  }
}

const made = new WeakMap<Texture, { version: number; panes: DataTexture }>();
/** The panes of `sky`, painted anew when it was. */
function mirrorOf(sky: Texture & { pmremVersion?: number }) {
  let mine = made.get(sky);
  const version = sky.pmremVersion ?? 0;
  if (mine?.version === version) return mine.panes;
  if (!mine) {
    const panes = new DataTexture(new Uint16Array(WIDE * HIGH * 4).fill(DataUtils.toHalfFloat(1)), WIDE, HIGH, RGBAFormat, HalfFloatType);
    panes.minFilter = panes.magFilter = LinearFilter;
    panes.name = `${sky.name} mirrored`;
    sky.addEventListener('dispose', () => { panes.dispose(); made.delete(sky); });
    made.set(sky, mine = { version, panes });
  }
  mine.version = version;
  panesOf(sky as Painted, mine.panes.image.data as Uint16Array);
  mine.panes.needsUpdate = true;
  return mine.panes;
}

const nothing = new DataTexture(new Uint8Array(4), 1, 1);
type Mirror = PMREMNode & { _value: Texture; _texture: ReturnType<typeof texture>; panes?: true };
interface Context { getUV(node: Node, builder: NodeBuilder): Vec3; getTextureLevel(node: Node): Float }
/** three's own blurred sky from now on is this one. */
export function installMirrors() {
  const P = PMREMNode.prototype as unknown as { updateBefore(this: Mirror, frame?: object): void; setup(this: Mirror, builder: NodeBuilder): Node };
  P.updateBefore = function updateBefore() {
    if (!this.panes) { this.panes = true; this._texture = texture(nothing); }
    this._texture.value = mirrorOf(this._value);
  };
  P.setup = function setup(builder) {
    P.updateBefore.call(this);
    const { getUV, getTextureLevel } = (builder as unknown as { context: Context }).context, way = getUV(this, builder);
    const flat = way.div(abs(way.x).add(abs(way.y)).add(abs(way.z))).toVar(), sign = step(0, flat.xz).mul(2).sub(1);
    const at = mix(vec2(float(1).sub(abs(flat.zx))).mul(sign), flat.xz, step(0, flat.y)).mul(0.5).add(0.5).toVar() as unknown as Vec2;
    const rough = clamp(getTextureLevel(this), 0, 1).mul(STEPS).toVar(), low = floor(rough.min(STEPS - 1)).toVar();
    const pane = (i: Float) => { const { x: from, y: size } = panes.element(int(i)) as unknown as Vec2; return this._texture.sample(at.mul(size).add(vec2(from.add(1), 1)).div(vec2(WIDE, HIGH))).level(float(0)) as unknown as Vec4; };
    return mix(pane(low), pane(low.add(1)), rough.sub(low)).rgb;
  };
}
const panes = array(PANES.map((n, i) => vec2(FROM[i]!, n)));
