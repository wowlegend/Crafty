// mobLineOfSight.ts: whether a wall stands between two cells of a mob's 9x9 of heights: a cell to hide in, and the player's.
// The player's can lie outside the grid, where there are no heights to read, so each end is moved to the nearest edge cell
// and the line runs toward them.
import type { Heights } from './localPath.ts';

const COLS = 9;
const clampCell = (v: number) => (v < 0 ? 0 : v > 8 ? 8 : v);

export function hasLineOfSight(heightGrid: Heights, x1: number, z1: number, x2: number, z2: number) {
  const ax = clampCell(x1), az = clampCell(z1), bx = clampCell(x2), bz = clampCell(z2);
  const startH = heightGrid[ax + az * COLS];
  const endH = heightGrid[bx + bz * COLS];

  // Trace cells from (ax, az) to (bx, bz).
  const steps = Math.max(Math.abs(bx - ax), Math.abs(bz - az));
  if (steps === 0) return true;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = Math.round(ax + (bx - ax) * t);
    const pz = Math.round(az + (bz - az) * t);
    const cellH = heightGrid[px + pz * COLS];

    // An intermediate column is blocking if it rises significantly higher than both ends.
    if (cellH > Math.max(startH, endH) + 1.2) {
      return false; // Obstruction found!
    }
  }
  return true;
}
