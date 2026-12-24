// hearthCalm.js — the Hearth's calm holds against the day's hostiles that walk in, not only against where they stand up.
//
// spawnMob keeps a natural hostile from being placed within KINDLE_CALM_M of the brazier while homeCalm holds, but a
// skeleton placed past it still walked in on the player's aggro and shot from a ledge 15 m off the fire all day (J1 take
// 2 on f70e981d: six deaths, every one before the horn, the bot idle at home). So once a second, every hostile the day
// placed (spawnMob tags it `natural`) that stands inside the calm turns on nobody and walks out along its own bearing;
// it is let go once it is past the edge, or when the calm ends at dusk. The siege, the kindle, a shrine's waves and a
// room's guardians are never natural, so the night's own still come.
import type { Mob } from '../ecs/entity.ts';
import type { Flat } from '../types/place.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { KINDLE_CALM_M, homeCalm } from '../systems/spawnMob.ts';

/** Where a turned-away hostile walks to, metres from the brazier. */
export const CALM_OUT_M = KINDLE_CALM_M + 8;
/** Past this a turned-away hostile is let go, so the edge does not catch it again on its next step. */
export const CALM_RELEASE_M = KINDLE_CALM_M + 4;

/** One struck this lately stands and fights, ms: a player who brings the fight to the fire has it there. */
const STRUCK_MS = 8000;

/** PURE. The point CALM_OUT_M from the brazier along (x, z)'s bearing from it. */
export function calmExit(x: number, z: number): Flat {
  const dx = x - HEARTH_BRAZIER.x;
  const dz = z - HEARTH_BRAZIER.z;
  const d = Math.hypot(dx, dz);
  const ux = d > 1e-6 ? dx / d : 1;
  const uz = d > 1e-6 ? dz / d : 0;
  return { x: HEARTH_BRAZIER.x + ux * CALM_OUT_M, z: HEARTH_BRAZIER.z + uz * CALM_OUT_M };
}

const letGo = (e: Mob) => {
  delete e.calmed;
  delete e.routed;
  delete e.marchX;
  delete e.marchZ;
};

/**
 * One pass over the world's mobs against the store's state ({ hearthLit, hearthFlame, isDay }). Returns how many it turns
 * away this pass.
 */
export function turnAwayFromCalm(mobs: Iterable<Mob>, state: Parameters<typeof homeCalm>[0]): number {
  const holds = homeCalm(state);
  let turned = 0;
  for (const e of mobs) {
    if (e.natural !== true || e.passive || !(e.health > 0) || e.dyingUntil) continue;
    if (e.lastHit && performance.now() - e.lastHit < STRUCK_MS) { if (e.calmed) letGo(e); continue; }
    const d = Math.hypot(e.position.x - HEARTH_BRAZIER.x, e.position.z - HEARTH_BRAZIER.z);
    if (holds && d < KINDLE_CALM_M) {
      const p = calmExit(e.position.x, e.position.z);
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
