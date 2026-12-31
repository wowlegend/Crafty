import * as THREE from 'three';
import { solarPhase } from './colourScript.ts';

// seaOfMist.ts: some mornings, the first of a new world among them, the low land lies under a sea of cloud. The lakes, the marshes and the dells are filled
// to one height, and the hills, the village and the great mountain stand out of it; the first sun lights its crests, and it is gone by the middle of the
// morning. Numbers alone: render/seaOfMistNode.ts draws it, and render/air.ts is the fog one stands in under it.

/** Where it lies: under the village (52) and most hills (47 to 57), over every lake (30) and the feet of the woods. */
export const SEA_TOP = 47;
/** One morning in so many has it, the first among them. */
const EVERY = 3;
const smooth = THREE.MathUtils.smoothstep;

/** How much of it there is, 0 to 1, at `cycle` of `day`, under a sky so `grey`: it gathers before dawn and burns off as the sun climbs. */
export function mistSeaAt(cycle: number, day: number, grey = 0) {
  const { s } = solarPhase(cycle), night = cycle > 0.75;
  if ((!night && cycle > 0.25) || (day + (night ? 1 : 0)) % EVERY) return 0;
  return smooth(s, -0.5, -0.12) * (1 - smooth(s, 0.4, 0.74)) * (1 - smooth(grey, 0.15, 0.6));
}

/** Now: how much of it, how high, and how far the eye is under it, 0 to 1. */
export const seaNow = { much: 0, top: SEA_TOP, under: 0, eye: 0 };
/** One frame of it, for an eye at height `y`. It rises as it gathers and sinks as it goes. */
export function driveSea(much: number, y: number, out = seaNow) {
  out.much = much; out.top = SEA_TOP - 5 * (1 - much);
  out.under = much * (1 - smooth(y, out.top - 1, out.top + 1.5)); out.eye = y;
  return out;
}
