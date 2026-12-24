// common.ts: the ground that is everybody's in a world open to strangers: nobody builds or digs there, so nobody can shut anybody in or out.
//   The village round the Hearth. And four straight ways out of it, wide enough that nobody misses the gap: whatever is built or dug round the
//   village, by however many, there is a way through it that no hand can close. Just outside, the land itself stays whole, so that whoever
//   runs out of the village falls into no pit: houses stand there and trees may be felled, but nobody digs.
import { surfaceBlockAt } from './climate.ts';

/** The village ends this far from the Hearth, metres. */
export const VILLAGE_M = 44;
/** A way out runs along each axis, so far to either side of it and so far out. */
export const WAY_SIDE_M = 6, WAY_M = 200;
/** Nobody digs into the land nearer than this to the Hearth. */
export const WHOLE_M = 60;

/** Whether the ground at (x, z) is everybody's, whatever would be done there. */
export const isCommon = (x: number, z: number) => Math.hypot(x, z) < VILLAGE_M || (Math.min(Math.abs(x + 0.5), Math.abs(z + 0.5)) < WAY_SIDE_M && Math.max(Math.abs(x), Math.abs(z)) < WAY_M);
/** How many metres it is from (x, z) to ground where they may build, or dig too: away from the Hearth, off one of the ways, or both, where it is the metres outward. */
export function toFree(x: number, z: number, digs: boolean): { go: 'out' | 'aside' | 'both'; m: number } {
  const out = (digs || !isCommon(x, z) ? WHOLE_M : VILLAGE_M) - Math.hypot(x, z);
  const aside = WAY_SIDE_M - Math.min(Math.abs(x + 0.5), Math.abs(z + 0.5));
  return out > 0 ? { go: aside > 0 ? 'both' : 'out', m: Math.ceil(out) + 1 } : { go: 'aside', m: Math.max(1, Math.ceil(aside)) + 1 };
}
/** Whether that cell is a piece of the land that stays as it was made. */
export const isWhole = (x: number, y: number, z: number) => Math.hypot(x, z) < WHOLE_M && y <= surfaceBlockAt(x, z).surfaceY;
