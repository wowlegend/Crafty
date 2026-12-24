import type { Triple } from '../types/place.ts';

/** Where the player's body starts, [x, y, z]: high over the origin, and held there until the ground has loaded (player/place.ts). */
export const PLAYER_SPAWN: Triple = [0, 100, 0];
