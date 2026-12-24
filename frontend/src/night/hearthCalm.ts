// hearthCalm.ts: by day nothing hostile stays near a burning Hearth. spawnMob places none within KINDLE_CALM_M of it, but one placed past
// that still walks in after the player and shoots from a ledge. So once a second every hostile the day placed (`natural`) that stands
// inside the calm turns on nobody and walks out, and is let go past the edge or at dusk. What the night, a shrine or a room sends is never
// natural.
import type { Mob } from '../ecs/entity.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { KINDLE_CALM_M, homeCalm } from '../systems/spawnMob.ts';
import { outFrom } from '../utils/maths.ts';

/** Where a turned-away hostile walks to, metres from the brazier. */
export const CALM_OUT_M = KINDLE_CALM_M + 8;
/** Past this a turned-away hostile is let go, so the edge does not catch it again on its next step. */
export const CALM_RELEASE_M = KINDLE_CALM_M + 4;

const letGo = (e: Mob) => {
  delete e.calmed;
  delete e.routed;
  delete e.marchX;
  delete e.marchZ;
};

/** One pass over the world's mobs. Returns how many it turns away. */
export function turnAwayFromCalm(mobs: Iterable<Mob>, state: Parameters<typeof homeCalm>[0]): number {
  const holds = homeCalm(state);
  let turned = 0;
  for (const e of mobs) {
    if (e.natural !== true || e.passive || !(e.health > 0) || e.dyingUntil) continue;
    const d = Math.hypot(e.position.x - HEARTH_BRAZIER.x, e.position.z - HEARTH_BRAZIER.z);
    if (holds && d < KINDLE_CALM_M) {
      const p = outFrom(e.position.x, e.position.z, HEARTH_BRAZIER, CALM_OUT_M);
      e.calmed = true;
      e.routed = true;
      e.marchX = p.x;
      e.marchZ = p.z;
      turned += 1;
    } else if (e.calmed && (!holds || d >= CALM_RELEASE_M)) {
      letGo(e);
    }
  }
  return turned;
}
