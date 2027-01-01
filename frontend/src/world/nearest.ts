// nearest.ts: the one that stands nearest of a kind of thing the world holds one to a square of at the most (wrecks.ts, grottos.ts, frozenBays.ts), for the page.
import { getClimateSeed, surfaceBlockUnderfoot } from './climate.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import type { Bed } from './shoals.ts';
import type { Wave } from './standingWave.ts';
import { iceInSea } from './standingWaveHere.ts';
import { useGameStore } from '../store/useGameStore.jsx';

type Find<T> = (i: number, j: number, bed: (x: number, z: number) => Bed) => T | null;
/** Whether somebody set something down in the water within `r` metres of (x, z), or over it to `under` metres up: it was there first. On the shore beside it nothing is in the way. */
function builtOver(x: number, z: number, r: number, under: number) {
  for (const [key, block] of useGameStore.getState().worldBlocks) {
    if (!block) continue;
    const [bx, by, bz] = key.split('_').map(Number) as [number, number, number];
    if (by < under && by > SEA_LEVEL - 14 && Math.hypot(bx + 0.5 - x, bz + 0.5 - z) < r && surfaceBlockUnderfoot(bx, bz).isWater) return true;
  }
  return false;
}
/** `near(x, z)` looks for the nearest within `seen` metres and keeps it as `here()`. It looks through one new square a call, for that takes milliseconds. One that would stand where
 *  somebody has built, `wide` metres round and lower than `under`, is not there. */
export function nearest<T extends { x: number; z: number }>(side: number, seen: number, find: Find<T>, wide: (it: T) => number, under = SEA_LEVEL + 5) {
  const known = new Map<string, T | null>();
  let seed: number | string = NaN, ice: Wave | null = null, here: T | null = null, last: T | null = null;
  return {
    here: () => here,
    near(x: number, z: number): T | null {
      if (seed !== getClimateSeed() || ice !== iceInSea()) { seed = getClimateSeed(); ice = iceInSea(); known.clear(); } // of the sea's, none is under the great wave's ice, if that stands
      let best: T | null = null, least = seen, asked = false;
      const from = (v: number) => Math.floor((v - seen) / side), to = (v: number) => Math.floor((v + seen) / side);
      for (let j = from(z); j <= to(z); j++) for (let i = from(x); i <= to(x); i++) {
        const key = `${i} ${j}`;
        if (!known.has(key)) { if (asked) continue; asked = true; known.set(key, find(i, j, surfaceBlockUnderfoot)); }
        const it = known.get(key), d = it ? Math.hypot(it.x - x, it.z - z) : Infinity;
        if (d < least) { least = d; best = it!; }
      }
      if (best !== last) { last = best; here = best && !builtOver(best.x, best.z, wide(best), under) ? best : null; }
      return here;
    },
  };
}
