// corpseSweep.ts: a mob leaves the world the frame its death's dissolve ends. Every frame, not on the spawner's one-second beat:
// a body scaled to nothing still took a grass bend and was a target for every blow that walks the mobs.
import type { Mob } from '../ecs/entity.ts';

// Removing while the query is walked is unsafe in miniplex, so the finished are gathered first, in one array for good.
const expired: Mob[] = [];

/** A mob at zero health is dying, not gone: it is drawn until the sweep takes it. */
export function isRenderableMob(entity: Mob | null | undefined) {
  return !!entity && (entity.health > 0 || !!entity.dyingUntil);
}

/** Takes every mob whose dissolve is over at `now` (performance.now), and says how many. */
export function sweepExpiredCorpses(entities: Iterable<Mob> | null | undefined, now: number, remove: (mob: Mob) => void) {
  for (const e of entities || []) if (e?.dyingUntil && now >= e.dyingUntil) expired.push(e);
  const n = expired.length;
  for (const e of expired) remove(e);
  expired.length = 0;
  return n;
}
