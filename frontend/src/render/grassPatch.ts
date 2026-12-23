// The grass patch and which copies of it are drawn. A patch is PATCH metres square of blades standing in tufts; the
// field is copies of it on a world grid, each drawn at one of the levels below by how near it is. A nearer level holds
// more blades, cut into more pieces; blade i stands in the same place at every level, so as the camera walks a blade
// only narrows, widens or sinks away and never jumps. Pure: render/grassNodeMaterial.ts reads the attributes.

import type { Frustum } from 'three';
import type { CoverMap } from './coverMap.ts';

export const PATCH = 4;
/** How many places of the player's wake still press the grass, besides the bodies in it (game/grassBend.ts). */
export const WAKE = 3;

/** The levels: from `from` metres (a patch's nearest point) a blade has `cuts` segments. */
export const LEVELS = Object.freeze([
  { from: 0, cuts: 4 }, { from: 3, cuts: 3 }, { from: 7, cuts: 2 }, { from: 12, cuts: 2 }, { from: 19, cuts: 1 }, { from: 28, cuts: 1 }, { from: 42, cuts: 1 },
]);

/** How fast the blades thin with distance: a little faster than they shrink on screen, each widening for the rest. */
export const THIN = 1.68;
/** The share of a patch's blades standing `d` metres away: all of them inside `near`, then as the blades' size on screen falls. */
export function bladeShare(d: number, near: number) {
  return d <= near ? 1 : Math.pow(near / d, THIN);
}

/** Tuft centres on a jittered grid this far apart, metres, and how far a blade is drawn toward its tuft's centre. */
const TUFT = 0.5;
const GATHER = 0.18;

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The patch's blades: per blade its foot (x, z in metres), its offset from its tuft's centre, its tuft's number in
 * [0, 1) and its own. They follow the R2 low-discrepancy sequence, so any first k of them are spread evenly.
 */
export function patchBlades(count: number, seed = 7) {
  const rnd = mulberry(seed);
  const side = Math.round(PATCH / TUFT), step = PATCH / side;
  const tufts: [x: number, z: number, own: number][] = [];
  for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) tufts.push([(x + 0.12 + 0.76 * rnd()) * step, (z + 0.12 + 0.76 * rnd()) * step, rnd()]);
  const foot = new Float32Array(count * 4), hash = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = ((0.5 + 0.7548776662466927 * (i + 1)) % 1) * PATCH, z = ((0.5 + 0.5698402909980532 * (i + 1)) % 1) * PATCH;
    let best = tufts[0], near = Infinity;
    const gx = Math.floor(x / step), gz = Math.floor(z / step);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const t = tufts[((gz + dz + side) % side) * side + ((gx + dx + side) % side)];
        // Across the patch's edge the tuft is the wrapped one's, a patch over.
        const tx = t[0] + (gx + dx < 0 ? -PATCH : gx + dx >= side ? PATCH : 0), tz = t[1] + (gz + dz < 0 ? -PATCH : gz + dz >= side ? PATCH : 0);
        const d = (tx - x) ** 2 + (tz - z) ** 2;
        if (d < near) { near = d; best = [tx, tz, t[2]]; }
      }
    }
    const ox = (x - best[0]) * (1 - GATHER), oz = (z - best[1]) * (1 - GATHER);
    foot.set([best[0] + ox, best[1] + oz, ox, oz], i * 4);
    hash.set([best[2], rnd()], i * 2);
  }
  return { foot, hash };
}

/**
 * One level's geometry over the first `count` blades: `position` is (side -1..1, t 0..1 up the blade, the blade's rank
 * 0..1 among `total`), with each blade's foot and hashes repeated on its vertices.
 */
export function patchGeometry(blades: ReturnType<typeof patchBlades>, count: number, cuts: number, total: number) {
  const verts = cuts * 2 + 1;
  const position = new Float32Array(count * verts * 3), foot = new Float32Array(count * verts * 4), hash = new Float32Array(count * verts * 2);
  const index = new Uint32Array(count * (cuts * 2 - 1) * 3);
  let v = 0, k = 0;
  for (let i = 0; i < count; i++) {
    const base = v;
    const rank = (i + 0.5) / total;
    const put = (side: number, t: number) => {
      position.set([side, t, rank], v * 3);
      foot.set(blades.foot.subarray(i * 4, i * 4 + 4), v * 4);
      hash.set(blades.hash.subarray(i * 2, i * 2 + 2), v * 2);
      v++;
    };
    // The cuts crowd toward the tip, where the blade bends most.
    for (let c = 0; c < cuts; c++) { const t = Math.pow(c / cuts, 0.85); put(-1, t); put(1, t); }
    put(0, 1);
    for (let c = 0; c < cuts - 1; c++) { const a = base + c * 2; index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k); k += 6; }
    const a = base + (cuts - 1) * 2;
    index.set([a, a + 1, a + 2], k);
    k += 3;
  }
  return { position, foot, hash, index };
}

/** The blades a level holds: what its nearest patch may need. */
export function levelBlades(level: number, total: number, near: number) {
  return Math.max(1, Math.ceil(total * bladeShare(LEVELS[level].from, near)));
}

/** The level of a patch whose nearest point is `d` metres away. */
export function levelAt(d: number) {
  let l = 0;
  while (l + 1 < LEVELS.length && d >= LEVELS[l + 1].from) l++;
  return l;
}

/**
 * The patches to draw, written into `out` (one Float32Array of x0, z0 a level) with their counts in `counts`: every grid
 * square within `end` metres of (x, z) that holds grass (`map`, render/coverMap.ts) and that no plane of `frustum` rules out.
 */
export function choosePatches({ x, z, end, frustum, map, out, counts }: {
  x: number; z: number; end: number; frustum: Pick<Frustum, 'planes'>; map: Pick<CoverMap, 'square' | 'low' | 'high'>; out: readonly Float32Array[]; counts: Int32Array;
}) {
  counts.fill(0);
  const x1 = Math.floor((x - end) / PATCH), x2 = Math.floor((x + end) / PATCH);
  const z1 = Math.floor((z - end) / PATCH), z2 = Math.floor((z + end) / PATCH);
  for (let gz = z1; gz <= z2; gz++) {
    for (let gx = x1; gx <= x2; gx++) {
      const px = gx * PATCH, pz = gz * PATCH;
      const dx = Math.max(px - x, 0, x - px - PATCH), dz = Math.max(pz - z, 0, z - pz - PATCH);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= end) continue;
      const sq = map.square(px, pz), yMin = map.low[sq] - 0.5, yMax = map.high[sq] + 2;
      if (yMin === Infinity) continue;
      let seen = true;
      for (let p = 0; p < 6 && seen; p++) {
        if (p === 4) continue; // the far plane is past every blade
        const { normal: { x: a, y: b, z: c }, constant } = frustum.planes[p];
        seen = a * (a > 0 ? px + PATCH + 1 : px - 1) + b * (b > 0 ? yMax : yMin) + c * (c > 0 ? pz + PATCH + 1 : pz - 1) + constant >= 0;
      }
      if (!seen) continue;
      const l = levelAt(d), n = counts[l];
      if (n * 2 + 2 > out[l].length) continue;
      out[l][n * 2] = px;
      out[l][n * 2 + 1] = pz;
      counts[l] = n + 1;
    }
  }
  return counts;
}
