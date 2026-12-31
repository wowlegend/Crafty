// shore.ts: nobody walks out over the sea's bed after somebody who swims, rides or sails there. They come down to the water and wait in it to the chest,
// and go on when their quarry is ashore. Asked by whoever steps the monsters (systems/AIWorkerSystem.tsx, open/wild.ts).
import type { Mob } from '../ecs/entity.ts';
import type { FloorAt } from '../game/mobFloor.ts';
import type { Flat, Point } from '../types/place.ts';
import { surfaceBlockUnderfoot } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { iceBears } from '../world/winterIce.ts';

/** The lowest floor one wades out on; its water is a metre deeper than its floor is under it. */
const WADES_TO = SEA_LEVEL - 0.5;
/** Whoever stands higher than this has no step into the water before them, metres over the sea. */
const NEAR_M = 6;

/** Whether what one goes for is out on deep water: over its bed, not in a tunnel under it. */
function atSea(to: Flat & Partial<Point>) {
  const { surfaceY } = surfaceBlockUnderfoot(to.x, to.z);
  return surfaceY + 1 < WADES_TO && (to.y ?? Infinity) > surfaceY + 1 && !iceBears(to.x, to.z, to.y ?? Infinity);
}

/** Those who wait at the water's edge just now. */
const waiting = new WeakSet<Mob>();

/** Look where `e` is going, once a tick: `prey` is whom it is after, or without one it is where it marches or strolls to. Whether it has to wait. A mission's own
 *  keep to their mission. */
export function staysAshore(e: Mob, prey: Point | null) {
  const to = prey ?? { x: e.marchX ?? e.targetX, z: e.marchZ ?? e.targetZ };
  const waits = !e.mission && e.position.y < SEA_LEVEL + NEAR_M && Number.isFinite(to.x) && Number.isFinite(to.z) && atSea(to);
  if (waits) waiting.add(e); else waiting.delete(e);
  return waits;
}

/** The floors as `e` may walk them: while it waits, a bed too deep to stand in is a wall. One that was thrown in still finds its way up and out. */
export const dryFor = (e: Mob, floorAt: FloorAt): FloorAt => (!waiting.has(e) ? floorAt : (x, z, feet, clearance, reach) => {
  const y = floorAt(x, z, feet, clearance, reach);
  return y !== null && y < WADES_TO && y < feet - 0.01 ? Infinity : y;
});
