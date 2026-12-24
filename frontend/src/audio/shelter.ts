// shelter.ts: how far indoors the player is, to the ear: what roof is over them, how wide the room is and how deep under the land it lies.
// Felt for with five rays a few times a second (render/SpatialAudioController.ts), whatever the place is made of: a cave, a mission's hall, a
// player's own house, an eave. What sounds outside is dulled by it, and what sounds in there rings as the room does.
import type { Point } from '../types/place.ts';

/** Each 0 to 1. */
export interface Shelter {
  /** The share of the sky that is shut out. */
  roof: number;
  /** How much rock lies over the roof: 0 in a house, 1 some metres into a hill. */
  deep: number;
  /** How the place rings: 0 in the open and in a hut, 1 in a hall. */
  rings: number;
}
export const shelter: Shelter = { roof: 0, deep: 0, rings: 0 };

/** Straight up, and out to four sides steeply enough that a cliff beside the way is no roof. */
const LEAN = 0.5, HIGH = Math.sqrt(1 - LEAN * LEAN);
const WAYS: readonly Point[] = [{ x: 0, y: 1, z: 0 }, { x: LEAN, y: HIGH, z: 0 }, { x: -LEAN, y: HIGH, z: 0 }, { x: 0, y: HIGH, z: LEAN }, { x: 0, y: HIGH, z: -LEAN }];
/** As high as a roof is looked for: over the highest hall. */
export const ROOF_M = 45;
/** A hut's roof is this near the ear, and a hall's this far. */
const HUT_M = 2.5, HALL_M = 9, DEEP_M = 7;
const EASE_PER_S = 3;

const share = (v: number, from: number, to: number) => Math.max(0, Math.min(1, (v - from) / (to - from)));

/** PURE. What the rays find: `cast(way)` how far off a roof stands that way, or null; `under` how far the ear is under the land's own top. */
export function feelShelter(cast: (way: Readonly<Point>) => number | null, under: number): Shelter {
  let shut = 0, far = 0;
  WAYS.forEach((way, i) => {
    const d = cast(way);
    if (d === null) return;
    shut += i ? 0.175 : 0.3;
    far += (i ? 0.175 : 0.3) * d;
  });
  return { roof: shut, deep: shut * share(under, 1, DEEP_M), rings: shut * share(far / (shut || 1), HUT_M, HALL_M) };
}

/** One frame of `s` toward `to`: through a door in half a second. */
export function easeShelter(s: Shelter, to: Shelter, dt: number) {
  const k = 1 - Math.exp(-EASE_PER_S * dt);
  for (const f of ['roof', 'deep', 'rings'] as const) s[f] = Math.abs(to[f] - s[f]) < 0.004 ? to[f] : s[f] + (to[f] - s[f]) * k;
}

const through = { loud: 1, cut: 20000 };
/** What is left in here of the weather outside, 0 to 1, and where its treble is cut, Hz: on one's own roof it is still rain, far down it is a
 *  murmur. The same object every time. */
export function weatherThrough({ roof, deep }: Shelter): Readonly<typeof through> {
  through.loud = (1 - 0.25 * roof) * (1 - 0.8 * deep);
  through.cut = 20000 * (1 / 11) ** roof * (1 / 4) ** deep;
  return through;
}
