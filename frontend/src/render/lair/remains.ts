// remains.ts — what lies in the lair besides its glass: the ribs of something greater than the dragon, the chains that once held it,
// the black trees at the wall and the heart over it all. Places are scripts/art/build-landmark.py's. Pure.
import { ANCHORS } from './crown.ts';
import { rnd, unit, type V3 } from './shards.ts';

export interface Skin { position: number[]; normal: number[]; color: number[]; index: number[] }
export const skin = (): Skin => ({ position: [], normal: [], color: [], index: [] });
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** A smooth way through points, asked for between 0 and 1. */
function through(p: readonly V3[], t: number): V3 {
  const n = p.length - 1, i = Math.min(n - 1, Math.floor(t * n)), u = t * n - i, g = (k: number) => p[Math.min(n, Math.max(0, k))];
  return [0, 1, 2].map((k) => { const a = g(i - 1)[k], b = g(i)[k], c = g(i + 1)[k], d = g(i + 2)[k]; return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))); }) as unknown as V3;
}
interface Tube { rings: number; sides: number; /** How thick, along it and round it. */ r: (t: number, a: number) => number; shade?: (t: number, a: number) => readonly [number, number, number]; closed?: boolean; side?: V3 }
/** A thing that grew along a line. Its normals are its own shape's, bumps and all. */
export function tube(out: Skin, at: (t: number) => V3, { rings, sides, r, shade = () => [1, 1, 1], closed, side = [0.31, 0.2, 0.93] }: Tube) {
  const base = out.position.length / 3, rows = closed ? rings : rings + 1, p: V3[] = [];
  for (let k = 0; k < rows; k++) {
    const t = k / rings, m = at(t), way = unit(...sub(at(closed ? (t + 0.004) % 1 : Math.min(1, t + 0.004)), at(closed ? (t + 0.996) % 1 : Math.max(0, t - 0.004)))), u = unit(...cross(way, side)), v = cross(way, u);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2, w = r(t, a), c = Math.cos(a) * w, s = Math.sin(a) * w;
      p.push([m[0] + u[0] * c + v[0] * s, m[1] + u[1] * c + v[1] * s, m[2] + u[2] * c + v[2] * s]);
      out.color.push(...shade(t, a));
    }
  }
  const get = (k: number, j: number) => ((closed ? (k + rows) % rows : Math.min(rows - 1, Math.max(0, k))) * sides + ((j + sides) % sides));
  for (let k = 0; k < rows; k++) for (let j = 0; j < sides; j++) {
    const n = unit(...cross(sub(p[get(k, j + 1)], p[get(k, j - 1)]), sub(p[get(k + 1, j)], p[get(k - 1, j)])));
    out.position.push(...p[k * sides + j]); out.normal.push(-n[0], -n[1], -n[2]);
  }
  for (let k = 0; k < rings; k++) for (let j = 0; j < sides; j++) { const a = base + get(k, j), b = base + get(k, j + 1), c = base + get(k + 1, j), d = base + get(k + 1, j + 1); out.index.push(a, c, b, b, c, d); }
}

/** Seven ribs and the back they stood on, half sunk in the floor. */
export function bones() {
  const out = skin(), age = (t: number, a: number, k: number): readonly [number, number, number] => { const v = 0.62 + 0.3 * Math.sin(a * 2 + k) * 0.5 + 0.22 * rnd(Math.floor(t * 9), k) - 0.35 * Math.max(0, 0.16 - t) / 0.16; return [v, v * 0.93, v * 0.84]; };
  for (let i = 0; i < 7; i++) {
    const z = 17 - i * 6.6, s = 1 - 0.09 * Math.abs(i - 2.5), broken = i === 4 ? 0.62 : i === 0 ? 0.8 : 1;
    const way: V3[] = [[-31, -3, z], [-30.5, 6 * s, z - 0.6], [-27.5, 13 * s, z - 1.2], [-22.6, 17.6 * s, z - 1.7], [-17.6, 18.6 * s, z - 2]];
    tube(out, (t) => through(way, t * broken), { rings: 40, sides: 14, side: [0, 0, 1], shade: (t, a) => age(t, a, i),
      r: (t, a) => {
        const u = t * broken, body = (1.5 - 1.1 * u ** 1.7) * s * (1 + 0.55 * Math.exp(-(((u - 0.14) / 0.07) ** 2))), flat = 1 + 0.3 * Math.cos(a * 2), end = broken < 1 ? 1 - 0.35 * Math.max(0, (t - 0.94) / 0.06) * (0.5 + rnd(Math.floor(a * 2), i)) : 1 - 0.93 * Math.max(0, (t - 0.9) / 0.1) ** 2;
        return body * flat * end * (1 + 0.05 * Math.sin(u * 31 + Math.sin(a + i) * 3) + 0.05 * Math.sin(a * 5 + u * 9));
      } });
  }
  for (let i = 0; i < 9; i++) {
    const m: V3 = [-31.5 + 0.4 * Math.sin(i), 0.5, 20 - i * 5.4], turn = (rnd(i, 71) - 0.5) * 0.4;
    // A drum with a waist, a spine that stands up from it and one out to each side.
    tube(out, (t) => [m[0] + Math.sin(turn) * (t - 0.5) * 3.4, m[1], m[2] + Math.cos(turn) * (t - 0.5) * 3.4], { rings: 12, sides: 14, r: (t, a) => (1.55 - 0.42 * Math.sin(t * Math.PI)) * (t <= 0.001 || t >= 0.999 ? 0.06 : 1) * (1 + 0.05 * Math.sin(a * 6 + i)), shade: (t, a) => age(0.4 + t * 0.3, a, i + 9) });
    for (const [x, y] of [[0, 3.6], [-2.7, 1.1], [2.7, 1.1]]) tube(out, (t) => [m[0] + x * t, m[1] + 0.4 + y * t - (x ? 0.8 * t * t : 0), m[2] + 0.9 * t * t], { rings: 9, sides: 9, side: [0, 0, 1], r: (t, a) => (0.62 - 0.42 * t) * (1 + 0.35 * Math.cos(a * 2)) * (t > 0.99 ? 0.1 : 1), shade: (t, a) => age(0.3 + t * 0.6, a, i + 20) });
  }
  return out;
}

/** Three chains, from high on the great blades to the floor, a link as long as a man is tall. */
export function chains() {
  const out = skin(), from: V3[] = [[-9, 45, -34], [9, 48, -34], [-1, 60, -35]];
  from.forEach((a, c) => {
    const [x, z] = ANCHORS[c], b: V3 = [x, 1.2, z], hang = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 9 * Math.sin(Math.PI * t), a[2] + (b[2] - a[2]) * t], n = Math.round(Math.hypot(...sub(b, a)) / 2.35);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, m = hang(t), way = unit(...sub(hang(t + 0.01), hang(t - 0.01))), flat = unit(...cross(way, [0, 1, 0])), up = cross(flat, way), q = (i % 2 ? 1 : 0) * (Math.PI / 2) + (rnd(i, c, 81) - 0.5) * 0.5, u: V3 = [0, 1, 2].map((k) => flat[k] * Math.cos(q) + up[k] * Math.sin(q)) as unknown as V3, rust = 0.5 + 0.5 * rnd(i, c, 82);
      // A link is two straights and two bends, and worn thin where it bears on the next.
      tube(out, (s) => { const g = s * Math.PI * 2, lx = Math.cos(g) * 0.78 + Math.sign(Math.cos(g)) * 0.78 * Math.min(1, Math.abs(Math.cos(g)) * 4), ly = Math.sin(g) * 0.8; return [m[0] + way[0] * lx + u[0] * ly, m[1] + way[1] * lx + u[1] * ly, m[2] + way[2] * lx + u[2] * ly]; }, { rings: 24, sides: 8, closed: true, side: cross(way, u), r: (s) => 0.3 - 0.07 * Math.abs(Math.cos(s * Math.PI * 2)) ** 8, shade: (s, g) => { const v = (0.55 + 0.45 * Math.abs(Math.sin(s * Math.PI * 2 + g))) * (0.7 + 0.5 * rust); return [v, v * (0.72 + 0.2 * rust), v * (0.6 + 0.28 * rust)]; } });
    }
  });
  return out;
}

/** Six black trees that lean in, burnt to the wood. */
export function snags() {
  const out = skin();
  for (const [i, [x, z, h]] of ([[25, 23, 15], [-22, 29, 12], [33, -8, 13], [-14, 34, 10], [21, 31, 9], [37, 13, 11]] as const).entries()) {
    let n = 0;
    const d = () => rnd(i, n++, 91), l = Math.hypot(x, z), inX = -x / l, inZ = -z / l;
    const grow = (from: V3, way: V3, long: number, thick: number, deep: number) => {
      const pts: V3[] = [from];
      let w = way;
      for (let k = 1; k <= 4; k++) { w = unit(w[0] + (d() - 0.5) * 0.55, w[1] + (d() - 0.35) * 0.4, w[2] + (d() - 0.5) * 0.55); const q = pts[k - 1]; pts.push([q[0] + (w[0] * long) / 4, q[1] + (w[1] * long) / 4, q[2] + (w[2] * long) / 4]); }
      const tip = deep > 2 ? 0.05 : 0.28;
      tube(out, (t) => through(pts, t), { rings: deep ? 7 : 16, sides: deep > 1 ? 5 : deep ? 7 : 11, r: (t, a) => thick * (1 - t * (1 - tip)) * (deep ? 1 : 1 + 0.14 * Math.sin(a * 5 + t * 6) + 0.9 * Math.exp(-t * 13) * (0.7 + 0.5 * Math.sin(a * 3 + i))) * (t > 0.99 ? 0.3 : 1), shade: () => [1, 1, 1] });
      if (deep > 2) return;
      const forks = deep ? 2 + Math.round(d()) : 5;
      for (let k = 0; k < forks; k++) { const t = deep ? 0.4 + (0.6 * (k + d())) / forks : 0.4 + 0.6 * ((k + 0.5 * d()) / forks), a = d() * 6.28 + k * 2.4, q = through(pts, Math.min(1, t)); grow(q, unit(Math.cos(a) + w[0] * 0.4 + inX * 0.3, 0.35 + 0.5 * d(), Math.sin(a) + w[2] * 0.4 + inZ * 0.3), long * (0.36 + 0.24 * d()), thick * (1 - t * 0.7) * 0.6, deep + 1); }
    };
    grow([x, -1.2, z], unit(inX * 0.16, 1, inZ * 0.16), h, 0.8, 0);
  }
  return out;
}
