// climb.js: holds a player can climb, and how climbing moves them. Pure: travel.js feeds it the frame.
//
// A hold is a strip up a face: a line from `a` to `b` in its owner's frame (the world, or a body that moves), `half` wide
// either side, facing out along `n`. Walking or falling into one takes it; there is no key. Forward climbs, back climbs
// down, the sides shift along it, a jump goes up the strip in a leap, or off it when the player looks or leans away. At
// the top it hops them over the edge. No meter: holding on costs nothing.
import { fromBody, dirFromBody } from '../game/movingGround.js';

export const CLIMB = Object.freeze({
  up: 5.4, side: 3.4,       // m/s
  off: 0.52,                // metres the body's middle keeps from the face
  reach: 1.05,              // metres from the face at which it is taken
  leap: 10.5,               // m/s up the strip of a jump
  leapOut: 7.5, leapUp: 9,  // m/s of a jump away
  again: 0.28,              // s after a leap before a hold is taken again
  hopUp: 8.2, hopIn: 5,     // m/s over the top edge
});

const holds = new Set();
/** Put up holds, `{ on: body or null, a, b, n, half }` each; returns the removal. */
export function addHolds(list) {
  for (const h of list) {
    const dx = h.b.x - h.a.x, dy = h.b.y - h.a.y, dz = h.b.z - h.a.z;
    h.len = Math.hypot(dx, dy, dz);
    h.up = { x: dx / h.len, y: dy / h.len, z: dz / h.len };
    // The strip's sideways: up x n.
    h.side = { x: h.up.y * h.n.z - h.up.z * h.n.y, y: h.up.z * h.n.x - h.up.x * h.n.z, z: h.up.x * h.n.y - h.up.y * h.n.x };
    holds.add(h);
  }
  return () => { for (const h of list) holds.delete(h); };
}
export const anyHolds = () => holds.size > 0;

const W = { a: {}, up: {}, n: {}, side: {} };
/** The hold's strip in the world now, into a shared record: read it, never keep it. */
function placed(h) {
  if (h.on) {
    fromBody(h.on, h.a, W.a);
    dirFromBody(h.on, h.up, W.up); dirFromBody(h.on, h.n, W.n); dirFromBody(h.on, h.side, W.side);
  } else for (const k in W) { W[k].x = h[k].x; W[k].y = h[k].y; W[k].z = h[k].z; }
  return W;
}
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const _v = {}, _at = { s: 0, u: 0, d: 0 };
/** Where `p` is on the hold: `s` metres up it, `u` across it, `d` out from its face. Shared too. */
function onto(w, p) {
  _v.x = p.x - w.a.x; _v.y = p.y - w.a.y; _v.z = p.z - w.a.z;
  _at.s = dot(_v, w.up); _at.u = dot(_v, w.side); _at.d = dot(_v, w.n);
  return _at;
}

/** The hold a player at `pos` (the body's middle) leaning (wx, wz) takes, or null. `falling` takes one without a lean. */
export function holdAt(pos, wish, wx, wz, falling) {
  for (const h of holds) {
    if (h.on && !h.on.isValid()) { holds.delete(h); continue; }
    const w = placed(h);
    const at = onto(w, pos);
    if (at.d < -0.4 || at.d > CLIMB.reach || Math.abs(at.u) > h.half + 0.3 || at.s < -0.7 || at.s > h.len - 0.3) continue;
    const into = -(wx * w.n.x + wz * w.n.z);
    if (wish ? into > 0.35 : falling) return h;
  }
  return null;
}

/**
 * A frame on the hold `h`: writes the velocity that climbs into `vel`, and answers null, or how it ended: 'over' the top,
 * 'foot' of it, 'leapt' up it, 'off' it, or 'lost'. `f` is { pos, dt, wish, wx, wz, fx, fz, grounded }, `jump` a press.
 */
export function stepClimb(h, f, jump, vel) {
  if (h.on && !h.on.isValid()) return 'lost';
  const w = placed(h);
  const at = onto(w, f.pos);
  const into = f.wish ? -(f.wx * w.n.x + f.wz * w.n.z) : 0;
  const across = f.wish ? f.wx * w.side.x + f.wz * w.side.z : 0;
  if (jump) {
    const away = f.wish ? into < -0.2 : f.fx * w.n.x + f.fz * w.n.z > 0.35;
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
  const s = at.s + (Math.abs(into) > 0.25 ? into : 0) * CLIMB.up * f.dt;
  const u = Math.max(-h.half, Math.min(h.half, at.u + across * CLIMB.side * f.dt));
  // Toward the point of the strip it should be at: onto the face quickly, along it at the climb's own speed.
  const k = Math.min(12, 0.6 / Math.max(f.dt, 1e-3)), t = 1 / Math.max(f.dt, 1e-3);
  const du = (u - at.u) * (Math.abs(at.u) > h.half ? k : t), ds = (s - at.s) * t, dd = (CLIMB.off - at.d) * k;
  vel.x = w.up.x * ds + w.side.x * du + w.n.x * dd;
  vel.y = w.up.y * ds + w.side.y * du + w.n.y * dd;
  vel.z = w.up.z * ds + w.side.z * du + w.n.z * dd;
  return null;
}
