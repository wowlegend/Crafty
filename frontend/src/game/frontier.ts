// frontier.js — the shrines the player relights (W3-B, "Relight the frontier"), pure.
//
// A frontier shrine is a type-0 landmark on land (world/shrines.js landmarkAt). Relit, it is a light for good
// (game/lights.js): its ward keeps natural hostiles off a wide ring, and a fall nearest it rises beside it. The record is
// the store's litShrines, chunk keys `${cx}_${cz}`, saved with the world (game/saveSchema.js liveShrines).

import type { Flat } from '../types/place.ts';

const CHUNK = 16;

/** No natural hostile spawns within this of a lit shrine, metres: wide enough to clear the spawner's 28 m floor round a
 *  player standing on the plinth, so standing there is felt. */
export const SHRINE_WARD_M = 48;
/** How near a shrine's crystal a Talk press starts the hold there, metres on the ground plane (night/shrineHold.js). */
export const SHRINE_START_M = 9;
/** A fall nearest a lit shrine rises this far south of its crystal, off the 11 m plinth. */
export const SHRINE_RISE_M = 8;

/** The dragon answers the light: each lit shrine, up to SHRINE_WARD_MAX, takes SHRINE_WARD_HP of its health away (as
 *  harder hits, game/bossTier.js wardedDamage) and one of its tricks. Three caps it, so the ward is a reason to relight a
 *  few shrines before the lair and never a way to skip the fight. */
export const SHRINE_WARD_MAX = 3;
export const SHRINE_WARD_HP = 0.10;

/** How many lit shrines ward the dragon: the count, clamped to 0..SHRINE_WARD_MAX; anything not a count gives 0. */
export function shrineWard(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.min(SHRINE_WARD_MAX, Math.floor(n)) : 0;
}

/** Where a shrine key's crystal stands on the ground plane (the landmark's own centre, world/shrines.js), or null for
 *  anything that is not a key. */
export function shrinePoint(key: unknown): Flat | null {
  const m = typeof key === 'string' ? /^(-?\d+)_(-?\d+)$/.exec(key) : null;
  return m ? { x: Number(m[1]) * CHUNK + CHUNK / 2, z: Number(m[2]) * CHUNK + CHUNK / 2 } : null;
}
