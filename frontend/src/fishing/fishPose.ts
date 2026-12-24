// fishPose.ts: what fishing looks like now, plain numbers read by the frame loops: the rod, the line, the float, the fish.
// In the boot chunk, so the hands (render/playerRender.jsx) can put the wand away; the rest of fishing is its own chunk.
import type { RootState } from '@react-three/fiber';
import type { Point } from '../types/place.ts';
import type { Cast } from './line.ts';

export interface FishPose {
  rod: number;
  swing: number;
  bend: number;
  tip: Point;
  tipAt: Point | null;
  crank: Point;
  shows: boolean;
  stepAir: ((state: RootState, delta: number) => void) | null;
  turn: number;
  cast: Cast | null;
  from: { x: number; z: number; dx: number; dz: number } | null;
  fx: number;
  fy: number;
  fz: number;
}
export const fishPose: FishPose = {
  rod: 0,            // how far the rod is out, 0 to 1
  swing: 0,          // how steeply it stands, radians over level: past a quarter turn it is drawn back over the shoulder
  bend: 0,           // the rod's bend toward the float, 0 to 1
  tip: { x: 0, y: 0, z: 0 }, // the rod's tip in the hands' own view space
  tipAt: null,       // and in the world, while the hero's own fist holds it
  crank: { x: -0.1, y: -0.3, z: -0.7 }, // where the left hand turns the reel, in the hands' own view space
  shows: false,      // a catch is held up to be looked at
  stepAir: null,     // the frame of what is drawn from the hero's fist, for the body to call once it is posed (fight/FightHero.tsx)
  turn: 0,           // how far the reel has turned, radians
  cast: null,        // line.ts's cast while the line is out
  from: null,        // where it was made from and which way: { x, z, dx, dz }
  fx: 0, fy: 0, fz: 0, // the float in the world
};
