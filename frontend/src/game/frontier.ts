// frontier.ts: the shrines the player relights. One that burns is a light for good (game/lights.ts): it keeps monsters off a wide ring, and a fall
// near it rises beside it. The store's litShrines holds them by their chunk, `${cx}_${cz}` (world/shrines.ts).
import type { Flat } from '../types/place.ts';

const CHUNK = 16;

/** No hostile comes up by itself within this of a lit shrine, metres: past the 28 m the spawner keeps from a player anyway, so it is felt. */
export const SHRINE_WARD_M = 48;
/** How near a shrine Talk starts the hold there, metres (night/shrineHold.ts). */
export const SHRINE_START_M = 9;
/** A fall nearest a lit shrine rises this far south of its crystal, off the 11 m plinth. */
export const SHRINE_RISE_M = 8;

/** Each lit shrine, up to three, makes hits on the dragon count for more (game/bossTier.ts) and takes one of its tricks: a reason to relight a few
 *  before the lair, never a way round the fight. */
const SHRINE_WARD_MAX = 3;
export const SHRINE_WARD_HP = 0.10;

/** How many lit shrines count against the dragon. */
export const shrineWard = (lit = 0): number => Math.min(SHRINE_WARD_MAX, lit);

/** Where a shrine stands, or null for what is not a shrine's key. */
export function shrinePoint(key: unknown): Flat | null {
  const m = typeof key === 'string' ? /^(-?\d+)_(-?\d+)$/.exec(key) : null;
  return m ? { x: Number(m[1]) * CHUNK + CHUNK / 2, z: Number(m[2]) * CHUNK + CHUNK / 2 } : null;
}
