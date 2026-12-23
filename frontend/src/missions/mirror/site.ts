import type { SitePlan } from '../types.ts';

/** The Mirror Shrine stands on a mountain of its own, raised here: the first glide home is off its back. */
export const MIRROR_SITE: SitePlan = {
  id: 'mirror', salt: 1,
  rings: [290, 330, 370, 410],
  box: { x0: -17, x1: 23, z0: -42, z1: 22 },
  // The hill climbs `rise` over the land in `blend` metres: 33 degrees at its steepest over level ground, which feet still walk.
  rise: 36, blend: 82,
  seal: { x: 17.5, z: 12 },
  clear: [], bare: 5,
  depth: -1,
  minY: 40, maxY: 90,
};
