// The controller's pictures: which button does what a key does, and how each maker draws it. Every hint in the game is a <Key>
// (ui/primitives/Key.tsx), so a button that moves is one line here.
import { useSyncExternalStore } from 'react';

export type PadButton = 'south' | 'east' | 'west' | 'north' | 'l1' | 'r1' | 'l2' | 'r2' | 'l3' | 'r3' | 'up' | 'down' | 'left' | 'right' | 'start' | 'select' | 'lstick' | 'rstick';
export type PadMaker = 'xbox' | 'playstation' | 'nintendo';

/** What a key does in play, on a controller (the fight's input map). In a menu a hint names its own button (Key's `pad`). */
const PAD_FOR_KEY: Record<string, PadButton> = {
  WASD: 'lstick', Space: 'south', Shift: 'east', G: 'west', Q: 'north', LMB: 'r1', T: 'r2', RMB: 'l1', F: 'l2', Tab: 'select', ESC: 'start',
  V: 'up', O: 'down', Y: 'left', N: 'right',
};

/** Xbox letters, PlayStation shapes (drawn in Pad.tsx), Nintendo's letters the other way round. */
export const PAD_LABEL: Record<PadMaker, Partial<Record<PadButton, string>>> = {
  xbox: { south: 'A', east: 'B', west: 'X', north: 'Y', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', l3: 'L', r3: 'R', lstick: 'L', rstick: 'R' },
  playstation: { l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'L', r3: 'R', lstick: 'L', rstick: 'R' },
  nintendo: { south: 'B', east: 'A', west: 'Y', north: 'X', l1: 'L', r1: 'R', l2: 'ZL', r2: 'ZR', l3: 'L', r3: 'R', lstick: 'L', rstick: 'R' },
};

export const padForKey = (key: string): PadButton | null => PAD_FOR_KEY[key] ?? null;

/** Whose controller it is, by the name the browser gives it (054c is Sony's number, 057e Nintendo's). */
export const makerOf = (id: string): PadMaker => (/054c|playstation|dualsense|dualshock|wireless controller/i.test(id) && !/xbox/i.test(id) ? 'playstation'
  : /057e|nintendo|joy-?con|pro controller/i.test(id) ? 'nintendo' : 'xbox');

/** The controller in the player's hands, or null while they are on keys, a mouse or the glass. The one who reads the
 *  controller each frame says so here on its first press, and says null on the next key, click or touch. */
let held: PadMaker | null = null;
const heard = new Set<() => void>();
export const setPadHeld = (maker: PadMaker | null) => { if (maker === held) return; held = maker; document.documentElement.toggleAttribute('data-pad-held', maker !== null); for (const tell of heard) tell(); };
export const padHeld = () => held;
export const usePad = () => useSyncExternalStore((tell) => { heard.add(tell); return () => { heard.delete(tell); }; }, padHeld, () => null);
