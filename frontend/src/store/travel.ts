// travel.ts: the ship, the rod, and what the player has found to travel with. What each chunk lends is null until it is in.
import type { Book } from '../fishing/book.ts';
import type { CatchId } from '../fishing/fish.ts';
import type { Rarity } from '../game/weapons.ts';
import type { Line } from '../i18n/i18n.ts';
import type { Gear } from '../travel/gear.ts';
import type { LookoutWord } from '../travel/lookout.ts';
import type { ComponentType } from 'react';
import type { Flat } from '../types/place.ts';
import type { Slice } from './gameState.ts';

export interface TravelFields {
  /** What this player has found or won to travel with, and the powers they hold in any world. */
  travelGear: Gear;
  /** The place the player is on their way to between mended places (missions/mend/ring.ts), its name and since when. */
  journey: { to: Line; at: number } | null;
  /** What they are told about the kite now. */
  travelHint: LookoutWord | null;
  fishBook: Book;
  /** What came up, while its card shows: `coins` what it paid, `cm` 0 for what has no length. */
  fishCard: { id: CatchId; rarity: Rarity; cm: number; coins: number; first: boolean; record: boolean; flotsam: boolean } | null;
  fishViews: Record<'Air' | 'View' | 'Card' | 'Gauge', ComponentType> | null;
  ship: { x: number; z: number; yaw: number; /** In the air over no water of hers: where she hangs, x, y, z and yaw, and 1 where its player was aboard. */ up?: readonly number[] } | null;
  /** Who has her wheel: a player's id (net/players.ts), -1 for nobody. */
  helm: number;
  shipState: 'wheel' | 'near' | 'gun' | 'man' | 'board' | 'join' | 'bell' | 'call' | 'sky' | 'aloft' | null;
  /** The pirate captain being fought (ship/foe/raid.ts): the how manieth of them, the blows she has left of how many, whether she is about to ram, and where she is: read it, never keep it. */
  raid: { n: number; left: number; whole: number; comes: boolean; at: Readonly<Flat> } | null;
  shipViews: Record<'Hud' | 'Scene' | 'RaidBar' | 'RaidTip', ComponentType> | null;
}

export const travel = () => ({
  // Where she was left, null at her berth: saved. Who has her wheel, -1 for nobody; what the talk key would do about her here
  // (ship/words.ts); and what draws her.
  ship: null,
  helm: -1,
  shipState: null,
  shipViews: null,
  raid: null,

  // The kite and the hook (travel/gear.ts), saved; and the word on how to use one while it shows.
  travelGear: {},
  travelHint: null,
  // On the way between two mended places (missions/mend/ring.ts).
  journey: null,

  // The catches (fishing/book.ts), saved; and a line in the water, a monster on it, water in reach of a cast, the catch on its card.
  fishBook: {},
  fishing: false,
  fishMonster: false,
  fishPrompt: false,
  fishCard: null,
  fishViews: null,
}) satisfies Slice;
