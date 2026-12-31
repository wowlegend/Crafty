// goldWave.ts: when a fire takes, the first one by the Hearth, one that had gone out, a shrine's, a wave of light runs out from it over the land. Its front is a line of gold on all that it passes, grass and trees and rock; behind it gold
// veins stand in the ground for a breath, as they do in whatever is mended here, and go out one by one. The grass bows to it (render/wind.ts `sweep`), and it is told to whoever it passes.
// Nothing of it is worked out but in the seconds it runs.
import * as THREE from 'three';
import { Fn, If, dot, exp, getViewPosition, length, max, mix, sin, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { shrinePoint } from '../game/frontier.ts';
import type { Float, Vec3 } from '../types/nodes.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';
import { seams } from './seams.ts';
import { sweep } from './wind.ts';

/** How long it runs, seconds; how fast it begins, and how much faster it gets, metres a second; and how far off it is seen to its end. */
const RUNS_S = 9, STARTS = 9, GAINS = 3.2;
const from = uniform(new THREE.Vector4(0, 0, -1, 0)), lens = uniform(new THREE.Matrix4()), eye = uniform(new THREE.Matrix4()), size = uniform(1), last = uniform(1);
/** For a film or a picture: how long it has run, in place of the clock. */
export const waveLive: { age: number | null } = { age: null };
/** So long, seconds, one has to have seen a world, and its fire out, for a light in it to be news: one that is loaded brings its own. */
const SEEN_S = 2;
let begins = 0, runs = RUNS_S, age = RUNS_S, told: readonly string[] | undefined, passed = true, dark = 0, seen = 0;

/** How far out its front is, `t` seconds after it began. */
export const frontAt = (t: number) => STARTS * t + (GAINS * t * t) / 2;
/** Sends one out from (x, z), which `lead` metres of are already behind it, `great` times as fast and as broad as a fire's. */
export function sendWave(x: number, z: number, lead = 0, great = 1) { from.value.set(x, z, 0, 0); size.value = great; last.value = great > 1 ? 2.6 : 1; runs = RUNS_S * (great > 1 ? 1.5 : 1); begins = lead; age = 0; passed = false; }
/** Metres off from which the land's own great wave comes, and how much of that is behind it as it is first seen. */
const FAR = 1100, SEEN = 420;
/** One that comes over the whole land to (x, z) out of `way`, a direction: from the great mountain, as a piece of its crown comes home. */
export const sendFrom = (x: number, z: number, way: ArrayLike<number>) => { const l = Math.hypot(way[0]!, way[2]!) || 1; sendWave(x + (way[0]! / l) * FAR, z + (way[2]! / l) * FAR, SEEN, 5); };

/** Once a frame. `fire`: whether the Hearth burns, null while there is no world to see; `lit`: the shrines that do. What takes sends a wave; `passes` is called once, as it reaches `me`. */
export function driveWave(camera: THREE.Camera, dt: number, fire: boolean | null, lit: readonly string[], me: { x: number; z: number } | null, passes: () => void) {
  if (fire && dark > SEEN_S) sendWave(HEARTH_BRAZIER.x, HEARTH_BRAZIER.z);
  dark = fire === false ? dark + dt : 0; seen = fire === null ? 0 : seen + dt;
  if (lit !== told) {
    const key = told && seen > SEEN_S ? lit.find((k) => !told!.includes(k)) : undefined, at = key ? shrinePoint(key) : null;
    told = lit;
    if (at) sendWave(at.x, at.z);
  }
  if (age >= runs) return;
  age = waveLive.age ?? Math.min(runs, age + dt);
  const { value } = from, front = begins + frontAt(age) * size.value;
  value.z = front; value.w = age >= runs ? 0 : Math.min(1, age * 3) * (1 - THREE.MathUtils.smoothstep(age, runs * 0.6, runs));
  lens.value.copy(camera.projectionMatrixInverse); eye.value.copy(camera.matrixWorld);
  if (value.w > 0) sweep(value.x, value.y, front, 1.7 * value.w);
  if (!passed && me && Math.hypot(me.x - value.x, me.z - value.y) < front) { passed = true; passes(); }
}

/** `col`, the frame before its grade, with the wave on it. */
export const waved = Fn(([col, depth]: [Vec3, Float]) => {
  const out = vec3(col).toVar();
  If(from.w.greaterThan(0), () => {
    const seen = getViewPosition(uv(), depth, lens).toVar(), p = eye.mul(vec4(seen, 1)).xyz.toVar(), off = p.xz.sub(from.xy), behind = from.z.sub(length(off).add(p.y.mul(0.05))).div(size).toVar();
    If(behind.greaterThan(-4).and(behind.lessThan(last.mul(34))), () => {
      const far = length(seen).toVar(), wide = far.mul(0.012).add(0.35).div(size.sqrt()), edge = exp(behind.div(wide).pow(2).negate()), glow = exp(max(behind, 0).div(-2.6)).mul(smoothstep(-0.4, 0.2, behind));
      // The cracks of what is mended here, plates a few steps across; each piece of them goes out in its own time.
      const at = p.xz.add(vec2(sin(p.z.mul(0.7)), sin(p.x.mul(0.61))).mul(0.35)).add(p.y.mul(0.23)), plate = seams(at.div(3.4)).toVar(), split = plate.x.mul(3.4), own = plate.y.mul(15).add(12).mul(last);
      const thin = far.mul(0.0011).add(0.035), veins = smoothstep(thin.mul(2.2), thin, split).add(exp(split.div(-0.3)).mul(0.3)).mul(smoothstep(0, 1.2, behind)).mul(smoothstep(own, own.mul(0.35), behind)).mul(smoothstep(160, 70, far)).mul(sin(p.x.mul(0.71).add(sin(p.z.mul(0.53)).mul(2))).mul(sin(p.z.mul(0.63).add(p.y))).mul(0.55).add(0.65)); // here a crack burns and there it is hardly seen, or they are a net
      const light = dot(out, vec3(0.24, 0.66, 0.1)).add(0.05);
      const much = from.w.mul(smoothstep(1000, 700, far)).toVar(); // the mountains on the horizon and the sky are no land it runs over
      // Its front is gold in the full sun as well: only added to a bright field it was white.
      out.assign(mix(out, vec3(1, 0.56, 0.13).mul(light.mul(3).add(0.1)), edge.mul(0.72).mul(much)));
      out.addAssign(vec3(1, 0.62, 0.18).mul(light.mul(glow.mul(1.3).add(veins.mul(3.2)))).add(vec3(1, 0.6, 0.18).mul(edge).mul(light.mul(3.2).div(light.mul(3.2).add(1)).add(0.1))).mul(much));
    });
  });
  return out;
}) as unknown as (col: Vec3, depth: Node<'float'>) => Vec3;
