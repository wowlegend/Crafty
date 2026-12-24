// whaleWay.ts: the way the ghost of the sky whale swims over its bones (whale.ts) and how it takes a player along. Pure: the same on every
// screen for the same clock. It is as long as its bones, and once a lap it comes down and fits them exactly, for a breath.
import type { Point } from '../../types/place.ts';
import type { Statue } from './statues.ts';

/** One lap, seconds; it fits its bones at 0. */
export const LAP_S = 84.5;
/** Its heart beats once in this long, seconds. */
export const BEAT_S = 3.2;
/** Where it is at even steps of a lap, in the bones' frame: x, metres up, z. */
const KNOTS: readonly (readonly [number, number, number])[] = [
  [0, 0, 0], [0, 3, 34], [10, 14, 84], [48, 30, 138], [112, 42, 150], [160, 50, 98], [176, 54, 24], [160, 50, -52], [112, 44, -116], [46, 36, -152], [2, 24, -132], [0, 11, -84], [0, 2, -38],
];
/** How far its belly stays over the land past the bones, metres. */
const CLEAR = 9;
/** The hall between the ribs: half its width, and from where to where along it. */
const HALL = { x: 9.5, back: -17, front: 15, up: 12 } as const;
/** A rider sits this high over its belly and this far before its heart; past the jaws, no sooner. */
const SEAT = { up: 22.5, z: 7 } as const, JAWS = 47;
/** Coming home it sets them down beside its ribs: over the last of a lap from this many seconds, this far to the side, this far off the ground. */
const HOME = { s: 13, x: 15.5, up: 2.5 } as const;
/** It takes who stands in the hall from this long before it fits its bones to this long after; and lets them go this long before the next time. */
const TAKES = [-1.6, 2.6] as const, LETS_GO = 1.5;
/** The fastest it draws a rider along, m/s. */
const FASTEST = 24;

const spline = (a: number, b: number, c: number, d: number, u: number) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);

/** Its way about one set of bones, `ground` telling the land's height anywhere. */
export function makeWay(s: Statue, ground: (x: number, z: number) => number) {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), knots = KNOTS.map(([x, up, z], i): [number, number, number] => {
    const wx = s.x + x * c + z * n, wz = s.z - x * n + z * c;
    let y = s.y + up;
    if (i > 1 && i < KNOTS.length - 1) for (const [dx, dz] of [[0, 0], [26, 0], [-26, 0], [0, 26], [0, -26]]) y = Math.max(y, ground(wx + dx, wz + dz) + CLEAR);
    return [wx, y, wz];
  });
  /** Where the middle of it is at `t` seconds of the world's clock. */
  const at = (t: number, out: Point = { x: 0, y: 0, z: 0 }): Point => {
    const k = knots.length, u = (((t / LAP_S) % 1) + 1) % 1 * k, i = Math.floor(u), f = u - i, [p, q, r, v] = [knots[(i + k - 1) % k], knots[i % k], knots[(i + 1) % k], knots[(i + 2) % k]];
    out.x = spline(p[0], q[0], r[0], v[0], f); out.y = spline(p[1], q[1], r[1], v[1], f); out.z = spline(p[2], q[2], r[2], v[2], f);
    return out;
  };
  return { statue: s, at };
}
export type Way = ReturnType<typeof makeWay>;

export interface Swim extends Point { yaw: number; pitch: number; /** How hard it turns, 1/m: its body lies along its way. */ bend: number; /** 1 where it fits its bones, and 0 well off them. */ fits: number }
const _a: Point = { x: 0, y: 0, z: 0 }, _b: Point = { x: 0, y: 0, z: 0 };
/** How it lies in the air at `t`. */
export function swimAt(way: Way, t: number, out: Swim): Swim {
  way.at(t, out); way.at(t - 1.2, _a); way.at(t + 1.2, _b);
  const x0 = out.x - _a.x, z0 = out.z - _a.z, x1 = _b.x - out.x, z1 = _b.z - out.z, l0 = Math.hypot(x0, z0) || 1, l1 = Math.hypot(x1, z1) || 1;
  out.yaw = Math.atan2(x0 / l0 + x1 / l1, z0 / l0 + z1 / l1);
  out.pitch = Math.atan2(_b.y - _a.y, l0 + l1) * 0.8;
  out.bend = (2 * (z0 * x1 - x0 * z1)) / (l0 * l1 * (l0 + l1));
  const s = way.statue, off = Math.hypot(out.x - s.x, out.z - s.z);
  out.fits = off < 14 && out.y - s.y < 4 ? (1 - off / 14) ** 0.7 : 0;
  return out;
}

/** Seconds since it last fitted its bones; the second half of a lap counts up to 0. */
export const lapOf = (t: number) => { const u = ((t % LAP_S) + LAP_S) % LAP_S; return u > LAP_S / 2 ? u - LAP_S : u; };
/** Whether it takes along whoever stands at `p` now. */
export function takes(s: Statue, t: number, p: Readonly<Point>): boolean {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = p.x - s.x, dz = p.z - s.z, x = dx * c - dz * n, z = dx * n + dz * c, lap = lapOf(t);
  return lap > TAKES[0] && lap < TAKES[1] && Math.abs(x) < HALL.x && z > HALL.back && z < HALL.front && p.y - s.y > -3 && p.y - s.y < HALL.up;
}
/** Whether it lets its riders go now: it is home again. */
export const letsGo = (t: number, since: number) => t - since > 20 && lapOf(t) > -LETS_GO && lapOf(t) < 0;

/** How a rider goes, m/s, who was taken at `z0` along the hall, `fresh` for the first of it: out between the jaws near the ground, and then up onto its back. */
export function carried(way: Way, t: number, p: Readonly<Point>, z0: number, fresh: boolean, out: Point): Point {
  const s = way.statue, c = Math.cos(s.yaw), n = Math.sin(s.yaw), a = way.at(t, _a), b = way.at(t + 0.25, _b), vx = (b.x - a.x) * 4, vy = (b.y - a.y) * 4, vz = (b.z - a.z) * 4;
  const l = Math.hypot(vx, vz) || 1, fx = vx / l, fz = vz / l, lap = lapOf(t), h = Math.min(1, Math.max(0, (lap + HOME.s) / (HOME.s - 2.5))), home = lap < 0 && !fresh ? h * h * (3 - 2 * h) : 0;
  const z = (p.x - s.x) * n + (p.z - s.z) * c, under = fresh && z < JAWS;
  const ahead = under ? z0 : SEAT.z, up = under ? 1.4 + s.y - a.y : SEAT.up + (HOME.up - SEAT.up) * home ** 3,  side = HOME.x * home, tx = under ? s.x + (z0 + (a.x - s.x) * n + (a.z - s.z) * c) * n : a.x + fx * ahead + fz * side, tz = under ? s.z + (z0 + (a.x - s.x) * n + (a.z - s.z) * c) * c : a.z + fz * ahead - fx * side;
  out.x = vx + (tx - p.x) * 1.6; out.y = (under ? 0 : vy) + (a.y + up - p.y) * (under ? 2.4 : 1.1); out.z = vz + (tz - p.z) * 1.6;
  const v = Math.hypot(out.x, out.y, out.z);
  if (v > FASTEST) { const q = FASTEST / v; out.x *= q; out.y *= q; out.z *= q; }
  return out;
}
