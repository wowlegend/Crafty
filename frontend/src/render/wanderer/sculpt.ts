// sculpt.ts: the stone body of the Wanderer (world/wanderer.ts), a piece to a bone, made of numbers alone. Each piece is a few round shapes run together, and its skin is
// parted into stones: who lies nearest to one of the scattered middles is that stone's. The middles go along to the material (look.ts), which finds the seams between them
// anew at every point of the picture, so that they are as fine as a hair from close by. PURE and seeded: a helper runs it (render/ahead/makers.ts).

type P = readonly [number, number, number];
/** Its bones, and which way they hang together is world/wanderer.ts's to say. */
export const BONES = ['chest', 'pelvis', 'head', 'upperL', 'upperR', 'foreL', 'foreR', 'fistL', 'fistR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'] as const;
export type Bone = (typeof BONES)[number];

/** A round shape: its middle and its half-widths, or the two ends of a limb and how thick it is at either. `k`: how softly it runs into the rest. */
type Shape = { c: P; r: P; k?: number; turf?: boolean } | { a: P; b: P; ra: number; rb: number; k?: number; turf?: undefined };
interface Piece { shapes: readonly Shape[]; /** What is hollowed out of it. */ hollow?: readonly { c: P; r: P }[]; /** From one stone to the next, metres. */ stones: number; /** Each of its stones for itself, and gold round every one: a face, a hand. Elsewhere a few make a boulder, and the gold runs round that. */ loose?: true; /** Stones that lie where they are told to. */ set?: readonly P[]; /** How fine it is cut, beside the rest. */ fine?: number }

const both = (f: (s: 1 | -1) => Shape): Shape[] => [f(1), f(-1)];
const PIECES: Readonly<Record<'chest' | 'pelvis' | 'head' | 'upper' | 'fore' | 'fist' | 'thigh' | 'shin' | 'foot', Piece>> = {
  chest: {
    stones: 6.4,
    shapes: [
      { c: [0, 0, 1], r: [15, 12, 12] }, ...both((s) => ({ c: [s * 15.5, 3, 3], r: [9, 8.5, 8.5], k: 3 })), { c: [0, 6, 9], r: [10, 7, 7], k: 4 }, { c: [0, -5, -10], r: [12, 9.5, 11], k: 4 }, ...both((s) => ({ c: [s * 6, -2, 9], r: [7.5, 6.5, 5.5], k: 2 })),
      // The piece of land that it carries.
      { c: [0, 10.5, -3], r: [18, 7, 16], k: 1.5, turf: true }, { c: [-6, 14.5, -6], r: [10, 6, 9], k: 5, turf: true }, { c: [12, 11.5, 2], r: [8, 5, 8], k: 4, turf: true }, { c: [3, 8, -14], r: [11, 6, 7], k: 4, turf: true },
    ],
  },
  pelvis: { stones: 5.8, shapes: [{ c: [0, 0, 0], r: [11.5, 9, 9.5] }, { c: [0, 3.5, 7], r: [11, 8.5, 9], k: 4 }, ...both((s) => ({ c: [s * 6.6, -2.4, -1.5], r: [6.6, 7, 7], k: 3 })), { c: [0, 7, 1], r: [11, 4.6, 11], k: 2, turf: true }] },
  head: {
    stones: 4.4, fine: 0.62, loose: true,
    shapes: [
      { c: [0, 0.6, -1], r: [8, 7.6, 7.4] }, { c: [0, -5.6, 2], r: [6.6, 4.4, 5.4], k: 2.5 }, { c: [0, 3.2, 5.4], r: [8, 1.9, 2.9], k: 0.6 }, { c: [0, -0.3, 7.6], r: [1.9, 3.1, 2.3], k: 0.5 }, ...both((s) => ({ c: [s * 4.9, -2, 5.2], r: [3, 2.2, 2.3], k: 0.6 })),
      { c: [0, -4.7, 6.9], r: [4.9, 1.1, 1.9], k: 0.35 }, { c: [0, -7.1, 6.3], r: [4.2, 1.5, 2], k: 0.4 }, ...both((s) => ({ c: [s * 8, -0.5, -0.5], r: [1.9, 3.2, 2.6], k: 0.6 })), { c: [0, 7.2, -2.4], r: [7.6, 3.2, 6.8], k: 1.2, turf: true },
    ],
    hollow: [{ c: [3.5, 0.75, 7.4], r: [2.1, 1.15, 2.3] }, { c: [-3.5, 0.75, 7.4], r: [2.1, 1.15, 2.3] }, { c: [0, -5.85, 8.8], r: [4.1, 0.4, 1.9] }],
    set: [[4.2, 3.4, 7.8], [-4.2, 3.4, 7.8], [0, -0.4, 9.9], [5.2, -2, 7.2], [-5.2, -2, 7.2], [2.6, -4.7, 8.5], [-2.6, -4.7, 8.5], [0, -7.4, 8.2], [0, 6, 5.6], [5.2, 6.2, 4.4], [-5.2, 6.2, 4.4], [9.6, -0.5, -0.4], [-9.6, -0.5, -0.4], [6.2, -7.4, 4], [-6.2, -7.4, 4]],
  },
  upper: { stones: 5.2, shapes: [{ c: [0, 0, 0], r: [7.4, 7, 7.2] }, { a: [0, -3, 0], b: [0, -16, 0], ra: 6.4, rb: 5.2, k: 3 }] },
  fore: { stones: 5, shapes: [{ c: [0, 0, 0], r: [5.5, 5.2, 5.6] }, { a: [0, -4, 0], b: [0, -14.5, 0], ra: 5.7, rb: 6.5, k: 3 }] },
  fist: {
    stones: 3.6, loose: true,
    shapes: [{ c: [0, -0.5, 0], r: [5.6, 4.6, 5.2] }, { c: [0, -4.2, 0.6], r: [6.4, 3.9, 5.4], k: 2 }, ...[-4.8, -1.65, 1.65, 4.8].map((x, i): Shape => ({ c: [x, -5.6, 4.6 - Math.abs(x) * 0.18], r: [1.75, 2.9, 2.9 + (i % 2) * 0.2], k: 0.35 })), { c: [-5.9, -4.4, 1.2], r: [2, 2.6, 3.2], k: 0.5 }],
    set: [[-4.8, -5.4, 6.8], [-1.65, -5.4, 7.2], [1.65, -5.4, 7.2], [4.8, -5.4, 6.8]],
  },
  thigh: { stones: 5, shapes: [{ c: [0, 0, 0], r: [7, 6.8, 7.2] }, { a: [0, -2, 0], b: [0, -11, 0], ra: 6.4, rb: 5.3, k: 3 }] },
  shin: { stones: 4.4, shapes: [{ c: [0, 0, 0.4], r: [5.4, 5, 5.6] }, { a: [0, -3, 0], b: [0, -10, 0], ra: 5.2, rb: 4.7, k: 2.5 }] },
  foot: { stones: 3.6, loose: true, shapes: [{ c: [0, -0.6, 0], r: [4.9, 3.6, 5] }, { c: [0, -2.9, 2.6], r: [5.9, 2.7, 7.6], k: 2 }, ...[-3.9, 0, 3.9].map((x): Shape => ({ c: [x, -3.4, 8.8 - Math.abs(x) * 0.3], r: [2.1, 2.1, 2.6], k: 0.5 }))], set: [[-3.9, -3, 10], [0, -3, 11], [3.9, -3, 10]] },
};
const pieceOf = (b: Bone): Piece => PIECES[(/^(upper|fore|fist|thigh|shin|foot)/.exec(b)?.[0] ?? b) as keyof typeof PIECES];

const ell = (p: P, c: P, r: P) => {
  const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k0 = Math.hypot(x, y, z), k1 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
function limb(p: P, a: P, b: P, ra: number, rb: number) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2], t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
}
const blend = (a: number, b: number, k: number) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - (h * h * k) / 4; };
/** How far outside a piece a place is, metres, less inside; and how much of it is turf there, 0 to 1. */
function skin({ shapes, hollow = [] }: Piece, p: P): readonly [far: number, turf: number] {
  let stone = 1e3, turf = 1e3, all = 1e3;
  for (const s of shapes) { const d = 'c' in s ? ell(p, s.c, s.r) : limb(p, s.a, s.b, s.ra, s.rb); all = blend(all, d, s.k ?? 2); if (s.turf) turf = Math.min(turf, d); else stone = Math.min(stone, d); }
  for (const h of hollow) { const d = -ell(p, h.c, h.r), k = 0.5, q = Math.max(0, k - Math.abs(all - d)) / k; all = Math.max(all, d) + (q * q * k) / 4; }
  return [all, turf > 500 ? 0 : Math.min(1, Math.max(0, 0.5 + (stone - turf) * 0.4))];
}

/** How a place is shifted before its stone is looked for, so that no seam runs straight: look.ts has the same sum. */
export const warped = ([x, y, z]: P, by: number): P => [x + by * (Math.sin(y * 0.9 + z * 0.5) + 0.4 * Math.sin(y * 2.3 - x * 1.1)), y + by * (Math.sin(z * 0.8 + x * 0.6) + 0.4 * Math.sin(z * 2.1 + x * 1.7)), z + by * (Math.sin(x * 0.85 - y * 0.55) + 0.4 * Math.sin(x * 2.2 + y * 1.3))];
export const WARP = 0.34;
/** What the material is told of a stone: its middle, and how much it claims past half way to its neighbours with BOULDER times the boulder it is of; then its own lot, its size and its bone. */
export const BOULDER = 8;
export const STONE_FLOATS = 8;

export interface Sculpted { place: Float32Array; /** Its facing, and how much turf there is. */ facing: Int8Array; /** The four stones that lie nearest to its triangle. */ near: Uint16Array; /** Its bone; how much of the sky it sees; which of its four limbs it is of or nearest to (world/wanderer.ts LIMBS); and how far it is from that one's sole, quarters of a metre. */ told: Uint8Array; stones: Float32Array }

/** From a limb's sole to where each of its bones begins, metres; and where the limbs join the body. */
const RISES = { fist: 8.2, fore: 23.8, upper: 40.8, foot: 5.3, shin: 15.9, thigh: 27.5 } as const, JOINS = { chest: [18.5, 1, 3.5, 40.8, 0], pelvis: [8.5, -3.8, -1, 27.5, 2], head: [0, -3, -19, 48, 0] } as const;
function limbOf(bone: Bone, x: number, y: number, z: number): [number, number] {
  const part = bone.replace(/[LR]$/, ''), right = x < 0 ? 1 : 0;
  if (part in RISES) return [(bone.endsWith('R') ? 1 : 0) + (/^(thigh|shin|foot)/.test(part) ? 2 : 0), Math.min(255, Math.max(0, (RISES[part as keyof typeof RISES] + y) * 4))];
  const [jx, jy, jz, far, first] = JOINS[part as keyof typeof JOINS];
  return [first + right, Math.min(255, (far + Math.hypot(Math.abs(x) - jx, y - jy, z - jz)) * 4)];
}

/** The whole body, its points `cell` metres apart. */
export function sculpt(cell: number): Sculpted {
  if (cell !== SCATTERED_AT && !scattered.size) sculpt(SCATTERED_AT);
  let lot = 77003; const r = () => (lot = (lot * 48271) % 2147483647) / 2147483647;
  const place: number[] = [], facing: number[] = [], near: number[] = [], told: number[] = [], stones: number[] = [];
  const cut = new Map<Piece, ReturnType<typeof carve>>();
  BONES.forEach((bone, b) => {
    const piece = pieceOf(bone);
    if (!cut.has(piece)) cut.set(piece, carve(piece, cell * (piece.fine ?? 1), r));
    // A left limb is the right one in a mirror.
    const { at, n, corners, sees, turf, middles, four } = cut.get(piece)!, first = stones.length / STONE_FLOATS, m = bone.endsWith('R') ? -1 : 1;
    for (const s of middles) stones.push(s.x * m, s.y, s.z, s.claims + s.boulder * BOULDER, s.lot, piece.stones, b, 0);
    for (let i = 0; i < corners.length; i += 3) for (const k of m > 0 ? [0, 1, 2] : [0, 2, 1]) {
      const v = corners[i + k]!;
      place.push(at[v * 3]! * m, at[v * 3 + 1]!, at[v * 3 + 2]!); facing.push(n[v * 3]! * m * 127, n[v * 3 + 1]! * 127, n[v * 3 + 2]! * 127, turf[v]! * 127); told.push(b, sees[v]! * 255, ...limbOf(bone, at[v * 3]! * m, at[v * 3 + 1]!, at[v * 3 + 2]!));
      for (let q = 0; q < 4; q++) near.push(first + four[(i / 3) * 4 + q]!);
    }
  });
  return { place: Float32Array.from(place), facing: Int8Array.from(facing), near: Uint16Array.from(near), told: Uint8Array.from(told), stones: Float32Array.from(stones) };
}

interface Middle { x: number; y: number; z: number; claims: number; lot: number; boulder: number }
/** Where each piece's stones lie, as they fell on a skin this fine, metres. */
const scattered = new Map<Piece, Middle[]>(), SCATTERED_AT = 1.3;
/** One piece: its skin found on a grid, parted into stones, and each stone domed. */
function carve(piece: Piece, cell: number, r: () => number) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const s of piece.shapes) for (const [c, q] of 'c' in s ? [[s.c, s.r]] as const : [[s.a, [s.ra, s.ra, s.ra]], [s.b, [s.rb, s.rb, s.rb]]] as const) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, c[k]! - q[k]! - cell * 2.5); hi[k] = Math.max(hi[k]!, c[k]! + q[k]! + cell * 2.5); }
  const [nx, ny, nz] = [0, 1, 2].map((k) => Math.ceil((hi[k]! - lo[k]!) / cell) + 1) as [number, number, number], id = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const field = new Float32Array(nx * ny * nz), own = new Int32Array(nx * ny * nz).fill(-1), at: number[] = [], corners: number[] = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) field[id(i, j, k)] = skin(piece, [lo[0]! + i * cell, lo[1]! + j * cell, lo[2]! + k * cell])[0];
  const EDGES = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]] as const;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const f = Array.from({ length: 8 }, (_, c) => field[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]!), inside = f.filter((v) => v < 0).length;
    if (inside === 0 || inside === 8) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of EDGES) { if (f[a]! < 0 === f[b]! < 0) continue; const t = f[a]! / (f[a]! - f[b]!); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
    own[id(i, j, k)] = at.length / 3;
    at.push(lo[0]! + (i + x / n) * cell, lo[1]! + (j + y / n) * cell, lo[2]! + (k + z / n) * cell);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const f = field[id(i, j, k)]!, sq = (a: number, b: number, c: number, d: number, turned: boolean) => { if (Math.min(a, b, c, d) >= 0) corners.push(...(turned ? [a, c, b, b, c, d] : [a, b, c, b, d, c])); };
    if (f < 0 !== field[id(i + 1, j, k)]! < 0) sq(own[id(i, j - 1, k - 1)]!, own[id(i, j, k - 1)]!, own[id(i, j - 1, k)]!, own[id(i, j, k)]!, f >= 0);
    if (f < 0 !== field[id(i, j + 1, k)]! < 0) sq(own[id(i - 1, j, k - 1)]!, own[id(i, j, k - 1)]!, own[id(i - 1, j, k)]!, own[id(i, j, k)]!, f < 0);
    if (f < 0 !== field[id(i, j, k + 1)]! < 0) sq(own[id(i - 1, j - 1, k)]!, own[id(i, j - 1, k)]!, own[id(i - 1, j, k)]!, own[id(i, j, k)]!, f >= 0);
  }
  const count = at.length / 3, turf = new Float32Array(count), sees = new Float32Array(count), out = new Float32Array(count * 3), p = (v: number): P => [at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!];
  for (let v = 0; v < count; v++) { // which way is out
    const [x, y, z] = p(v), e = 0.4, d = (a: number, b: number, c: number) => skin(piece, [x + a, y + b, z + c])[0], g = [d(e, 0, 0) - d(-e, 0, 0), d(0, e, 0) - d(0, -e, 0), d(0, 0, e) - d(0, 0, -e)], l = Math.hypot(...g) || 1;
    for (let k = 0; k < 3; k++) out[v * 3 + k] = g[k]! / l;
    const up = out[v * 3 + 1]!;
    turf[v] = skin(piece, [x, y, z])[1] * Math.min(1, Math.max(0, (up + 0.5) / 0.35));
  }
  // The stones' middles, scattered over the skin, none too near to another. A finer or a coarser body has the same ones, or its seams would jump as it comes nearer.
  const middles: Middle[] = scattered.get(piece) ?? [];
  if (!middles.length) {
    middles.push(...(piece.set ?? []).map(([x, y, z]) => ({ x, y, z, claims: 0.3, lot: r(), boulder: 0 })));
    const order = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
    for (const v of order) { const [x, y, z] = p(v), apart = piece.stones * (0.62 + 0.62 * r() ** 1.5); if (middles.every((m) => (m.x - x) ** 2 + (m.y - y) ** 2 + (m.z - z) ** 2 > apart * apart)) middles.push({ x, y, z, claims: (r() ** 1.6 - 0.3) * piece.stones * 0.34, lot: r(), boulder: 0 }); }
    // A few that lie together are one boulder that has cracked: small stones all over made it a cobbled egg from afar.
    const heads: { x: number; y: number; z: number }[] = [], between = (a: { x: number; y: number; z: number }, b: typeof a) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    for (const m of middles) if (piece.loose || heads.every((h) => between(h, m) > piece.stones * 1.75)) heads.push(m);
    for (const m of middles) m.boulder = heads.reduce((best, h, i) => (between(h, m) < between(heads[best]!, m) ? i : best), 0);
    scattered.set(piece, middles);
  }
  const closest = (q: P) => { const w = warped(q, WARP); return middles.map((m, i) => [Math.hypot(m.x - w[0], m.y - w[1], m.z - w[2]) - m.claims, i] as const).sort((a, b) => a[0] - b[0]); };
  const four: number[] = [];
  for (let i = 0; i < corners.length; i += 3) { const [a, b, c] = [p(corners[i]!), p(corners[i + 1]!), p(corners[i + 2]!)], all = closest([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]); for (let q = 0; q < 4; q++) four.push(all[Math.min(q, all.length - 1)]![1]); }
  // Each stone is a dome of its own, and stands out by its lot; turf lies over them in soft lumps.
  const size = piece.stones / 5, raised = new Float32Array(at.length);
  for (let v = 0; v < count; v++) {
    const q = p(v), all = closest(q), [one, two] = all, own1 = middles[one![1]]!, other = all.find(([, i]) => middles[i]!.boulder !== own1.boulder) ?? two!, swell = (d: number, wide: number) => 1 - (1 - Math.min(1, (d - one![0]) / 2 / (wide * size))) ** 2.4;
    const dome = piece.loose ? swell(two![0], 1.7) * 1.75 - 1.05 : swell(two![0], 1.2) * 0.75 + swell(other[0], 3.4) * 2.7 - 2.2;
    const stone = (dome + (own1.lot - 0.5) * 0.7) * size + 0.16 * Math.sin(q[0] * 1.9 + own1.lot * 9) * Math.sin(q[1] * 1.7 + q[2] * 1.3), lumps = 0.85 * Math.sin(q[0] * 0.55 + 1 + Math.sin(q[2] * 0.4)) * Math.sin(q[2] * 0.6 + q[0] * 0.17) + 0.35 * Math.sin(q[0] * 1.3 + q[2] * 1.7) * Math.sin(q[2] * 1.4 - q[0] * 0.6), by = stone + (lumps + 0.5 - stone) * turf[v]!;
    for (let k = 0; k < 3; k++) raised[v * 3 + k] = q[k]! + out[v * 3 + k]! * by;
    const [x, y, z] = q; let open = 0;
    for (const far of [1.6, 3.4]) open += Math.min(1, Math.max(0, skin(piece, [x + out[v * 3]! * far, y + out[v * 3 + 1]! * far, z + out[v * 3 + 2]! * far])[0] / far)) / 2;
    sees[v] = open;
  }
  const n = new Float32Array(at.length);
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [corners[i]! * 3, corners[i + 1]! * 3, corners[i + 2]! * 3], u = [0, 1, 2].map((k) => raised[b + k]! - raised[a + k]!), w = [0, 1, 2].map((k) => raised[c + k]! - raised[a + k]!), g = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v + k] = n[v + k]! + g[k]!;
  }
  for (let v = 0; v < count; v++) { const l = Math.hypot(n[v * 3]!, n[v * 3 + 1]!, n[v * 3 + 2]!) || 1; for (let k = 0; k < 3; k++) n[v * 3 + k] = n[v * 3 + k]! / l; }
  return { at: raised, n, corners, sees, turf, middles, four };
}
