// gear.ts: what this player has found to travel with, whether they have flown, and the powers the missions gave them.
// Theirs, not the world's: every friend finds their own, and a guest takes it home (saved in the progression slice).
import { LANDS, type Land } from '../world/law.ts';
import type { Power } from '../missions/powers.ts';
import type { GameState } from '../store/gameState.ts';
import { SPRINGS } from '../world/worldSeed.ts';

export interface Gear {
  /** The kite from the watchtower. */
  glider?: true;
  flown?: true;
  /** The sail that catches light, from the ship in the frozen wave (missions/secrets/icebound.ts): their ship goes up into the air with it. */
  skysail?: true;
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
  /** The chests they have opened in ships on the bed of the sea (missions/secrets/deeps.ts). */
  wrecks?: number;
  /** The pearls they have taken in blue grottos (missions/secrets/grotto.ts). */
  pearls?: number;
  /** The frozen bays whose old wyrm they called up (missions/secrets/listener.ts). */
  bays?: number;
  /** The times they have been on the Isleback's back (missions/secrets/isle.ts). */
  isle?: number;
  /** The lands under a law that they have flown to (missions/lanterns/lawLantern.ts). */
  lands?: readonly Land[];
  /** What of the land has paid them, the last few: a rainbow's end or a storm's light pays once, also when the page is opened again. */
  paid?: readonly string[];
  /** The wonders that somebody in the village told of and they have stood before, solved or not, the last few. */
  stood?: readonly string[];
}
type Missions = GameState['missions'] | null | undefined;

const GEAR = Object.freeze(['glider', 'flown', 'skysail'] as const);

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

/** Rainbows, storms and waterfalls: more than a long life in one world finds, and what falls out of the list would pay again. */
const PAID_MOST = 80;
/** Whether `what` of the world `seed` has paid already; and the list with it in. By the seed as it was before it could say more of the same world. */
const paidFor = (seed: number, what: string) => `${seed % SPRINGS} ${what}`;
export const wasPaid = ({ paid }: Gear, seed: number, what: string) => !!paid?.includes(paidFor(seed, what));
export const withPaid = ({ paid = [] }: Gear, seed: number, what: string) => [...paid, paidFor(seed, what)].slice(-PAID_MOST);

export const hasStood = ({ stood }: Gear, seed: number, what: string) => !!stood?.includes(paidFor(seed, what));
export const withStood = (gear: Gear, seed: number, what: string): Gear => (hasStood(gear, seed, what) ? gear : { ...gear, stood: [...gear.stood ?? [], paidFor(seed, what)].slice(-PAID_MOST) });

/** A saved record made safe. */
export function liveGear(raw: unknown): Gear {
  const saved = (raw ?? {}) as { readonly [K in keyof Gear]?: unknown }, had = saved.won, count = (k: 'stars' | 'bows' | 'gyres' | 'leaps' | 'wrecks' | 'pearls' | 'bays' | 'isle') => { const n = Number(saved[k]); return Number.isInteger(n) && n > 0 && { [k]: n }; };
  const names = (v: unknown) => (Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string' && k.length < 60).slice(-PAID_MOST) : []), paid = names(saved.paid), stood = names(saved.stood);
  const lands = LANDS.filter((law) => names(saved.lands).includes(law));
  const won = Array.isArray(had) ? POWERS.filter((name) => had.includes(name)) : [];
  return { ...Object.fromEntries(GEAR.filter((k) => saved[k] === true).map((k) => [k, true])), ...(won.length && { won }), ...(paid.length && { paid }), ...(stood.length && { stood }), ...count('stars'), ...count('bows'), ...count('gyres'), ...count('leaps'), ...count('wrecks'), ...count('pearls'), ...count('bays'), ...count('isle'), ...(lands.length && { lands }) };
}
