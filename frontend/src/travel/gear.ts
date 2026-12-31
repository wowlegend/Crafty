// gear.ts: what this player has found to travel with, whether they have flown, and the powers the missions gave them.
// Theirs, not the world's: every friend finds their own, and a guest takes it home (saved in the progression slice).
import type { Power } from '../missions/powers.ts';
import type { GameState } from '../store/gameState.ts';

export interface Gear {
  /** The kite from the watchtower. */
  glider?: true;
  flown?: true;
  /** The powers they won, in any world. */
  won?: readonly Power[];
  /** How many fallen stars they have picked up (missions/secrets/stars.ts). */
  stars?: number;
  /** How many rainbows they have ridden to the end (missions/secrets/bow.ts). */
  bows?: number;
  /** The storms whose light they have taken (missions/secrets/gyre.ts). */
  gyres?: number;
  /** The waterfalls they have leapt with the carp (missions/secrets/carp.ts). */
  leaps?: number;
  /** The times they have been on the Isleback's back (missions/secrets/isle.ts). */
  isle?: number;
  /** What of the land has paid them, the last few: a rainbow's end, a storm's light or a dragon's gate pays once, also when the page is opened again. */
  paid?: readonly string[];
}
type Missions = GameState['missions'] | null | undefined;

const GEAR = Object.freeze(['glider', 'flown'] as const);

/** The powers the missions give: the mission, and the flag of its record that says it was given. */
const PRIZES = Object.freeze({
  toll: ['bell', 'power'], mirror: ['mirror', 'power'], sunstone: ['mirror', 'done'], glider: ['mirror', 'done'], hook: ['tower', 'done'],
} as const satisfies Record<Power, readonly [mission: string, flag: string]>);
const POWERS = Object.keys(PRIZES) as Power[];
const givenBy = (missions: Missions, name: Power) => { const [id, flag] = PRIZES[name] ?? []; return missions?.[id]?.[flag] === true; };

/** Whether the player has the power `name`: won by them in any world, or by this world's players. */
export const holds = ({ travelGear, missions }: { travelGear?: Gear; missions?: Missions }, name: Power) => !!travelGear?.won?.includes(name) || givenBy(missions, name);

/** The powers that are this world's alone: a guest has them here, and not at home. */
export const lent = ({ travelGear, missions }: { travelGear?: Gear; missions?: Missions }): Power[] =>
  POWERS.filter((name) => givenBy(missions, name) && !travelGear?.won?.includes(name) && !(name === 'glider' && travelGear?.glider));

/** `gear` with every power that `missions` has given, or only mission `id`'s: the same object when that is no more than it held. */
export function withPrizes(gear: Gear, missions: Missions, id: string | null = null): Gear {
  const won = gear.won ?? [];
  const more = POWERS.filter((name) => givenBy(missions, name) && !won.includes(name) && (!id || PRIZES[name][0] === id));
  return more.length ? { ...gear, won: [...won, ...more] } : gear;
}

/** The falls of a world stand where they are for good, and are remembered long; a rainbow or a storm is soon another. */
const LASTS = / carp /, FALLS_MOST = 60, PASSING_MOST = 12;
function kept(paid: readonly string[]) {
  const falls = paid.filter((k) => LASTS.test(k)).slice(-FALLS_MOST), rest = paid.filter((k) => !LASTS.test(k)).slice(-PASSING_MOST);
  return [...falls, ...rest];
}
/** Whether `what` of the world `seed` has paid already; and the list with it in. */
export const wasPaid = ({ paid }: Gear, seed: number, what: string) => !!paid?.includes(`${seed} ${what}`);
export const withPaid = ({ paid = [] }: Gear, seed: number, what: string) => kept([...paid, `${seed} ${what}`]);

/** A saved record made safe. */
export function liveGear(raw: unknown): Gear {
  const saved = (raw ?? {}) as { readonly [K in keyof Gear]?: unknown }, had = saved.won, count = (k: 'stars' | 'bows' | 'gyres' | 'leaps' | 'isle') => { const n = Number(saved[k]); return Number.isInteger(n) && n > 0 && { [k]: n }; };
  const paid = Array.isArray(saved.paid) ? kept(saved.paid.filter((k): k is string => typeof k === 'string' && k.length < 60)) : [];
  const won = Array.isArray(had) ? POWERS.filter((name) => had.includes(name)) : [];
  return { ...Object.fromEntries(GEAR.filter((k) => saved[k] === true).map((k) => [k, true])), ...(won.length && { won }), ...(paid.length && { paid }), ...count('stars'), ...count('bows'), ...count('gyres'), ...count('leaps'), ...count('isle') };
}
