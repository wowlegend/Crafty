// climb.js: holds a player can climb, and how climbing moves them. Pure: travel.js feeds it the frame.
//
// A hold is a strip up a face: a line from `a` to `b` in its owner's frame (the world, or a body that moves), `half` wide
// either side, facing out along `n`. Walking or falling into one takes it; there is no key. Forward climbs, back climbs
// down, the sides shift along it, a jump goes up the strip in a leap, or off it when the player looks or leans away. At
// the top it hops them over the edge. No meter: holding on costs nothing.
import type { RigidBody } from '@dimforge/rapier3d-compat';
import { fromBody, dirFromBody, type V3 } from '../game/movingGround.ts';

/** A strip to climb: from `a` to `b` in the frame of `on`, the world's when null, facing out along `n`, `half` wide either side. */
export interface HoldSpec { on: RigidBody | null; a: V3; b: V3; n: V3; half: number }
export interface Hold extends HoldSpec { len: number; up: V3; side: V3 }
export type ClimbEnd = 'over' | 'foot' | 'leapt' | 'off' | 'lost';
/** A frame of the player's (travel/playerTravel.js): the body's middle, the lean, the gaze on the ground plane. */
export interface ClimbFrame { pos: V3; dt: number; wish: boolean; wx: number; wz: number; fx: number; fz: number; grounded: boolean }

export const CLIMB = Object.freeze({
  up: 5.4, side: 3.4,       // m/s
  off: 0.52,                // metres the body's middle keeps from the face
  reach: 1.05,              // metres from the face at which it is taken
  leap: 10.5,               // m/s up the strip of a jump
  leapOut: 7.5, leapUp: 9,  // m/s of a jump away
  again: 0.28,              // s after a leap before a hold is taken again
  hopUp: 8.2, hopIn: 5,     // m/s over the top edge
});

const holds = new Set<Hold>();
/** Put holds up; returns the removal. */
export function addHolds(list: readonly HoldSpec[]): () => void {
  const mine = list.map((h): Hold => {
    const dx = h.b.x - h.a.x, dy = h.b.y - h.a.y, dz = h.b.z - h.a.z;
    const len = Math.hypot(dx, dy, dz);
    const up = { x: dx / len, y: dy / len, z: dz / len };
    // The strip's sideways: up x n.
    const side = { x: up.y * h.n.z - up.z * h.n.y, y: up.z * h.n.x - up.x * h.n.z, z: up.x * h.n.y - up.y * h.n.x };
    return { ...h, len, up, side };
  });
  for (const h of mine) holds.add(h);
  return () => { for (const h of mine) holds.delete(h); };
}
export const anyHolds = () => holds.size > 0;

const zero = (): V3 => ({ x: 0, y: 0, z: 0 });
const W = { a: zero(), up: zero(), n: zero(), side: zero() };
type Placed = typeof W;
/** The hold's strip in the world now, into a shared record: read it, never keep it. */
function placed(h: Hold): Placed {
  if (h.on) {
    fromBody(h.on, h.a, W.a);
    dirFromBody(h.on, h.up, W.up); dirFromBody(h.on, h.n, W.n); dirFromBody(h.on, h.side, W.side);
  } else for (const k of ['a', 'up', 'n', 'side'] as const) Object.assign(W[k], h[k]);
  return W;
}
/** The heading (0 looks north, as the camera's yaw) of one who holds on to it: into its face. */
export function facing(h: Hold): number { const { n } = placed(h); return Math.atan2(n.x, n.z); }
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const _v = zero(), _at = { s: 0, u: 0, d: 0 };
/** Where `p` is on the hold: `s` metres up it, `u` across it, `d` out from its face. Shared too. */
function onto(w: Placed, p: V3) {
  _v.x = p.x - w.a.x; _v.y = p.y - w.a.y; _v.z = p.z - w.a.z;
  _at.s = dot(_v, w.up); _at.u = dot(_v, w.side); _at.d = dot(_v, w.n);
  return _at;
}

/** The hold a player at `pos` (the body's middle) leaning (wx, wz) takes, or null. `falling` takes one without a lean. */
export function holdAt(pos: V3, wish: boolean, wx: number, wz: number, falling: boolean): Hold | null {
  for (const h of holds) {
    if (h.on && !h.on.isValid()) { holds.delete(h); continue; }
    const w = placed(h);
    const at = onto(w, pos);
    if (at.d < -0.4 || at.d > CLIMB.reach || Math.abs(at.u) > h.half + 0.3 || at.s < -0.7 || at.s > h.len - 0.3) continue;
    const into = -(wx * w.n.x + wz * w.n.z);
    if (wish ? into > 0.35 * Math.hypot(wx, wz) : falling) return h; // a stick held half way leans in as well
  }
  return null;
}

/**
 * A frame on the hold `h`: writes the velocity that climbs into `vel`, and answers null, or how it ended: 'over' the top,
 * 'foot' of it, 'leapt' up it, 'off' it, or 'lost'. `f` is { pos, dt, wish, wx, wz, fx, fz, grounded }, `jump` a press.
 */
export function stepClimb(h: Hold, f: ClimbFrame, jump: boolean, vel: V3): ClimbEnd | null {
  if (h.on && !h.on.isValid()) return 'lost';
  const w = placed(h);
  const at = onto(w, f.pos);
  const into = f.wish ? -(f.wx * w.n.x + f.wz * w.n.z) : 0;
  const across = f.wish ? f.wx * w.side.x + f.wz * w.side.z : 0, pace = Math.hypot(f.wx, f.wz);
  if (jump) {
    const away = f.wish ? into < -0.2 * pace : f.fx * w.n.x + f.fz * w.n.z > 0.35;
    const out = away ? CLIMB.leapOut : 0.6, up = away ? CLIMB.leapUp : CLIMB.leap;
    vel.x = w.n.x * out + (away ? 0 : w.up.x * up); vel.y = away ? up : w.up.y * up; vel.z = w.n.z * out + (away ? 0 : w.up.z * up);
    return away ? 'off' : 'leapt';
  }
  if (at.s > h.len - 0.25 && into > -0.2) {
    vel.x = -w.n.x * CLIMB.hopIn; vel.y = CLIMB.hopUp; vel.z = -w.n.z * CLIMB.hopIn;
    return 'over';
  }
  if (into < 0 && (f.grounded || at.s < -0.75)) return 'foot';
  if (Math.abs(at.d) > 2.5 || Math.abs(at.u) > h.half + 1.5) return 'lost';
  const s = at.s + (Math.abs(into) > 0.25 * pace ? into : 0) * CLIMB.up * f.dt;
  const u = Math.max(-h.half, Math.min(h.half, at.u + across * CLIMB.side * f.dt));
  // Toward the point of the strip it should be at: onto the face quickly, along it at the climb's own speed.
  const k = Math.min(12, 0.6 / Math.max(f.dt, 1e-3)), t = 1 / Math.max(f.dt, 1e-3);
  const du = (u - at.u) * (Math.abs(at.u) > h.half ? k : t), ds = (s - at.s) * t, dd = (CLIMB.off - at.d) * k;
  vel.x = w.up.x * ds + w.side.x * du + w.n.x * dd;
  vel.y = w.up.y * ds + w.side.y * du + w.n.y * dd;
  vel.z = w.up.z * ds + w.side.z * du + w.n.z * dd;
  return null;
}
