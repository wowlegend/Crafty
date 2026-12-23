// hook.ts: how the grappling hook moves a player. Pure: travel.ts feeds it the frame, playerTravel.ts finds the anchors.
//
// A press throws it; where it bites, the line hauls the player in and they arrive hanging there, or up over the edge when it
// bit near one. Let go of a held key on the way (or press jump) and the haul's speed is theirs: that is the swing.
// Holding back (S) stops the winding, and the line becomes a pendulum. From a hang: jump leaps up and out, the hook
// throws again, back drops. No meter: its limits are its reach and what it can bite.
import type { Point } from '../types/place.ts';

export const HOOK = {
  reach: 38,        // metres
  shot: 120,        // m/s the hook flies
  haul: 27,         // m/s the line winds at
  bite: 6.5,        // 1/s, how fast the haul takes hold of the player's own speed
  arrive: 1.5,      // metres from the anchor at which the haul ends
  tap: 0.24,        // s; a key held on the line longer than this lets go when it is released
  longest: 4,       // s of hauling before the line gives up
  gravity: 26,      // m/s^2 on the line and in a fling
  leapUp: 12.5,
  leapOut: 7,
} as const;

/** Where a hook bites: the point, the face's normal, and metres from the eye when it was found. */
export interface Anchor extends Point { nx: number; ny: number; nz: number; d: number }
/** A hook thrown, and the line once it has bitten. */
export interface Hook {
  phase: 'shot' | 'haul';
  anchor: Anchor;
  /** Seconds in this phase; and of the flight, until it bites. */
  t: number;
  eta: number;
  vel: Point;
  /** Metres of line out. */
  rope: number;
  /** The key has been down since the throw; for how long since the bite. */
  held: boolean;
  heldFor: number;
  /** Back has been up since the bite, so the next press of it means the line. */
  braced: boolean;
}

const STEP = 1 / 60;
const len = (v: Readonly<Point>) => Math.hypot(v.x, v.y, v.z);

/** A hook thrown at `anchor` from `d` metres. */
export const throwHook = (anchor: Anchor, d: number): Hook => ({ phase: 'shot', anchor, t: 0, eta: d / HOOK.shot, vel: { x: 0, y: 0, z: 0 }, rope: d, held: true, heldFor: 0, braced: false });

/** The hook bites: the player's speed is the line's to change from here. */
export function biteHook(h: Hook, vel: Readonly<Point>) {
  h.phase = 'haul';
  h.t = 0;
  h.vel.x = vel.x; h.vel.y = Math.max(vel.y, -12); h.vel.z = vel.z; // a long fall does not drag the first moment of a rescue
}

/**
 * Haul for `dt` from `pos` toward the anchor, or swing on the line while `back`. `c`: the key and
 * the gaze's forward on the ground plane. Returns 'haul', 'arrived' or 'gave' (too long, or held off by something for good).
 */
export function stepHaul(h: Hook, pos: Readonly<Point>, c: { forward: boolean; fx: number; fz: number }, dt: number, back = false) {
  if (!back) h.t += dt; // a swing may last
  const at = { x: pos.x, y: pos.y, z: pos.z };
  for (let left = dt; left > 1e-6; left -= STEP) {
    const s = Math.min(left, STEP);
    const dx = h.anchor.x - at.x, dy = h.anchor.y - at.y, dz = h.anchor.z - at.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    if (d < HOOK.arrive) return 'arrived';
    const ux = dx / d, uy = dy / d, uz = dz / d;
    if (back) {
      // The pendulum: gravity, and a line that is never longer than it was.
      h.vel.y -= HOOK.gravity * s;
      if (c.forward) { h.vel.x += c.fx * 9 * s; h.vel.z += c.fz * 9 * s; }
      h.rope = Math.min(h.rope, d);
      const out = -(h.vel.x * ux + h.vel.y * uy + h.vel.z * uz);
      if (out > 0 && d >= h.rope - 0.05) { h.vel.x += ux * out; h.vel.y += uy * out; h.vel.z += uz * out; }
    } else {
      const k = 1 - Math.exp(-HOOK.bite * s);
      h.vel.x += (ux * HOOK.haul - h.vel.x) * k;
      h.vel.y += (uy * HOOK.haul - h.vel.y) * k;
      h.vel.z += (uz * HOOK.haul - h.vel.z) * k;
      h.rope = d;
    }
    at.x += h.vel.x * s; at.y += h.vel.y * s; at.z += h.vel.z * s;
  }
  return h.t > HOOK.longest && !back ? 'gave' : 'haul';
}

/** Let go: what is left of the haul, with a lift that turns a pull into an arc. */
export function flingFrom(h: Pick<Hook, 'vel'>): Point {
  const v = h.vel;
  return { x: v.x, y: v.y + (v.y > 4 ? 0 : 4 - v.y * 0.3), z: v.z };
}

/** A leap from a hang: up, and out the way the player looks, or straight up the face they look at. */
export function leapFrom(h: Pick<Hook, 'anchor'>, fx: number, fz: number): Point {
  const into = -(fx * h.anchor.nx + fz * h.anchor.nz); // 1 looking square at the wall
  const out = into > 0.3 ? 0.6 : HOOK.leapOut;
  return { x: fx * out, y: HOOK.leapUp, z: fz * out };
}

/** The hop that clears an edge `rise` metres over the player's feet and lands past it. */
export function mantle(h: Pick<Hook, 'anchor'>, rise: number): Point {
  const n = Math.hypot(h.anchor.nx, h.anchor.nz) || 1;
  return { x: (-h.anchor.nx / n) * 5.5, y: Math.sqrt(2 * HOOK.gravity * (Math.max(0, rise) + 0.7)), z: (-h.anchor.nz / n) * 5.5 };
}

/** A flung body, `v` mutated: gravity, a little drag, and the keys lean it. True while it is still faster than a walk. */
export function stepFling(v: Point, c: { wish: boolean; wx: number; wz: number }, dt: number) {
  v.y = Math.max(-50, v.y - HOOK.gravity * dt);
  const drag = Math.exp(-0.25 * dt);
  v.x *= drag; v.z *= drag;
  if (c.wish) {
    const flat = Math.hypot(v.x, v.z);
    v.x += c.wx * 20 * dt; v.z += c.wz * 20 * dt;
    // Steering turns a fling, it does not feed it.
    const now = Math.hypot(v.x, v.z), most = Math.max(flat, 14);
    if (now > most) { v.x *= most / now; v.z *= most / now; }
  }
  return Math.hypot(v.x, v.z) > 14.5 || v.y > 0;
}
export const speedOf = len;

/** The offsets a throw tries, radians right and up: dead ahead, then two rings about it, so a near miss still bites. */
export const AIM_RINGS: readonly (readonly [right: number, up: number])[] = [[0, 0], ...[0.045, 0.1].flatMap((r) => Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r] as const))];
