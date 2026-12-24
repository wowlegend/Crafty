// grow.ts: what a cave has grown on its rock in the time it has stood, worked out off the page: stone that hangs and stands where water
// drips, pillars of it, fallen rock, roots at the mouth, fungi, the threads of glow-worms, and still water on the low floor.
//
// Nothing of it is solid. So what is great stands close by a wall, and what hangs over the open floor ends over the head of whoever walks
// there. Each piece holds on to a cell of rock, and is left out once that is dug away. They all throw the same dice, one after another: a piece
// that is left out throws its own all the same, or every piece after it would stand somewhere else, and `roots` would tell of other rock.
import { REACH } from '../../world/caves/light.ts';
import { diceOf, fungiOf, glowOf, lampOf, offVeins, rockAlong, rootOf, type Fungus } from '../../world/caves/growth.ts';
import { floorAt, insideOf, outOf } from '../../world/caves/shape.ts';
import type { Cave } from '../../world/caves/where.ts';
import type { Glow } from '../../world/caves/light.ts';
import type { Point, Triple } from '../../types/place.ts';
import { Skin } from './skin.ts';

/** What a corner's light and its colour are written as shares of. */
export const LIT_FULL = 4, TONE_FULL = 1.5;
/** How many numbers a thread of glow-worms is told in: where it hangs, how long it is, how bright, and its dice. */
export const THREAD = 6;
/** A cell of the map of the roof's lights, metres, and its side in cells. */
export const STAR_M = 0.7, STARS = 48;

/** `own` is what its stuff is laid by. On a fungus: how much it shines, how far out on its cap (under it 2 more, and -1 its stem), and where
 *  round it. On a log: metres round it, metres along it, and 1 where it was sawn, with its dice over that. */
export interface Shape { position: Float32Array; normal: Int8Array; tone: Uint8Array; lit: Uint8Array; own: Float32Array | null; index: Uint32Array;
  /** What stands in each part of the cave, for only the parts that can be seen are drawn: how many corners of `index` are its, one part's after another's, and the ball
   *  round them (x, y, z, r). */
  parts: number[]; balls: number[] }
/** A cave's parts: the way in, its gallery, the way on, and its hall. */
export const PARTS = 4;
/** Which of them a point of its line is in. A room's part begins and ends a little way into the ways that lead there. */
export const partAt = (cave: Cave, i: number) => (i < cave.gallery - 1 ? 0 : i < cave.gallery + 3 ? 1 : i < cave.hall - 3 ? 2 : 3);
/** The part a place is in. */
export function partOf(cave: Cave, x: number, z: number) {
  let best = Infinity, at = cave.roof;
  for (let i = cave.roof; i < cave.nodes.length; i++) { const d = Math.hypot(cave.nodes[i].x - x, cave.nodes[i].z - z) - cave.nodes[i].w; if (d < best) { best = d; at = i; } }
  return partAt(cave, at);
}
/** Still water: its face a little below the place it is told by, and how deep it is at each corner. */
export interface Pool { position: Float32Array; deep: Float32Array; index: Uint32Array; /** The roof over it, metres above its face. */ roof: number; /** The roof's lights over it: a cell a pixel, where in it one hangs and how bright. */ stars: Uint8Array; x0: number; z0: number }
export interface Grown {
  stone: Shape; wood: Shape; fungi: Shape; threads: Float32Array; pools: Pool[];
  /** The cell each piece holds on to, three numbers each. */
  roots: Int32Array;
}
export interface Ask { cave: Cave; /** The pieces whose rock is dug away. */ gone: readonly number[]; /** What shines of itself in there now, in the world. */ glows: readonly Glow[]; /** Finer and more. */ fine: boolean }

const TAU = Math.PI * 2;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** How high over the floor what hangs over open ground ends, metres. */
const HEAD_M = 2.75;

type Stone = 'cream' | 'ochre' | 'grey' | 'root';
const STONES: Record<Stone, Triple> = { cream: [0.84, 0.75, 0.62], ochre: [0.56, 0.42, 0.29], grey: [0.4, 0.37, 0.33], root: [0.13, 0.08, 0.045] };

export function growCave({ cave, gone, glows, fine }: Ask): Grown {
  const { nodes, roof: first, gallery, hall, mouth } = cave, stone = new Skin(), wood = new Skin(), fungi = new Skin(), threads: number[] = [], roots: number[] = [], lost = new Set(gone);
  const skies = new Map<Skin, number[]>([[stone, []], [wood, []], [fungi, []]]);
  // How far in along the way each point is, from the mouth.
  const walk = nodes.map(() => 0);
  for (let i = first + 1; i < nodes.length; i++) walk[i] = walk[i - 1] + Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].y - nodes[i - 1].y, nodes[i].z - nodes[i - 1].z);
  /** The sky's light at a place, as the land's own is there (world/caves/light.ts), near enough. */
  const skyAt = (x: number, z: number) => {
    let best = Infinity, s = 0;
    for (let i = Math.max(1, first - 2); i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      if (d < best) { best = d; s = i <= first ? 0 : mix(walk[i - 1], walk[i], t); }
    }
    return Math.max(0, 1 - (s * 1.2) / (REACH + 1)) ** 1.7;
  };
  /** Begins a piece that holds on to the rock at a cell; false where that is gone. */
  const begin = (cell: Triple, x: number, z: number, of: Skin | null) => {
    const id = roots.length / 3;
    roots.push(...cell);
    if (lost.has(id)) return false;
    if (of) { of.begin(); skies.get(of)!.push(skyAt(x, z)); }
    return true;
  };
  const into = (p: Point, n: Point): Triple => [Math.floor(p.x - n.x * 0.6), Math.floor(p.y - n.y * 0.6), Math.floor(p.z - n.z * 0.6)];
  const roofAt = (x: number, y: number, z: number) => (insideOf(cave, x, y, z) < 0.1 ? null : rockAlong(cave, { x, y, z }, { x: 0, y: 1, z: 0 }, 12));

  const roll = diceOf(cave, 2), tint = roll();
  const paintOf = (dice: number, along: (ring: number) => number): ((ring: number, k: number) => Triple) => {
    const a = STONES[dice < 0.55 + tint * 0.3 ? 'cream' : 'ochre'], b = STONES.ochre, deep = 0.7 + (dice * 7.13 % 1) * 0.5;
    return (ring) => { const k = 0.5 + 0.5 * Math.sin(along(ring) * 9 + dice * 40), r = k * k * 0.55; return [mix(a[0], b[0], r) * deep, mix(a[1], b[1], r) * deep, mix(a[2], b[2], r) * deep]; };
  };

  /** Dripstone about an upright line from `top` down to `low`: `wide(t)` its radius from its root 0 to its tip 1. */
  const drip = (x: number, z: number, root: number, tip: number, wide: (t: number) => number, sides: number, rings: number, flutes: number, dice: number, meets = false, slope: ((k: number, t: number, wide: number) => number) | null = null) => {
    const lean = (dice * 13.7 % 1) * TAU, sway = Math.min(0.12, Math.abs(tip - root) * 0.045) * (dice * 5.1 % 1), axis = (t: number): Triple => [x + Math.cos(lean) * sway * Math.sin(t * 3), mix(root, tip, t), z + Math.sin(lean) * sway * Math.sin(t * 3)];
    const long = Math.abs(tip - root), lobes = 4 + Math.floor(dice * 97) % 5, at = (r: number) => (r / rings) ** 0.85;
    stone.loft(Array.from({ length: rings + 1 }, (_, r) => {
      const t = at(r), [cx, cy, cz] = axis(t), w = wide(t) * (1 + (0.07 * Math.sin(t * long * 21 + dice * 9) + 0.05 * Math.sin(t * long * 47 + dice * 33)) * Math.min(1, t * 6) * Math.min(1, (1 - t) * 6 + 0.3));
      return Array.from({ length: sides }, (__, k): Triple => {
        const a = (k / sides) * TAU, q = w * (1 + flutes * (Math.sin(a * lobes + dice * 20 + Math.sin(t * long * 2.2 + dice * 7) * 0.9) + 0.6 * Math.sin(a * 2 + dice * 30 + t * long) + 0.45 * Math.sin(a * (lobes * 2 + 1) + dice * 50)));
        const px = cx + Math.cos(a) * q, pz = cz + Math.sin(a) * q;
        // The ends of a great one run out over the rock they stand on and hang from, however that leans.
        if (meets && insideOf(cave, px, (root + tip) / 2, pz) > 0.02) {
          const low = Math.max(0, 1 - t / 0.22), high = Math.max(0, 1 - (1 - t) / 0.26), k2 = (low + high) ** 2 * (3 - 2 * (low + high)), half = (root + tip) / 2;
          if (low > 0) return [px, mix(cy, Math.min(floorAt(cave, px, half, pz) - 0.1 + (1 - low) * 0.5, half), k2), pz];
          if (high > 0) return [px, mix(cy, Math.max((roofAt(px, half, pz)?.y ?? cy) + 0.1 - (1 - high) * 0.6, half), k2), pz];
        }
        return [px, slope ? cy + slope(k, t, q) : cy, pz];
      });
    }), paintOf(dice, (r) => at(r) * Math.abs(tip - root)), (r) => { const [cx, cy, cz] = axis(at(r)), end = r === rings ? Math.sign(root - tip) * 0.05 : 0; return [cx, cy + end, cz]; });
  };
  /** What hangs from the roof at a place, `long` metres of it, or as much as there is room for. Answers how long it became, or would have where its rock is gone. */
  const hang = (x: number, y: number, z: number, long: number): number => {
    const dice = roll(), top = roofAt(x, y, z);
    if (!top || !offVeins(cave, top, long > 0.5 ? 0.4 : -0.6)) return 0;
    const n = outOf(cave, top.x, top.y, top.z);
    if (n.y > -0.5) return 0;
    const low = floorAt(cave, x, y, z), tight = insideOf(cave, x, low + 1.2, z) < 0.5, room = top.y - low - (tight ? 0.7 : HEAD_M);
    const l = Math.min(long, room);
    if (l < 0.1) return 0;
    if (!begin(into(top, n), x, z, stone)) return l;
    const w = l * (0.07 + dice * 0.05) + 0.022, sink = 0.14 + w * 1.5, sides = w < 0.045 ? 5 : w < 0.1 ? 6 : fine ? 10 : 8, far = w * 1.7;
    const wide = (t: number) => { const d = Math.max(0, t * (l + sink) - sink); return w * ((1 - t) ** 0.8 * 0.92 + 0.07 + 1.15 * Math.exp((-d * 3.2) / (w + 0.05)) * (1 - t)); };
    // Its root runs up and down the rock with it, however that leans, so that no edge of it stands out in the air.
    const rise = Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * TAU, px = x + Math.cos(a) * far, pz = z + Math.sin(a) * far, from = top.y - Math.max(0.25, far * 1.6), y1 = insideOf(cave, px, from, pz) > 0.05 ? rockAlong(cave, { x: px, y: from, z: pz }, { x: 0, y: 1, z: 0 }, far * 6)?.y : from;
      return Math.min(far * 3, (y1 ?? top.y + far * 3) - top.y);
    });
    drip(x, z, top.y + sink, top.y - l, wide, sides, l < 0.3 ? 4 : l < 0.9 ? 6 : fine ? 10 : 8, w > 0.09 ? 0.1 : 0.05, dice, false, (k, t, q) => { const d = Math.max(0, t * (l + sink) - sink); return rise[k] * (q / far) * Math.exp(-d / (far * 1.1)); });
    return l;
  };
  /** What the drops have built up on the floor at a place. */
  const stand = (x: number, y: number, z: number, high: number) => {
    const dice = roll(), low = floorAt(cave, x, y, z), p = { x, y: low, z };
    if (insideOf(cave, x, y, z) < 0.1 || !offVeins(cave, p, 0.9) || insideOf(cave, x, low + 0.6, z) < 0.05) return;
    // Out on the open floor there is none: feet have been there.
    if (insideOf(cave, x, low + 1, z) > 0.75) return;
    const l = high;
    if (!begin([Math.floor(x), Math.floor(low - 0.5), Math.floor(z)], x, z, stone)) return;
    const w = l * (0.17 + dice * 0.07) + 0.07, sink = 0.14;
    const wide = (t: number) => { const d = Math.max(0, t * (l + sink) - sink); return w * (Math.sqrt(Math.max(0, 1 - t ** 3.2)) * mix(1, 0.62, t) + 0.8 * Math.exp((-d * 3) / (w + 0.02)) * (1 - t)); };
    drip(x, z, low - sink, low + l, wide, w < 0.12 ? 7 : fine ? 12 : 9, l < 0.5 ? 6 : 10, 0.07, dice);
  };
  /** A pillar where the two have met, half in the wall. */
  const pillar = (i: number, bearing: number, w: number) => {
    const n = nodes[i], low0 = floorAt(cave, n.x, n.y + 1.6, n.z), at = rockAlong(cave, { x: n.x, y: low0 + 1.3, z: n.z }, { x: Math.cos(bearing), y: 0, z: Math.sin(bearing) }), dice = roll();
    if (!at || !offVeins(cave, at, 1.1 + w)) return false;
    if (nodes.some((q, k) => k !== i && Math.abs(k - i) > 1 && q.w < 3.4 && Math.hypot(q.x - at.x, q.z - at.z) < q.w + w + 0.8)) return false;
    const out = outOf(cave, at.x, at.y, at.z), l = Math.hypot(out.x, out.z) || 1, x = at.x + (out.x / l) * (w * 0.8 + 0.35), z = at.z + (out.z / l) * (w * 0.8 + 0.35);
    const low = floorAt(cave, x, at.y, z), top = roofAt(x, at.y, z);
    if (!top || top.y - low < 1.6 || fungiOf(cave).some((f) => Math.hypot(f.x - x, f.z - z) < w + 0.35 + f.tall * 0.4)) return false;
    if (!begin(into(at, out), x, z, stone)) return true;
    const h = top.y - low, waist = 0.42 + dice * 0.2, narrow = 0.4 + dice * 0.2;
    drip(x, z, low - 0.25, top.y + 0.3, (t) => w * (narrow + (1 - narrow) * Math.abs((t - waist) / (t < waist ? waist : 1 - waist)) ** 1.9 + 0.6 * Math.exp(-t * h * 2.4) + 0.9 * Math.exp((t - 1) * h * 1.5)), fine ? 24 : 14, fine ? 24 : 14, 0.085, dice, true);
    return true;
  };
  /** A rock that came down once: a lump split along a dozen planes. */
  const fallen = (x: number, y: number, z: number, size: number) => {
    const dice = roll(), low = floorAt(cave, x, y, z), throwOf = diceOf(cave, 5000 + Math.floor(dice * 1e6));
    if (insideOf(cave, x, y, z) < 0.1 || !offVeins(cave, { x, y: low, z }, 0.7) || !begin([Math.floor(x), Math.floor(low - 0.5), Math.floor(z)], x, z, stone)) return;
    const planes = Array.from({ length: 11 }, () => { const u = throwOf() * 2 - 1, a = throwOf() * TAU, w = Math.sqrt(1 - u * u); return [Math.cos(a) * w, u, Math.sin(a) * w, 0.62 + throwOf() * 0.4] as const; });
    const flat = 0.6 + throwOf() * 0.3, k0 = 0.62 + dice * 0.5, grey = STONES.grey;
    stone.lump([x, low + size * flat * 0.22, z], fine ? 14 : 9, fine ? 9 : 6, (dx, dy, dz) => {
      let r = 1.15, n: Triple = [dx, dy, dz];
      for (const [px, py, pz, d] of planes) { const q = px * dx + py * dy + pz * dz; if (q > 0.01 && d / q < r) { r = d / q; n = [px, py, pz]; } }
      return [r * size * 0.62, n];
    }, flat, [grey[0] * k0, grey[1] * k0, grey[2] * k0]);
  };
  /** A root that has come through the roof. */
  const root = (x: number, y: number, z: number, long: number) => {
    const dice = roll(), top = roofAt(x, y, z);
    if (!top) return;
    const low = floorAt(cave, x, y, z), l = Math.min(long, top.y - low - HEAD_M + 0.4);
    if (l < 0.15 || !begin(into(top, { x: 0, y: -1, z: 0 }), x, z, stone)) return;
    const w = 0.012 + dice * 0.018, rings = 8, a = dice * TAU * 3, tone = STONES.root;
    const at = (t: number): Triple => [x + Math.sin(t * 4 + a) * 0.1 * l * t + Math.cos(a) * 0.18 * l * t, top.y + 0.12 - t * (l + 0.12), z + Math.cos(t * 5 + a * 2) * 0.1 * l * t + Math.sin(a) * 0.18 * l * t];
    stone.loft(Array.from({ length: rings + 1 }, (_, r) => { const t = r / rings, [cx, cy, cz] = at(t), q = w * (1 - t * 0.85); return Array.from({ length: 4 }, (__, k): Triple => [cx + Math.cos(k * 1.571) * q, cy, cz + Math.sin(k * 1.571) * q]); }), () => tone, (r) => at(r / rings));
  };

  // ---------------------------------------------------------------------------------------------- where all of it is
  /** Along a crack in the roof the water comes through, and what hangs there hangs in a row, longest where the most of it falls. */
  const crack = (x: number, y: number, z: number, count: number, long: number) => {
    const a = roll() * TAU, at = roll() * 9, wide = 0.6 + roll() * 0.7;
    for (let k = 0; k < count; k++) {
      const s = k * 0.27 * wide, q = 0.12 + 0.88 * Math.abs(Math.sin(k * 0.55 + at)) ** 2.2 * (0.55 + roll() * 0.45), px = x + Math.cos(a + Math.sin(s) * 0.4) * s + (roll() - 0.5) * 0.22, pz = z + Math.sin(a + Math.sin(s) * 0.4) * s + (roll() - 0.5) * 0.22;
      const l = hang(px, y, pz, long * q);
      if (l > 0.45) stand(px + (roll() - 0.5) * 0.12, y, pz + (roll() - 0.5) * 0.12, l * (0.35 + roll() * 0.5));
    }
  };
  const round = (i: number, share: number): Triple => { const n = nodes[i], a = roll() * TAU, r = n.w * share; return [n.x + Math.cos(a) * r, n.y + 1.5, n.z + Math.sin(a) * r]; };
  const rooms: readonly (readonly [node: number, pillars: number, cracks: number, rocks: number])[] = [[gallery, 4, 11, 12], [hall - 1, 5, 13, 16], [hall, 5, 13, 16]];
  for (const [i, pillars, cracks, rocks] of rooms) {
    const n = nodes[i], begun = roll() * TAU;
    for (let k = 0, stood = 0; k < pillars * 3 && stood < pillars; k++) if (pillar(i, begun + k * 2.4, mix(0.3, 0.62, roll()) * (i === gallery ? 0.75 : 1))) stood++;
    for (let k = 0; k < cracks; k++) { const [x, y, z] = round(i, Math.sqrt(roll()) * 0.9); crack(x, y, z, 7 + Math.floor(roll() * 8), n.h * mix(0.22, 0.42, roll())); }
    for (let k = 0; k < rocks; k++) { const [x, y, z] = round(i, 0.82 + roll() * 0.14); fallen(x, y, z, 0.16 + roll() ** 2 * 0.6); }
    for (let k = 0; k < rocks; k++) { const [x, y, z] = round(i, 0.86 + roll() * 0.1); stand(x, y, z, 0.25 + roll() ** 2 * 1.2); }
  }
  for (let i = first + 1; i < hall - 2; i++) {
    if (Math.abs(i - gallery) < 2) continue;
    // The timbers stand at every other point (missions/caves/CavesView.tsx): between them.
    const a = nodes[i], b = nodes[i + 1], t = (i - first) & 1 ? 0.1 : 0.55, x = mix(a.x, b.x, t), z = mix(a.z, b.z, t), y = mix(a.y, b.y, t) + 1.5;
    if (i < first + 4) for (let k = 0; k < 9; k++) root(x + (roll() - 0.5) * a.w * 1.5, y, z + (roll() - 0.5) * a.w * 1.5, 0.3 + roll() * 1.1);
    else for (let k = 0; k < 2; k++) crack(x + (roll() - 0.5) * a.w, y, z + (roll() - 0.5) * a.w, 5, 1.1);
    for (let k = 0; k < 3; k++) { const q = roll() * TAU; fallen(x + Math.cos(q) * a.w * 0.85, y, z + Math.sin(q) * a.w * 0.85, 0.1 + roll() ** 2 * 0.3); }
  }

  // ---------------------------------------------------------------------------------------------- what somebody propped the way with
  /** A log from one place to another: barked, a little crooked, sawn at both ends. */
  const log = (a: Triple, b: Triple, r0: number, r1: number, dice: number) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), u = d.map((q) => q / l), side = Math.abs(u[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0];
    const e = [u[1] * side[2] - u[2] * side[1], u[2] * side[0] - u[0] * side[2], u[0] * side[1] - u[1] * side[0]], el = Math.hypot(...e), f = e.map((q) => q / el), g = [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]];
    const at = (t: number, x: number, y: number): Triple => [a[0] + d[0] * t + f[0] * x + g[0] * y, a[1] + d[1] * t + f[1] * x + g[1] * y, a[2] + d[2] * t + f[2] * x + g[2] * y], bend = (t: number) => Math.sin(t * Math.PI) * 0.035 * Math.sin(dice * 50) + Math.sin(t * 7 + dice * 20) * 0.012;
    const sides = fine ? 12 : 8, rings = [[0, 0.02], [0, 1], [0.01, 1.02], ...[0.2, 0.4, 0.6, 0.8].map((t) => [t, 1]), [0.99, 1.02], [1, 1], [1, 0.02]];
    wood.loft(rings.map(([t, w]) => Array.from({ length: sides }, (_, k): Triple => { const q = (k / sides) * TAU, r = mix(r0, r1, t) * w * (1 + 0.06 * Math.sin(q * 3 + dice * 30) + 0.05 * Math.sin(q * 2 + t * 5 + dice * 11)); return at(t, bend(t) + Math.cos(q) * r, Math.sin(q) * r); })),
      (r, k) => [Math.abs(k / sides - 0.5) * TAU * r0, rings[r][0] * l + dice * 7, (r < 1 || r > rings.length - 2 ? 1 : 0) + dice * 0.5], (r) => at(rings[r][0] + (r < 2 ? 0.05 : r > rings.length - 3 ? -0.05 : 0), bend(rings[r][0]), 0));
  };
  for (let i = first; i < hall - 1; i += 2) {
    const n = nodes[i], b = nodes[i + 1];
    if (n.w > 3.2) continue; // the rooms stand by themselves
    const dx = b.x - n.x, dz = b.z - n.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, off = n.w * 0.8, dice = roll(), feet = [-1, 1].map((s) => floorAt(cave, n.x - uz * off * s, n.y + 1.6, n.z + ux * off * s)), top = Math.max(...feet) + n.h * 0.74;
    const post = (s: number, y: number, inward = 0, on = 0): Triple => [n.x - uz * (off - inward) * s + ux * on, y, n.z + ux * (off - inward) * s + uz * on];
    const put = begin([Math.floor(n.x - uz * off), Math.floor(feet[1] - 0.6), Math.floor(n.z + ux * off)], n.x, n.z, wood) ? log : () => {};
    [-1, 1].forEach((s, k) => {
      put(post(s, feet[k] - 0.35, (roll() - 0.5) * 0.16, (roll() - 0.5) * 0.2), post(s, top + 0.02, 0.05), 0.17, 0.145, roll());
      put(post(s, top - 0.75, 0.04), post(s, top - 0.02, 0.72), 0.075, 0.07, roll()); // a brace in each corner
    });
    put([n.x + uz * (off + 0.55) , top + 0.16, n.z - ux * (off + 0.55)], [n.x - uz * (off + 0.55), top + 0.13 + (dice - 0.5) * 0.1, n.z + ux * (off + 0.55)], 0.17, 0.15, dice);
    // Poles over it, that hold the loose rock up.
    for (let k = 0; k < 5; k++) { const side = mix(-off, off, (k + 0.3 + roll() * 0.4) / 5), a = 0.5 + roll() * 0.45, c = 0.5 + roll() * 0.5; put([n.x - uz * side - ux * a, top + 0.34 + roll() * 0.05, n.z + ux * side - uz * a], [n.x - uz * (side + (roll() - 0.5) * 0.3) + ux * c, top + 0.34 + roll() * 0.08, n.z + ux * (side + (roll() - 0.5) * 0.3) + uz * c], 0.05 + roll() * 0.03, 0.045 + roll() * 0.02, roll()); }
  }

  // ---------------------------------------------------------------------------------------------- the fungi
  /** One, from its foot: `r` its cap's half width, leaning `out`. What it is painted with: how much it shines, how far out on the cap, and round it. */
  const shroom = (foot: Triple, tall: number, r: number, out: readonly [number, number], dice: number, low: boolean) => {
    const sides = low ? (fine ? 9 : 6) : fine ? 20 : 12, bend = tall * (0.12 + dice * 0.2), bell = 0.35 + (dice * 11.3 % 1) * 0.5;
    const axis = (t: number): Triple => [foot[0] + out[0] * bend * t * t, foot[1] + tall * t, foot[2] + out[1] * bend * t * t], thin = r * 0.13 + 0.006;
    const stem = low ? 2 : 6;
    fungi.loft(Array.from({ length: stem + 1 }, (_, q) => { const t = q / stem, [x, y, z] = axis(t), w = thin * (1.5 - 1.1 * Math.sin(Math.min(1, t * 1.25) * 1.5) + 0.45 * t); return Array.from({ length: low ? 4 : 7 }, (__, k): Triple => { const a = (k / (low ? 4 : 7)) * TAU; return [x + Math.cos(a) * w, y - (q ? 0 : 0.08), z + Math.sin(a) * w]; }); }), (q) => [0.02 + 0.3 * (q / stem) ** 3, -1, 0], (q) => axis(q / stem));
    // The cap, from its middle over its edge and in under it.
    const [tx, ty, tz] = axis(1), tilt = Math.atan2(bend * 2, tall) * 0.8, c = Math.cos(tilt), s = Math.sin(tilt);
    const tiny = tall < 0.16, over = tiny ? [[0.02, 1], [0.66, 0.66], [1, 0], [0.1, 0.2]] : low ? [[0.02, 1], [0.5, 0.82], [0.85, 0.36], [1, 0], [0.7, 0.05], [0.08, 0.22]] : [[0.02, 1], [0.32, 0.93], [0.62, 0.7], [0.86, 0.34], [1, 0], [0.97, -0.07], [0.7, 0.06], [0.36, 0.17], [0.1, 0.24]], edge = tiny ? 2 : low ? 3 : 4;
    const place = (x: number, y: number, z: number): Triple => { const q = x * out[0] + z * out[1], u = q * c + y * s, h = y * c - q * s; return [tx + x + out[0] * (u - q), ty + h, tz + z + out[1] * (u - q)]; };
    fungi.loft(over.map(([w, h], q) => Array.from({ length: sides }, (_, k): Triple => { const a = (k / sides) * TAU, wave = 1 + 0.05 * Math.sin(a * 3 + dice * 40) * w; return place(Math.cos(a) * r * w * wave, (h * bell + (q > 1 ? 0.035 * Math.sin(a * 4 + dice * 70) : 0)) * r, Math.sin(a) * r * w * wave); })),
      (q, k) => [q > edge ? 1 : over[q][0], q > edge ? 2 + over[q][0] : over[q][0], Math.abs((k / sides) * 2 - 1)], (q) => place(0, r * (q > edge ? 0.55 : q === edge ? 0.1 : 0.05) * bell, 0));
  };
  const tufts = fungiOf(cave), tuft = (f: Fungus) => {
    if (!begin(rootOf(f), f.x, f.z, fungi)) return;
    const throwOf = diceOf({ id: cave.id, salt: cave.salt }, 100 + f.seed), out: [number, number] = [f.n.x / (Math.hypot(f.n.x, f.n.z) || 1), f.n.z / (Math.hypot(f.n.x, f.n.z) || 1)];
    if (f.shelf) {
      // Shelves one over another, half in the wall.
      const n = 3 + Math.floor(throwOf() * 4);
      for (let k = 0; k < n; k++) {
        const r = (0.12 + throwOf() * 0.2) * (0.7 + f.tall), up = (k - n / 2) * 0.24 + throwOf() * 0.1, side = (throwOf() - 0.5) * 0.7, at = rockAlong(cave, { x: f.x + out[0] * 0.7 - out[1] * side, y: f.y + up, z: f.z + out[1] * 0.7 + out[0] * side }, { x: -out[0], y: 0, z: -out[1] }, 2);
        if (at) shroom([at.x + out[0] * 0.02, at.y - r * 0.3, at.z + out[1] * 0.02], r * 0.3, r, [out[0] * 0.01, out[1] * 0.01], throwOf(), !fine);
      }
      return;
    }
    shroom([f.x, f.y - 0.04, f.z], f.tall, f.tall * (0.3 + throwOf() * 0.13), out, throwOf(), false);
    const n = 5 + Math.floor(throwOf() * 5) + (f.tall > 1 ? 4 : 0);
    for (let k = 0; k < n; k++) {
      const a = throwOf() * TAU, d = (0.18 + f.tall * 0.42) * (0.35 + throwOf() * 0.75), x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d, tall = Math.max(0.07, f.tall * (0.1 + throwOf() ** 2 * 0.55)), dice = throwOf();
      if (insideOf(cave, x, f.y + 0.5, z) < 0.04) continue;
      const lean: [number, number] = [out[0] * 0.6 + Math.cos(a) * 0.6, out[1] * 0.6 + Math.sin(a) * 0.6], l = Math.hypot(...lean) || 1;
      shroom([x, floorAt(cave, x, f.y + 0.5, z) - 0.03, z], tall, tall * (0.34 + dice * 0.2), [lean[0] / l, lean[1] / l], dice, tall < 0.3 || !fine);
    }
  };
  for (const f of tufts) tuft(f);

  // ---------------------------------------------------------------------------------------------- glow-worms, and still water
  const stars: Triple[] = [], swarm = (i: number, share: number, count: number, spread: number) => {
    const [x0, y0, z0] = round(i, share);
    for (let k = 0; k < count; k++) {
      const a = roll() * TAU, r = spread * Math.sqrt(roll()) * (0.4 + 0.6 * roll()), x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r, dice = roll(), long = 0.12 + roll() ** 2 * 0.75, top = roofAt(x, y0, z);
      if (!top || outOf(cave, top.x, top.y, top.z).y > -0.5 || top.y - long - floorAt(cave, x, y0, z) < 2.2 || !begin(into(top, { x: 0, y: -1, z: 0 }), x, z, null)) continue;
      const bright = 0.35 + dice * 0.65;
      threads.push(x - mouth.x, top.y - 0.015 - mouth.y, z - mouth.z, long, bright, dice);
      stars.push([x, z, bright]);
    }
  };
  for (let k = 0; k < 7; k++) swarm(hall - (k & 1), 0.1 + roll() * 0.65, fine ? 90 : 40, 1.5 + roll() * 1.6);
  for (let k = 0; k < 3; k++) swarm(gallery, 0.1 + roll() * 0.55, fine ? 50 : 24, 1.2 + roll());

  const pools: Pool[] = [];
  for (const i of [gallery, hall]) { const p = pool(cave, i, stars); if (p) pools.push(p); }

  const done = (of: Skin) => finish(cave, of, skies.get(of)!, glows), own = (of: Skin): Shape => ({ ...done(of), own: Float32Array.from(of.c) });
  return { stone: done(stone), wood: own(wood), fungi: own(fungi), threads: Float32Array.from(threads), pools, roots: Int32Array.from(roots) };
}

/** The low part of a room's floor under water, as far as it holds any. */
function pool(cave: Cave, i: number, lights: readonly Triple[]): Pool | null {
  const n = cave.nodes[i], step = 0.42, half = Math.ceil((n.w + 1) / step), side = half * 2 + 1, floors = new Float32Array(side * side), held = (k: number) => Math.hypot((k % side) - half, Math.floor(k / side) - half) * step < n.w * 1.02;
  let from = -1;
  for (let k = 0; k < side * side; k++) {
    const x = n.x + ((k % side) - half) * step, z = n.z + (Math.floor(k / side) - half) * step;
    floors[k] = insideOf(cave, x, n.y + 1.4, z) > 0.05 ? floorAt(cave, x, n.y + 1.4, z) : n.y + 3;
    if (Math.hypot(x - n.x, z - n.z) < n.w * 0.75 && (from < 0 || floors[k] < floors[from])) from = k;
  }
  // It rises till it would run off, or till it is a hand deep.
  let wet: Uint8Array | null = null, face = 0;
  for (let up = 0.05; up < 0.24; up += 0.015) {
    const level = floors[from] + up, seen = new Uint8Array(side * side), next = [from];
    let runs = false;
    seen[from] = 1;
    while (next.length && !runs) {
      const k = next.pop()!, x = k % side;
      if (!held(k)) runs = true;
      for (const [j, ok] of [[k - 1, x > 0], [k + 1, x < side - 1], [k - side, k >= side], [k + side, k < side * (side - 1)]] as const) if (ok && !seen[j] && floors[j] < level) { seen[j] = 1; next.push(j); }
    }
    if (runs) break;
    wet = seen; face = level;
  }
  if (!wet || wet.reduce((a, b) => a + b, 0) < 14) return null;
  const position: number[] = [], deep: number[] = [], index: number[] = [], at = new Int32Array(side * side).fill(-1), corner = (k: number) => {
    if (at[k] < 0) { at[k] = deep.length; position.push(n.x + ((k % side) - half) * step - cave.mouth.x, face - cave.mouth.y, n.z + (Math.floor(k / side) - half) * step - cave.mouth.z); deep.push(face - floors[k]); }
    return at[k];
  };
  for (let k = 0; k < side * (side - 1); k++) if (k % side < side - 1 && (wet[k] || wet[k + 1] || wet[k + side] || wet[k + side + 1])) { const a = corner(k), b = corner(k + 1), c = corner(k + side), d = corner(k + side + 1); index.push(a, c, b, b, c, d); }
  const x0 = n.x - (STARS * STAR_M) / 2, z0 = n.z - (STARS * STAR_M) / 2, stars = new Uint8Array(STARS * STARS * 4);
  for (const [x, z, bright] of lights) {
    const u = (x - x0) / STAR_M, v = (z - z0) / STAR_M, k = (Math.floor(v) * STARS + Math.floor(u)) * 4;
    if (u >= 0 && v >= 0 && u < STARS && v < STARS && stars[k + 2] < bright * 255) { stars[k] = (u % 1) * 255; stars[k + 1] = (v % 1) * 255; stars[k + 2] = bright * 255; stars[k + 3] = 255; }
  }
  const roof = rockAlong(cave, { x: n.x, y: face + 1.5, z: n.z }, { x: 0, y: 1, z: 0 });
  return { position: Float32Array.from(position), deep: Float32Array.from(deep), index: Uint32Array.from(index), roof: (roof ? roof.y : face + n.h) - face, stars, x0: x0 - cave.mouth.x, z0: z0 - cave.mouth.z };
}

/** The shape as it is drawn: about the cave's mouth, each corner with how open it stands to the air and the light that falls on it there. */
function finish(cave: Cave, of: Skin, skies: readonly number[], glows: readonly Glow[]): Shape {
  const count = of.p.length / 3, position = new Float32Array(count * 3), normal = new Int8Array(count * 4), tone = new Uint8Array(count * 4), lit = new Uint8Array(count * 4), { mouth } = cave;
  let piece = -1;
  for (let v = 0; v < count; v++) {
    while (piece + 1 < of.pieces.length && of.pieces[piece + 1] <= v) piece++;
    const o = v * 3, q = v * 4, x = of.p[o], y = of.p[o + 1], z = of.p[o + 2], nx = of.n[o], ny = of.n[o + 1], nz = of.n[o + 2];
    position[o] = x - mouth.x; position[o + 1] = y - mouth.y; position[o + 2] = z - mouth.z;
    normal[q] = nx * 127; normal[q + 1] = ny * 127; normal[q + 2] = nz * 127;
    for (let k = 0; k < 3; k++) tone[q + k] = Math.min(255, Math.max(0, (of.c[o + k] / TONE_FULL) * 255));
    tone[q + 3] = Math.min(1, Math.max(0.08, 0.12 + insideOf(cave, x + nx * 0.4, y + ny * 0.4, z + nz * 0.4) * 1.35)) * 255;
    let r = 0, g = 0, b = 0;
    for (const s of glows) {
      const dx = s.x - x, dy = s.y - y, dz = s.z - z, d2 = dx * dx + dy * dy + dz * dz, r2 = s.r * s.r;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2) || 1, edge = 1 - d2 / r2, k = (edge * edge * Math.max(0, 0.42 + 0.58 * ((dx * nx + dy * ny + dz * nz) / d))) / (1 + d2 * 0.3);
      r += s.colour[0] * k; g += s.colour[1] * k; b += s.colour[2] * k;
    }
    lit[q] = Math.min(255, (r / LIT_FULL) * 255); lit[q + 1] = Math.min(255, (g / LIT_FULL) * 255); lit[q + 2] = Math.min(255, (b / LIT_FULL) * 255);
    lit[q + 3] = (skies[piece] ?? 0) * 255;
  }
  // Its faces, each part of the cave's together.
  const where = of.pieces.map((v) => partOf(cave, of.p[v * 3], of.p[v * 3 + 2])), index = new Uint32Array(of.i.length), parts: number[] = [], balls: number[] = [], pieceOf = new Uint32Array(count);
  for (let k = 0; k < of.pieces.length; k++) pieceOf.fill(k, of.pieces[k], of.pieces[k + 1] ?? count);
  let at = 0;
  for (let part = 0; part < PARTS; part++) {
    const from = at, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < of.i.length; i += 3) {
      if (where[pieceOf[of.i[i]]] !== part) continue;
      for (let k = 0; k < 3; k++) { const v = of.i[i + k]; index[at++] = v; for (let a = 0; a < 3; a++) { const q = position[v * 3 + a]; if (q < low[a]) low[a] = q; if (q > high[a]) high[a] = q; } }
    }
    parts.push(at - from);
    balls.push(...(at > from ? [0, 1, 2].map((a) => (low[a] + high[a]) / 2) : [0, 0, 0]), at > from ? Math.hypot(...low.map((q, a) => high[a] - q)) / 2 : 0);
  }
  return { position, normal, tone, lit, own: null, index, parts, balls };
}

/** What shines in a cave of itself, in the world: its fungi that still stand; `ore` is added by whoever knows which of it is left. */
export const fungusLamps = (cave: Cave, stands: (cell: Triple) => boolean): Glow[] => fungiOf(cave).filter((f) => stands(rootOf(f))).map((f) => {
  const { k, ...at } = lampOf(f), c = glowOf(cave.tier);
  return { ...at, colour: [c[0] * k, c[1] * k, c[2] * k], r: 8 };
});
