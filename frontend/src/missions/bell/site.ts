import type { SitePlan } from '../types.ts';

/** The fallen king's head beside the way down (world/landmarkDesigns.ts `king`), and the room its floor keeps. */
export const FALLEN_KING = Object.freeze({ x: 11, z: -30, r: 14 });

/** Where the Sunken Bell may stand. */
export const BELL_SITE: SitePlan = {
  id: 'bell', salt: 0,
  /** Metres from the Hearth: far enough to be a walk, near enough to see from the pad. */
  rings: [150, 170, 190, 215, 245],
  box: { x0: -24, x1: 20, z0: -47, z1: 9 },
  rise: 0, blend: 18, bare: -Infinity,
  /** The bowl over the buried stair: flat to `flat` metres, back at the land's height by `rim`. */
  bowl: { depth: 3, flat: 6, rim: 14 },
  seal: { x: -17.5, z: -3 },
  /** Round these local points no tree stands: the well's mouth, the king's head, and the way there from the Hearth, so that the tower's arch is seen from it. */
  clear: [{ x: 0.5, z: -41.5, r: 6 }, FALLEN_KING, ...[25, 40, 55].map((z) => ({ x: 0.5, z, r: 9 }))],
  /** The rooms' floor lies this far under the land, and the sea's level must stay under it. */
  depth: 24,
  minY: 54, maxY: 66,
};
