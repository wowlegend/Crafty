// aStarNeighbors.ts: the eight ways a mob may step on the grid it finds its way over, and how far off the far end looks from here.
export const NEIGHBOR_OFFSETS: readonly (readonly [dx: number, dz: number])[] = Object.freeze([
  [0, 1], [0, -1], [1, 0], [-1, 0],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
]);

/** The way as it would be over open ground, slantwise first. A* finds the shortest way only while this is never more than the true cost, so it
 *  counts a slanting step as DIAG_COST, as the search does. */
export const DIAG_COST = 1.414;

export function octileHeuristic(ax: number, az: number, bx: number, bz: number) {
  const dx = Math.abs(ax - bx);
  const dz = Math.abs(az - bz);
  return (dx + dz) + (DIAG_COST - 2) * Math.min(dx, dz);
}
