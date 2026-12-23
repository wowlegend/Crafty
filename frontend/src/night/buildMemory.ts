// buildMemory.js — where the player has been building, for the siege to march on (W3-A N7; the encounters plan's Move F).
// Walls matter: a night that ignores the player's newest build and walks around it to the Hearth makes building moot.
// The store's worldBlocks holds every edit in the order it was made (world/blockRecord.js moves a re-placed cell to the
// end), so the newest placements are the Map's last non-zero entries.
import { OBJECTIVE_REACH_M, type Objective } from '../game/lights.ts';

/** The newest placements read, at most. */
export const BUILD_KEEP = 48;
/** A placement this near the newest one, metres across the ground, is part of its build. */
export const BUILD_CLUSTER_M = 12;
/** A build needs this many blocks to draw the siege: a lone pillar or a dug-in step does not. */
export const BUILD_MIN = 6;

/**
 * The build anchor, { kind: 'build', x, z } at the centre of the newest build within `radius` of (nearX, nearZ), or null
 * when there is none of BUILD_MIN blocks. One pass over the Map; the siege reads it at the horn and at each wave launch.
 */
export function buildAnchor(blocks: ReadonlyMap<string, number> | null | undefined, { nearX, nearZ, radius = OBJECTIVE_REACH_M }: { nearX: number; nearZ: number; radius?: number }): Objective | null {
  if (!blocks || !blocks.size) return null;
  const r2 = radius * radius;
  const kept: number[] = [];
  for (const [key, block] of blocks) {
    if (!(block > 0)) continue;
    const [x, , z] = key.split('_').map(Number);
    const cx = x + 0.5;
    const cz = z + 0.5;
    if ((cx - nearX) ** 2 + (cz - nearZ) ** 2 > r2) continue;
    kept.push(cx, cz);
    if (kept.length > 2 * BUILD_KEEP) kept.splice(0, 2);
  }
  if (!kept.length) return null;
  const lx = kept[kept.length - 2];
  const lz = kept[kept.length - 1];
  const c2 = BUILD_CLUSTER_M * BUILD_CLUSTER_M;
  let n = 0;
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < kept.length; i += 2) {
    if ((kept[i] - lx) ** 2 + (kept[i + 1] - lz) ** 2 > c2) continue;
    n++;
    sx += kept[i];
    sz += kept[i + 1];
  }
  return n >= BUILD_MIN ? { kind: 'build', x: sx / n, z: sz / n } : null;
}
