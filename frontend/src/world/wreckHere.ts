// wreckHere.ts: the ship that lies nearest on the bed of the sea (wrecks.ts), for the page: who draws her, who opens her chest and whoever swims into her hold ask here.
import { getClimateSeed, surfaceBlockUnderfoot } from './climate.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import { CHEST_AT, fromStood, LARGE, WRECK_SQUARE_M, wreckIn, type Wreck } from './wrecks.ts';

/** How far off her masthead is seen, metres. */
export const WRECK_SEEN_M = 420;
const known = new Map<string, Wreck | null>();
let seed: number | string = NaN, here: Wreck | null = null;

/** Looks for the nearest to (x, z); one square of sea a call, for that takes a millisecond. */
export function wreckNear(x: number, z: number): Wreck | null {
  if (seed !== getClimateSeed()) { seed = getClimateSeed(); known.clear(); }
  let best: Wreck | null = null, least = WRECK_SEEN_M, asked = false;
  const from = (v: number) => Math.floor((v - WRECK_SEEN_M) / WRECK_SQUARE_M), to = (v: number) => Math.floor((v + WRECK_SEEN_M) / WRECK_SQUARE_M);
  for (let j = from(z); j <= to(z); j++) for (let i = from(x); i <= to(x); i++) {
    const key = `${i} ${j}`;
    if (!known.has(key)) { if (asked) continue; asked = true; known.set(key, wreckIn(i, j, surfaceBlockUnderfoot)); }
    const w = known.get(key), d = w ? Math.hypot(w.x - x, w.z - z) : Infinity;
    if (d < least) { least = d; best = w!; }
  }
  return here = best;
}
/** Whether a place is in or about her, and so in the water though her side is over it. */
export const floods = (x: number, y: number, z: number) => !!here && y < SEA_LEVEL && Math.hypot(here.x - x, here.z - z) < 14 * LARGE;
/** Where a ship's chest stands: on the sand in her hold. */
export const chestOf = (w: Wreck) => { const p = fromStood(w, CHEST_AT); return { ...p, y: surfaceBlockUnderfoot(p.x, p.z).groundY + 0.03 }; };
