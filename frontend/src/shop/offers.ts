// offers.ts: when the pack is shown unasked: once in a browser's life at the dawn after the third night held, and once at the end of the game. Never in a fight, after a loss, to who plays the
// village's child, in somebody else's world, or to who has it; and one press puts it away for good.
import type { Sold } from '../data/shop.ts';

const KEY = 'crafty_shop';
type Told = Partial<Record<'dawn' | 'ending' | 'welcome', number>>;
const told = (): Told => { try { return (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Told; } catch { return {}; } };
export const wasTold = (what: keyof Told) => what in told();
export const tell = (what: keyof Told) => { try { localStorage.setItem(KEY, JSON.stringify({ ...told(), [what]: Date.now() })); } catch { /* it may come once more */ } };
/** Whoever gave it back may have it again, and is thanked again. */
export const untell = (what: keyof Told) => { const { [what]: _, ...rest } = told(); try { localStorage.setItem(KEY, JSON.stringify(rest)); } catch { /* never mind */ } };

/** The night whose dawn it is, and the nights after it for who had no quiet morning then. */
const FROM = 3, TILL = 8;
export interface Morning { night: number; open: boolean; owns: readonly string[]; told: boolean; ownStory: boolean; child: boolean; lit: boolean; /** The fire went out in the night, or the player fell in it. */ lost: boolean }
/** PURE. Whether this dawn is the one. */
export const isTheDawn = (m: Morning) => m.open && !m.told && !m.owns.includes('founder' satisfies Sold) && m.ownStory && !m.child && m.lit && !m.lost && m.night >= FROM && m.night <= TILL;
