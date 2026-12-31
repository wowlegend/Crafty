// mason.ts — what the missions' halls are built with: dressed stones laid course by course over a blueprint's blocks, and the
// things carved by hand that stand among them. Plain arrays, so a worker can make a hall (halls.job.ts). The blocks stay
// what is stood on; nothing here is solid.
//
// Everything is laid on a face: a function from metres along it, metres up it and metres out of it to a place. A flat wall, a
// vault and the round of an arch are all faces, and one stone is cut the same way for each.
import { AIR, UNTOUCHED, planCell, type Blueprint } from '../blueprint.ts';

export type P3 = readonly [x: number, y: number, z: number];
export type Tone = readonly [r: number, g: number, b: number];
export type Face = (s: number, t: number, out: number) => P3;
/** What a stone is cut from: rough wall, carved work, paving, bronze, glazed tiles, and what grows. */
export type Stuff = 'wall' | 'carved' | 'floor' | 'bronze' | 'glaze' | 'glass' | 'shaft' | 'green';
export interface Heap { p: number[]; n: number[]; c: number[]; i: number[] }

export const dice = (...of: readonly number[]) => { let h = 2166136261; for (const n of of) h = Math.imul(h ^ Math.round(n * 1024), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const dim = (t: Tone, k: number): Tone => [t[0] * k, t[1] * k, t[2] * k];

const SEAM = [0.34, 0.34, 1.12, 1.12];
export interface Cut { proud?: number; bevel?: number; tone?: Tone; stuff?: Stuff; knock?: number }

export class Mason {
  readonly heaps = new Map<Stuff, Heap>();
  heap(stuff: Stuff) {
    let h = this.heaps.get(stuff);
    if (!h) this.heaps.set(stuff, h = { p: [], n: [], c: [], i: [] });
    return h;
  }
  /** Flat corners in order round their edge, turned to look along `out`; `each` darkens or lightens them one by one. */
  flat(stuff: Stuff, pts: readonly P3[], out: P3, tone: Tone, each?: readonly number[]) {
    const h = this.heap(stuff), base = h.p.length / 3;
    let n = cross(sub(pts[1], pts[0]), sub(pts[pts.length - 1], pts[0]));
    if (dot(n, n) < 1e-12 && pts.length > 3) n = cross(sub(pts[2], pts[1]), sub(pts[3], pts[1]));
    if (dot(n, n) < 1e-12) return;
    const turned = dot(n, out) < 0, m = unit(turned ? [-n[0], -n[1], -n[2]] : n);
    pts.forEach((p, k) => { const q = each ? each[k] : 1; h.p.push(...p); h.n.push(...m); h.c.push(tone[0] * q, tone[1] * q, tone[2] * q); });
    for (let k = 2; k < pts.length; k++) h.i.push(base, base + (turned ? k : k - 1), base + (turned ? k - 1 : k));
  }
  /** One dressed stone on a face, from (s0, t0) to (s1, t1): it touches its neighbours at the face and stands `proud` within its bevel. */
  stone(face: Face, s0: number, s1: number, t0: number, t1: number, { proud = 0.03, bevel = 0.03, tone = [1, 1, 1], stuff = 'wall', knock = -1 }: Cut = {}) {
    const b = Math.min(bevel, (s1 - s0) * 0.4, (t1 - t0) * 0.4), ends = [[s0, t0], [s1, t0], [s1, t1], [s0, t1]];
    const outer = ends.map(([s, t]) => face(s, t, 0)), mid = [(s0 + s1) / 2, (t0 + t1) / 2];
    const inner = ends.map(([s, t], k) => { const f = k === Math.floor(knock) ? 1 + (knock % 1) * 9 : 1; return face(s + Math.sign(mid[0] - s) * Math.min(b * f, (s1 - s0) * 0.42), t + Math.sign(mid[1] - t) * Math.min(b * f, (t1 - t0) * 0.42), proud); });
    const out = sub(face(mid[0], mid[1], 0.1), face(mid[0], mid[1], 0));
    this.flat(stuff, inner, out, tone);
    // Its edges are worn paler than its face, as every stone's are, and dark where they meet the next.
    for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; this.flat(stuff, [outer[k], outer[j], inner[j], inner[k]], out, tone, SEAM); }
  }
  /** A skin over rings of points, each as long as the last; `round` joins their ends. `soft` lights it as one curve, else each side is flat. */
  loft(stuff: Stuff, rings: readonly (readonly P3[])[], tone: Tone | ((ring: number, k: number) => Tone), { round = false, soft = false, inside }: { round?: boolean; soft?: boolean; inside?: (ring: number) => P3 } = {}) {
    const n = rings[0].length, last = round ? n : n - 1, of = typeof tone === 'function' ? tone : () => tone;
    const middle = inside ?? ((r: number) => { let q: P3 = [0, 0, 0]; for (const p of rings[r]) q = [q[0] + p[0] / n, q[1] + p[1] / n, q[2] + p[2] / n]; return q; });
    if (soft) {
      const h = this.heap(stuff), base = h.p.length / 3;
      rings.forEach((ring, r) => ring.forEach((p, k) => {
        const along = sub(rings[Math.min(rings.length - 1, r + 1)][k], rings[Math.max(0, r - 1)][k]), a = round ? ring[(k + n - 1) % n] : ring[Math.max(0, k - 1)], b = round ? ring[(k + 1) % n] : ring[Math.min(n - 1, k + 1)];
        let m = unit(cross(along, sub(b, a)));
        if (dot(m, sub(p, middle(r))) < 0) m = [-m[0], -m[1], -m[2]];
        h.p.push(...p); h.n.push(...m); h.c.push(...of(r, k));
      }));
      for (let r = 1; r < rings.length; r++) for (let k = 0; k < last; k++) {
        const j = (k + 1) % n, q = [base + (r - 1) * n + k, base + (r - 1) * n + j, base + r * n + j, base + r * n + k];
        const at = (i: number): P3 => [h.p[i * 3], h.p[i * 3 + 1], h.p[i * 3 + 2]], m: P3 = [h.n[q[0] * 3], h.n[q[0] * 3 + 1], h.n[q[0] * 3 + 2]];
        const flip = dot(cross(sub(at(q[1]), at(q[0])), sub(at(q[3]), at(q[0]))), m) < 0;
        h.i.push(...(flip ? [q[0], q[2], q[1], q[0], q[3], q[2]] : [q[0], q[1], q[2], q[0], q[2], q[3]]));
      }
      return;
    }
    for (let r = 1; r < rings.length; r++) for (let k = 0; k < last; k++) {
      const j = (k + 1) % n, quad = [rings[r - 1][k], rings[r - 1][j], rings[r][j], rings[r][k]] as const;
      this.flat(stuff, quad, sub(lerp3(lerp3(quad[0], quad[1], 0.5), lerp3(quad[2], quad[3], 0.5), 0.5), lerp3(middle(r - 1), middle(r), 0.5)), of(r, k));
    }
  }
  /** Turned on a wheel at `foot`: [radius, height] from the bottom up; `flutes` cuts that many sharp grooves where the radius is under `cut`. */
  turned(stuff: Stuff, foot: P3, profile: readonly (readonly [r: number, h: number])[], tone: Tone | ((h: number) => Tone), { sides = 16, flutes = 0, cut = 1 }: { sides?: number; flutes?: number; cut?: number } = {}) {
    const n = flutes ? flutes * 2 : sides;
    const ring = ([r, h]: readonly [number, number]) => Array.from({ length: n }, (_, k): P3 => { const a = (k / n) * Math.PI * 2, q = flutes && k % 2 && r < cut ? r * 0.88 : r; return [foot[0] + Math.sin(a) * q, foot[1] + h, foot[2] + Math.cos(a) * q]; });
    this.loft(stuff, profile.map(ring), typeof tone === 'function' ? (r) => tone(foot[1] + profile[r][1]) : tone, { round: true });
  }
}

// ---------------------------------------------------------------------------------------------- a blueprint's walls

/** A face of a block that is about to be dressed: the block's cell, and the way it looks. */
export type Side = readonly [i: number, j: number, k: number];
interface Laying {
  plan: Blueprint;
  /** The block that is dressed; every other stays the land's to draw. */
  block: number;
  /** Below this the land the blueprint never touched is earth, over it air: everywhere the same, or by the column. */
  ground: number | ((x: number, z: number) => number);
  /** Faces somebody else dresses. `at` is the middle of the face. */
  skip?: (x: number, h: number, z: number, side: Side) => boolean;
  /** The colour of the stone laid at a place. */
  tone: (at: P3, side: Side) => Tone;
  /** The moulding that a block's side wears in place of wall, as [out, up from its foot], or none. */
  edge?: (x: number, h: number, z: number) => readonly (readonly [out: number, up: number])[] | null;
  /** What a roof or a yard is laid with, by the middle of each slab, in place of paving. */
  paving?: (at: P3) => { stuff: Stuff; tone: Tone } | null;
  /** What its walls are cut from. */
  stuff?: Stuff;
}
export const solidIn = ({ plan, ground }: Pick<Laying, 'plan' | 'ground'>) => (x: number, h: number, z: number) => { const b = planCell(plan, x, h, z); return b !== AIR && (b !== UNTOUCHED || h < (typeof ground === 'number' ? ground : ground(x, z))); };

/** How a course is cut: whole or in two, the same height all round the building. */
const halves = (h: number) => dice(h, 7) < 0.45;
/** The ends of the stones along `from` to `to`: about `long` metres each, never in line with the course under it. */
export function joints(from: number, to: number, long: number, seed: number): number[] {
  const at = [from];
  for (let k = 0, s = from; ; k++) {
    s += long * (0.65 + 0.7 * dice(seed, k)) * (k ? 1 : 0.4 + 0.6 * dice(seed, 99));
    if (to - s < long * 0.35) break;
    at.push(s);
  }
  return [...at, to];
}
/** Courses of stones over a flat stretch of a face. */
export function courses(m: Mason, face: Face, s0: number, s1: number, t0: number, t1: number, tone: (at: P3) => Tone, { seed = 0, stuff = 'wall' as Stuff, long = 1.6 } = {}) {
  for (let h = Math.floor(t0); h < t1; h++) {
    const cuts = halves(h) ? [h, h + 0.5, h + 1] : [h, h + 1];
    for (let c = 1; c < cuts.length; c++) {
      const a = Math.max(t0, cuts[c - 1]), b = Math.min(t1, cuts[c]);
      if (b - a < 0.05) continue;
      const ends = joints(s0, s1, cuts.length > 2 ? long * 0.72 : long, h * 31 + c * 7 + seed);
      for (let k = 1; k < ends.length; k++) {
        const q = [seed, h, c, k] as const, worn = dice(...q, 1);
        m.stone(face, ends[k - 1], ends[k], a, b, {
          stuff, proud: 0.02 + 0.06 * dice(...q, 2) - (worn < 0.06 ? 0.018 : 0), bevel: 0.04 + 0.035 * dice(...q, 3), knock: dice(...q, 4) < 0.16 ? Math.floor(dice(...q, 5) * 4) + 0.15 + 0.5 * dice(...q, 6) : -1,
          tone: dim(tone(face((ends[k - 1] + ends[k]) / 2, (a + b) / 2, 0)), 0.9 + 0.2 * dice(...q, 8)),
        });
      }
    }
  }
}

const SIDES: readonly Side[] = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
/** Dresses every face of the blueprint's blocks that can be seen: walls in courses, floors and ceilings in slabs, and a moulding along the edge of a floor. */
export function layPlan(m: Mason, of: Laying) {
  const { plan, block, tone, edge = () => null, stuff = 'wall', paving = () => null } = of, solid = solidIn(of), skip = of.skip ?? (() => false);
  const x1 = plan.x0 + plan.nx, z1 = plan.z0 + plan.nz, h1 = plan.h0 + plan.nh;
  const bare = (x: number, h: number, z: number, side: Side) => planCell(plan, x, h, z) === block && !solid(x + side[0], h + side[1], z + side[2]) && !skip(x + 0.5 + side[0] / 2, h + 0.5 + side[1] / 2, z + 0.5 + side[2] / 2, side);
  for (const side of SIDES) {
    const [i, , k] = side, across = i !== 0, [p0, p1, s0, s1] = across ? [plan.x0, x1, plan.z0, z1] : [plan.z0, z1, plan.x0, x1];
    const cell = (p: number, s: number) => (across ? [p, s] : [s, p]) as [number, number];
    for (let p = p0; p < p1; p++) for (let h = plan.h0; h < h1; h++) for (let s = s0; s < s1; s++) {
      const [x, z] = cell(p, s);
      if (!bare(x, h, z, side)) continue;
      const is = edge(x, h, z);
      let to = s + 1;
      for (; to < s1; to++) { const [nx, nz] = cell(p, to); if (!bare(nx, h, nz, side) || edge(nx, h, nz) !== is) break; }
      const plane = p + (i + k > 0 ? 1 : 0), face: Face = across ? (a, t, o) => [plane + i * o, t, a] : (a, t, o) => [a, t, plane + k * o];
      if (is) {
        // Its ends are mitred: out round a corner that stands free, in where a wall is met.
        const free = (at: number) => { const [cx, cz] = cell(p, at); return !solid(cx, h, cz); }, a = free(s - 1) ? -1 : 0, b = free(to) ? 1 : 0;
        const long = Math.max(1, Math.round((to - s) / 1.5));
        for (let q = 0; q < long; q++) {
          const ring = (u: number) => [...is.map(([o, up]) => face(u === 0 ? s + a * o : u === long ? to + b * o : s + ((to - s) * u) / long, h + up, o)), face(u === 0 ? s : u === long ? to : s + ((to - s) * u) / long, h + 1, -0.02)];
          m.loft('carved', [ring(q), ring(q + 1)], dim(tone(face((s + to) / 2, h + 0.5, 0), side), 0.96 + 0.1 * dice(p, h, s, q)), { inside: () => face((s + to) / 2, h + 0.5, -0.4) });
        }
      } else courses(m, face, s, to, h, h + 1, (at) => tone(at, side), { seed: p * 17 + i * 3 + k * 5, stuff });
      s = to - 1;
    }
  }
  // Floors and ceilings, in slabs of one to four blocks.
  for (const up of [1, -1] as const) for (let h = plan.h0; h < h1; h++) {
    const side: Side = [0, up, 0], open = new Set<number>(), key = (x: number, z: number) => (x - plan.x0) + (z - plan.z0) * plan.nx;
    for (let z = plan.z0; z < z1; z++) for (let x = plan.x0; x < x1; x++) if (bare(x, h, z, side)) open.add(key(x, z));
    for (let z = plan.z0; z < z1; z++) for (let x = plan.x0; x < x1; x++) {
      if (!open.has(key(x, z))) continue;
      const q = dice(x, h, z, up), w = q < 0.6 && x + 1 < x1 && open.has(key(x + 1, z)) ? 2 : 1, d = dice(z, h, x, up) < 0.45 && z + 1 < z1 && open.has(key(x, z + 1)) && (w === 1 || open.has(key(x + 1, z + 1))) ? 2 : 1;
      for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) open.delete(key(x + a, z + b));
      const plane = h + (up > 0 ? 1 : 0), face: Face = (s, t, o) => [s, plane + up * o, t], mid: P3 = [x + w / 2, plane, z + d / 2], laid = up > 0 ? paving(mid) : null;
      m.stone(face, x, x + w, z, z + d, { stuff: laid?.stuff ?? (up > 0 ? 'floor' : stuff), proud: up > 0 ? 0.004 + 0.012 * q : 0.03 * q, bevel: 0.02 + 0.02 * q, knock: dice(x, z, h, 3) < 0.12 ? Math.floor(q * 3.99) + 0.3 : -1, tone: dim(laid?.tone ?? tone(mid, side), 0.9 + 0.2 * dice(z, x, h, 5)) });
    }
  }
}

// ---------------------------------------------------------------------------------------------- the light that lies in it

export interface Lamp { at: P3; color: Tone; reach: number }
export interface Light { lamps: readonly Lamp[]; solid: (x: number, h: number, z: number) => boolean; /** Over this height a free line of sight is the sky's. */ sky: number }
/** Ways out from a corner, evenly over a ball. */
const WAYS: readonly P3[] = Array.from({ length: 40 }, (_, k) => { const y = 1 - (2 * k + 1) / 40, r = Math.sqrt(1 - y * y), a = k * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
/** Never more than a block at a stride once it is out: a roof is one block thick. */
const WALK = [0.5, 1, 1.6, 2.4, 3.3, 4.2, 5.1, 6, 6.9, 7.8, 8.7, 9.6, 10.5, 12];

/**
 * How the blocks shade a place that looks along `n`, and what its lamps lay on it: `open` 0 to 1, how much of the room it sees; `sky` how
 * much daylight; and the lamps' own light. Seen once, by the mason, so it costs a frame nothing.
 */
export function lightAt({ lamps, solid, sky }: Light, p: P3, n: P3) {
  const at: P3 = [p[0] + n[0] * 0.12, p[1] + n[1] * 0.12, p[2] + n[2] * 0.12], hit = (q: P3) => solid(Math.floor(q[0]), Math.floor(q[1]), Math.floor(q[2]));
  let open = 0, all = 0, day = 0;
  for (const w of WAYS) {
    const c = dot(w, n);
    if (c < 0.12) continue;
    all += c;
    let far = 1, free = true;
    for (const s of WALK) if (hit([at[0] + w[0] * s, at[1] + w[1] * s, at[2] + w[2] * s])) { far = s < 7 ? s / 7 : 1; free = false; break; }
    open += c * (free ? 1 : 0.15 + 0.85 * far);
    if (free && w[1] > 0.1 && at[1] + w[1] * 12 > sky) day += c;
  }
  let r = 0, g = 0, b = 0;
  for (const l of lamps) {
    const to = sub(l.at, at), far = Math.hypot(...to);
    if (far > l.reach) continue;
    const c = 0.35 + 0.65 * Math.max(0, dot(to, n) / (far || 1));
    let seen = 1;
    for (let s = 0.6; s < far - 0.5; s += 0.6) if (hit(lerp3(at, l.at, s / far))) { seen = 0.12; break; }
    const k = (c * seen * (1 - far / l.reach) ** 2) / (0.35 + far * 0.35);
    r += l.color[0] * k; g += l.color[1] * k; b += l.color[2] * k;
  }
  return { open: open / all, day: day / all, lamps: [r, g, b] as Tone };
}
