import { TIER_RING, MAX_TIER } from './zoneTier.ts';
import type { Flat } from '../types/place.ts';

// blightHeart.ts: where the Blight Heart lies: one place at the edge of the deepest tier, the same in every world, so that a
// player sees it on the skyline, learns it and travels to it. The boss's spawn, the beacon, the compass and the minimap
// all ask here.
const BLIGHT_RADIUS = TIER_RING * MAX_TIER;

export function blightHeartSite(): Flat {
  // Rounded up, so that it never falls just inside the ring before.
  const d = Math.ceil(BLIGHT_RADIUS / Math.SQRT2);
  return { x: d, z: d };
}

