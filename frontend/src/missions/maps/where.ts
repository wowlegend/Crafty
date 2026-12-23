// where.ts — the mission's ground in this world: the whole pirate sea, its floor the still water, and its broken stone (mend/)
// on the cove's level sand, between the dock and the way home.
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import { seaHere } from '../../sea/seaHere.js';
import { toWorld } from '../sites.ts';
import type { MapsSite } from './places.ts';

/** In the sea's own frame: 9 m clear of the dock's walk, the old captain, the tavern and the palms. */
const SEAL = { x: 18, z: 453 };

export function mapsSite(): MapsSite {
  const sea = seaHere();
  return Object.freeze({ ...sea, floor: SEA_LEVEL, seal: toWorld(sea, SEAL.x, SEAL.z) }) as unknown as MapsSite;
}
