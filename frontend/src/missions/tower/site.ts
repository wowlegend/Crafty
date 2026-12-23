import type { SitePlan } from '../types.ts';

/** The Upside-Down Tower stands in a crater of sand, 52 m tall over it and as deep again in the rock under it (plan.ts). */
export const TOWER_SITE: SitePlan = {
  id: 'tower', salt: 3,
  rings: [420, 460, 500, 540, 580],
  box: { x0: -20, x1: 20, z0: -20, z1: 20 },
  rise: 0, blend: 26,
  bowl: { depth: 2, flat: 15, rim: 25 },
  seal: { x: -20, z: 20 },
  clear: [{ x: -22, z: 34, r: 11 }], bare: 9,
  depth: 2,
  minY: 60, maxY: 100,
};
