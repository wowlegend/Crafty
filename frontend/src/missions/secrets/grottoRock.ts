// grottoRock.ts: the rock that a blue grotto is hollowed out of (world/grottos.ts says where one stands), made off the page (missions/halls/makers.ts). It is told as
// how far a place is from its stone, a net is drawn over that, and every corner is given the light that lies on it: the day through the hole in its crown,
// and the blue of the water. In the rock's own frame: y 0 the sea's face, +x the side the way in is on, metres.
import { hash01 } from '../../game/grassVariation.ts';
import { COURSE_M, FOOT_Y, GAP, INNER, OUTER, POOL_LIGHTS, SHELF, SKYLIGHT, WAY_IN } from '../../world/grottos.ts';
import { FULL, type Baked } from '../halls/bake.ts';
import { lightAt, type P3 } from '../halls/mason.ts';

/** How fine the net is, metres, and the box it is drawn over. */
const NET = 0.5, X0 = -17, X1 = 17, Y0 = FOOT_Y, Y1 = 15, Z0 = -17, Z1 = 17;
const { min, max, abs, hypot, sin, cos, floor, sqrt } = Math;
const ease = (t: number) => t * t * (3 - 2 * t), ramp = (a: number, b: number, v: number) => ease(min(1, max(0, (v - a) / (b - a))));
/** Soft noise in space, -1 to 1. */
function soft(x: number, y: number, z: number) {
  const i = floor(x), j = floor(y), k = floor(z), u = ease(x - i), v = ease(y - j), w = ease(z - k), h = (a: number, b: number, c: number) => hash01(i + a + (j + b) * 131, k + c, 7411);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v), l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w) * 2 - 1;
}
/** A height's radius, out of a list of [height, radius] from the foot up. */
function along(list: readonly (readonly [number, number])[], y: number) {
  let i = 1;
  while (i < list.length - 1 && list[i]![0] < y) i++;
  const [ya, ra] = list[i - 1]!, [yb, rb] = list[i]!;
  return ra + (rb - ra) * ease(min(1, max(0, (y - ya) / (yb - ya))));
}
const smin = (a: number, b: number, k: number) => { const h = max(0, min(1, 0.5 + (0.5 * (b - a)) / k)); return b + (a - b) * h - k * h * (1 - h); };

/** Metres from the stone: under 0 in it. */
export function stoneAt(x: number, y: number, z: number): number {
  const r = hypot(x, z), a = Math.atan2(z, x);
  const lobes = 1.25 * cos(2 * a + 0.7) + 0.8 * cos(3 * a + 2.1) + 0.45 * cos(5 * a - 0.4), rough = soft(x / 3.1, y / 2.3, z / 3.1), fine = soft(x / 1.1, y / 0.8, z / 1.1);
  // It lies in beds, as every cliff here does: each stands out over the worn one under it.
  const h = y + 0.5 * soft(x / 9, 0, z / 9), bed = h / COURSE_M, own = hash01(floor(bed), 5, 7420), t = bed - floor(bed), step = (own - 0.5) * 0.9 - 0.55 * ramp(0.16, 0, t) - 0.25 * ramp(0.9, 1, t);
  let d = (r - along(OUTER, y) - lobes * (y > 0 ? max(0.25, 1 - y / 15) : 1) - step - rough * 0.8 - fine * 0.16) * 0.85;
  // Hollow, with teeth of stone that hang from its roof.
  const u = x * 0.62 + 0.3, w = z * 0.62, long = hash01(floor(u), floor(w), 7430), tooth = long > 0.45 ? max(0, 1 - ((u - floor(u) - 0.5) ** 2 + (w - floor(w) - 0.5) ** 2) * (5 + 6 * hash01(floor(u), floor(w), 7431))) * 3 * long ** 2 * ramp(2.4, 5, y) : 0;
  const hollow = max((r - along(INNER, y + tooth) - lobes * 0.35 - rough * 0.55 - step * 0.35) * 0.85, y - INNER[INNER.length - 1]![0]);
  const sky = hypot(x - SKYLIGHT.x, z - SKYLIGHT.z) - SKYLIGHT.r - 0.35 * rough - 0.1 * max(0, y - 10);
  d = max(d, -(y > 4 ? smin(hollow, sky, 1.2) : hollow));
  // A shore inside it, that comes up out of the water toward the back wall.
  const off = abs(Math.atan2(sin(a - Math.PI), cos(a - Math.PI))), top = SHELF.low + (SHELF.high - SHELF.low) * ramp(SHELF.from, SHELF.from + 2.6, r) - 9 * ramp(SHELF.wide - 0.45, SHELF.wide + 0.25, off) + fine * 0.05 + rough * 0.08;
  const shore = max(max(y - top, (r - 11) * 0.85), (SHELF.from - 0.6 + max(0, -1.2 - y) * 0.55 - r) * 0.85);
  d = smin(d, shore, 0.35);
  // The way in, under the water, and the gap over the shore that its light falls out by.
  const wide = hypot((z - WAY_IN.z) / WAY_IN.wide, (y - WAY_IN.y) / WAY_IN.high) - 1 - rough * 0.12;
  if (x > 3) d = max(d, -wide * 1.8);
  if (x < -3) d = max(d, -max(abs(z - GAP.z + 0.3 * soft(0, y / 1.6, 3)) - GAP.wide * (1 - 0.5 * abs((y - GAP.y) / GAP.high)), abs(y - GAP.y) - GAP.high));
  return d;
}

/** What the stone of a place looks like: its colour, by how it lies and how far over the water. */
function hueAt(x: number, y: number, z: number, ny: number, inside: boolean): P3 {
  const n = soft(x / 2.2, y / 1.1, z / 2.2), bed = hash01(floor((y + 0.5 * soft(x / 9, 0, z / 9)) / COURSE_M), 9, 7440);
  let c: [number, number, number] = [0.5 + 0.12 * bed + 0.05 * n, 0.49 + 0.1 * bed + 0.05 * n, 0.46 + 0.07 * bed + 0.04 * n];
  const mixTo = (to: P3, k: number) => { c = [c[0] + (to[0] - c[0]) * k, c[1] + (to[1] - c[1]) * k, c[2] + (to[2] - c[2]) * k]; };
  if (inside) mixTo([0.3, 0.42, 0.46], 0.5);
  // Black where the tide wets it, weed under that, and turf on what lies open to the sky.
  mixTo([0.13, 0.14, 0.13], 0.75 * ramp(1.6, 0.4, y + n * 0.5) * ramp(-3.5, -0.6, y));
  mixTo([0.2, 0.3, 0.13], 0.7 * ramp(0.2, -0.8, y + n * 0.4) * ramp(-9, -2, y));
  if (!inside) mixTo([0.2, 0.36, 0.08], ramp(0.52, 0.8, ny + n * 0.12) * ramp(2, 4, y));
  if (inside && ny > 0.6 && y > -1.5) mixTo([0.62, 0.56, 0.42], 0.75);
  return c;
}

/** A net cut into `n` pieces about its upright, as many triangles in each. */
export function pieces({ position, index }: Pick<Baked, 'position' | 'index'>, n: number) {
  const count = index.length / 3, way = Float32Array.from({ length: count }, (_, t) => { const a = index[t * 3]! * 3; return Math.atan2(position[a + 2]!, position[a]!); });
  const order = Uint32Array.from({ length: count }, (_, t) => t).sort((s, t) => way[s]! - way[t]!), each = Math.ceil(count / n);
  return Array.from({ length: n }, (_, k) => {
    const seat = new Map<number, number>(), points: number[] = [], faces: number[] = [];
    for (const t of order.subarray(k * each, (k + 1) * each)) for (let c = 0; c < 3; c++) {
      const v = index[t * 3 + c]!;
      let to = seat.get(v);
      if (to === undefined) { seat.set(v, to = seat.size); points.push(position[v * 3]!, position[v * 3 + 1]!, position[v * 3 + 2]!); }
      faces.push(to);
    }
    return { points: Float32Array.from(points), faces: Uint32Array.from(faces) };
  });
}

/** What of it is solid comes in so many: the physics takes one in a frame, and all of it at once held the picture for 30 to 50 ms. */
const PIECES = 16;
/** The rock as it goes to the card, and to the physics. */
export function grottoRock(): Baked & { solid: ReturnType<typeof pieces> } {
  const nx = Math.round((X1 - X0) / NET) + 1, ny = Math.round((Y1 - Y0) / NET) + 1, nz = Math.round((Z1 - Z0) / NET) + 1, field = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = X0 + i * NET, y = Y0 + j * NET, z = Z0 + k * NET, r = hypot(x, z);
    field[at(i, j, k)] = r > 17.5 ? 1 : stoneAt(x, y, z);
  }
  // One corner a cell that the stone's face goes through, in the middle of where it crosses the cell's edges.
  const corner = new Int32Array(field.length).fill(-1), P: number[] = [], I: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let n = 0, sx = 0, sy = 0, sz = 0;
    const cross = (a: number, b: number, c: number, axis: 0 | 1 | 2) => {
      const p = field[at(i + a, j + b, k + c)]!, q = field[at(i + a + (axis === 0 ? 1 : 0), j + b + (axis === 1 ? 1 : 0), k + c + (axis === 2 ? 1 : 0))]!;
      if (p < 0 === q < 0) return;
      const t = p / (p - q);
      n++; sx += a + (axis === 0 ? t : 0); sy += b + (axis === 1 ? t : 0); sz += c + (axis === 2 ? t : 0);
    };
    for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) { cross(0, u, v, 0); cross(u, 0, v, 1); cross(u, v, 0, 2); }
    if (!n) continue;
    corner[at(i, j, k)] = P.length / 3;
    P.push(X0 + (i + sx / n) * NET, Y0 + (j + sy / n) * NET, Z0 + (k + sz / n) * NET);
  }
  const quad = (a: number, b: number, c: number, d: number, turned: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (turned) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = field[at(i, j, k)]! < 0;
    if (s !== field[at(i + 1, j, k)]! < 0) quad(corner[at(i, j - 1, k - 1)]!, corner[at(i, j, k - 1)]!, corner[at(i, j, k)]!, corner[at(i, j - 1, k)]!, !s);
    if (s !== field[at(i, j + 1, k)]! < 0) quad(corner[at(i - 1, j, k - 1)]!, corner[at(i - 1, j, k)]!, corner[at(i, j, k)]!, corner[at(i, j, k - 1)]!, !s);
    if (s !== field[at(i, j, k + 1)]! < 0) quad(corner[at(i - 1, j - 1, k)]!, corner[at(i, j - 1, k)]!, corner[at(i, j, k)]!, corner[at(i - 1, j, k)]!, !s);
  }
  const count = P.length / 3, normal = new Int8Array(count * 3), color = new Uint8Array(count * 3), lit = new Uint8Array(count * 4), byte = (v: number) => max(0, min(255, Math.round((v / FULL) * 255)));
  const solid = (x: number, y: number, z: number) => {
    const i = Math.round((x + 0.5 - X0) / NET), j = Math.round((y + 0.5 - Y0) / NET), k = Math.round((z + 0.5 - Z0) / NET);
    return y < Y0 || (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && field[at(i, j, k)]! < 0);
  };
  // The light is looked for half a metre before the stone, and spread over the corners about each: the cells it is looked for through are a metre wide.
  const light = { lamps: POOL_LIGHTS, solid, sky: 11 }, WIDE = 0.45, LIGHTS = 5;
  let got = new Float32Array(count * LIGHTS);
  for (let v = 0; v < count; v++) {
    const x = P[v * 3]!, y = P[v * 3 + 1]!, z = P[v * 3 + 2]!, e = 0.3;
    let gx = stoneAt(x + e, y, z) - stoneAt(x - e, y, z), gy = stoneAt(x, y + e, z) - stoneAt(x, y - e, z), gz = stoneAt(x, y, z + e) - stoneAt(x, y, z - e);
    const l = sqrt(gx * gx + gy * gy + gz * gz) || 1;
    gx /= l; gy /= l; gz /= l;
    const it = lightAt(light, [x + gx * WIDE, y + gy * WIDE, z + gz * WIDE], [gx, gy, gz]);
    normal[v * 3] = gx * 127; normal[v * 3 + 1] = gy * 127; normal[v * 3 + 2] = gz * 127;
    got.set([it.open, it.day, ...it.lamps], v * LIGHTS);
  }
  for (let pass = 0; pass < 3; pass++) {
    const sum = got.slice(), n = new Float32Array(count).fill(1);
    for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k]!, b = I[i + ((k + 1) % 3)]!; n[a]!++; for (let q = 0; q < LIGHTS; q++) sum[a * LIGHTS + q]! += got[b * LIGHTS + q]!; }
    for (let v = 0; v < count; v++) for (let q = 0; q < LIGHTS; q++) sum[v * LIGHTS + q]! /= n[v]!;
    got = sum;
  }
  for (let v = 0; v < count; v++) {
    const x = P[v * 3]!, y = P[v * 3 + 1]!, z = P[v * 3 + 2]!, open = 0.5 + 0.5 * got[v * LIGHTS]!, day = got[v * LIGHTS + 1]!;
    const inside = hypot(x, z) < (along(INNER, y) + along(OUTER, y)) / 2 && y < 11, c = hueAt(x, y, z, normal[v * 3 + 1]! / 127, inside), shade = inside ? open * (0.5 + 2.4 * day) : open;
    for (let q = 0; q < 3; q++) { color[v * 3 + q] = byte(c[q as 0]! * shade); lit[v * 4 + q] = byte(inside ? c[q as 0]! * got[v * LIGHTS + 2 + q]! : 0); }
    lit[v * 4 + 3] = inside ? min(255, day * 1500) : 255;
  }
  const position = Float32Array.from(P), index = Uint32Array.from(I);
  return { position, normal, color, lit, index, solid: pieces({ position, index }, PIECES) };
}
