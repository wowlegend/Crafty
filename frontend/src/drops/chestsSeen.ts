// chestsSeen.ts: the treasure chests as they stand in the picture. Chests.tsx sets each down and swings its lid; what is light about one, the beam over a gold one
// and what comes out as it opens, is drawn with all other light of the drops (view.ts), which reads this.
import type { Triple } from '../types/place.ts';
import type { ChestKind } from './chestFind.ts';

export interface SeenChest { readonly foot: Triple; readonly turn: number; readonly kind: ChestKind; /** Seconds since the lid went up, or -1. */ open: number; /** Seconds it has stood in the picture. */ age: number }
export const chestsSeen = new Map<number, SeenChest>();
/** What a lid needs to clear what comes out, seconds after the press. */
export const LID_UP_S = 0.2;
