import type { SitePlan } from '../types.ts';

/** The treasure island: a ring of sand in open water, and in its middle the hill that is the giant's back (plan.ts). The land
 *  itself is flat, so the giant has somewhere to stand when it gets up. */
export const GIANT_SITE: SitePlan = {
  id: 'giant', salt: 5,
  rings: Array.from({ length: 25 }, (_, i) => 360 + i * 60),
  box: { x0: -60, x1: 60, z0: -60, z1: 60 },
  sea: true, rise: 2, blend: 34,
  clear: [], bare: 40,
  // The land's top cell is the one at `y`, so what stands on the sand stands a metre over it: `floor` is where feet are.
  depth: -1,
};
