// tiers.ts — the giant's rematches. Tier n = giants beaten so far: 0 is the story's fight, whose prize is the treasure; each
// one after is a little tougher, knows one trick more until it knows them all, and pays more. It is for fun: one night's
// rest, no level asked, and no tier that a player who beat the last cannot beat. Pure.
import { ROMAN } from '../../game/bossTier.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { ItemName } from '../../data/items.ts';

/** What a tier does that the first does not: `double` two claws one after the other · `spitfast` barnacles spit twice as
 *  often · `beam` the crystals' beam from the first crystal, not the second · `spin` a full circle of the claws · `storm`
 *  marks on the sand that lightning strikes. */
export type Trick = 'double' | 'spitfast' | 'beam' | 'spin' | 'storm';
/** The order they are learned in, one a tier: from what a player steps out of to what they must plan for. */
export const TRICKS: readonly Trick[] = ['double', 'spitfast', 'beam', 'spin', 'storm'];

export interface Reward { xp: number; coins: number; items: ReadonlyArray<readonly [item: ItemName, n: number]> }
export interface GiantTier {
  tier: number;
  /** Its name, a key of tierWords.ts and what fills it. */
  name: { key: Line; vars?: { roman: string; n: number } };
  /** Factors on the story fight's numbers. */
  health: number; damage: number; speed: number;
  tricks: readonly Trick[];
  /** What each player there is paid. The story's treasure, tier 0, is the giant's own run to pay. */
  reward: Reward;
}

// Health grows for as long as a player does; what can kill a player stops growing, and so does how fast it comes.
const HEALTH_STEP = 0.25, HEALTH_CAP = 4;
const DAMAGE_STEP = 0.1, DAMAGE_CAP = 1.6;
const SPEED_STEP = 0.04, SPEED_CAP = 1.24;
/** Nights it sleeps between two fights. */
export const REST_NIGHTS = 1;

const tierOf = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
const grown = (n: number, step: number, cap: number): number => Math.min(cap, Math.round((1 + step * n) * 100) / 100);

/** Everything that tells tier `beaten` from the story's fight. */
export function giantTier(beaten: number): GiantTier {
  const n = tierOf(beaten);
  return {
    tier: n,
    name: n === 0 ? { key: 'giant.name' } : { key: 'giant.nameN', vars: { roman: ROMAN[n + 1] ?? String(n + 1), n: n + 1 } },
    health: grown(n, HEALTH_STEP, HEALTH_CAP),
    damage: grown(n, DAMAGE_STEP, DAMAGE_CAP),
    speed: grown(n, SPEED_STEP, SPEED_CAP),
    tricks: TRICKS.slice(0, n),
    reward: {
      xp: 800 + 200 * Math.min(n, 11),
      coins: 300 + 100 * Math.min(n, 12),
      // A diamond is dear and a star is a hundred XP (game/consumables.js): both are worth finding in the sand every time.
      items: n === 0 ? [] : [['Star Fragment', Math.min(5, 1 + Math.floor(n / 2))], ['Diamond', Math.min(3, Math.ceil(n / 3))]],
    },
  };
}

/** Whether it may be woken: always for the story's fight, and REST_NIGHTS after the night it last lay down. A night the
 *  record does not hold keeps nobody waiting. */
export function giantAwakens({ beaten, lastNight, nightCount }: { beaten: number; lastNight?: number; nightCount: number }): boolean {
  if (tierOf(beaten) === 0 || !Number.isFinite(lastNight)) return true;
  return nightCount >= (lastNight as number) + REST_NIGHTS || nightCount < (lastNight as number);
}
