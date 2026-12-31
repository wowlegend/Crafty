// hotspring.ts: the shape of a warm spring's terraces: a horseshoe of round pools on a hill of pale stone, each brimming over into those below it, and at
// the back, over them all, the vent. One design, made of numbers: render/hotspring.job.ts has it shaped off the page. In its landmark's own frame: x right, z
// front (toward the Hearth), the ground at 0. Pure.
import { makeSeededRandom } from '../game/seededRandom.ts';
import { smoothstep } from '../utils/maths.ts';

/** One pool: its middle, how high its rim stands, and how far out that is at each of SIDES ways round. */
export interface Pool { x: number; z: number; y: number; out: number[]; wide: number }
export const SIDES = 60;
const TAU = Math.PI * 2;
/** Clear ground in the middle, metres, how far out the hill goes, and how high. */
export const COURT_M = 6, OUT_M = 26, HIGH_M = 9.6;
/** The vent, at the very top: where what comes out of the hill comes out. */
export const VENT = Object.freeze({ x: 0, z: -15.6, y: 10.4, wide: 1.5 });
/** How deep the water stands in a pool under its rim's top, and how far under that its floor is. */
export const BRIM_M = 0.09, WADE_M = 0.5;

/** The hill the pools stand on. */
export function hillAt(x: number, z: number) {
  const r = Math.hypot(x, z), a = Math.abs(Math.atan2(x, -z)); // 0 at the back
  const round = smoothstep(2.35, 0.25, a + 0.12 * Math.sin(a * 5 + x * 0.2)), up = Math.min(1, Math.max(0, (r - COURT_M) / 10.5)) ** 0.9, down = smoothstep(OUT_M + 0.5, 17.5, r);
  const top = smoothstep(8.5, 1.8, Math.hypot(x - VENT.x, z - VENT.z)) * 2.5;
  return (HIGH_M - 2.1) * round * up * down ** 0.8 + top;
}

/** How high the hill's own stone lies between them. */
const lay = (x: number, z: number) => { const y = hillAt(x, z); return y < 0.3 ? -0.8 : y - 0.42 * smoothstep(0.3, 1.2, y) - 0.25; };

/** Water that comes down a hill lies along it: a pool is longer across the slope than down it. How long a step from its middle is, so measured, at `x`, `z`. */
const LONG = 1.5, SHORT = 0.82;
function lies(x: number, z: number) {
  const gx = hillAt(x + 0.8, z) - hillAt(x - 0.8, z), gz = hillAt(x, z + 0.8) - hillAt(x, z - 0.8), g = Math.hypot(gx, gz), k = smoothstep(0.05, 0.5, g), l = 1 + (LONG - 1) * k, w = 1 + (SHORT - 1) * k, c = gx / (g || 1), s = gz / (g || 1);
  return { u: (dx: number, dz: number) => (dz * c - dx * s) / l, v: (dx: number, dz: number) => (dx * c + dz * s) / w };
}

let made: readonly Pool[] | null = null;
/** What a helper has found them to be, so that the page need not. */
export const poolsAre = (found: readonly Pool[]) => { made ??= found; };
/** Its pools, the highest first. */
export function pools(): readonly Pool[] {
  if (made) return made;
  const r = makeSeededRandom('warm springs'), at: { x: number; z: number; y: number; size: number; way: ReturnType<typeof lies> }[] = [{ x: VENT.x, z: VENT.z, y: VENT.y - 0.55, size: 2.7, way: lies(VENT.x, VENT.z) }];
  // The great ones first, then small ones wherever there is room between; where it is steep one stands close over the other, as steps do.
  for (let k = 0; k < 11000; k++) {
    const x = (r() * 2 - 1) * OUT_M, z = (r() * 2 - 1) * OUT_M, h = hillAt(x, z), dice = r();
    if (h < 0.55 || Math.hypot(x, z) < COURT_M + 1) continue;
    const size = k > 9000 ? (h < 0.9 ? 0 : 0.62 + 0.7 * dice * (1 - k / 11000) * 5.5) : (3.1 - 1.5 * smoothstep(1, HIGH_M, h)) * (0.62 + 0.75 * dice * dice);
    if (!size) continue;
    const way = lies(x, z);
    if (at.every((o) => Math.hypot(way.u(o.x - x, o.z - z), way.v(o.x - x, o.z - z), (o.y - h - 0.12) * 0.95) > (o.size + size) * (k > 9000 ? 0.88 : 0.74))) at.push({ x, z, y: Math.min(VENT.y - 0.9, Math.max(0.42, h + 0.12)), size, way });
  }
  made = at.map(({ x, z, y, size, way }, i) => {
    const phase = i * 2.399, out = Array.from({ length: SIDES }, (_, k) => {
      const a = (k / SIDES) * TAU, u = way.u(Math.cos(a), Math.sin(a)), v = way.v(Math.cos(a), Math.sin(a)), one = Math.hypot(u, v), c = u / one, s = v / one;
      // Out to where the next one begins, and a little over it where that stands higher; round all the same.
      let soft = 1 / (size * 1.5) ** 6;
      for (const o of at) {
        const dx = way.u(o.x - x, o.z - z), dz = way.v(o.x - x, o.z - z), d = Math.hypot(dx, dz), along = dx * c + dz * s;
        if (d < 0.01 || d > 9 || along <= 0.05) continue;
        const reach = ((d * d + size * size - o.size * o.size) / 2) / along + (o.y > y ? 0.7 : 0.22);
        soft += 1 / Math.max(0.6, reach) ** 6;
      }
      return Math.max(0.7, soft ** (-1 / 6) / one) * (1 + 0.05 * Math.sin(a * 3 + phase) + 0.035 * Math.sin(a * 5 - phase * 2) + 0.025 * Math.sin(a * 8 + phase * 3));
    });
    return { x, z, y, out, wide: size };
  }).sort((p, q) => q.y - p.y);
  return made;
}

/** Whether (x, z) is within a pool's rim, `clear` metres in from it. */
function inside(p: Pool, x: number, z: number, clear: number) {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  return d < p.wide * 2.6 && d < p.out[Math.round(((Math.atan2(dz, dx) / TAU) * SIDES + SIDES) % SIDES) % SIDES]! - clear;
}
/** The pool a body whose feet are at (x, y, z) stands in, or null. */
export function poolAt(x: number, y: number, z: number): Pool | null {
  return pools().find((p) => y <= p.y + 0.1 && y >= p.y - WADE_M - 0.6 && inside(p, x, z, 0.15)) ?? null;
}

/** Which part of the stone is water, seen from afar: added to its dice. */
export const POOL = 2;
export interface Shaped { position: Float32Array; normal: Float32Array; /** For the stone: how dark it stands, how wet, how near a rim, its dice. For water: 0 in the middle to 1 at the rim, dice, how high, how wide. */ own: Float32Array; index: Uint32Array }

/** The profile of a pool's wall: metres out from its rim's middle and metres up from its rim's top, from the water's edge over the lip and down. */
const WALL = [[-0.42, -WADE_M], [-0.24, -0.16], [-0.13, -0.01], [0, 0.03], [0.1, -0.03], [0.13, -0.18], [0.1, -0.5], [0.2, -1.05], [0.3, -1.9], [0.55, -3.2]] as const;
const SMALL = [[-0.3, -WADE_M], [-0.13, -0.01], [0, 0.03], [0.11, -0.1], [0.1, -0.5], [0.24, -1.3], [0.5, -3.2]] as const;
const SOLID = [[-0.24, -WADE_M], [-0.1, 0.02], [0.1, 0], [0.18, -1], [0.45, -3.2]] as const;
const FAR = [[-0.12, 0.02], [0.12, 0], [0.4, -3.2]] as const;

/** Every how many of its sides one is drawn. */
const stepOf = (p: Pool) => (p.wide > 2.2 ? 2 : p.wide > 1.1 ? 3 : 4);
/** The stone at a level: 0 as one sees it near by, 1 from afar, 2 what a body stands on. */
export function stoneOf(level: 0 | 1 | 2): Shaped {
  const position: number[] = [], normal: number[] = [], own: number[] = [], index: number[] = [];
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, ...o: readonly [number, number, number, number]) => { const l = Math.hypot(nx, ny, nz) || 1; position.push(x, y, z); normal.push(nx / l, ny / l, nz / l); own.push(...o); return position.length / 3 - 1; };
  pools().forEach((p, i) => {
    const great = p.wide > 1.45;
    if (level === 1 && !great) return;
    const step = level === 1 ? 6 : stepOf(p) * (level ? 2 : 1), wall = [great ? WALL : SMALL, FAR, SOLID][level]!;
    const n = SIDES / step, first = position.length / 3, dice = (i * 0.618) % 1;
    for (const [j, [out, up]] of wall.entries()) for (let k = 0; k < n; k++) {
      const a = (k * step / SIDES) * TAU, c = Math.cos(a), s = Math.sin(a), y = Math.max(-0.7, p.y + up);
      // The stone hangs down a wall in folds, as wax does.
      const fold = up < -0.1 && out > 0 ? Math.abs(Math.sin(a * p.wide * 3.1 + dice * 9)) * Math.min(0.3, -up * 0.16) + Math.sin(a * 7 + dice * 20) * 0.06 * Math.min(1, -up) : 0, r = p.out[k * step]! + out + fold;
      const [o0, u0] = wall[Math.max(0, j - 1)]!, [o1, u1] = wall[Math.min(wall.length - 1, j + 1)]!;
      put(p.x + c * r, y, p.z + s * r, c * (u0 - u1), o1 - o0, s * (u0 - u1), out <= 0 ? 1 : 1 - 0.55 * smoothstep(0, -2.4, up) - 0.3 * fold, out < -0.1 ? 1 : smoothstep(0.3, 0, -up) * 0.5 + 0.3, smoothstep(0.5, 0.02, Math.abs(up)), dice);
    }
    for (let j = 0; j + 1 < wall.length; j++) for (let k = 0; k < n; k++) { const a = first + j * n + k, b = first + j * n + ((k + 1) % n); index.push(a, b, a + n, b, b + n, a + n); }
    // Its floor; from afar the water itself.
    const mid = level === 1 ? put(p.x, p.y - BRIM_M - 0.05, p.z, 0, 1, 0, 1, 1, 0, dice + POOL) : put(p.x, p.y - WADE_M - (level === 2 ? 0 : 0.12), p.z, 0, 1, 0, 1, 1, 0, dice), ring = position.length / 3;
    if (level === 1) for (let k = 0; k < n; k++) { const a = (k * step / SIDES) * TAU, r = p.out[k * step]! - 0.1; put(p.x + Math.cos(a) * r, p.y - BRIM_M - 0.05, p.z + Math.sin(a) * r, 0, 1, 0, 1, 1, 0, dice + POOL); }
    for (let k = 0; k < n; k++) index.push(mid, (level === 1 ? ring : first) + ((k + 1) % n), (level === 1 ? ring : first) + k);
  });
  // What nobody can see of them, or stand on: what is in the hill, in the ground, or under another's floor.
  const under = new Uint8Array(position.length / 3).map((_, v) => { const [x, y, z] = [position[v * 3]!, position[v * 3 + 1]!, position[v * 3 + 2]!]; return +(y < lay(x, z) - 0.12 || y < -0.35 || pools().some((p) => y < p.y - WADE_M - 0.15 && inside(p, x, z, 0.1))); });
  let kept = 0;
  for (let i = 0; i < index.length; i += 3) if (!(under[index[i]!] && under[index[i + 1]!] && under[index[i + 2]!])) { index[kept++] = index[i]!; index[kept++] = index[i + 1]!; index[kept++] = index[i + 2]!; }
  index.length = kept;
  // What is between them, and under them all.
  const cell = level === 0 ? 1 : level === 1 ? 4 : 2, m = Math.round((OUT_M * 2 + 4) / cell), first = position.length / 3;
  for (let i = 0; i <= m; i++) for (let j = 0; j <= m; j++) { const x = (i - m / 2) * cell, z = (j - m / 2) * cell; put(x, lay(x, z), z, lay(x - 0.5, z) - lay(x + 0.5, z), 1, lay(x, z - 0.5) - lay(x, z + 0.5), 0.8, 0.2, 0, 0.5); }
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const a = first + i * (m + 1) + j, b = a + m + 1; if ([a, a + 1, b, b + 1].some((q) => position[q * 3 + 1]! > -0.75)) index.push(a, a + 1, b, b, a + 1, b + 1); }
  // The mouth of the vent, just out of the highest pool's water.
  const v = position.length / 3, N = level === 0 ? 24 : 10, MOUTH = [[1.05, -0.62], [0.88, -0.2], [0.68, 0.06], [0.5, 0], [0.4, -0.3], [0.36, -1.2]] as const;
  for (const [r, y] of MOUTH) for (let k = 0; k < N; k++) { const a = (k / N) * TAU, w = r * (1 + 0.09 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 7)), c = Math.cos(a), s = Math.sin(a), inn = r < 0.5; put(VENT.x + c * w, VENT.y - 0.48 + y, VENT.z + s * w, inn ? -c : c, inn ? 0.1 : 0.8, inn ? -s : s, inn ? 0.25 : 1, 0.8, 0.4, 0.2); }
  for (let j = 0; j + 1 < MOUTH.length; j++) for (let k = 0; k < N; k++) { const a = v + j * N + k, b = v + j * N + ((k + 1) % N); index.push(a, a + N, b, b, a + N, b + N); }
  return { position: new Float32Array(position), normal: new Float32Array(normal), own: new Float32Array(own), index: new Uint32Array(index) };
}

/** The water in them: a sheet to a pool. */
export function waterOf(): Shaped {
  const position: number[] = [], normal: number[] = [], own: number[] = [], index: number[] = [];
  pools().forEach((p, i) => {
    const step = stepOf(p), n = SIDES / step, rings = 6 - step;
    const first = position.length / 3, dice = (i * 0.618) % 1, put = (x: number, z: number, rim: number) => { position.push(x, p.y - BRIM_M, z); normal.push(0, 1, 0); own.push(rim, dice, p.y, p.wide); };
    put(p.x, p.z, 0);
    for (let j = 1; j <= rings; j++) for (let k = 0; k < n; k++) { const t = 1 - (1 - j / rings) ** 1.5, a = (k * step / SIDES) * TAU, r = (p.out[k * step]! - 0.12) * t; put(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, t); }
    for (let k = 0; k < n; k++) index.push(first, first + 1 + ((k + 1) % n), first + 1 + k);
    for (let j = 0; j + 1 < rings; j++) for (let k = 0; k < n; k++) { const a = first + 1 + j * n + k, b = first + 1 + j * n + ((k + 1) % n); index.push(a, b, a + n, b, b + n, a + n); }
  });
  return { position: new Float32Array(position), normal: new Float32Array(normal), own: new Float32Array(own), index: new Uint32Array(index) };
}
