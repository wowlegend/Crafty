// dragonFeed.js — the dragon as the leader's browser has it, for a friend's browser to fly and to dodge.
//
// The leader flies it and starts its moves. Everyone else flies it to where the leader's packets put it, and winds up the
// moves it is told of: each browser then judges the strike against its own player where they truly stand, so a dodge that
// was in time on your screen was in time. The dragon's own code (dragon/Dragon.tsx) is a chunk that loads late, so
// what arrives waits here for it.
import { RECOVER_IMMUNE_MS } from '../game/bossCombat.js';
import type { Point, Triple } from '../types/place.ts';
import type { BossState } from './codec.ts';
import { act } from './role.ts';

/** A move begun and not yet taken up: `w` ms left of the windup when it was heard, `at`. */
interface Begun { m: string; a: Triple; w: number; at: number }

/** What of the dragon's record (game/bossCombat.js) the feed keeps. */
interface Stagger {
  staggerUntil: number;
  knockdownUntil: number;
  immuneUntil: number;
  /** What it winds up. */
  move: string | null;
  strain: number;
  strainAt: number;
  /** When the packet last taken in was heard, and the stagger the leader already knows of. */
  heardAt?: number;
  toldStagger?: number;
}

export const dragonFeed = {
  /** Where the leader has it; null before the first word. */
  pose: null as (BossState & { heardAt: number }) | null,
  moves: [] as Begun[],
  reset() { this.pose = null; this.moves.length = 0; },
};

const JUMP_M = 20;
const NONE: Begun[] = [];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * One frame on a friend's browser: moves `at` toward the leader's dragon, keeps `rec` (game/bossCombat.js)
 * staggered while the leader's is, tells the leader of a stagger this player caused, and returns the moves begun since.
 */
export function followDragon(rec: Stagger, at: Point & { yaw: number }, now: number, dt: number): Begun[] {
  const p = dragonFeed.pose;
  if (!p) return NONE;
  const k = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > JUMP_M ? 1 : 1 - Math.exp(-12 * dt);
  at.x += (p.x - at.x) * k;
  at.y += (p.y - at.y) * k;
  at.z += (p.z - at.z) * k;
  at.yaw += wrap(p.yaw - at.yaw) * k;
  // Nothing stops its rage, and a packet from before it, come late, would lay it down again (dragon/step.ts).
  if (p.heardAt !== rec.heardAt && rec.move !== 'rage') {
    rec.heardAt = p.heardAt;
    rec.strain = p.strain ?? 0;
    rec.strainAt = now;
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
