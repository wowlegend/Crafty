// curses.ts: the runes with a price: each a great thing, and a cost that is felt (curseDeeds.ts does both). They stand among a choice of three now
// and then, belong to no family and no place, and stay on whoever takes one until it is laid down again at the Hearth. Pure.
export const CURSES = ['blood', 'ash', 'rooted', 'small', 'followed', 'arm', 'hungry'] as const;
export type Curse = (typeof CURSES)[number];
export const isCurse = (v: unknown): v is Curse => (CURSES as readonly unknown[]).includes(v);
/** Nobody bears more than this. */
export const MOST_CURSES = 2;
/** From this level on, one choice in so many has one. */
export const CURSED_FROM = 5, CURSED_ONE_IN = 4;
