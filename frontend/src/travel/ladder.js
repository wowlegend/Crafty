// ladder.js: a ladder under a walker's hands. Pure: the frame in, a velocity out (playerTravel.js).
//
// There is no key for it. Walk at a ladder, looking at it, and the keys that walk you there take you up it; walk away from it off the
// ground, or off the edge at its top, and they take you down; let go and you hang on. So a stick climbs as a keyboard does.
import { WATCHTOWER } from '../world/hubLayout.ts';

/** Each: the foot's centre between its rails (x, y, z), the way it faces out (ox, oz), and the height its top is stepped off at. */
export const LADDERS = Object.freeze([WATCHTOWER.ladder]);

export const CLIMB = Object.freeze({ speed: 4.2, over: 4, hold: 0.47, leapOut: 5, leapUp: 5 }); // m/s; metres from the rungs to the body's middle
const HALF_WIDE = 0.8;
const NEAR = -0.25, FAR = 1.05; // metres out from the rungs
const WALK = 14; // m/s, the most a walker crosses that in a frame at
const LANDED = -0.85; // this far in over the top, the feet are on the floor
const LOW = 2.4; // metres up, under which a sideways step leaves it
const LEFT_S = 0.35; // after a leap, before a rung is taken again

export const makeLadder = () => ({ on: null, off: 0, vel: { x: 0, y: 0, z: 0 } });

const NEAR_M = 5;
/** Whether any ladder is close enough to `p` to be worth a frame's look. */
export const nearLadder = (p) => LADDERS.some((l) => Math.abs(p.x - l.x) < NEAR_M && Math.abs(p.z - l.z) < NEAR_M);

/** Where `p` stands on ladder `l`: { along, side, up }, metres out from its rungs, along its width and over its foot. */
export const onLadder = (l, p) => {
  const dx = p.x - l.x, dz = p.z - l.z;
  return { along: dx * l.ox + dz * l.oz, side: dx * l.oz - dz * l.ox, up: p.y - l.y };
};

/**
 * One frame. `f`: { dt, feet: { x, y, z }, grounded, live, jump, wish, wx, wz } with (wx, wz) the way the keys ask to go,
 * a unit vector, and (fx, fz) the gaze on the ground plane. Returns the velocity to move at while a ladder is held (and on the frame it is leapt from), else null.
 */
export function stepLadder(s, f, ladders = LADDERS) {
  s.off = Math.max(0, s.off - f.dt);
  if (!s.on) {
    if (s.off > 0 || !f.live || !f.wish) return null;
    for (const l of ladders) {
      const at = onLadder(l, f.feet);
      if (Math.abs(at.side) > HALF_WIDE || at.along < NEAR || at.along > FAR + f.dt * WALK || at.up < -0.6 || at.up > l.top + 0.1) continue;
      const inward = -(f.wx * l.ox + f.wz * l.oz);
      // Looked at, or a retreat from a fight would back up it.
      const up = inward > 0.5 && at.along > 0.2 && at.along < FAR && at.up < l.top - 0.1 && -(f.fx * l.ox + f.fz * l.oz) > 0.3;
      if (up || (inward < -0.4 && !f.grounded && at.up > 0.6)) { s.on = l; break; }
    }
    if (!s.on) return null;
  }
  const l = s.on, v = s.vel, at = onLadder(l, f.feet);
  const drop = () => { s.on = null; return null; };
  if (at.along < LANDED || at.along > FAR + 0.6 + f.dt * WALK || Math.abs(at.side) > HALF_WIDE + 0.3 || at.up < -1.2 || at.up > l.top + 1.2) return drop();
  if (f.live && f.jump) {
    s.on = null;
    s.off = LEFT_S;
    v.x = l.ox * CLIMB.leapOut; v.y = CLIMB.leapUp; v.z = l.oz * CLIMB.leapOut;
    return v;
  }
  const inward = f.live && f.wish ? -(f.wx * l.ox + f.wz * l.oz) : 0;
  let out, up = 0;
  // Feet over the floor at the top, or low down and walking off along the wall: standing, not on the ladder.
  const standing = (at.along < 0 && at.up > l.top - 0.1) || at.up < (f.live && f.wish ? LOW : 1);
  // High up, a look round at the view does not stop the climb: only backing away from the wall turns it.
  if (inward > 0.3 || (f.live && f.wish && inward > -0.3 && !standing)) {
    // The last of the way is over the edge: up past the floor's lip, then in.
    const over = at.up >= l.top + 0.04;
    out = over || at.along < 0.2 ? -CLIMB.over : (CLIMB.hold - at.along) * 8;
    up = over ? 0 : CLIMB.speed;
  } else {
    if (inward > -0.3 && standing) return drop();
    if (inward < -0.3) {
      if (f.grounded && at.up < l.top - 1) return drop();
      up = at.along < CLIMB.hold - 0.15 ? 0 : -CLIMB.speed; // clear of the lip before going down past it
    }
    out = (CLIMB.hold - at.along) * 8;
  }
  out = Math.max(-CLIMB.over, Math.min(CLIMB.over, out));
  const across = Math.max(-3, Math.min(3, -at.side * 6));
  v.x = l.ox * out + l.oz * across;
  v.z = l.oz * out - l.ox * across;
  v.y = up;
  return v;
}
