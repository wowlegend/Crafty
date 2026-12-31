// relief.ts: a cliff is cut from beds. The land's surface has a corner each metre, so a steep hill was a smooth potato with a picture of rock on it. Here
// the steep part of a chunk's surface is cut again, finer: every bed of stone ends in a ledge, some beds stand out and others have worn back, and joints
// run down through them. All of it lies INSIDE the surface it is cut from (what is stood on, climbed and hooked onto has not moved), and the way back
// to that surface goes with each corner (`uvs`), so that far off, where the plain surface is drawn, the two are one (terrainNodeMaterial.ts).
import { CHUNK_SIZE } from './chunkLayout.ts';
import { packIndices, packUvs } from './chunkPayload.ts';
import type { LandMesh } from './mesher.ts';
import type { Free } from './reliefRests.ts';
import { SMOOTH_CUT, SMOOTH_WHOLE, SMOOTH_WORN } from './smoothSurface.ts';

/** The surface's upward lean at which the cutting begins, just past what feet can stand on (game/grounding.ts), and at which it is all cut. */
export const EASY = 0.7, STEEP = 0.58;
/** The furthest in that stone is worn, metres. */
const DEEPEST = 1.25;

const hash = (a: number, b = 0, c = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const ease = (t: number) => t * t * (3 - 2 * t), ramp = (a: number, b: number, v: number) => ease(Math.min(1, Math.max(0, (v - a) / (b - a))));
/** Soft noise in the plane, 0 to 1, a layer of its own for each `k`. */
function soft(x: number, z: number, k: number) {
  const i = Math.floor(x), j = Math.floor(z), u = ease(x - i), v = ease(z - j), a = hash(i, j, k), b = hash(i + 1, j, k), c = hash(i, j + 1, k), d = hash(i + 1, j + 1, k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** The blocks the joints part a bed into: how near the joint is, 0 on it, and the block's own number, 0 to 1. */
const _block = { edge: 0, own: 0 };
function blocks(x: number, z: number, k: number) {
  const i = Math.floor(x), j = Math.floor(z);
  let f1 = 9, f2 = 9, own = 0;
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
    const dx = a + 0.15 + 0.7 * hash(a, b, k) - x, dz = b + 0.15 + 0.7 * hash(a, b, k + 917) - z, d = Math.sqrt(dx * dx + dz * dz);
    if (d < f1) { f2 = f1; f1 = d; own = hash(a, b, k + 4111); } else if (d < f2) f2 = d;
  }
  _block.edge = f2 - f1; _block.own = own;
  return _block;
}

/** The stone lies in courses this high, and each has one soft bed somewhere in it, which the weather has eaten back to a dark slot; between two of those a hard one stands out.
 *  Course `j`'s soft bed has its foot at `BED_FOOT + hash(j, 12) * what is left` and is `BED_THIN + BED_THICK * hash(j, 13) ** 1.5` thick; where `hash(j, 14)` is under THREADS it is a mere crack, BED_THREAD thick. Far land paints the same beds (bedsNode.ts). */
export const COURSE = 1.9, BED_FOOT = 0.25, BED_THIN = 0.18, BED_THICK = 0.5, BED_THREAD = 0.09, THREADS = 0.45, FIRST_COURSE = -21;
/** Cut so all the way up, a mountain was a stack of pancakes. In half of each PACK courses there is no soft bed but the one at the foot: that stone is one great bed, and a wall. */
export const PACK = 5, MASSIVE = 0.5;
const massive = (j: number) => j % PACK !== 0 && hash(Math.floor(j / PACK), 15) < MASSIVE;
/** Where each bed begins, metres up, from under the sea to over the peaks: hard ones at even places, soft ones at odd. And each one's name, which its shape is drawn by. */
const NAMES: number[] = [0];
const BEDS = (() => {
  const all = [FIRST_COURSE * COURSE];
  for (let j = FIRST_COURSE; j < 222; j++) {
    if (massive(j)) continue;
    NAMES.push((j - FIRST_COURSE) * 2 + 1, (j - FIRST_COURSE) * 2 + 2);
    const thick = hash(j, 14) < THREADS ? BED_THREAD : BED_THIN + BED_THICK * hash(j, 13) ** 1.5, foot = j * COURSE + BED_FOOT + (COURSE - BED_FOOT - thick) * hash(j, 12);
    all.push(foot, foot + thick);
  }
  return Float64Array.from(all);
})();
const bedAt = (y: number) => { let a = 0, b = BEDS.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (BEDS[m] <= y) a = m; else b = m - 1; } return a; };
/** Beds dip and roll: a point's height among them. */
const among = (x: number, y: number, z: number) => y + (soft(x / 23, z / 23, 5) - 0.5) * 6 + (soft(x / 7, z / 7, 6) - 0.5) * 1.1 + 0.07 * x;

/** How far the stone of bed `k` is worn back at a point, `t` of the way up it: metres in from the land's surface. */
function wear(k: number, t: number, x: number, y: number, z: number, slope: number) {
  const thick = BEDS[k + 1] - BEDS[k], name = NAMES[k], own = hash(name, 21), broad = 0.36 * ramp(0.4, 0.66, soft(x / 9.5 + y / 40, z / 9.5, 91));
  const step = (1 - t) * Math.min(0.5, thick * slope);
  // A soft bed is a dark slot under a brow, and gives out here and there.
  if (k % 2) return broad + 0.12 + (0.6 + 0.4 * own) * ramp(0.28, 0.56, soft(x / 6.5, z / 6.5, name * 31 + 7));
  const wide = thick > 4 ? 5.2 : 3.1, b = blocks(x / wide + own * 9, z / wide + y / 13, name), joint = ramp(0.22, 0.02, b.edge), brow = Math.abs(2 * t - 1) ** 5;
  return broad + step * 0.7 + 0.42 * b.own * b.own + 0.5 * joint + 0.1 * brow + 0.1 * soft(x / 1.1, z / 1.1 + y / 1.3, 77);
}

/** Where on the cut stone what grows at a point of the land's surface takes root: as far in as the stone is worn there, and under a dark slot on the lip of the bed below it. */
export function onStone(x: number, y: number, z: number, nx: number, ny: number, nz: number): readonly [x: number, y: number, z: number] {
  const cut = ramp(EASY, STEEP, ny), level = Math.hypot(nx, nz) || 1, hx = nx / level, hz = nz / level, slope = Math.min(1, ny / level);
  if (cut === 0) return [x, y, z];
  let h = among(x, y, z), k = bedAt(h);
  if (k % 2) { const down = h - BEDS[k] + 0.05; h -= down; y -= down; x += hx * down * slope; z += hz * down * slope; k -= 1; }
  const d = cut * Math.min(DEEPEST, wear(k, Math.min(1, Math.max(0, (h - BEDS[k]) / (BEDS[k + 1] - BEDS[k]))), x, y, z, slope));
  return [x - hx * d, y, z - hz * d];
}

/** A corner of what is being cut: where it lies on the surface, that surface's way out, how much of it is cut, its height among the beds, and whose light it has. */
interface Corner { x: number; y: number; z: number; nx: number; ny: number; nz: number; w: number; h: number; from: number }
const between = (a: Corner, b: Corner, t: number, h: number | null): Corner => {
  const l = (p: number, q: number) => p + (q - p) * t;
  return { x: l(a.x, b.x), y: l(a.y, b.y), z: l(a.z, b.z), nx: l(a.nx, b.nx), ny: l(a.ny, b.ny), nz: l(a.nz, b.nz), w: l(a.w, b.w), h: h ?? l(a.h, b.h), from: t < 0.5 ? a.from : b.from };
};

/** A chunk's cliffs as the page draws them, in place of the triangles of its surface they were cut from. */
export interface Cliffs {
  positions: Float32Array; normals: Float32Array; colors: Float32Array; ao: Float32Array;
  /** From each corner back to the surface it was cut from, metres along x and z. */
  uvs: ReturnType<typeof packUvs>;
  indices: ReturnType<typeof packIndices>;
  /** The chunk's surface (its first `surfaceIndexCount` indices) with the triangles the cliffs take the place of last: the first `plain` are drawn beside them. */
  surface: ReturnType<typeof packIndices>; plain: number;
}

/** Chunk (cx, cz)'s cliffs. Null where nothing is steep. `free` tells how much of the wear a place on the surface may have, 0 to 1 (reliefRests.ts). */
export function carveCliffs({ positions: p, normals: n, colors: c, ao, indices, surfaceIndexCount: ends = indices.length }: LandMesh, cx: number, cz: number, free: Free | null = null): Cliffs | null {
  const count = p.length / 3, wide = new Float32Array(count), x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;
  let any = false;
  // A corner says for itself how much of it is cut, by what every chunk that has it knows: its lean, whether a hole or a cave is beside it, and what stands against it. Going by the
  // triangles round it left the corners of a seam worn back in one chunk and not in the other, and a slit a metre deep between the two.
  for (let v = 0; v < count; v++) if (c[v * 3 + 2] === SMOOTH_WHOLE) {
    let k = ramp(EASY, STEEP, n[v * 3 + 1]);
    if (k > 0 && free) k *= free(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
    wide[v] = k; any ||= k > 0;
  }
  if (!any) return null;
  const plain: number[] = [], cut: number[] = [];
  const P: number[] = [], N: number[] = [], C: number[] = [], A: number[] = [], U: number[] = [], I: number[] = [], known = new Map<number, number>();
  /** The corner `q` as part of bed `k`: `part` 0 its face, 1 the back of the ledge at its foot, 2 the lip of the ledge on it. */
  const put = (q: Corner, k: number, part: 0 | 1 | 2) => {
    const key = (((Math.round(q.x * 256) + 32) * 8192 + Math.round(q.z * 256) + 32) * 131072 + Math.round((q.y + 64) * 256)) * 8 + part * 2 + (k & 1), had = known.get(key);
    if (had !== undefined) return had;
    const level = Math.hypot(q.nx, q.nz) || 1, hx = q.nx / level, hz = q.nz / level, t = Math.min(1, Math.max(0, (q.h - BEDS[k]) / (BEDS[k + 1] - BEDS[k])));
    const deep = wear(k, t, q.x + x0, q.y, q.z + z0, Math.min(1, q.ny / level)), d = q.w * Math.min(DEEPEST, deep), own = ao[q.from], bits = Math.floor(own / 4) * 4;
    const light = part === 1 ? 0.12 : part === 2 ? 1 : k % 2 ? 0.1 : 1 - 0.4 * ramp(0.4, 0, t) - 0.55 * ramp(0.24, 0.02, _block.edge);
    P.push(q.x - hx * d, q.y, q.z - hz * d); N.push(0, 0, 0); C.push(c[q.from * 3], c[q.from * 3 + 1], q.w || c[q.from * 3 + 2] !== SMOOTH_CUT ? SMOOTH_WORN : SMOOTH_CUT); U.push(hx * d, hz * d); A.push(bits + (own - bits) * (1 - q.w * (1 - light)));
    known.set(key, P.length / 3 - 1);
    return P.length / 3 - 1;
  };
  const face = (a: number, b: number, d: number) => {
    if (a === b || b === d || a === d) return;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[d * 3] - P[a * 3], vy = P[d * 3 + 1] - P[a * 3 + 1], vz = P[d * 3 + 2] - P[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-10) return;
    I.push(a, b, d);
    for (const q of [a, b, d]) { N[q * 3] += nx; N[q * 3 + 1] += ny; N[q * 3 + 2] += nz; }
  };
  const lay = (a: Corner, b: Corner, d: Corner) => {
    let poly = [a, b, d];
    const most = Math.max(a.h, b.h, d.h), fan = (of: Corner[], k: number) => { const v = of.map((q) => put(q, k, 0)); for (let i = 2; i < v.length; i++) face(v[0], v[i - 1], v[i]); };
    for (let k = bedAt(Math.min(a.h, b.h, d.h)); poly.length > 2; k++) {
      const top = BEDS[k + 1];
      if (most <= top) { fan(poly, k); return; }
      const under: Corner[] = [], over: Corner[] = [];
      let out: Corner | null = null, back: Corner | null = null;
      for (let i = 0; i < poly.length; i++) {
        const q = poly[i], r = poly[(i + 1) % poly.length], low = q.h < top;
        (low ? under : over).push(q);
        if (low === r.h < top) continue;
        const m = low ? between(q, r, (top - q.h) / (r.h - q.h), top) : between(r, q, (top - r.h) / (q.h - r.h), top);
        under.push(m); over.push(m);
        if (low) out = m; else back = m;
      }
      if (under.length > 2) fan(under, k);
      // The ledge, from this bed's lip to the foot of the next.
      if (out && back) { const s = put(out, k, 2), e = put(back, k, 2), s1 = put(out, k + 1, 1), e1 = put(back, k + 1, 1); face(e, s, s1); face(e, s1, e1); }
      poly = over;
    }
  };
  const corner = (v: number): Corner => { const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2]; return { x, y, z, nx: n[v * 3], ny: n[v * 3 + 1], nz: n[v * 3 + 2], w: wide[v], h: among(x + x0, y, z + z0), from: v }; };
  for (let i = 0; i < ends; i += 3) {
    const ia = indices[i], ib = indices[i + 1], id = indices[i + 2];
    if (wide[ia] + wide[ib] + wide[id] <= 0) { plain.push(ia, ib, id); continue; }
    cut.push(ia, ib, id);
    lay(corner(ia), corner(ib), corner(id));
  }
  if (!cut.length) return null;
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  const surface = new Uint32Array(ends);
  surface.set(plain); surface.set(cut, plain.length);
  return {
    positions: Float32Array.from(P), normals: Float32Array.from(N), colors: Float32Array.from(C), ao: Float32Array.from(A), uvs: packUvs(Float32Array.from(U)),
    indices: packIndices(Uint32Array.from(I), P.length / 3), surface: packIndices(surface, count), plain: plain.length,
  };
}
