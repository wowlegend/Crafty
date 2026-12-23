// dragonFeed.js — the dragon as the leader's browser has it, for a friend's browser to fly and to dodge.
//
// The leader flies it and starts its moves. Everyone else flies it to where the leader's packets put it, and winds up the
// moves it is told of: each browser then judges the strike against its own player where they truly stand, so a dodge that
// was in time on your screen was in time. The dragon's own code (render/BossEntity.jsx) is a chunk that loads late, so
// what arrives waits here for it.
import { act } from './role.js';
import { RECOVER_IMMUNE_MS } from '../game/bossCombat.js';

export const dragonFeed = {
  /** Where the leader has it: { x, y, z, yaw, stagger, down }, the last two in ms left; null before the first word. */
  pose: null,
  /** Moves begun and not yet taken up: { m, a: [x, y, z], w, at }, `w` ms left of the windup when it was heard, `at`. */
  moves: [],
  reset() { this.pose = null; this.moves.length = 0; },
};

const JUMP_M = 20;
const NONE = [];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * One frame on a friend's browser: moves `at` ({ x, y, z, yaw }) toward the leader's dragon, keeps `rec` (game/bossCombat.js)
 * staggered while the leader's is, tells the leader of a stagger this player caused, and returns the moves begun since.
 */
export function followDragon(rec, at, now, dt) {
  const p = dragonFeed.pose;
  if (!p) return NONE;
  const k = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > JUMP_M ? 1 : 1 - Math.exp(-12 * dt);
  at.x += (p.x - at.x) * k;
  at.y += (p.y - at.y) * k;
  at.z += (p.z - at.z) * k;
  at.yaw += wrap(p.yaw - at.yaw) * k;
  if (p.heardAt !== rec.heardAt) {
    rec.heardAt = p.heardAt;
    if (p.stagger > 0) rec.staggerUntil = Math.max(rec.staggerUntil, now + p.stagger);
    if (p.down > 0) {
      rec.knockdownUntil = Math.max(rec.knockdownUntil, now + p.down);
      rec.immuneUntil = rec.knockdownUntil + RECOVER_IMMUNE_MS;
    }
    if (p.stagger > 0 || p.down > 0) rec.toldStagger = Math.max(rec.toldStagger || 0, rec.staggerUntil);
  }
  // A perfect dodge or a heavy here moved it on: that is the leader's to keep.
  if (rec.staggerUntil > now && rec.staggerUntil > (rec.toldStagger || 0) + 60) {
    rec.toldStagger = rec.staggerUntil;
    act('dragon.stagger', { ms: Math.round(rec.staggerUntil - now), down: rec.knockdownUntil > now });
  }
  if (!dragonFeed.moves.length) return NONE;
  // What was begun while the dragon's code was still loading is long over.
  const heard = performance.now();
  return dragonFeed.moves.splice(0).filter((m) => heard - m.at < 1000);
}
