// crateWon.ts: what the crates just broken open held, the oldest first, while the card of them is up (ui/hud/CrateWon.tsx). Apart from the card, so that other news can
// wait for it.
import { create } from 'zustand';
import type { CrateHeld } from '../game/crates.ts';
import { inTrouble } from '../store/words.ts';

/** For the other cards of the same place: they are not seen, and wait, in a fight and while the crates' is up. */
export const standsBack = () => inTrouble() || !!useCratesWon.getState().all.length;
export const useCratesWon = create<{ all: readonly CrateHeld[] }>()(() => ({ all: [] }));
