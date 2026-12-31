// crateWon.ts: what the crates just broken open held, the oldest first, while the card of them is up (ui/hud/CrateWon.tsx). Apart from the card, so that other news can
// wait for it.
import { create } from 'zustand';
import type { CrateHeld } from '../game/crates.ts';

export const useCratesWon = create<{ all: readonly CrateHeld[] }>()(() => ({ all: [] }));
