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
/** The white crust that the water has laid over the ground about them, where whoever comes walks up: 1 in its midst, 0 where the grass begins. */
export function crustAt(x: number, z: number) {
  const a = Math.atan2(x, z), torn = 1.5 * Math.sin(a * 5 + 1) + 0.9 * Math.sin(a * 11 + 2.4) + 0.6 * Math.sin(a * 23), r = Math.hypot(x, z);
  const front = smoothstep(18 + torn, 13 + torn, r) * smoothstep(1.35, 0.9, Math.abs(a)), court = smoothstep(COURT_M + 5.5 + torn * 0.5, COURT_M + 2.5 + torn * 0.5, r), foot = smoothstep(0.02, 0.3, hillAt(x * 0.92, z * 0.92));
  return Math.max(front, court, foot);
}
/** The higher of two, with no edge where they meet. */
const both = (a: number, b: number) => Math.log(Math.exp(a / 0.07) + Math.exp(b / 0.07)) * 0.07;
/** How high the crust lies. */
const crusted = (x: number, z: number) => both(lay(x, z), -0.09 + 0.13 * smoothstep(0, 0.3, crustAt(x, z)) + 0.018 * Math.sin(x * 1.7) * Math.sin(z * 1.9));

/** Water that comes down a hill lies along it: a pool is longer across the slope than down it. How long a step from its middle is, so measured, at `x`, `z`. */
const LONG = 1.5, SHORT = 0.82;
function lies(x: number, z: number) {
  const gx = hillAt(x + 0.8, z) - hillAt(x - 0.8, z), gz = hillAt(x, z + 0.8) - hillAt(x, z - 0.8), g = Math.hypot(gx, gz), k = smoothstep(0.05, 0.5, g), l = 1 + (LONG - 1) * k, w = 1 + (SHORT - 1) * k, c = gx / (g || 1), s = gz / (g || 1);
  return { u: (dx: number, dz: number) => (dz * c - dx * s) / l, v: (dx: number, dz: number) => (dx * c + dz * s) / w };
}

/** And on the level it is as long as it is wide. */
const ROUND: ReturnType<typeof lies> = { u: (dx) => dx, v: (_, dz) => dz };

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
  made = rimmed(at, 0.7, 0.22).sort((p, q) => q.y - p.y);
  return made;
}
/** Each with its rim, out to where the next one begins, `over` that one's where it stands higher and `clear` of it where not; and round all the same. */
function rimmed(at: readonly { x: number; z: number; y: number; size: number; way?: ReturnType<typeof lies> }[], over: number, clear: number, wave = 1, room = 1.5): Pool[] {
  return at.map(({ x, z, y, size, way = ROUND }, i) => {
    const phase = i * 2.399, out = Array.from({ length: SIDES }, (_, k) => {
      const a = (k / SIDES) * TAU, u = way.u(Math.cos(a), Math.sin(a)), v = way.v(Math.cos(a), Math.sin(a)), one = Math.hypot(u, v), c = u / one, s = v / one;
      let soft = 1 / (size * room) ** 6;
      for (const o of at) {
        const dx = way.u(o.x - x, o.z - z), dz = way.v(o.x - x, o.z - z), d = Math.hypot(dx, dz), along = dx * c + dz * s;
        if (d < 0.01 || d > 9 || along <= 0.05) continue;
        const reach = ((d * d + size * size - o.size * o.size) / 2) / along + (o.y > y ? over : clear);
        soft += 1 / Math.max(0.6, reach) ** 6;
      }
      return Math.max(0.7, soft ** (-1 / 6) / one) * (1 + wave * (0.05 * Math.sin(a * 3 + phase) + 0.035 * Math.sin(a * 5 - phase * 2) + 0.025 * Math.sin(a * 8 + phase * 3)));
    });
    return { x, z, y, out, wide: size };
  });
}

let shallow: readonly Pool[] | null = null;
/** The shallow ones on the crust, an ankle deep behind rims a hand high, by which one comes up to the great ones: to look at and to walk through. */
export function gours(): readonly Pool[] {
  if (shallow) return shallow;
  const r = makeSeededRandom('warm springs, the court'), at: { x: number; z: number; y: number; size: number }[] = [], great = pools();
  for (let k = 0; k < 9000; k++) {
    const x = (r() * 2 - 1) * 19, z = (r() * 2 - 1) * 19, much = crustAt(x, z), dice = r(), size = (k > 5000 ? 0.4 + 0.3 * dice : 0.6 + 1.1 * dice ** 2.4) * (0.65 + 0.35 * much);
    if (much < 0.5 || hillAt(x, z) > 0.42 || great.some((p) => Math.hypot(p.x - x, p.z - z) < p.wide + size * 0.5)) continue;
    if (at.every((o) => Math.hypot(o.x - x, o.z - z) > (o.size + size) * 0.84)) at.push({ x, z, y: 0.075 + 0.13 * smoothstep(12, -7, z) + 0.045 * r(), size });
  }
  shallow = rimmed(at, 0.02, -0.02, 1.2, 1.85);
  // None runs out over the grass.
  for (const p of shallow) for (let k = 0; k < SIDES; k++) { const c = Math.cos((k / SIDES) * TAU), s = Math.sin((k / SIDES) * TAU); while (p.out[k]! > 0.3 && crustAt(p.x + c * (p.out[k]! + 0.3), p.z + s * (p.out[k]! + 0.3)) < 0.3) p.out[k]! -= 0.1; }
  // And no dam has a corner.
  for (const p of shallow) { const was = [...p.out]; p.out.forEach((_, k) => { p.out[k] = ((was[k]! * 2 + was[(k + 1) % SIDES]! + was[(k + 2) % SIDES]! + was[(k + SIDES - 1) % SIDES]! + was[(k + SIDES - 2) % SIDES]!) / 6) * 0.965; }); }
  // Two dams meet, and never cross.
  for (const p of shallow) p.out.forEach((_, k) => {
    const c = Math.cos((k / SIDES) * TAU), s = Math.sin((k / SIDES) * TAU);
    for (const o of shallow!) { const dx = o.x - p.x, dz = o.z - p.z, d2 = dx * dx + dz * dz, to = dx * c + dz * s; if (d2 > 0.01 && d2 < 40 && to > 0.05) p.out[k] = Math.max(0.2, Math.min(p.out[k]!, (d2 + p.wide ** 2 - o.wide ** 2) / 2 / to - 0.05)); }
  });
  return shallow;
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

/** What of the stone is water as it is painted, seen from afar, and what is the crust on the ground: added to its dice. */
export const POOL = 2, CRUST = 4;
export interface Shaped {
  position: Float32Array; normal: Float32Array;
  /** For the stone: how open it stands, how wet, how near a rim, its dice. For water: 0 in the middle to 1 at the rim, dice, how high, how wide. */
  own: Float32Array;
  /** Metres along a wall, to either hand from one line down it, and down it from its rim; on the level, metres across and along. */
  run: Float32Array; index: Uint32Array;
}

/** The profile of a pool's wall: metres out from its rim's middle and metres up from its rim's top, from the water's edge over a lip that stands out, in
 *  under it, and down a skirt that widens to its foot, as whatever drips does. */
const WALL = [[-0.2, -0.13], [-0.1, 0.005], [0.03, 0.035], [0.14, -0.02], [0.17, -0.12], [0.08, -0.34], [0.13, -0.9], [0.42, -1.8], [0.98, -3.2]] as const;
const SMALL = [[-0.17, -0.13], [-0.09, 0.005], [0.02, 0.03], [0.13, -0.06], [0.07, -0.3], [0.2, -1.1], [0.8, -3.2]] as const;
const SOLID = [[-0.24, -WADE_M], [-0.1, 0.02], [0.13, 0], [0.4, -1.8], [0.98, -3.2]] as const;
const FAR = [[-0.12, 0.02], [0.13, 0], [0.8, -3.2]] as const;
/** And of a shallow one's on the crust: a dam as thick as an arm. */
const DAM = [[-0.06, -0.045], [0.015, 0.022], [0.14, -0.15]] as const;

/** Every how many of its sides one is drawn. */
const stepOf = (p: Pool) => (p.wide > 2.2 ? 2 : p.wide > 1.1 ? 3 : 4);
/** The stone at a level: 0 as one sees it near by, 1 from afar, 2 what a body stands on. */
export function stoneOf(level: 0 | 1 | 2): Shaped {
  const position: number[] = [], normal: number[] = [], own: number[] = [], run: number[] = [], index: number[] = [], all = pools();
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, ...o: readonly [number, number, number, number, number?, number?]) => { const l = Math.hypot(nx, ny, nz) || 1; position.push(x, y, z); normal.push(nx / l, ny / l, nz / l); own.push(o[0], o[1], o[2], o[3]); run.push(o[4] ?? x, o[5] ?? z); return position.length / 3 - 1; };
  const ring = (p: Pool, i: number, wall: readonly (readonly [number, number])[], step: number, flag = 0) => {
    const n = SIDES / step, first = position.length / 3, dice = (i * 0.618) % 1, folds = Math.max(3, Math.round(p.wide * 2.6));
    let down = 0;
    for (const [j, [out, up]] of wall.entries()) {
      const [o0, u0] = wall[Math.max(0, j - 1)]!, [o1, u1] = wall[Math.min(wall.length - 1, j + 1)]!;
      if (out > 0) down += Math.hypot(out - o0, up - u0);
      for (let k = 0; k <= n; k++) {
        const a = (k * step / SIDES - 0.5) * TAU, c = Math.cos(a), s = Math.sin(a), y = Math.max(flag ? -0.2 : -0.7, p.y + up), low = Math.min(1, Math.max(0, -up - 0.1) / 0.9);
        // The stone hangs down a wall in great folds, and no lip is level or as thick all round.
        const fold = flag ? 0.03 * Math.sin(a * 5 + dice * 40) : (Math.abs(Math.sin(a * folds * 0.5 + dice * 9)) ** 0.7 - 0.55) * 0.34 * low + Math.sin(a * 3 + dice * 20) * 0.1 * low + (out > 0.05 ? 0.05 * Math.sin(a * folds * 1.5 + dice * 31) : 0), r = p.out[(k * step + SIDES / 2) % SIDES]! + out + fold;
        put(p.x + c * r, y, p.z + s * r, c * (u0 - u1), o1 - o0, s * (u0 - u1), out <= 0 ? 1 : 1 - 0.5 * smoothstep(0, -2.4, up) - 0.42 * smoothstep(0.1, -0.2, fold) * low, 0.5, smoothstep(0.5, 0.02, Math.abs(up)), dice + flag, a * p.wide, down);
      }
    }
    for (let j = 0; j + 1 < wall.length; j++) for (let k = 0; k < n; k++) { const a = first + j * (n + 1) + k, b = a + 1; index.push(a, b, a + n + 1, b, b + n + 1, a + n + 1); }
    return { n, first, dice };
  };
  /** A sheet across it, `up` over its rim and `shy` of it. */
  const sheet = (p: Pool, n: number, step: number, up: number, shy: number, dice: number) => {
    const mid = put(p.x, p.y + up, p.z, 0, 1, 0, 1, 1, 0, dice);
    for (let k = 0; k < n; k++) { const a = (k * step / SIDES) * TAU, r = p.out[k * step]! - shy; put(p.x + Math.cos(a) * r, p.y + up, p.z + Math.sin(a) * r, 0, 1, 0, 1, 1, 0, dice); }
    for (let k = 0; k < n; k++) index.push(mid, mid + 1 + ((k + 1) % n), mid + 1 + k);
  };
  all.forEach((p, i) => {
    const great = p.wide > 1.45;
    if (level === 1 && !great) return;
    const step = level === 1 ? 6 : stepOf(p) * (level ? 2 : 1), { n, dice } = ring(p, i, [great ? WALL : SMALL, FAR, SOLID][level]!, step);
    // Its floor, for whoever wades; to the eye its water, painted on, for as long as there is none.
    if (level === 2) sheet(p, n, step, -WADE_M, 0.24, dice); else sheet(p, level ? n : Math.floor(n / 2), level ? step : step * 2, -BRIM_M - (level ? 0.05 : 0.12), 0.1, dice + POOL);
  });
  if (level === 0) gours().forEach((p, i) => { ring(p, i, DAM, p.wide > 1.35 ? 2 : 3, CRUST); });
  // What nobody can see of them, or stand on: what is in the hill, in the ground, or under another's water.
  const under = new Uint8Array(position.length / 3).map((_, v) => { const [x, y, z] = [position[v * 3]!, position[v * 3 + 1]!, position[v * 3 + 2]!]; return +(y < lay(x, z) - 0.12 || y < -0.35 || all.some((p) => y < p.y - (level === 2 ? WADE_M + 0.15 : 0.16) && inside(p, x, z, 0.1))); });
  let kept = 0;
  for (let i = 0; i < index.length; i += 3) if (!(under[index[i]!] && under[index[i + 1]!] && under[index[i + 2]!])) { index[kept++] = index[i]!; index[kept++] = index[i + 1]!; index[kept++] = index[i + 2]!; }
  index.length = kept;
  // What is between them, and under them all, and the crust about them.
  const cell = level === 0 ? 1 : level === 1 ? 4 : 2, m = Math.round((OUT_M * 2 + 4) / cell), first = position.length / 3, high = level === 2 ? lay : crusted;
  for (let i = 0; i <= m; i++) for (let j = 0; j <= m; j++) { const x = (i - m / 2) * cell, z = (j - m / 2) * cell; put(x, high(x, z), z, high(x - 0.5, z) - high(x + 0.5, z), 1, high(x, z - 0.5) - high(x, z + 0.5), hillAt(x, z) > 0.3 ? 0.7 : 1, crustAt(x, z), 0, 0.5 + CRUST); }
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) { const a = first + i * (m + 1) + j, b = a + m + 1; if ([a, a + 1, b, b + 1].some((q) => { const y = position[q * 3 + 1]!; return y > (level === 2 ? -0.75 : -0.02) && !all.some((p) => y < p.y - 0.2 && inside(p, position[q * 3]!, position[q * 3 + 2]!, 0)); })) index.push(a, a + 1, b, b, a + 1, b + 1); }
  // The mouth of the vent, just out of the highest pool's water.
  const v = position.length / 3, N = level === 0 ? 24 : 10, MOUTH = [[1.05, -0.62], [0.88, -0.2], [0.68, 0.06], [0.5, 0], [0.4, -0.3], [0.36, -1.2]] as const;
  for (const [r, y] of MOUTH) for (let k = 0; k < N; k++) { const a = (k / N) * TAU, w = r * (1 + 0.09 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 7)), c = Math.cos(a), s = Math.sin(a), inn = r < 0.5; put(VENT.x + c * w, VENT.y - 0.48 + y, VENT.z + s * w, inn ? -c : c, inn ? 0.1 : 0.8, inn ? -s : s, inn ? 0.25 : 1, 0.8, 0.4, 0.2); }
  for (let j = 0; j + 1 < MOUTH.length; j++) for (let k = 0; k < N; k++) { const a = v + j * N + k, b = v + j * N + ((k + 1) % N); index.push(a, a + N, b, b, a + N, b + N); }
  return { position: new Float32Array(position), normal: new Float32Array(normal), own: new Float32Array(own), run: new Float32Array(run), index: new Uint32Array(index) };
}

/** The water in them: a sheet to a pool, and to each of the shallow ones. */
export function waterOf(): Shaped {
  const position: number[] = [], normal: number[] = [], own: number[] = [], run: number[] = [], index: number[] = [];
  const lies = (p: Pool, i: number, step: number, brim: number, shy: number) => {
    const n = SIDES / step, first = position.length / 3, dice = (i * 0.618) % 1, put = (x: number, z: number, rim: number) => { position.push(x, p.y - brim, z); normal.push(0, 1, 0); own.push(rim, dice, p.y, p.wide); run.push(x, z); };
    put(p.x, p.z, 0);
    for (let k = 0; k < n; k++) { const a = (k * step / SIDES) * TAU, r = p.out[k * step]! - shy; put(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 1); }
    for (let k = 0; k < n; k++) index.push(first, first + 1 + ((k + 1) % n), first + 1 + k);
  };
  pools().forEach((p, i) => { lies(p, i, stepOf(p), BRIM_M, 0.08); });
  gours().forEach((p, i) => { lies(p, i, p.wide > 1.35 ? 2 : 3, 0.03, 0.02); });
  return { position: new Float32Array(position), normal: new Float32Array(normal), own: new Float32Array(own), run: new Float32Array(run), index: new Uint32Array(index) };
}
