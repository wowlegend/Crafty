// castSpot.ts: where a cast would land. Pure.
import type { Flat, Point } from '../types/place.ts';
import type { Water } from './fish.ts';
import { SEA_LEVEL } from '../world/oceanProfile.js';

const NEAR_M = 4.5, FAR_M = 17, IDLE_M = 11;
const HIGHEST_M = 14; // eye over the water

/** Where a cast lands, metres off, and the water there. */
export interface Spot extends Flat, Water { dist: number }

/** Where a cast along the gaze would land, or null. `water` (null for land) and `clear` read the world. */
export function castSpot(eye: Point, dir: Point, water: (x: number, z: number) => Water | null, clear: (eye: Point, to: Point) => boolean = () => true): Spot | null {
  const over = eye.y - (SEA_LEVEL + 0.2);
  const flat = Math.hypot(dir.x, dir.z);
  if (over < 0.2 || over > HIGHEST_M || flat < 0.05) return null;
  const aimed = dir.y < -0.03 ? (over / -dir.y) * flat : FAR_M + 1;
  // Where the eye rests, and failing that what is near it: a shore is ragged and a float is small.
  for (const d of [aimed, IDLE_M, IDLE_M + 4, IDLE_M - 4, FAR_M]) {
    if (d < NEAR_M || d > FAR_M) continue;
    const x = eye.x + (dir.x / flat) * d, z = eye.z + (dir.z / flat) * d;
    const w = water(x, z);
    if (w && clear(eye, { x, y: SEA_LEVEL + 0.3, z })) return { x, z, dist: d, ...w };
  }
  return null;
}
