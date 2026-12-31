// mirrors.ts: what metal, glass and wet skin mirror of a painted sky, blurred by how rough they are. three has the card blur it into a cube, with three
// programs of its own, half a second each for a Mac, and one kind of picture more to read for every program that mirrors, a seventh of a second each.
// These skies are 64 dots wide: here the page blurs them, in a millisecond or two, into one flat picture of six panes, from a mirror to chalk.
import { DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, RGBAFormat, SRGBColorSpace, type Texture } from 'three';
import { PMREMNode, type Node, type NodeBuilder } from 'three/webgpu';
import { abs, array, clamp, float, floor, int, mix, step, texture, vec2 } from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';
import { ahead } from './ahead/ahead.ts';
import { PANES, STEPS, wayOf, type Gather } from './ahead/gather.ts';
import { standIn } from './standIn.ts';

const HIGH = PANES[0] + 2, FROM = PANES.map((_, i) => PANES.slice(0, i).reduce((a, n) => a + n + 2, 0)), WIDE = FROM[STEPS]! + PANES[STEPS]! + 2;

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
/** `sky` as the `pane` shows it that mirrors it dot for dot. */
function mirrored(sky: Float32Array, w: number, pane: number, put: (dot: number, r: number, g: number, b: number) => void) {
  const n = PANES[pane]!, h = w / 2, c = [0, 0, 0];
  for (let j = 0; j < n + 2; j++) for (let i = 0; i < n + 2; i++) {
    const [x, y, z] = wayOf((i - 0.5) / n * 2 - 1, (j - 0.5) / n * 2 - 1);
    const u = (Math.atan2(z, x) / (2 * Math.PI) + 0.5) * w - 0.5, v = Math.min(h - 1, Math.max(0, (Math.asin(y) / Math.PI + 0.5) * h - 0.5));
    const x0 = Math.floor(u), y0 = Math.min(h - 2, Math.floor(v)), fx = u - x0, fy = v - y0, a = ((x0 + w) % w) * 3, b = ((x0 + 1 + w) % w) * 3, r = y0 * w * 3, s = r + w * 3;
    for (let k = 0; k < 3; k++) c[k] = (sky[r + a + k]! * (1 - fx) + sky[r + b + k]! * fx) * (1 - fy) + (sky[s + a + k]! * (1 - fx) + sky[s + b + k]! * fx) * fy;
    put(j * WIDE + FROM[pane]! + i, c[0]!, c[1]!, c[2]!);
  }
}

/** How coarse a sky stands for each pane until what it gathers is known. */
const ABOUT = [0, 16, 8, 8, 8, 4];
/** Paints all that `of` is as a mirror, dots of a picture WIDE by HIGH, by what each pane gathers (ahead/gather.ts), or nearly so without. */
export function panesOf(of: Painted, data: Uint16Array, gathers: readonly Gather[] | null) {
  const { width: w } = of.image, half = DataUtils.toHalfFloat, light = lightOf(of), skies = new Map([[w, light]]);
  const put = (dot: number, r: number, g: number, b: number) => { const o = dot * 4; data[o] = half(r); data[o + 1] = half(g); data[o + 2] = half(b); };
  const skyOf = (wide: number) => { let sky = skies.get(wide); if (!sky) skies.set(wide, sky = coarser(light, w, w / wide)); return sky; };
  mirrored(light, w, 0, put);
  for (let pane = 1; pane <= STEPS; pane++) {
    if (!gathers) { mirrored(skyOf(ABOUT[pane]!), ABOUT[pane]!, pane, put); continue; }
    const { from, dots, share, wide } = gathers[pane - 1]!, n = PANES[pane]! + 2, sky = skyOf(wide);
    for (let d = 0; d < n * n; d++) {
      let r = 0, g = 0, b = 0;
      for (let k = from[d]!; k < from[d + 1]!; k++) { const at = dots[k]! * 3, much = share[k]!; r += sky[at]! * much; g += sky[at + 1]! * much; b += sky[at + 2]! * much; }
      put(Math.floor(d / n) * WIDE + FROM[pane]! + d % n, r, g, b);
    }
  }
}

let gathers: Gather[] | null = null, asked = false;
const made = new WeakMap<Texture, { version: number; whole: boolean; panes: DataTexture }>();
/** The panes of `sky`, painted anew when it was. */
function mirrorOf(sky: Texture & { pmremVersion?: number }) {
  let mine = made.get(sky);
  if (!asked) { asked = true; void ahead('gathers').then((all) => { gathers = all; }); }
  const version = sky.pmremVersion ?? 0, whole = gathers !== null;
  if (mine?.version === version && mine.whole === whole) return mine.panes;
  if (!mine) {
    const panes = new DataTexture(new Uint16Array(WIDE * HIGH * 4).fill(DataUtils.toHalfFloat(1)), WIDE, HIGH, RGBAFormat, HalfFloatType);
    panes.minFilter = panes.magFilter = LinearFilter;
    panes.name = `${sky.name} mirrored`;
    sky.addEventListener('dispose', () => { panes.dispose(); made.delete(sky); });
    made.set(sky, mine = { version, whole, panes });
  }
  Object.assign(mine, { version, whole });
  panesOf(sky as Painted, mine.panes.image.data as Uint16Array, gathers);
  mine.panes.needsUpdate = true;
  return mine.panes;
}

const nothing = standIn();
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
