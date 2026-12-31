// site.ts: where the Lantern Road hangs in this world: from over the edge of the village out along one of the four winds, the one with the most
// sky under it and furthest from the Ember Rift. It takes no land. Its frame is a mission site's (missions/sites.ts): +z faces home, `floor` is
// the first island's level ground.
import type { Flat } from '../../types/place.ts';
import type { Placed } from '../types.ts';
import { toWorld } from '../sites.ts';

export interface RoadSite extends Placed { id: 'lanterns'; x: number; z: number; turn: number; y: number; floor: number; /** Where the lantern waits at the edge of the village. */ post: Flat }
/** The first island's middle is this far from the fire, and the ground of the road this high at least and over any hill under it. */
const FROM_HOME_M = 58, LEAST_Y = 104, OVER_M = 30;
export const POST: Flat = Object.freeze({ x: -2.5, z: 21 }); // the village's own lamp stands on the other side of the way (world/hubDressing.ts)

/** @param topAt the height of the land and what stands on it; @param rift the Rift's middle */
export function roadSite(topAt: (x: number, z: number) => number, rift: Flat | null): RoadSite {
  let best: RoadSite | null = null, least = Infinity;
  for (let turn = 0; turn < 4; turn++) {
    // Home lies along +z of the frame, so its middle is that far along the other way.
    const a = turn * (Math.PI / 2), at = { x: -Math.round(Math.sin(a) * FROM_HOME_M), z: -Math.round(Math.cos(a) * FROM_HOME_M), turn };
    let high = 0;
    for (let z = 24; z > -300; z -= 12) for (const x of [-50, -30, -12, 0, 12, 30, 50]) { const w = toWorld(at, x, z); high = Math.max(high, topAt(w.x, w.z) - Math.max(0, -z) * 0.1); }
    let off = Infinity;
    for (let z = 24; rift && z > -300; z -= 12) { const w = toWorld(at, 0, z); off = Math.min(off, Math.hypot(w.x - rift.x, w.z - rift.z)); }
    const cost = Math.max(0, high + OVER_M - LEAST_Y) + (off < 90 ? 90 - off : 0);
    if (cost < least) { least = cost; const floor = Math.round(Math.max(LEAST_Y, Math.min(150, high + OVER_M))); best = { id: 'lanterns', ...at, y: floor, floor, post: POST }; }
  }
  return best!;
}
