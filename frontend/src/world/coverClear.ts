// Where nothing grows: the stone a landmark or the village lays. (The Hearth's square and its terraces answer for
// themselves: world/homeAnchor.ts outpostDistance.) Asked by the terrain worker, column by column.
import { landmarkFloors } from './landmarkGround.ts';
import { villageClear } from './villageWays.ts';
import { chunkOf } from './chunkLayout.ts';
import { smoothstep } from '../utils/curves.ts';

/** How far from a landmark's floor the grass is back to its height, metres. */
const RUN = 2.5;

let at: string | null = null, floors: ReturnType<typeof landmarkFloors> = [];
/** 0 on built ground to 1 clear of it. */
export function builtClear(x: number, z: number) {
  const cx = chunkOf(x), cz = chunkOf(z), key = `${cx}_${cz}`;
  if (key !== at) { at = key; floors = landmarkFloors(cx, cz); }
  let clear = villageClear(x, z);
  for (const f of floors) clear = Math.min(clear, smoothstep(f.r - 0.5, f.r + RUN, Math.hypot(x - f.x, z - f.z)));
  return clear;
}
/** The world's seed changed: its landmarks are others. */
export const forgetBuilt = () => { at = null; };
