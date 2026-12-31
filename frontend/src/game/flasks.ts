// flasks.ts: three flasks at the belt, filled at any lit fire. A drink takes a moment in which nothing else is done, so when to
// drink is a choice, and it is worth nearly half of all the health there is. Pure.
import type { GameState } from '../store/gameState.ts';
import { depthOf } from './dark.ts';

export const FLASK = Object.freeze({
  most: 3,
  /** Of all their health, what one gives back: and what a potion out of the bag does, which the same key drinks when the flasks are empty. */
  heals: 0.45, potion: 0.3,
  /** How long the drink takes, world ms, and the pace one keeps meanwhile. */
  ms: 850, walk: 0.55,
  /** How near a fire fills them, metres. */
  fireM: 7,
  /** While a night's siege is on, a fire fills one at a time, and no sooner than this after the last, world ms. */
  siegeMs: 25000,
});
export const POTION = 'Health Potion';

/** What a save says of them: three for one from before there were any. */
export const liveFlasks = (v: unknown): number => (Number.isInteger(v) && (v as number) >= 0 ? Math.min(FLASK.most, v as number) : FLASK.most);

/** What a drink would be now, or why there is none. */
export type Drink = { from: 'flask' | 'potion'; heals: number } | { from: null; why: 'full' | 'none' | 'dry' };
export function drinkNow(s: Pick<GameState, 'playerHealth' | 'maxHealth' | 'flasks' | 'inventory'> & Partial<Pick<GameState, 'dark' | 'isDay' | 'riftPowers'>>): Drink {
  if (s.playerHealth >= s.maxHealth - 0.5) return { from: null, why: 'full' };
  if (s.riftPowers?.dry) return { from: null, why: 'dry' }; // a law of the Lantern Road
  if (s.flasks > 0) return { from: 'flask', heals: Math.round(s.maxHealth * FLASK.heals * (s.isDay === false ? depthOf(s.dark).flasks : 1)) };
  if ((s.inventory?.blocks?.[POTION] ?? 0) > 0) return { from: 'potion', heals: Math.round(s.maxHealth * FLASK.potion) };
  return { from: null, why: 'none' };
}

/** How often each great one has beaten this player since they last won (game/greatOnes.ts eased), as a save gives it back: a few names, and
 *  small numbers. */
export function liveFalls(v: unknown): Record<string, number> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(v).slice(-24)) if (/^[\w:.-]{1,48}$/.test(k) && Number.isInteger(n) && (n as number) > 0) out[k] = Math.min(9, n as number);
  return out;
}
