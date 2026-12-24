// shoulders.ts: nobody walks through a monster. One of them stops the hero as a person would, so that the feet go round; several only slow
// them, so that no crowd ever has the hero in a corner. A roll goes through them all. Theirs is the walk alone: what a blow does to a body
// is strike.ts's, and how far a lunge goes is fighter.ts's.
import type { Fighter } from './fighter.ts';

/** The hero's own half of the room between two, metres. */
const MINE = 0.28;
/** This far into somebody the walk is stopped whole. */
const FIRM = 0.16;
/** What is left of the walk between two or more of them. */
const WADES = 0.4;
/** Whoever stands in somebody is let out again: this much of the way a second, and no faster, m/s. */
const EASES = 7, EASES_MPS = 1.8;

/** What those of `foes` who stand in the way take from a walk of (vx, vz): added to it, the way it goes. */
export function heldBack(me: Fighter, vx: number, vz: number, foes: Iterable<Fighter>, out: { x: number; z: number }) {
  let x = 0, z = 0, held = 0;
  for (const f of foes) {
    const feet = f.y + f.up, [body, head] = f.shape;
    if (f.dead || me.y > feet + (head ?? body).b[1] || feet > me.y + 1.6) continue;
    const dx = me.x - f.x, dz = me.z - f.z, far = Math.hypot(dx, dz), deep = MINE + body.r - far;
    if (deep <= 0) continue;
    // On one spot there is no way out but back.
    const nx = far > 1e-3 ? dx / far : -Math.sin(me.yaw), nz = far > 1e-3 ? dz / far : -Math.cos(me.yaw);
    const into = -(vx * nx + vz * nz), stops = into > 0 ? into * Math.min(1, deep / FIRM) : 0, lets = Math.min(EASES_MPS, deep * EASES);
    if (into > 0) held++;
    x += nx * (stops + lets); z += nz * (stops + lets);
  }
  const pace = Math.hypot(vx, vz);
  if (held > 1 && pace > 0.1) {
    const left = pace + (x * vx + z * vz) / pace, short = WADES * pace - left;
    if (short > 0) { x += (vx / pace) * short; z += (vz / pace) * short; }
  }
  out.x = x; out.z = z;
}
