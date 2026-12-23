import type { Triple } from '../types/place.ts';

/** The player RigidBody's declared spawn transform, as [x, y, z]: high over the origin, held there until the ground under it
 *  has loaded (player/place.ts, game/spawnPlacement.js). */
export const PLAYER_SPAWN: Triple = [0, 100, 0];
