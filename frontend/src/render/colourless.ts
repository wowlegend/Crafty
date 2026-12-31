// colourless.ts: a land whose colour has gone (world/law.ts, 'ash'), till something is lit in it: everything is drawn in the greys of an old print, and only round a
// flame, a spell or whoever carries life is it as it was. What shines keeps its own colour however far off, so one sees where to go. A shrine that is lit opens a round of
// it for good, which spreads from there over the land as spilled water would.
import * as THREE from 'three';
import { Fn, If, Loop, clamp, dot, float, getViewPosition, length, max, mix, sin, smoothstep, uniform, uniformArray, uv, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Float, Vec3 } from '../types/nodes.ts';
import { shrinePoint } from '../game/frontier.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { litPlaces } from './lightPool.tsx';

const MOST = 14;
const rounds = Array.from({ length: MOST }, () => new THREE.Vector4(0, 0, 0, 0));
const much = uniform(0), lens = uniform(new THREE.Matrix4()), eye = uniform(new THREE.Matrix4()), time = uniform(0), count = uniform(0), sky = uniform(0);

/** How far about a lit shrine the land has its colour again, metres, and how many of them at once: the nearest. */
const SHRINE_M = 64, SHRINES = 4;
interface Given { x: number; y: number; z: number; now: number }
const all = new Map<string, Given>();
let told: readonly string[] | undefined, given: Given[] = [], due = 0;
/** Those lit before this page came to the land have given theirs already; round one lit now it spreads. */
function shrines(lit: readonly string[], eye: { x: number; z: number }, dt: number) {
  if (lit !== told) {
    for (const key of all.keys()) if (!lit.includes(key)) all.delete(key);
    for (const key of lit) { const at = all.has(key) ? null : shrinePoint(key); if (at) all.set(key, { ...at, y: surfaceBlockAt(at.x, at.z).groundY + 2, now: told ? 0 : SHRINE_M }); }
    told = lit; due = 0;
  }
  if ((due -= dt) > 0) return;
  due = 0.5;
  const far = (g: Given) => Math.hypot(g.x - eye.x, g.z - eye.z);
  given = [...all.values()].sort((a, b) => far(a) - far(b)).slice(0, SHRINES);
}

const NONE: readonly string[] = [];
/** Once a frame. `on` 0 to 1: how far the land has lost its colour; `lit`: the shrines that burn in it. */
export function driveColourless(on: number, camera: THREE.Camera, me: { x: number; y: number; z: number } | null, dt: number, lit: readonly string[] = NONE) {
  much.value = on;
  if (on <= 0) return;
  lens.value.copy(camera.projectionMatrixInverse); eye.value.copy(camera.matrixWorld); time.value += dt;
  let n = 0;
  const put = (x: number, y: number, z: number, r: number) => { if (n < MOST && r > 0.2) rounds[n++]!.set(x, y, z, r); };
  if (me) put(me.x, me.y, me.z, 3.4);
  put(HEARTH_BRAZIER.x, HEARTH_Y + 1, HEARTH_BRAZIER.z, 24);
  shrines(lit, camera.position, dt);
  for (const g of given) { g.now += (SHRINE_M - g.now) * (1 - Math.exp(-dt * 0.55)); put(g.x, g.y, g.z, g.now); }
  for (const l of litPlaces()) put(l.world.x, l.world.y, l.world.z, (l.distance || 14) * 0.95 * Math.min(1, l.intensity / 2));
  count.value = n;
  // The sky has its colour again over whoever stands where the land has.
  const at = camera.position, over = given.some((g) => Math.hypot(g.x - at.x, g.z - at.z) < g.now * 0.9) ? 1 : 0;
  sky.value += (over - sky.value) * (1 - Math.exp(-dt * 0.8));
}

const ROUNDS = uniformArray(rounds, 'vec4');
/** `col`, the frame before its grade, with the colour gone from it where nothing has given it back. */
export const colourless = Fn(([col, depth]: [Vec3, Float]) => {
  const out = vec3(col).toVar();
  If(much.greaterThan(0.001), () => {
    const p = eye.mul(vec4(getViewPosition(uv(), depth, lens), 1)).xyz.toVar(), wave = sin(p.x.mul(0.9).add(time.mul(0.35))).add(sin(p.z.mul(1.1).sub(time.mul(0.28)).add(p.y.mul(0.7)))).add(sin(p.x.add(p.z).mul(2.3))).mul(0.1).toVar();
    const near = float(0).toVar(), brim = float(0).toVar();
    Loop({ start: 0, end: MOST, type: 'int', condition: '<' }, ({ i }: { i: Node<'int'> }) => {
      const c = ROUNDS.element(i) as unknown as Node<'vec4'>, at = length(p.sub(c.xyz)).div(max(c.w, 0.01)).add(wave.mul(0.35)), there = float(i as unknown as Float).lessThan(count).select(1, 0);
      near.assign(max(near, smoothstep(1.04, 0.82, at).mul(there)));
      brim.assign(max(brim, smoothstep(1.16, 1.0, at).mul(smoothstep(0.8, 0.96, at)).mul(there)));
    });
    near.assign(max(near, sky.mul(smoothstep(1500, 2600, length(p.sub(eye.mul(vec4(0, 0, 0, 1)).xyz))))));
    // What shines is seen in its own colour from anywhere.
    const top = max(out.r, max(out.g, out.b)), low = out.r.min(out.g).min(out.b), shines = smoothstep(0.7, 1.3, top).mul(smoothstep(0.42, 0.62, top.sub(low).div(max(top, 0.001)))).max(smoothstep(0.22, 0.55, out.r).mul(smoothstep(1.5, 2.1, out.r.div(max(out.g, 0.001)))).mul(smoothstep(2, 4, out.r.div(max(out.b, 0.001)))));
    const light = dot(out, vec3(0.24, 0.66, 0.1)).toVar();
    const print = mix(vec3(0.9, 0.97, 1.12), vec3(1.06, 1.01, 0.93), clamp(light.mul(1.6), 0, 1)).mul(light).toVar();
    const back = max(near, shines).toVar();
    // Where it comes back it is a little more than it was, and runs before it as a line of light.
    out.assign(mix(out, mix(print, out.mul(1.06).add(out.sub(light).mul(0.12)), back), much));
    out.addAssign(vec3(1, 0.86, 0.55).mul(brim.mul(near.oneMinus()).mul(light.mul(0.55).add(0.02))).mul(much));
  });
  return out;
}) as unknown as (col: Vec3, depth: Node<'float'>) => Vec3;
