// contact.ts: whether an edge on its way through the air met a body, when and where. The edge is a stretch of the weapon and a body
// a few capsules; between two frames the edge is swept in small steps, so nothing is jumped over at any frame rate.
import type { Move, Path, Vec3 } from './types.ts';
import { readTrack } from './track.ts';

/** A round-ended rod of a body, in its body space: from, to, and how thick. */
export interface Capsule { a: readonly [number, number, number]; b: readonly [number, number, number]; r: number; part: 'body' | 'head' | 'legs' }
/** Where one stands and faces. `tilt`: its arms are aimed this far up (+) or down, radians, about the shoulders. */
export interface Stand { x: number; y: number; z: number; yaw: number; tilt?: number }
export const SHOULDER_M = 1.22;

/** Where an edge met a body. `at` is on the skin, `dir` the way the edge was going there, both world; `along` metres up the weapon from the grip. */
export interface Meeting { ms: number; at: Vec3; dir: Vec3; along: number; part: Capsule['part'] }

/** The sweep's steps are no longer than this, ms: a fast edge goes a hand's width in it. */
const STEP_MS = 3;

const _k = [0, 0, 0, 0, 0, 0];
/** The edge's two ends at `ms`, world, into `out`: six numbers. */
export function edgeAt(path: Path, edge: readonly [number, number], ms: number, s: Stand, out: number[]) {
  readTrack(path, ms, _k);
  const n = 1 / Math.hypot(_k[3], _k[4], _k[5]);
  const c = Math.cos(s.yaw), n2 = Math.sin(s.yaw);
  const t = s.tilt ?? 0, ct = Math.cos(t), st = Math.sin(t);
  for (let e = 0; e < 2; e++) {
    const l = edge[e] * n;
    const x = _k[0] + _k[3] * l, up = _k[1] + _k[4] * l - SHOULDER_M, on = _k[2] + _k[5] * l, y = SHOULDER_M + up * ct + on * st, z = on * ct - up * st;
    out[e * 3] = s.x + x * c + z * n2;
    out[e * 3 + 1] = s.y + y;
    out[e * 3 + 2] = s.z - x * n2 + z * c;
  }
}

const _from = [0, 0, 0, 0, 0, 0], _to = [0, 0, 0, 0, 0, 0], HERE: Stand = { x: 0, y: 0, z: 0, yaw: 0 };
const slants = new WeakMap<Move, number>();
/** How a move's cut leans to the one who makes it, radians: 0 for a level one, more the more it climbs to their right or falls to their left. By
 *  the way the blade's point goes while it is live; a thrust, which goes neither way, is level. */
export function slantOf(move: Move): number {
  let lean = slants.get(move);
  if (lean === undefined) {
    const [a, b] = move.live[move.live.length - 1];
    edgeAt(move.path, move.edge, a, HERE, _from);
    edgeAt(move.path, move.edge, b, HERE, _to);
    const right = _from[3] - _to[3], up = _to[4] - _from[4];
    lean = Math.hypot(right, up) < 0.4 ? 0 : Math.atan2(right < 0 ? -up : up, Math.abs(right));
    slants.set(move, lean);
  }
  return lean;
}

/** When `m`'s edge is furthest out in front while it cuts, or at its lowest, ms. */
const furthests = new WeakMap<Move, number>();
export function furthest(m: Move, low = false) {
  const known = low ? undefined : furthests.get(m);
  if (known !== undefined) return known;
  let at = m.live[0][0], best = -Infinity;
  for (const k of m.path) {
    const v = low ? -(k[2] + k[5] * m.edge[1]) : k[3] + k[6] * m.edge[1];
    if (k[0] >= m.live[0][0] && k[0] <= m.live[m.live.length - 1][1] && v > best) { best = v; at = k[0]; }
  }
  if (!low) furthests.set(m, at);
  return at;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

const near = { d: 0, s: 0, t: 0 };
/** The closest two points of the segments p0-p1 and q0-q1: how far apart, and how far along each. */
function closest(p: number[], q: number[]) {
  const d1x = p[3] - p[0], d1y = p[4] - p[1], d1z = p[5] - p[2];
  const d2x = q[3] - q[0], d2y = q[4] - q[1], d2z = q[5] - q[2];
  const rx = p[0] - q[0], ry = p[1] - q[1], rz = p[2] - q[2];
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz, c = d1x * rx + d1y * ry + d1z * rz;
  let s: number, t: number;
  if (e < 1e-9) { t = 0; s = clamp01(-c / a); } else {
    const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
    s = den > 1e-9 ? clamp01((b * f - c * e) / den) : 0;
    t = (b * s + f) / e;
    if (t < 0) { t = 0; s = clamp01(-c / a); } else if (t > 1) { t = 1; s = clamp01((b - c) / a); }
  }
  near.s = s; near.t = t;
  near.d = Math.hypot(rx + d1x * s - d2x * t, ry + d1y * s - d2y * t, rz + d1z * s - d2z * t);
}

const _e = [0, 0, 0, 0, 0, 0], _was = [0, 0, 0, 0, 0, 0], _q = [0, 0, 0, 0, 0, 0];

/**
 * The first meeting of the edge, on its way from `from` to `to` ms, with any of `body`'s capsules, or null. The one who swings goes from the
 * stand `s0` to `s1` meanwhile. `kind`: how much thicker than it is the edge is taken to be, metres: a blow that looks as if it landed must land.
 * `deep`: how much of the body is left to it once the edge is as far in as it is asked to go, 1 for the skin.
 */
export function sweep(path: Path, edge: readonly [number, number], from: number, to: number, s0: Stand, s1: Stand, body: readonly Capsule[], at: Stand, kind = 0.1, deep = 1): Meeting | null {
  const steps = Math.max(1, Math.ceil((to - from) / STEP_MS));
  const stand: Stand = { x: 0, y: 0, z: 0, yaw: 0, tilt: s1.tilt };
  const c = Math.cos(at.yaw), n = Math.sin(at.yaw), turn = s1.yaw - s0.yaw, turned = turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI)); // from just under half a turn to just over it is a hair, not all the way round
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, ms = from + (to - from) * u;
    stand.x = s0.x + (s1.x - s0.x) * u; stand.y = s0.y + (s1.y - s0.y) * u; stand.z = s0.z + (s1.z - s0.z) * u; stand.yaw = s0.yaw + turned * u;
    for (let k = 0; k < 6; k++) _was[k] = _e[k];
    edgeAt(path, edge, ms, stand, _e);
    for (const cap of body) {
      _q[0] = at.x + cap.a[0] * c + cap.a[2] * n; _q[1] = at.y + cap.a[1]; _q[2] = at.z - cap.a[0] * n + cap.a[2] * c;
      _q[3] = at.x + cap.b[0] * c + cap.b[2] * n; _q[4] = at.y + cap.b[1]; _q[5] = at.z - cap.b[0] * n + cap.b[2] * c;
      closest(_e, _q);
      if (near.d > (cap.r + kind) * deep) continue;
      // Where the edge is, brought to the skin; and which way that point of it goes.
      const { s, t, d } = near;
      const px = _e[0] + (_e[3] - _e[0]) * s, py = _e[1] + (_e[4] - _e[1]) * s, pz = _e[2] + (_e[5] - _e[2]) * s;
      const bx = _q[0] + (_q[3] - _q[0]) * t, by = _q[1] + (_q[4] - _q[1]) * t, bz = _q[2] + (_q[5] - _q[2]) * t;
      const k = d > 1e-5 ? cap.r / d : 0;
      if (i === 0) edgeAt(path, edge, ms - STEP_MS, s0, _was);
      let vx = px - _was[0] - (_was[3] - _was[0]) * s, vy = py - _was[1] - (_was[4] - _was[1]) * s, vz = pz - _was[2] - (_was[5] - _was[2]) * s;
      const v = Math.hypot(vx, vy, vz) || 1;
      vx /= v; vy /= v; vz /= v;
      return { ms, at: { x: bx + (px - bx) * k, y: by + (py - by) * k, z: bz + (pz - bz) * k }, dir: { x: vx, y: vy, z: vz }, along: edge[0] + (edge[1] - edge[0]) * s, part: cap.part };
    }
  }
  return null;
}
