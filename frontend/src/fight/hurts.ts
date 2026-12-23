// hurts.ts: where the store asks the fight what becomes of a blow at the player, whoever threw it: a monster here, one that a friend's
// browser runs, an arrow, the dragon. The store loads before the fight does, so it knows only this.
import type { Place } from '../types/place.ts';

/** How much of a blow gets through, 0 to 1; null where it is no blow to fight about, and the game's own way holds. */
export type Receive = (amount: number, source: string, from: Place | null, key: string | number, full: number) => number | null;
/** `stood`: the last blow asked about was slipped, turned or held, so what would have thrown the player does not. */
export const fightHurts: { receive: Receive | null; stood: boolean } = { receive: null, stood: false };
