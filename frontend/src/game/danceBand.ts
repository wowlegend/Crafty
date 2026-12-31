// danceBand.ts: what the screens know of the dances (game/dances.ts): the bar they are chosen from, and whether a tune plays.
import { create } from 'zustand';

/** `plays`: a dance's tune is heard, and the game's own music goes down for it. `open`: the player chooses a dance (ui/DanceLayer.tsx). `friends`: others are
 *  there, and its key and button are theirs first (net/ui/CoopLayer.tsx). */
export const useBand = create<{ plays: boolean; open: boolean; friends: boolean }>(() => ({ plays: false, open: false, friends: false }));
