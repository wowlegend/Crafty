// castSpot.js: where a cast would land. Pure.
import { SEA_LEVEL } from '../world/oceanProfile.ts';

const NEAR_M = 4.5, FAR_M = 17, IDLE_M = 11;
const HIGHEST_M = 14; // eye over the water

/** Where a cast along the gaze would land, { x, z, dist, depth, fresh }, or null. `water(x, z)` and `clear(eye, to)` read the world. */
export function castSpot(eye, dir, water, clear = () => true) {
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
