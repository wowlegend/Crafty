// The controller's pictures: which button does what a key does, and how each maker draws it. Every hint in the game is a <Key>
// (ui/primitives/Key.tsx), so a button that moves is one line here.
import { useSyncExternalStore } from 'react';
import { callKeys } from '../i18n/i18n.ts';
import { capOf, onKeys } from './bindings.ts';

export type PadButton = 'south' | 'east' | 'west' | 'north' | 'l1' | 'r1' | 'l2' | 'r2' | 'l3' | 'r3' | 'up' | 'down' | 'left' | 'right' | 'start' | 'select' | 'lstick' | 'rstick';
export type PadMaker = 'xbox' | 'playstation' | 'nintendo';

/** One button; or several, `+` between what is held together and an arrow before what comes after. */
export type PadPress = readonly (PadButton | '+' | '\u2192')[];

/** What a key does in play, on a controller (gamepad.ts, whose test presses each of these and hears its key). In a menu a hint names its own
 *  button (Key's `pad`). */
const PAD_FOR_KEY: Record<string, PadPress> = {
  WASD: ['lstick'], Space: ['south'], 'Space, Space': ['south', '\u2192', 'south'], Shift: ['east'], G: ['west'], X: ['west'], Q: ['north'], LMB: ['r1'], T: ['r2'], RMB: ['l1'], E: ['l1'],
  F: ['l2'], 1: ['l2', '+', 'south'], 2: ['l2', '+', 'west'], 3: ['l2', '+', 'north'], 4: ['l2', '+', 'east'], '1\u20134': ['l2', '+', 'south', 'west', 'north', 'east'],
  R: ['l3', '+', 'r3'], Z: ['r3'], L: ['l3'], Tab: ['select'], K: ['select', '\u2192', 'r1'], ESC: ['start'], V: ['up'], U: ['l2', '+', 'up'], M: ['l2', '+', 'down'], I: ['l2', '+', 'select'], C: ['l2', '+', 'l1'], O: ['down'], Y: ['left'], N: ['right'],
};

/** Xbox letters, PlayStation shapes (drawn in Pad.tsx), Nintendo's letters the other way round. */
export const PAD_LABEL: Record<PadMaker, Partial<Record<PadButton, string>>> = {
  xbox: { south: 'A', east: 'B', west: 'X', north: 'Y', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', l3: 'L', r3: 'R', lstick: 'L', rstick: 'R' },
  playstation: { l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'L', r3: 'R', lstick: 'L', rstick: 'R' },
  nintendo: { south: 'B', east: 'A', west: 'Y', north: 'X', l1: 'L', r1: 'R', l2: 'ZL', r2: 'ZR', l3: 'L', r3: 'R', lstick: 'L', rstick: 'R' },
};

/** A button in a line of words, where PAD_LABEL's picture has no letter or the picture's shape says the rest. */
const PAD_WORD: Record<PadMaker, Partial<Record<PadButton, string>>> = {
  xbox: { select: 'View', l3: 'L3', r3: 'R3' },
  playstation: { south: '\u2715', east: '\u25CB', west: '\u25A1', north: '\u25B3', select: 'Create', l3: 'L3', r3: 'R3' },
  nintendo: { select: '\u2212', l3: 'L3', r3: 'R3' },
};

/** What a button is called on one maker's controller. */
export const padName = (maker: PadMaker, b: PadButton): string => PAD_WORD[maker][b] ?? PAD_LABEL[maker][b] ?? b;

export const padForKey = (key: string): PadPress | null => PAD_FOR_KEY[key] ?? null;

/** `key` as a line of words names it: as it is printed where the player has laid it, or the controller's own buttons while one is in hand. */
export function keyName(key: string): string {
  const press = held && padForKey(key);
  return press ? press.map((b) => (b === '+' || b === '\u2192' ? b : PAD_WORD[held!][b] ?? PAD_LABEL[held!][b] ?? b)).join(' ') : capOf(key);
}
callKeys(keyName);
onKeys(() => callKeys(keyName));

/** The mouse presses a controller makes: none of them is the echo of a finger on the glass (compatMouse.ts). */
export const padPresses = new WeakSet<object>();

/** Whose controller it is, by the name the browser gives it (054c is Sony's number, 057e Nintendo's). */
export const makerOf = (id: string): PadMaker => (/054c|playstation|dualsense|dualshock|wireless controller/i.test(id) && !/xbox/i.test(id) ? 'playstation'
  : /057e|nintendo|joy-?con|pro controller/i.test(id) ? 'nintendo' : 'xbox');

/** The controller in the player's hands, or null while they are on keys, a mouse or the glass. The one who reads the
 *  controller each frame says so here on its first press, and says null on the next key, click or touch. */
let held: PadMaker | null = null;
const heard = new Set<() => void>();
export const setPadHeld = (maker: PadMaker | null) => { if (maker === held) return; held = maker; document.documentElement.toggleAttribute('data-pad-held', maker !== null); callKeys(keyName, maker !== null); for (const tell of heard) tell(); };
export const padHeld = () => held;
export const usePad = () => useSyncExternalStore((tell) => { heard.add(tell); return () => { heard.delete(tell); }; }, padHeld, () => null);
