// anchorage.ts — where she lies when a player calls her from a shore: the nearest water she swims in, clear all round her,
// with the last of her way in to it as clear. Pure.
import { BOW_Z, DRAFT, HALF_BEAM, STERN_Z } from './shipShape.js';
import { wrapAngle } from '../utils/maths.ts';

const NEAR_M = 7, REACH_M = 90, STEP_M = 3;
const ROUND = 24, HEADINGS = 8;
/** Water under her keel to spare. */
const ENOUGH = DRAFT + 0.5;
/** How far astern of where she stops she comes from. */
const RUN_M = 12;

export function anchorage(from: { x: number; z: number }, w: { depth(x: number, z: number): number }): { x: number; z: number; yaw: number } | null {
  for (let r = NEAR_M; r <= REACH_M; r += STEP_M) for (let i = 0; i < ROUND; i++) {
    const a = (i / ROUND) * Math.PI * 2, x = from.x + Math.sin(a) * r, z = from.z + Math.cos(a) * r;
    if (w.depth(x, z) < ENOUGH) continue;
    // Broadside to whoever called first, so her gangway is what they see.
    for (let k = 0; k < HEADINGS; k++) {
      const yaw = a + Math.PI / 2 + (k * Math.PI * 2) / HEADINGS;
      if (clear(x, z, yaw, w)) return { x, z, yaw: wrapAngle(yaw) };
    }
  }
  return null;
}
function clear(x: number, z: number, yaw: number, w: { depth(x: number, z: number): number }) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  for (let lz = BOW_Z; lz <= STERN_Z + RUN_M; lz += 4) for (const lx of [-HALF_BEAM - 0.4, 0, HALF_BEAM + 0.4]) {
    if (w.depth(x + lx * c + lz * s, z - lx * s + lz * c) < ENOUGH) return false;
  }
  return true;
}
