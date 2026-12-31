// curses.ts: the runes with a price: each a great thing, and a cost that is felt (curseDeeds.ts does both). They stand among a choice of three now
// and then, belong to no family and no place, and stay on whoever takes one until it is laid down again at the Hearth. Pure.
import type { GameState } from '../store/gameState.ts';
import { bonds as asked } from './on.ts';

export const CURSES = ['blood', 'ash', 'rooted', 'small', 'followed', 'arm', 'hungry'] as const;
export type Curse = (typeof CURSES)[number];
export const isCurse = (v: unknown): v is Curse => (CURSES as readonly unknown[]).includes(v);
/** Blood Price: a spell costs life, a share of it for each mana, and the last of it is not for sale. */
export const inBlood = (maxHealth: number, mana: number) => maxHealth * mana * 0.0032;
/** Whether whoever this is can pay for a spell of so much mana, in what they pay with. */
export const canPay = (s: Pick<GameState, 'mana' | 'playerHealth' | 'maxHealth' | 'runeBook'> & Partial<Pick<GameState, 'riftPowers'>>, mana: number) =>
  !!s.riftPowers?.free || (asked.on && s.runeBook.curses?.includes('blood') ? s.playerHealth > inBlood(s.maxHealth, mana) + 1 : (s.mana || 0) >= mana);
/** Nobody bears more than this. */
export const MOST_CURSES = 2;
/** From this level on, one choice in so many has one. */
export const CURSED_FROM = 5, CURSED_ONE_IN = 4;
