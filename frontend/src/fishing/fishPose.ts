// fishPose.ts: what fishing looks like now, plain numbers read by the frame loops: the rod, the line, the float, the fish.
// In the boot chunk, so the hands (render/playerRender.jsx) can put the wand away; the rest of fishing is its own chunk.
import type { Point } from '../types/place.ts';
import type { Cast } from './line.ts';

/** A caught fish turns in front of the player this long, seconds. */
export const SHOWN_S = 3.6;

export interface FishPose {
  rod: number;
  swing: number;
  bend: number;
  tip: Point;
  cast: Cast | null;
  from: { x: number; z: number; dx: number; dz: number } | null;
  fx: number;
  fy: number;
  fz: number;
}
export const fishPose: FishPose = {
  rod: 0,            // how far the rod is out, 0 to 1
  swing: 0,          // the cast's flick: back at -1, forward at 1
  bend: 0,           // the rod's bend toward the float, 0 to 1
  tip: { x: 0, y: 0, z: 0 }, // the rod's tip in the hands' own view space
  cast: null,        // line.ts's cast while the line is out
  from: null,        // where it was made from and which way: { x, z, dx, dz }
  fx: 0, fy: 0, fz: 0, // the float in the world
};
