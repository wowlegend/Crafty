// shards.ts: a great round stone, broken and mended: the pieces a disc breaks into, the cracks between them, and how each
// piece lies while it is broken. Pure, and the same for a given `seed` on every screen.
//
// The disc stands in its own frame: x across, y up, its middle at 0, its front face toward +z.
import * as THREE from 'three';

export interface Shard {
  geometry: THREE.BufferGeometry;
  /** The middle of the piece, where its geometry's own 0 is. */
  at: THREE.Vector3;
  /** 0 to 1, the lowest first: the turn it takes in the mending. */
  order: number;
}
export interface Broken { shards: Shard[]; seams: THREE.BufferGeometry }
export type P2 = [number, number];

const TAU = Math.PI * 2;
export const roll = (seed: number, k: number) => { const s = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

/** How far a break wanders from the straight line, the same for both pieces that share it. */
function wander([x, y]: P2, R: number, seed: number): P2 {
  const keep = Math.max(0, 1 - (Math.hypot(x, y) / R) ** 6), k = (2.6 / R) * 1.4, a = 0.05 * R * keep;
  return [
    x + a * (Math.sin(y * k * 1.9 + seed) + 0.5 * Math.sin(y * k * 5.3 + x * k * 2.2 + seed * 2)),
    y + a * (Math.sin(x * k * 2.1 + seed * 3) + 0.5 * Math.sin(x * k * 4.7 - y * k * 2.6 + seed)),
  ];
}

/** Cut the convex `poly` by the half plane nearer `a` than `b`, noting which cut made each side. */
function nearer(poly: { p: P2; by: number }[], a: P2, b: P2, by: number) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = [b[0] - a[0], b[1] - a[1]];
  const over = (p: P2) => (p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1];
  const out: { p: P2; by: number }[] = [];
  poly.forEach((c, i) => {
    const d = poly[(i + 1) % poly.length], u = over(c.p), v = over(d.p);
    const cross = (): P2 => { const k = u / (u - v); return [c.p[0] + (d.p[0] - c.p[0]) * k, c.p[1] + (d.p[1] - c.p[1]) * k]; };
    if (u <= 0) out.push(c);
    if (u <= 0 && v > 0) out.push({ p: cross(), by });
    if (u > 0 && v <= 0) out.push({ p: cross(), by: c.by });
  });
  return out;
}

/** The carving on the face, metres in: two rings and the strokes between them, worn soft. */
function carved(x: number, y: number, R: number) {
  const r = Math.hypot(x, y) / R, a = Math.atan2(y, x);
  const groove = (at: number, w: number) => Math.exp(-(((r - at) / w) ** 2));
  const stroke = Math.exp(-(((((a / TAU) * 12 + 100) % 1 - 0.5) / 0.09) ** 2)) * (r > 0.44 && r < 0.68 ? 1 : 0);
  const worn = 0.6 + 0.4 * Math.sin(x * 2.1 + y * 1.3);
  return (0.075 * groove(0.86, 0.022) + 0.06 * groove(0.36, 0.022) + 0.07 * stroke * worn) * Math.min(1.4, R / 2) - 0.012 * Math.sin(x * 3.1 + 1) * Math.sin(y * 2.7);
}

/** Break a disc `R` metres round and `thick` deep into about `n` pieces, each face carved in `rings` rings of corners. */
export function breakDisc(R: number, thick: number, n: number, seed: number, rings = 19): Broken {
  // Seeds on a jittered sunflower: pieces of a size, none a sliver.
  const seeds: P2[] = Array.from({ length: n }, (_, i) => {
    const r = R * 0.94 * Math.sqrt((i + 0.45) / n), a = i * 2.39996 + roll(seed, i) * 0.55;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
  const rim = Array.from({ length: 96 }, (_, i): { p: P2; by: number } => ({ p: [Math.cos((i / 96) * TAU) * R, Math.sin((i / 96) * TAU) * R], by: -1 }));
  const half = thick / 2, bevel = Math.min(0.05, thick * 0.12);
  const seams = new Map<string, P2[]>();

  const shards = seeds.map((c, i): Shard => {
    let cell = rim;
    seeds.forEach((o, j) => { if (j !== i) cell = nearer(cell, c, o, j); });
    // Its outline, a point each hand's width, wandered; the sides it shares are the cracks.
    const line: P2[] = [];
    cell.forEach((a, k) => {
      const b = cell[(k + 1) % cell.length], long = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]), cuts = Math.max(1, Math.round(long / 0.11));
      const side = Array.from({ length: cuts + 1 }, (_, q): P2 => wander([a.p[0] + ((b.p[0] - a.p[0]) * q) / cuts, a.p[1] + ((b.p[1] - a.p[1]) * q) / cuts], R, seed));
      line.push(...side.slice(0, -1));
      if (a.by >= 0 && long > 1e-4) { const key = i < a.by ? `${i} ${a.by}` : `${a.by} ${i}`; if (!seams.has(key)) seams.set(key, side); }
    });
    const mid: P2 = [line.reduce((s, p) => s + p[0], 0) / line.length, line.reduce((s, p) => s + p[1], 0) / line.length];
    return { geometry: slab(line, mid, half, bevel, seed + i, rings, (x, y) => carved(x, y, R), (x, y) => Math.hypot(x, y) < R * 0.97), at: new THREE.Vector3(mid[0], mid[1], 0), order: (mid[1] / R + 1) / 2 };
  });
  return { shards, seams: beads([...seams.values()], R, half) };
}

/** One piece: its two worn faces, `cut` as deep as it says, and the rough break round it, about its own middle. It is dark
 *  along what `broke` says is a crack, so the crack shows before the gold and round it. */
export function slab(line: P2[], mid: P2, half: number, bevel: number, seed: number, many: number, cut: (x: number, y: number) => number, broke: (x: number, y: number) => boolean) {
  const p: number[] = [], dim: number[] = [], index: number[] = [], n = line.length;
  const rings = Array.from({ length: many }, (_, i) => (i / (many - 1)) ** 0.8);
  const face = (side: 1 | -1) => {
    const base = p.length / 3;
    rings.forEach((t, r) => line.forEach(([x, y]) => {
      const out = Math.hypot(x - mid[0], y - mid[1]) || 1, back = r === rings.length - 1 ? bevel / out : 0;
      const px = mid[0] + (x - mid[0]) * (t - back), py = mid[1] + (y - mid[1]) * (t - back);
      p.push(px - mid[0], py - mid[1], side * (half - (side > 0 ? cut(px, py) : 0)));
      dim.push(r === rings.length - 1 && broke(x, y) ? 0.42 : 1);
    }));
    for (let r = 0; r < rings.length - 1; r++) for (let j = 0; j < n; j++) {
      const a = base + r * n + j, b = base + r * n + ((j + 1) % n), c = a + n, d = b + n;
      index.push(...(side > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c]));
    }
  };
  face(1); face(-1);
  // The break: rough, and set in from the worn edge all round. Its corners are its own, so the light turns at the edge.
  const deep = [half - 0.004, half - bevel, half * 0.35, -half * 0.3, bevel - half, 0.004 - half], base = p.length / 3;
  deep.forEach((z, r) => line.forEach(([x, y], j) => {
    const edge = r === 0 || r === deep.length - 1, out = Math.hypot(x - mid[0], y - mid[1]) || 1;
    const rough = edge ? bevel : r === 1 || r === deep.length - 2 ? 0 : 0.012 + 0.02 * roll(seed + r * 7, j);
    p.push(x - mid[0] - ((x - mid[0]) / out) * rough, y - mid[1] - ((y - mid[1]) / out) * rough, z);
  }));
  for (let r = 0; r < deep.length - 1; r++) for (let j = 0; j < n; j++) {
    const a = base + r * n + j, b = base + r * n + ((j + 1) % n), c = a + n, d = b + n;
    index.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  shade(g, mid, half, cut, dim);
  return g;
}

/** Dark in the carving and paler on the break, a colour a corner. */
function shade(g: THREE.BufferGeometry, mid: P2, half: number, carve: (x: number, y: number) => number, dim: readonly number[]) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const cut = p.getZ(i) > half * 0.6 ? Math.max(0, carve(p.getX(i) + mid[0], p.getY(i) + mid[1])) : 0;
    const k = Math.max(0.42, 1 - cut * 7.5) * (Math.abs(n.getZ(i)) < 0.5 ? 1.1 : 1) * (dim[i] ?? 1);
    c.fill(k, i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

/** The gold: a bead along every crack on both faces and over the rim, its triangles in the order it runs, from the lowest
 *  crack up, so a part of the draw range is that much of the mending. */
export function beads(lines: P2[][], R: number, half: number) {
  const key = ([x, y]: P2) => `${Math.round(x * 50)},${Math.round(y * 50)}`;
  // How far the gold has to run to each end: outward from the lowest.
  const far = new Map<string, number>(), long = lines.map((l) => l.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - l[i - 1][0], q[1] - l[i - 1][1]) : 0), 0));
  const low = lines.flatMap((l) => [l[0], l[l.length - 1]]).reduce((a, b) => (b[1] < a[1] ? b : a));
  far.set(key(low), 0);
  for (let pass = 0; pass < lines.length; pass++) lines.forEach((l, i) => {
    const a = key(l[0]), b = key(l[l.length - 1]), da = far.get(a) ?? Infinity, db = far.get(b) ?? Infinity;
    if (da + long[i] < db) far.set(b, da + long[i]);
    if (db + long[i] < da) far.set(a, db + long[i]);
  });
  const p: number[] = [], tris: { at: number; t: [number, number, number] }[] = [];
  const ribbon = (path: { x: number; y: number; z: number; ox: number; oy: number; nx: number; ny: number; nz: number; at: number; w: number }[]) => {
    const base = p.length / 3, across = [-1, -0.62, 0, 0.62, 1], rise = [0, 0.75, 1, 0.75, 0];
    for (const q of path) across.forEach((s, k) => p.push(q.x + q.ox * s * q.w + q.nx * rise[k] * 0.022, q.y + q.oy * s * q.w + q.ny * rise[k] * 0.022, q.z + q.nz * rise[k] * 0.022));
    for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < 4; k++) {
      const a = base + i * 5 + k, b = a + 1, c = a + 5, d = c + 1, at = Math.min(path[i].at, path[i + 1].at);
      tris.push({ at, t: [a, c, b] }, { at, t: [b, c, d] });
    }
  };
  lines.forEach((l, i) => {
    const da = far.get(key(l[0])) ?? 0, db = far.get(key(l[l.length - 1])) ?? 0;
    let run = 0;
    const along = l.map((q, j) => {
      if (j) run += Math.hypot(q[0] - l[j - 1][0], q[1] - l[j - 1][1]);
      const a = l[Math.max(0, j - 1)], b = l[Math.min(l.length - 1, j + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return { x: q[0], y: q[1], ox: -(b[1] - a[1]) / d, oy: (b[0] - a[0]) / d, at: Math.min(da + run, db + long[i] - run), w: (0.03 + 0.016 * Math.sin(j * 1.7 + i) ** 2) * Math.min(1.5, R / 2) };
    });
    for (const side of [1, -1]) ribbon(along.map((q) => ({ ...q, z: side * (half - 0.006), ox: q.ox * side, oy: q.oy * side, nx: 0, ny: 0, nz: side })));
    // Where a crack comes out at the rim it goes over it.
    for (const q of [along[0], along[along.length - 1]]) {
      const r = Math.hypot(q.x, q.y);
      if (r < R * 0.985) continue;
      const nx = q.x / r, ny = q.y / r;
      ribbon([half, half * 0.4, -half * 0.4, -half].map((z) => ({ x: nx * (R - 0.006), y: ny * (R - 0.006), z, ox: -ny, oy: nx, nx, ny, nz: 0, at: q.at, w: q.w })));
    }
  });
  tris.sort((a, b) => a.at - b.at);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(tris.flatMap(({ t }) => t));
  g.computeVertexNormals();
  return g;
}

/** How high the steps under a disc stand `r` metres out from its middle, for steps `rise` tall ending at `ends`. */
export const stepHeight = (r: number, ends: readonly number[], rise: number) => ends.filter((e) => r < e).length * rise;

export interface Pose { at: THREE.Vector3; turn: THREE.Quaternion }
/** How the pieces lie while the stone is broken: the lower ones still stand, knocked askew, two lean on them, and the rest lie
 *  where they fell, mostly before it. `floor(r)` is the height of what lies `r` metres out, from the disc's middle. */
export function fallen(shards: readonly Shard[], R: number, half: number, seed: number, floor: (r: number) => number): Pose[] {
  const up = shards.map((s, i) => ({ s, i })).filter(({ s }) => s.at.y > R * 0.02).sort((a, b) => a.s.at.y - b.s.at.y);
  const v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  /** The height at which a piece turned by `turn` comes to rest on `on`. */
  const rest = (g: THREE.BufferGeometry, turn: THREE.Quaternion, on: number) => {
    const p = g.getAttribute('position');
    let low = 0;
    for (let k = 0; k < p.count; k += 3) low = Math.min(low, v.fromBufferAttribute(p, k).applyQuaternion(turn).y);
    return on - low - 0.05;
  };
  return shards.map((shard, i) => {
    const { x, y } = shard.at, u = (k: number) => roll(seed * 3 + i, k) - 0.5, n = up.findIndex((e) => e.i === i);
    if (n < 0) return { at: new THREE.Vector3(x * 1.02, y - 0.03, u(1) * 0.16), turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(u(2) * 0.13, u(3) * 0.16, u(4) * 0.07)) };
    const leans = n < 2;
    // Round the front from one side to the other, one in four behind.
    const a = leans ? 0 : (((n - 2) * 0.618 + 0.13) % 1 - 0.5) * 2.7 + (n % 4 === 3 ? Math.PI : 0), out = 2.7 + 1.5 * roll(seed + n, 5);
    const at = leans ? new THREE.Vector3((n ? 1 : -1) * R * 0.34 + u(6) * 0.3, 0, half + 0.62) : new THREE.Vector3(Math.sin(a) * out, 0, Math.cos(a) * out);
    // The leaning ones stand on an edge against what is left; the others lie on their backs, a side propped.
    const tilt = leans ? -0.62 : -(Math.PI / 2 - 0.1 - 0.3 * roll(seed + i, 7));
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, leans ? u(9) * 1.4 : u(9) * 2)).premultiply(new THREE.Quaternion().setFromAxisAngle(Y, leans ? u(8) * 0.5 : a + u(8) * 1.6));
    at.y = rest(shard.geometry, turn, floor(leans ? 0.5 : Math.max(0, out - 0.3)));
    return { at, turn };
  });
}
