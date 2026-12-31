// herdShape.ts: the beasts of a herd (world/herds.ts), modelled from a few rings along their backs, necks and legs. A limb is a chain of two joints that the card
// turns (herdMaterial.ts), so one model stands, grazes, walks and gallops. It looks along +z, a metre and some at the withers.
import * as THREE from 'three';
import type { Breed } from '../world/herds.ts';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { flesh, type Part } from './herdFlesh.ts';
import { reliefOf } from './herdRelief.ts';

/** What a part is, for the card: which angles its two joints take. */
export const PART = { body: 0, neck: 1, fore: 2, hind: 3, tail: 4, mane: 5, horn: 6 } as const;
type V3 = readonly [number, number, number];
/** A ring: its middle, how wide it is to each side, how far it reaches up and down from there, and how far it turns with each joint, where that goes by the ring. */
type Ring = readonly [y: number, z: number, wide: number, up: number, down?: number, turns?: readonly [number, number]];

interface Limb { part: number; /** Its upper joint and its lower, (y, z). */ a: readonly [number, number]; b: readonly [number, number]; /** How far it has turned with each, by how far along it is. */ turns: (y: number, z: number, u: number) => readonly [number, number]; /** Where in the gallop, and in the walk, its foot comes down. */ gallop: number; walk: number }
const STILL: Limb = { part: PART.body, a: [0, 0], b: [0, 0], turns: () => [0, 0], gallop: 0, walk: 0 };
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Rings between those given, on a curve through them. */
function between(rings: readonly Ring[], times: number): Ring[] {
  const at = (i: number) => rings[Math.max(0, Math.min(rings.length - 1, i))]!, curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const out: Ring[] = [];
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < times; k++) {
    const t = k / times, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], of = (j: 0 | 1 | 2 | 3) => curve(a[j], b[j], c[j], d[j], t), down = (r: Ring) => r[4] ?? r[3], small = Math.min(b[2], c[2]) * 0.8;
    out.push([of(0), of(1), Math.max(small, of(2)), Math.max(Math.min(b[3], c[3]) * 0.8, of(3)), Math.max(Math.min(down(b), down(c)) * 0.8, curve(down(a), down(b), down(c), down(d), t)), b[5] && c[5] ? [lerp(b[5][0], c[5][0], t), lerp(b[5][1], c[5][1], t)] : undefined]);
  }
  out.push(rings.at(-1)!);
  return out;
}

/** What sets one breed apart from another. */
/** `near` and `close` wear a skin (herdFlesh.ts), the first with the rings as they are given; `fine` is those rings alone. */
export type Detail = 'far' | 'fine' | 'near' | 'close';

interface Build {
  /** Over the ground: how long its legs are beside the common ones. */ legs: number;
  /** How deep and wide its barrel is. */ barrel: number;
  /** The neck: how thick, how far its throat hangs, and how much further up its head is. */ neck: number; ruff: number; tall: number;
  /** Its head's length. */ head: number;
  /** How deep its jaw is, how blunt its muzzle, and how far its nose points down beyond the common, radians. */ jowl: number; muzzle: number; nods: number; horns: 'lyre' | 'spears' | 'antlers' | null; mane: boolean; tail: number;
}
export const BUILDS: Readonly<Record<Breed, Build>> = {
  lyrehorn: { legs: 1, barrel: 1, neck: 1, ruff: 0, tall: 0, head: 0.96, jowl: 1.05, muzzle: 1.05, nods: 0.16, horns: 'lyre', mane: false, tail: 0.34 },
  oryx: { legs: 1, barrel: 1.12, neck: 1.25, ruff: 0.02, tall: -0.04, head: 1.06, jowl: 1.15, muzzle: 1.15, nods: 0.2, horns: 'spears', mane: false, tail: 0.62 },
  caribou: { legs: 0.92, barrel: 1.2, neck: 1.35, ruff: 0.13, tall: -0.12, head: 1.06, jowl: 1.2, muzzle: 1.35, nods: 0.16, horns: 'antlers', mane: false, tail: 0.16 },
  horse: { legs: 1.12, barrel: 1.34, neck: 2.3, ruff: 0.03, tall: 0.05, head: 1.32, jowl: 1.7, muzzle: 1.4, nods: 0.44, horns: null, mane: true, tail: 0.95 },
};

class Shape {
  /** The limbs that wear skin, for whoever is close enough to see it as one (herdFlesh.ts). */
  skins: Part[] = []; skinned: { i: number; own: number }[] = []; melts = 0; close = false; skin = false;
  at: number[] = []; hinge: number[] = []; part: number[] = []; look: number[] = []; index: number[] = [];
  put(p: V3, limb: Limb, u: number, shade = 1, k = 0, turns = limb.turns(p[1], p[2], u)) {
    const [w0, w1] = turns;
    this.at.push(...p); this.hinge.push(...limb.a, ...limb.b); this.part.push(limb.part, w0, w1, limb.gallop); this.look.push(limb.walk, shade, k, u);
    return this.at.length / 3 - 1;
  }
  /** A face, turned away from (x, y, z). */
  face([a, b, c]: readonly [number, number, number], x: number, y: number, z: number) {
    const p = (i: number, k: number) => this.at[i * 3 + k]!, ux = p(b, 0) - p(a, 0), uy = p(b, 1) - p(a, 1), uz = p(b, 2) - p(a, 2), vx = p(c, 0) - p(a, 0), vy = p(c, 1) - p(a, 1), vz = p(c, 2) - p(a, 2);
    const out = (uy * vz - uz * vy) * (p(a, 0) + p(b, 0) + p(c, 0) - 3 * x) + (uz * vx - ux * vz) * (p(a, 1) + p(b, 1) + p(c, 1) - 3 * y) + (ux * vy - uy * vx) * (p(a, 2) + p(b, 2) + p(c, 2) - 3 * z);
    if (out >= 0) this.index.push(a, b, c); else this.index.push(a, c, b);
  }
  /** A skin over `rings`, each square to the way to the next, `x` to one side of the middle. */
  loft(given: readonly Ring[], sides: number, limb: Limb, { x = 0, k = 0, square = 1 }: { x?: number; k?: number; square?: number } = {}) {
    const own = this.skins.length, rings = this.close ? between(given, k === STUFF.hoof ? 1 : 3) : given;
    if (this.skin && k === STUFF.hide && this.melts && x >= 0) this.skins.push({ bone: rings.map((r) => [r[0], r[1], r[2], r[3], r[4] ?? r[3]] as const), x, melts: this.melts });
    const rows = rings.map(([y, z, wide, up, down = up, turns], i) => {
      const a = rings[Math.max(0, i - 1)]!, b = rings[Math.min(rings.length - 1, i + 1)]!, dy = b[0] - a[0], dz = b[1] - a[1], n = (Math.hypot(dy, dz) || 1) * (dz < -Math.abs(dy) ? -1 : 1), uy = dz / n, uz = -dy / n, u = i / (rings.length - 1);
      return Array.from({ length: sides }, (_, s) => {
        const t = (s + 0.5) / sides * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), out = q > 0 ? up : down, flat = Math.abs(c) ** square * Math.sign(c);
        const i = this.put([x + flat * wide, y + uy * q * out, z + uz * q * out], limb, u, lerp(0.62, 1, smooth(-0.9, 0.5, q)), k, turns);
        if (this.skin && k === STUFF.hide && this.melts) this.skinned.push({ i, own });
        return i;
      });
    });
    for (let i = 1; i < rows.length; i++) for (let s = 0; s < sides; s++) {
      const n = (s + 1) % sides, a = rows[i - 1]![s]!, b = rows[i - 1]![n]!, c = rows[i]![s]!, d = rows[i]![n]!;
      const [y, z] = rings[i]!; this.face([a, b, c], x, y, z); this.face([b, d, c], x, y, z);
    }
    for (const [row, [y, z], [oy, oz]] of [[rows[0]!, rings[0]!, rings[1]!], [rows.at(-1)!, rings.at(-1)!, rings.at(-2)!]] as const) for (let s = 1; s < sides - 1; s++) this.face([row[0]!, row[s]!, row[s + 1]!], x, y + (oy - y) * 0.01, z + (oz - z) * 0.01);
  }
  /** A round stick along `pts`, from `r0` to `r1`. */
  stick(pts: readonly V3[], r0: number, r1: number, sides: number, limb: Limb, k: number) {
    const up = new THREE.Vector3(0.3, 0.2, 1).normalize(), d = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    const rows = pts.map((p, i) => {
      const f = pts[Math.max(0, i - 1)]!, t = pts[Math.min(pts.length - 1, i + 1)]!, u = i / (pts.length - 1), r = lerp(r0, r1, u);
      d.set(t[0] - f[0], t[1] - f[1], t[2] - f[2]).normalize(); a.crossVectors(d, up).normalize(); b.crossVectors(a, d);
      return Array.from({ length: sides }, (_, s) => { const q = s / sides * Math.PI * 2, c = Math.cos(q) * r, e = Math.sin(q) * r; return this.put([p[0] + a.x * c + b.x * e, p[1] + a.y * c + b.y * e, p[2] + a.z * c + b.z * e], limb, 1, 1, k); });
    });
    for (let i = 1; i < rows.length; i++) for (let s = 0; s < sides; s++) { const n = (s + 1) % sides, [x, y, z] = pts[i]!; this.face([rows[i - 1]![s]!, rows[i - 1]![n]!, rows[i]![s]!], x, y, z); this.face([rows[i - 1]![n]!, rows[i]![n]!, rows[i]![s]!], x, y, z); }
  }
  /** A ball. */
  ball([x, y, z]: V3, r: number, limb: Limb, k: number) {
    const rows = Array.from({ length: 6 }, (_, i) => { const a = i / 5 * Math.PI; return Array.from({ length: 9 }, (_, s) => { const q = s / 9 * Math.PI * 2; return this.put([x + Math.cos(a) * r, y + Math.sin(a) * Math.cos(q) * r, z + Math.sin(a) * Math.sin(q) * r], limb, 1, 1, k); }); });
    for (let i = 1; i < 6; i++) for (let s = 0; s < 9; s++) { const n = (s + 1) % 9; this.face([rows[i - 1]![s]!, rows[i - 1]![n]!, rows[i]![s]!], x, y, z); this.face([rows[i - 1]![n]!, rows[i]![n]!, rows[i]![s]!], x, y, z); }
  }
  /** A thin sheet: rows of two. */
  sheet(rows: readonly (readonly [V3, V3, (readonly [number, number])?])[], limb: Limb, k: number, [x, y, z]: V3, light = 1) {
    let last: readonly number[] | null = null;
    rows.forEach(([p, q, turns], i) => { const u = i / (rows.length - 1), row = [this.put(p, limb, u, 0.9 * light, k, turns), this.put(q, limb, u, light, k, turns)];
      if (light !== 1) { this.part[row[0]! * 4 + 3] = 2; this.part[row[1]! * 4 + 3] = 3; this.look[row[0]! * 4 + 1] = light; } if (last) { this.face([last[0]!, last[1]!, row[0]!], x, y, z); this.face([last[1]!, row[1]!, row[0]!], x, y, z); } last = row; });
  }
}

/** What a point is besides its part, `look.z`: hide, horn, hoof, eye, the inside of an ear, long hair. */
export const STUFF = { hide: 0, horn: 1, hoof: 2, eye: 3, hair: 4 } as const;

export const herdGeometry = (breed: Breed, detail: Detail) => asGeometry(herdPoints(breed, detail));
export interface HerdPoints { all: Float32Array; index: Uint32Array }
export function herdPoints(breed: Breed, detail: Detail): HerdPoints {
  const fine = detail !== 'far', close = detail === 'close', skin = close || detail === 'near';
  const g = new Shape(), { legs, barrel: B, neck: N, ruff, tall, head: H, jowl, muzzle, nods, horns, mane, tail } = BUILDS[breed];
  g.close = close; g.skin = skin;
  /** How wide the neck is beside a common one's: a horse's is deep, and slim from behind. */
  const W = breed === 'horse' ? 1.55 : N;
  const L = (y: number) => y * legs, up = 0.86 * (legs - 1), few = <T>(all: readonly T[]) => (fine ? all : all.filter((_, i) => i % 2 === 0 || i === all.length - 1));
  // The barrel: chest, shoulder, ribs, the tuck before the thighs, the croup.
  const Y = (y: number) => y + up;
  const front = breed === 'horse' ? 0.53 : 0.56;
  const ribs: readonly Ring[] = [
    [Y(0.93), front, 0.03, 0.05], [Y(0.93), front - 0.03, 0.09, 0.11, 0.11], [Y(0.94), 0.44, 0.145 * B, 0.185, 0.2 * B], [Y(0.95), 0.31, 0.175 * B, 0.25, 0.262 * B], [Y(0.95), 0.12, 0.195 * B, 0.215, 0.275 * B], [Y(0.95), -0.08, 0.205 * B, 0.198, 0.255 * B],
    [Y(0.96), -0.26, 0.188 * B, 0.2, 0.2 * B], [Y(0.97), -0.4, 0.178 * B, 0.215, 0.165 * B], [Y(0.97), -0.52, 0.15 * B, 0.19, 0.15], [Y(0.96), -0.61, 0.1, 0.13, 0.11], [Y(0.95), -0.655, 0.03, 0.05],
  ];
  g.melts = 0.14;
  g.loft(few(ribs), close ? 28 : fine ? 12 : 7, STILL);
  // The neck and the head: the neck bows from the withers, and the head turns on it.
  const poll: readonly [number, number] = [Y(1.56) + tall, 0.66], root: readonly [number, number] = [Y(1.02), 0.34];
  const long = Math.hypot(poll[0] - root[0], poll[1] - root[1]), neck: Limb = {
    ...STILL, part: PART.neck, a: root, b: poll,
    turns: (y, z) => { const along = ((y - root[0]) * (poll[0] - root[0]) + (z - root[1]) * (poll[1] - root[1])) / (long * long); return [smooth(-0.1, 1, along) * 0.55 + 0.45 * Math.min(1, Math.max(0, along + 0.05)), smooth(0.9, 1.12, along)]; },
  };
  const on = (u: number, wide: number, above: number, below: number): Ring => [lerp(root[0], poll[0], u) - 0.03 * Math.sin(u * Math.PI), lerp(root[1], poll[1], u) + 0.02 * Math.sin(u * Math.PI), wide, above, below, [smooth(-0.15, 1, u) * 0.5 + 0.5 * Math.max(0, u), smooth(0.7, 1.1, u)]];
  const deep = breed === 'horse' ? 1.25 : 1; // its neck comes out of its chest
  const nape = ([
    [-0.28, 0.1 * W, 0.13, 0.16 * deep], [0, 0.105 * W, 0.17 * Math.sqrt(N), (0.17 + ruff) * deep], [0.25, 0.082 * W, 0.125 * Math.sqrt(N), (0.13 + ruff * 1.35) * deep], [0.5, 0.068 * W, 0.098 * Math.sqrt(N), 0.105 + ruff * 1.2], [0.76, 0.06 * Math.sqrt(W), 0.084 * Math.sqrt(N), 0.09 + ruff * 0.7],
  ] as const);
  const snout = Math.sqrt(H), cn = Math.cos(nods), sn = Math.sin(nods), to = (f: number, d: number, wide: number, above: number, below: number): Ring => { const blunt = snout * lerp(1, muzzle, smooth(0.2, 0.34, f)); return [poll[0] + 0.012 - (d * cn + f * sn) * H, poll[1] + (f * cn - d * sn) * H, wide * blunt, above * blunt, below * blunt, [1, smooth(-0.04, 0.12, f)]]; };
  g.melts = 0.09;
  g.loft(few<Ring>([
    ...nape.map(([u, wide, above, below]) => on(u, wide, above, below)), on(0.98, 0.062, 0.078, 0.086),
    to(0.05, 0.004, 0.066, 0.06, 0.085 * jowl), to(0.115, 0.034, 0.064, 0.06, 0.084 * jowl), to(0.19, 0.082, 0.052, 0.052, 0.066 * jowl), to(0.265, 0.132, 0.04, 0.043, 0.047 * jowl), to(0.33, 0.172, 0.038, 0.039, 0.041 * jowl), to(0.368, 0.196, 0.033, 0.034, 0.036), to(0.39, 0.21, 0.018, 0.018, 0.02),
  ]), close ? 22 : fine ? 10 : 6, neck);
  g.melts = 0;
  const headed: Limb = { ...neck, turns: () => [1, 1] }, P = (x: number, y: number, z: number): V3 => [x, poll[0] + y, poll[1] + z];
  for (const s of [-1, 1]) {
    // Ears, turned out, and an eye.
    const e = breed === 'horse' ? 0.6 : 1;
    if (breed === 'horse' && fine) g.stick([P(s * 0.044, 0.045, -0.004), P(s * 0.064, 0.105, -0.02), P(s * 0.07, 0.165, -0.006)], 0.034, 0.004, 5, headed, STUFF.hide);
    else g.sheet([[P(s * 0.045, 0.05, -0.012), P(s * 0.055, 0.03, 0.02)], [P(s * (0.045 + 0.07 * e), 0.115, -0.05), P(s * (0.055 + 0.075 * e), 0.075, 0.01)], [P(s * (0.045 + 0.13 * e), 0.175, -0.06), P(s * (0.045 + 0.135 * e), 0.17, -0.05)]], headed, STUFF.hide, P(0, 0, -0.4));
    if (fine && !skin) { const f = 0.125, d = 0.018; g.stick([P(s * 0.05 * snout, -(d * cn + f * sn) * H, (f * cn - d * sn) * H), P(s * 0.069 * snout, -(d * cn + f * sn) * H, (f * cn - d * sn) * H)], 0.018, 0.007, 5, headed, STUFF.eye); }
    const n = fine ? 6 : 4;
    if (horns === 'lyre') g.stick(few([P(s * 0.032, 0.05, 0.03), P(s * 0.06, 0.16, -0.01), P(s * 0.12, 0.29, -0.085), P(s * 0.155, 0.42, -0.14), P(s * 0.13, 0.54, -0.13), P(s * 0.1, 0.63, -0.075)]), 0.023, 0.005, n, headed, STUFF.horn);
    if (horns === 'spears') g.stick(few([P(s * 0.03, 0.05, 0.02), P(s * 0.05, 0.3, -0.12), P(s * 0.075, 0.56, -0.29), P(s * 0.1, 0.82, -0.49)]), 0.021, 0.004, n, headed, STUFF.horn);
    if (horns === 'antlers') {
      const beam: V3[] = [P(s * 0.035, 0.05, 0.01), P(s * 0.12, 0.19, -0.13), P(s * 0.27, 0.36, -0.24), P(s * 0.37, 0.57, -0.2), P(s * 0.36, 0.76, -0.06), P(s * 0.29, 0.86, 0.06)];
      g.stick(few(beam), 0.021, 0.009, n, headed, STUFF.horn);
      for (const [i, dy, dz, dx] of [[0, 0.06, 0.24, 0.02], [1, 0.12, 0.19, 0.03], [3, 0.13, -0.1, 0.07], [4, 0.14, -0.07, 0.05], [4, 0.09, 0.13, -0.04]] as const) {
        const p = beam[i]!; if (fine || i !== 1) g.stick([p, [p[0] + s * dx * 0.6, p[1] + dy * 0.45, p[2] + dz * 0.65], [p[0] + s * dx, p[1] + dy, p[2] + dz]], 0.013, 0.004, n - 1, headed, STUFF.horn);
      }
    }
  }
  // Four legs. A knee bends forward and a hock back.
  const thick = Math.sqrt(B) * (breed === 'horse' ? 1.12 : breed === 'caribou' ? 1.16 : 1);
  for (const s of [-1, 1]) {
    const fore: Limb = { part: PART.fore, a: [L(0.86), 0.33], b: [L(0.47), 0.335], gallop: s < 0 ? 0.5 : 0.62, walk: s < 0 ? 0.25 : 0.75, turns: (y) => [smooth(L(0.98), L(0.72), y), smooth(L(0.52), L(0.43), y)] };
    g.melts = 0.07;
    g.loft(few<Ring>([
      [L(1.0), 0.3, 0.045, 0.1], [L(0.86), 0.32, 0.07 * thick, 0.115], [L(0.72), 0.335, 0.058 * thick, 0.085], [L(0.6), 0.335, 0.041 * thick, 0.055], [L(0.51), 0.335, 0.034 * thick, 0.042], [L(0.45), 0.34, 0.034 * thick, 0.04],
      [L(0.38), 0.332, 0.023 * thick, 0.028], [L(0.2), 0.332, 0.021 * thick, 0.026], [L(0.115), 0.334, 0.027 * thick, 0.032], [L(0.07), 0.35, 0.024 * thick, 0.028],
    ]), close ? 14 : fine ? 7 : 4, fore, { x: s * 0.105 * B });
    g.loft([[0.066, 0.352, 0.028 * thick, 0.032], [-0.005, 0.372, 0.037 * thick, 0.046]], close ? 14 : fine ? 7 : 4, fore, { x: s * 0.105 * B, k: STUFF.hoof });
    const hind: Limb = { part: PART.hind, a: [L(0.93), -0.42], b: [L(0.5), -0.565], gallop: s < 0 ? 0 : 0.11, walk: s < 0 ? 0 : 0.5, turns: (y) => [smooth(L(1.05), L(0.76), y), smooth(L(0.55), L(0.44), y)] };
    g.melts = 0.09;
    g.loft(few<Ring>([
      [L(1.06), -0.44, 0.05, 0.13], [L(0.94), -0.43, 0.088 * thick, 0.165], [L(0.8), -0.42, 0.082 * thick, 0.15], [L(0.68), -0.44, 0.06 * thick, 0.105], [L(0.58), -0.5, 0.041 * thick, 0.062], [L(0.5), -0.55, 0.033 * thick, 0.048],
      [L(0.41), -0.552, 0.024 * thick, 0.031], [L(0.21), -0.54, 0.022 * thick, 0.027], [L(0.115), -0.535, 0.027 * thick, 0.032], [L(0.07), -0.52, 0.024 * thick, 0.028],
    ]), close ? 14 : fine ? 7 : 4, hind, { x: s * 0.1 * B });
    g.loft([[0.066, -0.518, 0.028 * thick, 0.032], [-0.005, -0.498, 0.037 * thick, 0.046]], close ? 14 : fine ? 7 : 4, hind, { x: s * 0.1 * B, k: STUFF.hoof });
  }
  g.melts = 0;
  // The tail, and a horse's mane down the crest of its neck.
  const dock: readonly [number, number] = [Y(1.05), -0.62], hangs: Limb = { ...STILL, part: PART.tail, a: dock, b: dock, turns: (y) => [smooth(dock[0] + 0.05, dock[0] - tail * 0.5, y) * 0.5 + 0.5 * Math.min(1, Math.max(0, (dock[0] - y) / tail)), 0] };
  const T = (d: number, w: number): Ring => [dock[0] - d * tail, dock[1] - 0.05 * Math.sin(Math.min(1, d * 2.2) * Math.PI * 0.5) - (mane ? 0.07 * d : 0), w, w * 0.8];
  const core = close ? 0.6 : 1; // under the locks
  g.loft(few<Ring>(mane ? [T(-0.03, 0.028), T(0.08, 0.036 * core), T(0.28, 0.062 * core), T(0.55, 0.075 * core), T(0.82, 0.055 * core), T(1, 0.012)] : breed === 'oryx' ? [T(-0.05, 0.024), T(0.15, 0.018), T(0.45, 0.014), T(0.66, 0.036), T(0.86, 0.04), T(1, 0.01)] : [T(-0.06, 0.034), T(0.3, 0.04), T(0.65, 0.036), T(1, 0.008)]), fine ? 6 : 4, hangs, { k: mane ? STUFF.hair : STUFF.hide });
  if (mane) {
    // It falls to one side of the neck in torn locks, and a little to the other; toward the ears it is thin.
    const rows = fine ? 19 : 6, crest: Limb = { ...neck, part: PART.mane }, slant = Math.atan2(poll[1] - root[1], poll[0] - root[0]), girths = [...nape, [0.98, 0.062, 0.078, 0.086], [1.2, 0.05, 0.07, 0.08]] as const;
    const over = (u: number, side: number, round: number, lies: number, hangs = 0): V3 => {
      const off = lies + (skin ? 0.011 : 0); // the skin is a little thicker than the rings
      const n = girths.findIndex((g) => g[0] >= u), a = girths[n - 1]!, b = girths[n]!, k = (u - a[0]) / (b[0] - a[0]), [y, z] = on(u, 0, 0, 0), c = Math.cos(round) * (lerp(a[2], b[2], k) + off);
      return [side * (Math.sin(round) * (lerp(a[1], b[1], k) + off) + 0.003), y + c * Math.sin(slant) - hangs, z - c * Math.cos(slant)];
    };
    const torn = [1, 0.6, 0.9, 0.45, 1.1, 0.7, 0.82];
    for (const [s, much] of [[1, 1], [-1, 0.4]] as const) {
      const full = Array.from({ length: rows }, (_, i) => { const t = i / (rows - 1); return { u: lerp(0.03, 1.02, t), long: much * (0.55 + 0.45 * Math.sin(Math.PI * lerp(0.1, 0.9, t))), torn: torn[(i * 3 + (s > 0 ? 0 : 2)) % 7]! }; });
      g.sheet(full.map(({ u, long }) => [over(u, s, 0, 0.012), over(u, s, 0.85 * long, 0.02), on(u, 0, 0, 0)[5]!] as const), crest, STUFF.hair, [0, root[0], root[1]]);
      if (!close) g.sheet(full.map(({ u, long, torn: t }) => [over(u, s, 0.85 * long, 0.02), over(u, s, (0.85 + 0.65 * t) * long, 0.022, much * 0.07 * t), on(u, 0, 0, 0)[5]!] as const), crest, STUFF.hair, [0, root[0], root[1]]);
    }
    if (close) {
      // Lock by lock: each falls from the crest as hair falls, straight down, over those before it.
      const dice = makeSeededRandom(`mane ${breed}`), way: V3 = [0, Math.cos(slant), Math.sin(slant)];
      for (let i = 0; i < 84; i++) {
        const u = lerp(0.02, 1, (i + dice()) / 84), s = dice() < 0.76 ? 1 : -1, long = (0.75 + 0.8 * dice()) * (0.72 + 0.4 * Math.sin(Math.PI * u)) * (s > 0 ? 1 : 0.6), off = 0.018 + 0.016 * dice(), wide = 0.02 + 0.02 * dice(), falls = 0.05 + 0.1 * dice(), curl = (dice() - 0.5) * 0.05;
        g.sheet(Array.from({ length: 7 }, (_, k) => {
          const t = k / 6, at = Math.max(-0.2, u - falls * t * t + curl * Math.sin(t * 5)), c = over(at, s, 0.1 + long * t, off + 0.01 * Math.sin(t * Math.PI), Math.max(0, long * t - 1.15) * 0.16), w = wide * (1 - 0.6 * t ** 3);
          return [[c[0], c[1] - way[1] * w, c[2] - way[2] * w], [c[0] + s * 0.004, c[1] + way[1] * w, c[2] + way[2] * w], on(at, 0, 0, 0)[5]!] as const;
        }), crest, STUFF.hair, [0, root[0], root[1]], 0.62 + 0.55 * dice());
      }
      for (let i = 0; i < 70; i++) {
        const round = i * 2.4, from = dice() * 0.3, end = 0.72 + 0.4 * dice(), out = 0.5 + 0.7 * dice(), wide = 0.015 + 0.015 * dice(), curl = (dice() - 0.5) * 0.9;
        g.sheet(Array.from({ length: 8 }, (_, k) => {
          const t = k / 7, d = lerp(from, end, t), [y, back] = T(d, 0), r = 0.014 + 0.066 * out * Math.sin(Math.PI * Math.min(1, 0.12 + d * 0.8)), a = round + curl * t, w = wide * (1 - 0.6 * t ** 3), x = Math.sin(a) * r, z = back + Math.cos(a) * r;
          return [[x - Math.cos(a) * w, y, z + Math.sin(a) * w], [x + Math.cos(a) * w, y, z - Math.sin(a) * w]] as const;
        }), hangs, STUFF.hair, [0, Y(0.6), dock[1]], 0.6 + 0.55 * dice());
      }
    }
    // The forelock lies on its brow, and the tail ends in locks.
    const brow = (x: number, f: number, up: number): V3 => P(x, (up * cn - f * sn) * H, (f * cn + up * sn) * H);
    if (!close) g.sheet(([[-0.03, 0.074, 0.02, 0], [0.05, 0.06, 0.028, 0], [0.115, 0.031, 0.022, 0.004], [0.18, -0.012, 0.004, 0.01]] as const).map(([f, up, wide, x]) => [brow(x - wide, f, up), brow(x + wide, f, up), [1, smooth(-0.04, 0.12, f)]] as const), headed, STUFF.hair, P(0, -0.5, -0.3));
    if (fine && !close) for (const [x, z, end] of [[-0.05, 0.01, 1.02], [0.055, 0, 0.93], [0, -0.055, 1.12], [0.012, 0.05, 0.88]] as const) g.sheet([0.4, 0.62, 0.84, end].map((d, i) => {
      const [y, back] = T(d, 0), wide = [0.03, 0.05, 0.036, 0.004][i]!, k = i / 3;
      return [[x * (0.6 + k) - wide, y, back + z * (0.6 + k)], [x * (0.6 + k) + wide, y, back + z * (0.6 + k)]] as const;
    }), hangs, STUFF.hair, [0, Y(0.6), -0.4]);
  }

  // The top of a leg lies on the barrel, a skin with it: standing out of it, it was a plate strapped on.
  const flank = (y: number, z: number) => {
    const i = Math.max(1, ribs.findIndex((r) => r[1] <= z)), a = ribs[i - 1]!, b = ribs[i]!, k = Math.min(1, Math.max(0, (z - a[1]) / (b[1] - a[1]))), mid = lerp(a[0], b[0], k), reach = y > mid ? lerp(a[3], b[3], k) : lerp(a[4] ?? a[3], b[4] ?? b[3], k);
    return lerp(a[2], b[2], k) * Math.sqrt(Math.max(0, 1 - ((y - mid) / reach) ** 2));
  };
  if (!skin) for (let i = 0; i < g.at.length / 3; i++) {
    const part = g.part[i * 4], x = g.at[i * 3]!, y = g.at[i * 3 + 1]!;
    if (part !== PART.fore && part !== PART.hind) continue;
    const k = smooth(L(0.72), L(0.95), y), skin = flank(y, g.at[i * 3 + 2]!) + lerp(0.005, -0.014, smooth(L(0.88), L(0.99), y));
    if (k && Math.abs(x) > skin) g.at[i * 3] = Math.sign(x) * lerp(Math.abs(x), skin, k);
  }

  // Whoever is near sees one skin over all of it, with what lies under it.
  const under = skin ? flesh(g.skins, reliefOf(breed, { Y, L, head: (f, d) => { const r = to(f, d, 1, 1, 1); return [r[0], r[1]]; }, neck: (u, above) => { const r = on(u, 0, 0, 0), slant = Math.atan2(poll[1] - root[1], poll[0] - root[0]); return [r[0] + above * Math.sin(slant), r[1] - above * Math.cos(slant)]; } })) : null;
  if (under) {
    const hidden = new Set<number>();
    for (const { i, own } of g.skinned) {
      const at = g.at.slice(i * 3, i * 3 + 3) as unknown as V3;
      if (own && under.apart(own, ...at) < -0.004) hidden.add(i); // the barrel stays whole
      const p = under.skin(...at), [, up] = under.turn(...p);
      for (let k = 0; k < 3; k++) g.at[i * 3 + k] = p[k]!;
      // What lies in a hollow is dark, and what looks down.
      g.look[i * 4 + 1] = lerp(0.62, 1, smooth(-0.9, 0.4, up)) * Math.max(0.3, 1 + Math.min(0, under.stands(...p)) * 34);
    }
    // The top of a leg goes on inside the barrel, and would lie on it as a second skin, in each other's shadow.
    // And where a limb melts in, a face or two of it is folded over: the barrel lies there whole.
    const limbs = new Set(g.skinned.filter(({ own }) => own).map(({ i }) => i)), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), corner = (v: THREE.Vector3, i: number) => v.fromArray(g.at, i * 3);
    const folded = (t: readonly number[]) => {
      if (!t.every((i) => limbs.has(i))) return false;
      corner(a, t[0]!); corner(b, t[1]!).sub(a); corner(c, t[2]!).sub(a);
      const face = b.cross(c).normalize(), mid = [0, 1, 2].map((k) => (g.at[t[0]! * 3 + k]! + g.at[t[1]! * 3 + k]! + g.at[t[2]! * 3 + k]!) / 3) as unknown as V3;
      return face.dot(c.set(...under.turn(...mid))) < 0.45;
    };
    g.index = g.index.flatMap((_, t, all) => (t % 3 || [0, 1, 2].every((k) => hidden.has(all[t + k]!)) || folded(all.slice(t, t + 3)) ? [] : all.slice(t, t + 3)));
  }
  const onHead = (x: number, f: number, d: number, off: number): V3 => { const p = under!.skin(x, poll[0] - (d * cn + f * sn) * H, poll[1] + (f * cn - d * sn) * H), n = under!.turn(...p); return [p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off]; };
  if (under) for (const s of [-1, 1]) {
    // Its eyes and its nostrils lie in the skin, wherever that came to be.
    g.ball(onHead(s * 0.06 * snout, 0.118, 0.02, -0.0075), 0.0165 * Math.sqrt(H), headed, STUFF.eye); g.ball(onHead(s * 0.034 * snout, 0.366, 0.184, -0.0065), 0.0095 * Math.sqrt(H), headed, STUFF.eye);
  }

  if (under && close && mane) {
    // The forelock falls from between its ears, over its brow.
    const dice = makeSeededRandom('forelock');
    for (let i = 0; i < 11; i++) {
      const aside = (i - 5) / 5, long = 0.11 + 0.1 * dice(), wide = 0.012 + 0.008 * dice(), off = 0.007 + 0.008 * dice(), leans = 0.03 * aside + 0.014 * (dice() - 0.3);
      g.sheet(Array.from({ length: 6 }, (_, k) => {
        const t = k / 5, x = 0.016 * aside + leans * t, w = wide * (1 - 0.6 * t ** 3), f = -0.035 + (long + 0.035) * t;
        return [onHead(x - w, f, -0.06, off), onHead(x + w, f, -0.06, off), [1, smooth(-0.04, 0.05, f)]] as const;
      }), headed, STUFF.hair, P(0, -0.5, -0.3), 0.62 + 0.5 * dice());
    }
  }

  const flat = new THREE.BufferGeometry();
  flat.setAttribute('position', new THREE.Float32BufferAttribute(g.at, 3)); flat.setIndex(g.index); flat.computeVertexNormals();
  // Where a leg leaves the body its skin turns as the body's does, or a seam shows there.
  const seam = flat.attributes.normal!;
  if (under) for (const { i } of g.skinned) seam.setXYZ(i, ...under.turn(g.at[i * 3]!, g.at[i * 3 + 1]!, g.at[i * 3 + 2]!));
  else for (let i = 0; i < seam.count; i++) {
    const part = g.part[i * 4], y = g.at[i * 3 + 1]!, x = g.at[i * 3]!, k = part === PART.fore ? smooth(L(0.66), L(0.9), y) : part === PART.hind ? smooth(L(0.62), L(0.92), y) : 0;
    if (!k) continue;
    const nx = lerp(seam.getX(i), Math.sign(x) * 0.94, k), ny = lerp(seam.getY(i), (y - Y(0.95)) * 1.6, k), nz = seam.getZ(i) * (1 - k * 0.8), n = Math.hypot(nx, ny, nz) || 1;
    seam.setXYZ(i, nx / n, ny / n, nz / n);
  }
  // One buffer for all that a point is, since a card takes no more than eight.
  const n = g.at.length / 3, all = new Float32Array(n * 18), normals = flat.attributes.normal!.array;
  for (let i = 0; i < n; i++) { all.set(g.at.slice(i * 3, i * 3 + 3), i * 18); all.set(normals.subarray(i * 3, i * 3 + 3), i * 18 + 3); all.set(g.hinge.slice(i * 4, i * 4 + 4), i * 18 + 6); all.set(g.part.slice(i * 4, i * 4 + 4), i * 18 + 10); all.set(g.look.slice(i * 4, i * 4 + 4), i * 18 + 14); }
  return { all, index: Uint32Array.from(g.index) };
}
export function asGeometry({ all, index }: HerdPoints) {
  const out = new THREE.InstancedBufferGeometry(), points = new THREE.InterleavedBuffer(all, 18);
  for (const [name, size, at] of [['position', 3, 0], ['normal', 3, 3], ['aHinge', 4, 6], ['aPart', 4, 10], ['aLook', 4, 14]] as const) out.setAttribute(name, new THREE.InterleavedBufferAttribute(points, size, at));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}
