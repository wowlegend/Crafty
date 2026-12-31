// How the pieces of the great mountain's crown (crown.ts) move: each falls the last of its way home and lands, and the mountain feels it. Gold runs
// out from the place through every crack, dust and stones burst from the seam, and its thunder takes its time to come. In the opening
// film the whole crown is torn off the same way.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, attribute, clamp, cos, dot, exp, float, fract, length, max, min, mix, mrt, normalize, positionLocal, sin, smoothstep, sqrt, step, texture, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { fromAfarNode } from '../render/heightFogNode.ts';
import { skyInDark } from '../render/theDark.ts';
import { skyFrameRef } from '../render/mood.ts';
import { billows } from '../render/dustMaterial.ts';
import { grain, SPAN } from '../render/grain.ts';
import type { Float, Vec3 } from '../types/nodes.ts';
import { toward, underEdge } from './crown.ts';

const PIECES = 6;
/** How long a piece takes to come home, how fast the whole crown is torn off, and how long after a landing its thunder is here, seconds. */
export const FALL_S = 5, TEAR_S = 1.5, THUNDER_S = 1.4;
/** What was struck last: which piece, 0 to 5, or all of them at once; how long ago, seconds; how hard; and whether its thunder has been heard. */
export const struck = { piece: 0, all: false, since: Infinity, force: 0, heard: true };
const strike = (piece: number, all: boolean, force: number) => Object.assign(struck, { piece, all, since: 0, force, heard: false });

/** What the ring said last, and for how long a blow may follow it, seconds: its dust is made ready then, for the first use of a shader takes the card a moment. */
let told = 0, soon = 0;
/** How far the crown is home a moment on, from `now` toward what the ring says, both 0 to 1. The ring takes a second and a half over each piece; what is
 *  there at once is a world that was begun before, and is simply so. */
export function crownOn(now: number, ring: number, delta: number): number {
  const jump = ring - told;
  told = ring;
  soon = jump ? FALL_S + 3 : soon - delta;
  struck.since += delta;
  if (jump <= -0.9) strike(4, true, 1.5);
  if (ring < now) return struck.all && struck.since < TEAR_S * 1.2 ? Math.max(ring, now - delta / TEAR_S) : ring;
  if (jump > 0.15) return ring;
  const next = Math.min(ring, now + delta / (FALL_S * PIECES)), landed = Math.floor(next * PIECES + 1e-4);
  if (landed > Math.floor(now * PIECES + 1e-4)) strike(landed - 1, false, landed === PIECES ? 1.6 : 1);
  return next;
}
/** What was struck, once, when its thunder is here; else null. */
export function thunderOf(): typeof struck | null {
  if (struck.heard || struck.since < THUNDER_S) return null;
  struck.heard = true;
  return struck;
}

/** Where a piece is between its place in the air, 1, and its place on the mountain, 0: it leaves slowly and arrives at speed. */
export const looseNode = (piece: Float, mended: Float) => clamp(mended.sub(piece.sub(1 / PIECES)).mul(PIECES), 0, 1).pow(2.4).oneMinus();

const hit = uniform(new THREE.Vector4(0, 0, 99, 0));
/** Once a frame. */
export function tellStruck() {
  const line = underEdge(struck.piece), m = line[line.length >> 1]!;
  hit.value.set(m[0]!, m[1]!, Math.min(99, struck.since), struck.force);
}
/** How much brighter the gold is at a point of the picture, degrees `[bearing, height]`, and the stone by it is lit by a share of that: a front of light that runs out from the blow, and what is left behind it. */
export const ringsNode = (east: Float, high: Float) => {
  const h = hit as unknown as ReturnType<typeof vec4>, t = h.z, d = length(vec2(east.sub(h.x), high.sub(h.y))), front = d.sub(t.mul(11)).div(1.3);
  return exp(front.mul(front).negate()).mul(exp(t.mul(-0.9))).mul(4).add(exp(t.mul(-1.5)).mul(exp(d.mul(-0.32))).mul(7)).mul(h.w).mul(step(t, 9));
};

const PUFFS = 56, STONES = 24, LASTS = 9;
/** The dust and the stones of all six seams, on a sphere `away` round the eye: a card each, with where it comes from, how it is thrown (degrees a second out and
 *  up, its size in degrees, and 1 for a stone) and a number of its own. */
function burst(away: number) {
  let n = 90211;
  const dice = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  const place: number[] = [], thrown: number[] = [], own: number[] = [], at: number[] = [], index: number[] = [];
  for (let k = 0; k < PIECES; k++) {
    const line = underEdge(k), mid = line.reduce((s, p) => s + p[0]!, 0) / line.length, half = Math.abs(line.at(-1)![0]! - line[0]![0]!) / 2;
    for (let i = 0; i < PUFFS + STONES; i++) {
      const stone = i >= PUFFS, along = dice() * (line.length - 1), j = Math.min(line.length - 2, Math.floor(along)), [a, b] = [line[j]!, line[j + 1]!];
      const spot = [0, 1].map((c) => a[c]! + (b[c]! - a[c]!) * (along - j)), fast = 0.35 + dice() * 1.1, first = place.length / 3;
      const throwAs = stone ? [((spot[0]! - mid) / half) * fast * 1.6 + dice() - 0.5, 0.3 + dice() * 1.7, 0.07 + dice() ** 2 * 0.17, 1]
        : [((spot[0]! - mid) / half) * fast * 2.2 + (dice() - 0.5) * 0.9, (0.55 - dice() * 2.1) * fast, 0.42 + dice() ** 2 * 0.95, 0];
      const seed = dice() * 20;
      for (const corner of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { place.push(...toward(spot, away)); thrown.push(...throwAs); own.push(seed, k); at.push(...corner); }
      index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, a, size] of [['position', place, 3], ['thrown', thrown, 4], ['own', own, 2], ['uv', at, 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
  g.setIndex(index);
  return g;
}

/** `rays` and `dome` the light of the hour, as the range has it (farRange.ts). */
export function createCrownDust(away: number, { rays, dome, low }: { rays: Vec3; dome: Vec3; low: Float }) {
  const which = uniform(0), all = uniform(0), sun = uniform(new THREE.Vector3(0, 1, 0)), h = hit as unknown as ReturnType<typeof vec4>, t = h.z;
  const thrown = attribute<'vec4'>('thrown', 'vec4'), owned = attribute<'vec2'>('own', 'vec2'), seed = owned.x, stone = thrown.w;
  const mine = max(all as unknown as Float, step(abs(owned.y.sub(which as unknown as Float)), 0.5)).mul(step(t, LASTS));
  // Dust is thrown out, stops in the air and sinks; a stone flies on and falls.
  const slow = exp(t.mul(-0.75)).oneMinus(), run = mix(slow.mul(2.1), t, stone).mul(sqrt(h.w));
  const off = vec2(thrown.x.mul(run), thrown.y.mul(run).sub(mix(t.mul(0.09), t.mul(t).mul(0.42), stone)));
  const size = thrown.z.mul(mix(float(0.5).add(slow.mul(1.7)).add(t.mul(0.16)), float(1), stone)).mul(sqrt(h.w));
  const radian = Math.PI / 180 * away, up = vec3(0, 1, 0), east = normalize(vec3(positionLocal.z.negate(), 0, positionLocal.x));
  const turn = seed.mul(stone).mul(7).add(mix(sin(seed.mul(3)).mul(t.mul(0.05).add(0.5)), t.mul(2.6), stone)), c = cos(turn), s = sin(turn);
  const card = uv(), x = card.x.mul(c).sub(card.y.mul(s)), y = card.x.mul(s).add(card.y.mul(c));
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  m.positionNode = positionLocal.add(east.mul(off.x.add(x.mul(size))).mul(radian)).add(up.mul(off.y.add(y.mul(size))).mul(radian)).mul(mine);
  // The same billows as the fight's dust: painted with which way each bit of them faces, and torn from the rim inward as the air takes them.
  const at = uv(), own = varying(vec4(seed, stone, c, s)), dir = normalize(varying(positionLocal)), age = t.div(LASTS), kept = 0.49;
  const four = vec2(step(0.5, fract(own.x.mul(13.7))), step(0.5, fract(own.x.mul(29.3)))), b = texture(billows(), at.mul(kept).add(0.5).add(four).mul(0.5)).toVar();
  const torn = texture(grain(), at.mul(float(2.2).sub(age)).add(own.x.mul(61)).div(SPAN)).level(0).g, left = b.a.mul(torn.mul(0.9).add(0.55)).sub(age.mul(age).mul(1.15));
  const thin = smoothstep(0.04, age.mul(0.3).add(0.85), left).mul(smoothstep(0, 0.1, t)).mul(smoothstep(1, 0.5, age)), lump = smoothstep(0.62, 0.7, b.a).mul(smoothstep(1, 0.7, age));
  const f = b.rg.mul(2).sub(1).add(torn.sub(0.5).mul(0.5)), px = f.x.mul(own.z).sub(f.y.mul(own.w)), py = f.x.mul(own.w).add(f.y.mul(own.z));
  const n = normalize(normalize(vec3(dir.z.negate(), 0, dir.x)).mul(px).add(vec3(0, 1, 0).mul(py)).sub(dir.mul(0.75))), deep = b.b.mul(0.7).add(0.3);
  // Lit from the sun's side, and from below by the gold of the break while that still burns.
  const on = clamp(dot(n, sun as unknown as Vec3).mul(0.62).add(0.38), 0, 1), fire = exp(t.mul(-1.1)).mul(h.w).mul(smoothstep(0.7, -0.5, py)), light = rays.mul(on.mul(on).mul(1.4).mul(deep)).add(dome.mul(n.y.mul(0.35).add(0.75)).mul(deep));
  const dust = vec3(1.12, 1.02, 0.92).mul(light).add(vec3(2.6, 1.2, 0.24).mul(fire)), rock = vec3(0.16, 0.15, 0.16).mul(light).add(vec3(0.8, 0.35, 0.06).mul(fire));
  const seen = fromAfarNode(mix(dust, rock, own.y), dir, float(0.84), low);
  m.colorNode = vec4(skyInDark(seen.rgb, dir), min(seen.a, 1).mul(mix(thin, lump, own.y)));
  m.mrtNode = mrt({ velocity: vec4(0) });
  m.name = 'crown dust';
  const mesh = Object.assign(new THREE.Mesh(burst(away), m), { name: 'far-dust', renderOrder: -0.7, frustumCulled: false, visible: false });
  return { mesh, tell() {
    mesh.visible = struck.since < LASTS || soon > 0;
    which.value = struck.piece; all.value = struck.all ? 1 : 0;
    sun.value.fromArray(skyFrameRef.current.keyDir);
  } };
}
