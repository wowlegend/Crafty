// standingWave.ts: the wave that never fell. When the fires of the land went out the water nearest the village rose against the last of them, and the fire's light met it
// as it broke: it stands there still, as high as a tower and turned to ice, curling over the shore it was to fall on, with a ship of its sea in its face and the drops it
// threw hanging in the air before it. One in a world, where its water has the room for it. Nothing is cut into the land. Pure.
import { TAU, mix, seeded, smooth, smoothstep } from '../utils/maths.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import type { Noise } from './worldNoise.ts';

type P3 = [number, number, number];
/** Where it stands: the middle of its crest on the water, and the way it was going (fx, fz), to the fire. */
export interface Wave { x: number; z: number; fx: number; fz: number }
/** It is cut in a measure of its own, and stands so many times as large, and so much taller yet than a wave of the sea is for its length. */
export const SIZE = 1.5, TALL = 1.28;
/** How high it is in its middle before that, and how far along its crest it goes to both sides, in that measure. */
export const HIGH = 46, HALF = 96;
/** How far out of its middle anything of it lies, metres. */
export const WAVE_REACH = 128 * SIZE;
const NEAREST = 240, FARTHEST = 640;

/** What the land answers (heightAt.ts waveOf): how high it is, with every rock that stands in its seas where none gives way to the wave (`rocks`); and whether something else has a place. */
export interface Asked { land(x: number, z: number): number; keeps(x: number, z: number): boolean; rocks: boolean }
const placed = new WeakMap<Noise, Wave | null>();
/** The one in a world, or null where no water near the village has the room. */
export function waveIn(noise2D: Noise, asked: Asked): Wave | null {
  let w = placed.get(noise2D);
  if (w === undefined) placed.set(noise2D, w = seek(asked));
  return w;
}
function seek({ land, keeps, rocks }: Asked): Wave | null {
  const known = new Map<number, number>(), tall = rocks ? -18 : -27, near = rocks ? 8 : 16;
  /** How deep the water is, on a grid of eight metres; less than nought is dry, and how high. */
  const deep = (x: number, z: number) => {
    const i = Math.round(x / 8), j = Math.round(z / 8), key = i * 4096 + j;
    let d = known.get(key);
    if (d === undefined) known.set(key, d = SEA_LEVEL - land(i * 8, j * 8));
    return d;
  };
  /** Whether it has all of its place to itself. */
  const free = (w: Wave) => {
    for (let u = -96; u <= 96; u += 24) for (let v = -84; v <= 72; v += 26) if (keeps(Math.round(w.x + (w.fz * u + w.fx * v) * SIZE), Math.round(w.z + (w.fz * v - w.fx * u) * SIZE))) return false;
    return true;
  };
  const up = -deep(0, 0) + 3;
  let best: Wave | null = null, most = 0;
  for (let r = NEAREST; r <= FARTHEST; r += 16) {
    if (best && r > Math.hypot(best.x, best.z) + 130) break;
    for (let k = 0, n = Math.round(r / 3); k < n; k++) {
      const a = (k / n) * TAU, x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (deep(x, z) < 2) continue;
      for (const turn of [0, -0.3, 0.3, -0.6, 0.6]) {
        const t = a + Math.PI + turn, fx = Math.sin(t), fz = Math.cos(t), at = (u: number, v: number) => deep(x + (fz * u + fx * v) * SIZE, z + (fz * v - fx * u) * SIZE);
        // Water under most of it, nothing that would stand out of it, and a shore before it that one can walk onto its ice from.
        let wet = 0, all = 0, rock = false, shore = 0;
        for (let u = -88; u <= 88 && !rock; u += near) for (let v = -72; v <= 40; v += near) { const d = at(u, v); all++; if (d > 0.5) wet++; else if (d < tall && Math.abs(u) < 86 && v > -50) { rock = true; break; } }
        if (rock || wet / all < 0.5) continue;
        for (let u = -48; u <= 48; u += 16) for (const v of [56, 72]) { const d = at(u, v); if (d < 0 && d > -7) shore++; }
        // And it is seen from the village, over hills and between rocks.
        let seen = 0;
        for (const u of [-44, -22, 0, 22, 44]) {
          const tx = x + fz * u * SIZE, tz = z - fx * u * SIZE, d = Math.hypot(tx, tz);
          let clear = true;
          for (let s = 24; s < d - 24 && clear; s += 16) clear = -deep((tx * s) / d, (tz * s) / d) < up + ((HIGH * TALL * SIZE * 0.6 - up) * s) / d;
          if (clear) seen++;
        }
        const good = wet / all + Math.min(shore, 6) * 0.06 + seen * 0.24 - r / 500 - Math.abs(turn) * 0.45 + 0.6;
        if (good > most && free({ x, z, fx, fz })) { most = good; best = { x: Math.round(x), z: Math.round(z), fx, fz }; }
      }
    }
  }
  return best;
}
/** Whether a rock there would stand in it, or between it and the village. */
export function waveClears(w: Wave, x: number, z: number) {
  const { a, b } = toWave(w, x, z);
  return b > -80 && b < Math.hypot(w.x, w.z) / SIZE && Math.abs(a) < 112 - Math.max(0, b - 50) * 0.3;
}

/** From its own frame, `a` along the crest, `y` over the water and `b` toward the fire, in its own measure, to the world. */
export const fromWave = (w: Wave, [a, y, b]: P3): P3 => [w.x + (w.fz * a + w.fx * b) * SIZE, SEA_LEVEL + y * SIZE, w.z + (w.fz * b - w.fx * a) * SIZE];
export const toWave = (w: Wave, x: number, z: number) => { const dx = (x - w.x) / SIZE, dz = (z - w.z) / SIZE; return { a: dx * w.fz - dz * w.fx, b: dx * w.fx + dz * w.fz }; };

// What it is cut from, looking along the crest: from its heel in the water behind, up its back, over the crest to the tip of its lip, back under that and down its
// hollow face to the ice before it, whose edge goes down into the water, so that one can wade up on it. As it is where it only swells; where it curls; and where it has come all the way over, a hall of ice one can walk through.
const SWELLS: readonly [number, number][] = [[-80, -3], [-60, 3], [-42, 11], [-26, 22], [-13, 33], [-4, 41], [1, 45], [4, 46], [6, 45.6], [7, 44.6], [7.4, 43.5], [7.8, 41], [8.4, 37], [9, 31], [9.6, 25], [11, 17], [14, 9], [20, 3], [30, 0.7], [44, 0.35], [49, -1.3]];
const CURLS: readonly [number, number][] = [[-80, -3], [-60, 4], [-42, 13], [-26, 25], [-12, 36], [0, 43.5], [11, 46], [21, 43], [28, 36], [31, 27.5], [28.6, 28.5], [25, 35], [16, 40], [5, 38.5], [-4, 31], [-8.5, 20], [-6, 9], [3, 2.2], [18, 0.6], [42, 0.35], [47, -1.3]];
const CLOSES: readonly [number, number][] = [[-80, -3], [-60, 4], [-42, 13], [-26, 25], [-12, 36], [0, 43.5], [13, 46], [27, 41], [37, 29], [42.5, -0.5], [39.6, -0.4], [37.6, 13], [31, 27], [19, 36], [4, 34], [-6, 22], [-6, 9], [3, 2.2], [18, 0.6], [36, 0.35], [41, -1.3]];
/** Where on that line its crest, the tip of its lip, its face and its foot are. */
export const CREST = 6, TIP = 9, FACE = 14, FOOT = 18, LAST = 20;

/** Where on its face the fire's light met it: along the crest, and on the line from its heel. */
export const STRUCK = { a: 2, v: FACE + 0.5 } as const;
/** Where a ship was climbing it when it froze: along the crest and along the line, how far off straight up she was heading, and how far she heeled, radians. */
export const CAUGHT = { a: -18, v: FACE + 0.75, off: 0.3, heel: 0.16 } as const;

/** How far over it has come at `a` along the crest: 0 a swell, 0.5 a lip that hangs, 1 a hall. */
export const curlAt = (a: number) => (0.5 * smoothstep(-80, -28, a) + 0.5 * smoothstep(4, 27, a)) * (1 - 0.94 * smoothstep(54, 84, a));
/** How high it stands there, its crest never quite level. */
export const highAt = (a: number) => HIGH * (1 - Math.min(1, Math.abs(a) / HALF) ** 2.5) ** 1.1 * (1 + 0.035 * Math.sin(a * 0.13 + 1) + 0.02 * Math.sin(a * 0.37)) + 0.3;
/** Its crest is a bow, its two ends the first to arrive. */
const bowAt = (a: number) => 0.0013 * a * a;

const spline = (p: readonly (readonly [number, number])[], v: number, k: 0 | 1) => {
  const i = Math.min(p.length - 2, Math.max(0, Math.floor(v))), t = v - i, a = p[Math.max(0, i - 1)]![k], b = p[i]![k], c = p[i + 1]![k], d = p[Math.min(p.length - 1, i + 2)]![k];
  return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
};
/** The plain shape: `v` from 0 at its heel to LAST at the edge of its ice. */
function plain(a: number, v: number): P3 {
  const c = curlAt(a), h = highAt(a) / HIGH, wide = mix(0.34, 1, h), k = c < 0.5 ? c * 2 : c * 2 - 1, from = c < 0.5 ? SWELLS : CURLS, to = c < 0.5 ? CURLS : CLOSES;
  const b = mix(spline(from, v, 0), spline(to, v, 0), k), y = mix(spline(from, v, 1), spline(to, v, 1), k);
  // The ice before it reaches the shore however low the wave is there.
  return [a, y > 1 ? 1 + (y - 1) * h * TALL : y, b * mix(wide, 1, smoothstep(FOOT - 2, FOOT, v)) + bowAt(a) * smoothstep(LAST - 1, FACE, v)];
}

/** Whether its ice lies over a place, from rim to rim, or nearer than `by` of its own measure to it. */
export function underWave(w: Wave, x: number, z: number, by = 0) {
  if (Math.abs(x - w.x) > WAVE_REACH + by * SIZE || Math.abs(z - w.z) > WAVE_REACH + by * SIZE) return false;
  const { a, b } = toWave(w, x, z), at = Math.max(-HALF, Math.min(HALF, a));
  return Math.abs(a) < HALF + by && b > plain(at, 0)[2] - by && b < plain(at, LAST)[2] + by;
}

/** 0 to 1, the same in every browser. */
const dice = (i: number, j: number) => { let h = Math.imul(i | 0, 0x9e3779b1) ^ Math.imul(j | 0, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35); h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function lumps(x: number, y: number, salt: number) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j), at = (p: number, q: number) => dice(i + p + salt * 977, j + q);
  return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v);
}
/** As sharp as a fold where it is highest. */
const folds = (x: number, y: number, salt: number) => 1 - Math.abs(2 * lumps(x, y, salt) - 1);

export interface WaveShape { position: Float32Array; normal: Float32Array; /** Along the crest and along the line of `plain`, metres; how thin it is there, 0 to 1; how much of it is foam. */ ice: Float32Array; index: Uint32Array; far: Uint32Array; solid: Uint32Array; /** The drops that hang before it, from this corner of `index` on. */ drops: number }

/** How many rows between one point of the line and the next, and where on it each lies. */
const ROWS = [2, 3, 4, 4, 5, 5, 6, 6, 5, 3, 5, 6, 6, 6, 6, 6, 6, 4, 2, 2] as const, VS = [0, ...ROWS.flatMap((n, i) => Array.from({ length: n }, (_, k) => i + (k + 1) / n))];
const ACROSS = 114;
/** The `c`th of the lines that it is cut in, from one end of its crest to the other: its points from heel to edge, and how far along it each is. */
function cut(c: number): { points: P3[]; runs: number[] } {
  const a = (c / ACROSS * 2 - 1) * HALF, points: P3[] = [], runs: number[] = [], rows = VS.length;
  let run = 0, last: P3 | null = null;
  const line = VS.map((v) => plain(a, v)), h = highAt(a) / HIGH, tip = line[VS.findIndex((v) => v >= TIP)]!, before = line[VS.findIndex((v) => v >= TIP) - 3]!, dl = Math.hypot(tip[1] - before[1], tip[2] - before[2]) || 1, dy = (tip[1] - before[1]) / dl, db = (tip[2] - before[2]) / dl;
  const torn = (2.6 * folds(a / 3.7, 0, 1) ** 2 + 2.2 * lumps(a / 9, 0, 2) - 1.4) * smoothstep(0.12, 0.5, h) * (1 - smoothstep(0.8, 0.98, curlAt(a)));
  line.forEach((p, r) => {
    const v = VS[r]!, q = line[Math.min(rows - 1, r + 1)]!, o = line[Math.max(0, r - 1)]!, tl = Math.hypot(q[1] - o[1], q[2] - o[2]) || 1, ny = (q[2] - o[2]) / tl, nb = -(q[1] - o[1]) / tl;
    if (last) run += Math.hypot(p[1] - last[1], p[2] - last[2]);
    last = p;
    // Up its face the water ran in long flutes; its back is rounder, lump on lump.
    const face = smoothstep(TIP, TIP + 2, v) * smoothstep(FOOT, FOOT - 2, v), back = smoothstep(0.5, 2, v) * smoothstep(CREST + 2, CREST - 1, v), slant = a + run * 0.06;
    const out = (face * ((folds(slant / 6.3, v * 0.22, 3) - 0.5) * 1.5 + (folds(slant / 2.9, v * 0.3, 4) - 0.5) * 0.6) + back * ((lumps(a / 8, v * 0.9, 5) - 0.5) * 2.2 + (folds(a / 3.6, v * 0.5, 6) - 0.5) * 0.7)) * smoothstep(0.02, 0.4, h);
    const edge = torn * smoothstep(TIP - 2.2, TIP, v) * smoothstep(TIP + 3, TIP + 0.4, v);
    points.push([a + (lumps(a / 5, v, 7) - 0.5) * 0.7, p[1] + ny * out + dy * edge, p[2] + nb * out + db * edge]); runs.push(run);
  });
  return { points, runs };
}

/** Those of its lines that were asked about, their points in metres. They are the first of all that `waveShape` has: whoever has that hands it in, and none is cut a second time. */
let lines: Float32Array[] = [];
export const knowShape = ({ position }: Pick<WaveShape, 'position'>) => { lines = Array.from({ length: ACROSS + 1 }, (_, c) => position.subarray(c * VS.length * 3, (c + 1) * VS.length * 3)); };
const lineOf = (c: number) => (lines[c] ??= Float32Array.from(cut(c).points.flat(), (v) => v * SIZE));
/** Whether a place in the world is in its ice, or anywhere under that down to the bed: in the air under its lip, and on land that comes up through it, one is not. */
export function inWave(w: Wave, x: number, y: number, z: number) {
  if (!underWave(w, x, z, 1)) return false;
  const { a, b } = toWave(w, x, z), h = y - SEA_LEVEL, c = Math.max(0, Math.min(1, (a / HALF + 1) / 2)) * ACROSS, one = Math.min(ACROSS - 1, Math.floor(c)), k = c - one, p = lineOf(one), q = lineOf(one + 1), end = p.length - 3;
  const on = (i: number) => p[i]! + (q[i]! - p[i]!) * k, at = Math.max(on(2) + 1e-3, Math.min(on(end + 2) - 1e-3, b * SIZE));
  let over = 0, y0 = on(1), b0 = on(2);
  // So many of its faces are over it, one above another.
  for (let i = 3; i <= end; i += 3) {
    const y1 = on(i + 1), b1 = on(i + 2);
    if (b0 <= at !== b1 <= at && y0 + ((y1 - y0) * (at - b0)) / (b1 - b0) > h) over++;
    y0 = y1; b0 = b1;
  }
  return over % 2 === 1;
}

/** All of it in its own frame, with its foot on the water. */
export function waveShape(): WaveShape {
  const vs = VS, rows = vs.length, cols = ACROSS + 1, grid: P3[] = [], at: number[] = [], index: number[] = [], far: number[] = [], solid: number[] = [], position: number[] = [], normal: number[] = [], ice: number[] = [];
  for (let c = 0; c < cols; c++) { const { points, runs } = cut(c); grid.push(...points); at.push(...runs); }
  const g = (c: number, r: number) => grid[Math.min(cols - 1, Math.max(0, c)) * rows + Math.min(rows - 1, Math.max(0, r))]!;
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const p = g(c, r), e = g(c + 1, r), w = g(c - 1, r), n = g(c, r + 1), s = g(c, r - 1), v = vs[r]!, h = highAt(p[0]) / HIGH;
    const ux = e[0] - w[0], uy = e[1] - w[1], uz = e[2] - w[2], tx = n[0] - s[0], ty = n[1] - s[1], tz = n[2] - s[2];
    const nx = ty * uz - tz * uy, ny = tz * ux - tx * uz, nz = tx * uy - ty * ux, l = Math.hypot(nx, ny, nz) || 1;
    position.push(...p); normal.push(nx / l, ny / l, nz / l);
    const thin = Math.max(smoothstep(2.5, CREST + 1, v) * smoothstep(FACE + 3, TIP + 2.4, v), 0.75 * smoothstep(0.75, 0.15, h) * smoothstep(0, 3, v) * smoothstep(FOOT, FACE + 1, v));
    ice.push(p[0], at[c * rows + r]!, thin, Math.max(smoothstep(CREST - 1.6, CREST + 2, v) * smoothstep(TIP + 1.5, TIP + 0.2, v), 0.45 * smoothstep(FOOT - 1.6, FOOT - 0.4, v) * smoothstep(LAST - 1, FOOT, v)));
  }
  const sheet = (to: number[], dc: number, dr: number) => {
    const rs = Array.from({ length: Math.ceil((rows - 1) / dr) + 1 }, (_, k) => Math.min(rows - 1, k * dr));
    for (let c = 0; c + dc < cols; c += dc) for (let k = 0; k + 1 < rs.length; k++) { const A = c * rows + rs[k]!, B = (c + dc) * rows + rs[k]!, C = c * rows + rs[k + 1]!, D = (c + dc) * rows + rs[k + 1]!; to.push(A, C, B, B, C, D); }
  };
  sheet(index, 1, 1); sheet(far, 3, 3); sheet(solid, 2, 2);
  // Under water its rim goes on straight down into the bed: nobody dives in under it, where there is nothing.
  const rim: [number, number][] = [...Array.from({ length: cols }, (_, c) => [c, rows - 1] as [number, number]), ...Array.from({ length: rows - 1 }, (_, k) => [cols - 1, rows - 2 - k] as [number, number]),
    ...Array.from({ length: cols - 1 }, (_, k) => [cols - 2 - k, 0] as [number, number]), ...Array.from({ length: rows - 1 }, (_, k) => [0, k + 1] as [number, number])], deep = position.length / 3;
  for (const [c, r] of rim) { const p = g(c, r), i = (c * rows + r) * 4, ends = c === 0 || c === cols - 1; position.push(p[0], -18, p[2]); normal.push(ends ? Math.sign(c - 1) : 0, 0, ends ? 0 : Math.sign(r - 1)); ice.push(p[0], ice[i + 1]! + (r ? 18 : -18), 0.05, 0); }
  for (const [to, step] of [[index, 1], [solid, 2]] as const) for (let k = 0; k + 1 < rim.length; k += step) {
    const n = Math.min(rim.length - 1, k + step), A = rim[k]![0] * rows + rim[k]![1], B = rim[n]![0] * rows + rim[n]![1];
    to.push(A, deep + k, B, B, deep + k, deep + n);
  }

  // Claws of ice at the edge of the lip and icicles under it; where it came down, the water that it threw up.
  const r01 = seeded(4711), V: P3 = [0, 1, 0];
  const claw = (from: P3, way: P3, bend: P3, long: number, wide: number, to: number[], sides = 5, rings = 5) => {
    const first = position.length / 3;
    for (let i = 0; i <= rings; i++) {
      const t = i / rings, d = [0, 1, 2].map((k) => way[k]! + bend[k]! * t) as P3, dl = Math.hypot(...d) || 1, mid = [0, 1, 2].map((k) => from[k]! + (way[k]! * t + bend[k]! * t * t * 0.5) * long) as P3, w = wide * (1 - t) ** 0.8 * (1 + 0.18 * Math.sin(i * 2.4 + long * 9));
      const up = Math.abs(d[1] / dl) > 0.9 ? [1, 0, 0] as P3 : V, s = cross(d, up), sl = Math.hypot(...s) || 1, o = cross(s, d), ol = Math.hypot(...o) || 1;
      for (let k = 0; k <= sides; k++) {
        const q = (k / sides) * TAU, n = [0, 1, 2].map((x) => s[x]! / sl * Math.cos(q) + o[x]! / ol * Math.sin(q)) as P3;
        position.push(mid[0] + n[0] * w, mid[1] + n[1] * w, mid[2] + n[2] * w); normal.push(...n); ice.push(mid[0] + k * 0.3, t * long + from[1], 1, 0.55 + 0.35 * t);
      }
    }
    for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) { const A = first + i * (sides + 1) + k, B = A + sides + 1; to.push(A, B, A + 1, A + 1, B, B + 1); }
  };
  for (let i = 0; i < 270; i++) {
    const a = (r01() * 2 - 1) * 80, c = curlAt(a), h = highAt(a) / HIGH;
    if (c > 0.9 || h < 0.25) continue;
    const v = TIP - 0.9 + r01() * 1.1, p = onShape(a, v), q = onShape(a, v - 0.6), dl = Math.hypot(p[1] - q[1], p[2] - q[2]) || 1, way: P3 = [(r01() - 0.5) * 0.7, (p[1] - q[1]) / dl, (p[2] - q[2]) / dl], long = (1.2 + 4.6 * r01() ** 1.6) * mix(0.5, 1, h);
    claw(p, way, [(r01() - 0.5) * 0.5, -0.75 * r01(), -0.9 * r01() * c], long, 0.085 * long + 0.07, index, 4, 4);
  }
  for (let i = 0; i < 120; i++) {
    const a = (r01() * 2 - 1) * 74, c = curlAt(a), v = TIP + 1.2 + 2.6 * r01();
    if (c < 0.3) continue;
    claw(onShape(a, v), [0, -1, 0.05], [0, 0, 0], (1 + 4.2 * r01() ** 2) * highAt(a) / HIGH, 0.16 + 0.2 * r01(), index, 4, 3);
  }
  for (let i = 0; i < 90; i++) {
    const a = 22 + 42 * r01();
    if (curlAt(a) < 0.72) continue;
    const s = (r01() - 0.3) * 1.5, p: P3 = [a, 0.1, 43.5 + bowAt(a) + r01() * 2.5];
    claw(p, [(r01() - 0.5) * 1.5, 0.95, 0.2 + s * 0.5], [(r01() - 0.5) * 0.9, -0.5 * r01(), 0.5 * (r01() - 0.2)], 1.2 + 6.5 * r01() ** 2.4, 0.2 + 0.45 * r01(), index, 5, 4);
  }
  // And round the ship that it caught.
  const q0 = onShape(CAUGHT.a, CAUGHT.v), q1 = onShape(CAUGHT.a, CAUGHT.v - 0.6), ul = Math.hypot(q1[1] - q0[1], q1[2] - q0[2]), up: P3 = [0, (q1[1] - q0[1]) / ul, (q1[2] - q0[2]) / ul], off: P3 = [0, -up[2], up[1]];
  for (let i = 0; i < 64; i++) {
    const q = (i / 64) * TAU, c = Math.cos(q), s = Math.sin(q), x = 2.7 * c, y = 8.3 * s, t = CAUGHT.off, u = x * Math.cos(t) - y * Math.sin(t), v = x * Math.sin(t) + y * Math.cos(t), w = [c * Math.cos(t) - s * Math.sin(t), c * Math.sin(t) + s * Math.cos(t)] as const, k = 0.3 + 0.5 * r01();
    claw([q0[0] + u, q0[1] + up[1] * v - off[1] * 0.5, q0[2] + up[2] * v - off[2] * 0.5], [w[0] * k, (up[1] * w[1]) * k + off[1], (up[2] * w[1]) * k + off[2]], [w[0] * 0.5, up[1] * w[1] * 0.5 - 0.4, up[2] * w[1] * 0.5], 0.9 + 2.3 * r01() ** 2, 0.3 + 0.3 * r01(), index, 4, 3);
  }
  // Every drop that it threw stands where it was when the light came.
  const drops = index.length;
  for (let i = 0; i < 520; i++) {
    const a = (r01() * 2 - 1) * 78, c = curlAt(a), h = highAt(a) / HIGH;
    if (h < 0.3) continue;
    const p = onShape(a, c > 0.85 ? CREST + 2 * r01() : TIP - 2.4 * r01()), d = 0.8 + 15 * r01() ** 1.7, up = r01(), size = (0.05 + 0.3 * r01() ** 3.5) * (1 - d / 26), q = r01() * TAU, lean = (r01() - 0.5) * 1.2;
    const at3: P3 = [p[0] + (r01() - 0.5) * 6, p[1] + (up * 1.15 - 0.45) * d * 0.9 + 0.6, p[2] + d * (0.5 + 0.5 * r01())], first = position.length / 3, x = Math.cos(q), z = Math.sin(q);
    if (at3[1] < 1.5) continue;
    for (const [nx, ny, nz] of [[x, lean, z], [-z, 0, x], [-x, -lean, -z], [z, 0, -x], [lean * 0.4, 1, 0], [-lean * 0.4, -1, 0]] as const) {
      const l = Math.hypot(nx, ny, nz), long = Math.abs(ny) > 0.9 ? 1.7 : 1;
      position.push(at3[0] + nx * size * long, at3[1] + ny * size * long, at3[2] + nz * size * long); normal.push(nx / l, ny / l, nz / l); ice.push(i * 3.1, i * 7.7, 1, 0.5);
    }
    for (let k = 0; k < 4; k++) { const A = first + k, B = first + (k + 1) % 4; index.push(A, first + 4, B, B, first + 5, A); }
  }
  for (let i = 0; i < ice.length; i += 4) { ice[i]! *= SIZE; ice[i + 1]! *= SIZE; }
  return { position: new Float32Array(position).map((v) => v * SIZE), normal: new Float32Array(normal), ice: new Float32Array(ice), index: new Uint32Array(index), far: new Uint32Array(far), solid: new Uint32Array(solid), drops };
}
const cross = (a: readonly number[], b: readonly number[]): P3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
/** A point of its plain shape, in its own measure. */
const onShape = (a: number, v: number): P3 => plain(a, v);
/** How far along its line that is from its heel, metres, as the ice's corners count it. */
export function runAt(a: number, v: number) {
  let run = 0, last = plain(a, 0);
  for (let k = 1; k <= 200; k++) { const p = plain(a, (v * k) / 200); run += Math.hypot(p[1] - last[1], p[2] - last[2]); last = p; }
  return run * SIZE;
}
/** And the point in metres. */
export const onWaveAt = (a: number, v: number) => plain(a, v).map((n) => n * SIZE) as P3;
