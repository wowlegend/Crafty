// grottoHere.ts: the blue grotto that stands nearest (grottos.ts), for the page: who draws it, who takes its pearl and what swims and sails past it ask here.
import { climateNoise, getClimateSeed, surfaceBlockUnderfoot } from './climate.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { GROTTO_SQUARE_M, grottoIn, type Grotto } from './grottos.ts';

/** How far off its rock is drawn, metres. */
export const GROTTO_SEEN_M = 520;
const known = new Map<string, Grotto | null>();
let seed: number | string = NaN, here: Grotto | null = null;

/** Looks for the nearest to (x, z); one square of sea a call, for that takes some milliseconds. */
export function grottoNear(x: number, z: number): Grotto | null {
  if (seed !== getClimateSeed()) { seed = getClimateSeed(); known.clear(); }
  let best: Grotto | null = null, least = GROTTO_SEEN_M, asked = false;
  const from = (v: number) => Math.floor((v - GROTTO_SEEN_M) / GROTTO_SQUARE_M), to = (v: number) => Math.floor((v + GROTTO_SEEN_M) / GROTTO_SQUARE_M);
  for (let j = from(z); j <= to(z); j++) for (let i = from(x); i <= to(x); i++) {
    const key = `${i} ${j}`;
    if (!known.has(key)) { if (asked) continue; asked = true; known.set(key, grottoIn(i, j, surfaceBlockUnderfoot, climateNoise())); }
    const g = known.get(key), d = g ? Math.hypot(g.x - x, g.z - z) : Infinity;
    if (d < least) { least = d; best = g!; }
  }
  return here = best;
}
/** Whether a place under the sea's face is in or about it, and so in the water though its rock is over it. */
export const poolHolds = (x: number, y: number, z: number) => !!here && y < SEA_LEVEL && Math.hypot(here.x - x, here.z - z) < 16;
/** Whether what swims and leaps within `wide` metres of (x, z) would come to its rock, the pool in it included. */
export const byRock = (x: number, z: number, wide: number) => !!here && Math.hypot(here.x - x, here.z - z) - wide < 15;
/** Whether what goes round within `wide` metres of (x, z) would go through its rock. */
export const rockInTheWay = (x: number, z: number, wide: number) => { if (!here) return false; const d = Math.hypot(here.x - x, here.z - z); return d + wide > 8 && d - wide < 15; };
