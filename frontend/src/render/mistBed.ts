// Where the mist lies. It pools in the lowest ground round the eye, not at one height for the whole world: a village on a hill sixty
// metres up has its own valley under it, and so has a pass between two mountains.
import { surfaceBlockAt } from '../world/climate.ts';
import { MIST_FLOOR } from './air.ts';

/** The height the mist lies on now, metres. */
export const mistBed = { at: MIST_FLOOR };

/** Rings of places looked at round the eye, metres off, so many to a ring, and which from the lowest is the valley's floor: not the very lowest, which may be a pit. */
const RINGS = [70, 150], ROUND = 8, FROM_LOWEST = 2;
const EVERY = 1.5, EASE = 0.25, LEAP = 120;
const found: number[] = [];
const lowRound = (x: number, z: number) => {
  found.length = 0;
  for (const [i, r] of RINGS.entries()) for (let k = 0; k < ROUND; k++) {
    const a = ((k + i * 0.5) / ROUND) * Math.PI * 2;
    found.push(surfaceBlockAt(x + Math.cos(a) * r, z + Math.sin(a) * r).groundY);
  }
  return Math.max(MIST_FLOOR, found.sort((a, b) => a - b)[FROM_LOWEST]);
};
const last = { x: Infinity, z: Infinity, wait: 0, to: MIST_FLOOR };

/** Once a frame: the mist settles toward the low ground round (x, z), and lies there at once where the eye has leapt. */
export function settleMist(x: number, z: number, delta: number) {
  last.wait -= delta;
  if (last.wait <= 0) {
    const leapt = Math.hypot(x - last.x, z - last.z) > LEAP;
    last.x = x; last.z = z; last.wait = EVERY; last.to = lowRound(x, z);
    if (leapt) mistBed.at = last.to;
  }
  mistBed.at += (last.to - mistBed.at) * Math.min(1, delta * EASE);
}
