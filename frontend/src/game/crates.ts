// crates.ts: the weapon crate: what it costs, what it holds, its odds, its guarantees, and what copies become. It is bought with coins won in play,
// never with money, and what the screen says of the odds is what the roll reads (ODDS). A guarantee counts crates since the last weapon that
// good, so a dry run ends at a number the player can see.
import type { GameState } from '../store/gameState.ts';
import { CRATE_RARITIES, CRATE_WEAPONS, TEMPER_MAX, giantOf, weaponByName, type GiantName, type Rarity, type Weapon, type WeaponName } from './weapons.ts';
import { madeAtLeast, plusOf, plusTold } from './plus.ts';
import type { BagKey } from '../data/items.ts';
import type { WonderWon } from './wonders.ts';

type Inventory = GameState['inventory'];
type Equipment = GameState['equipment'];
/** What the forge and the stall read of the player; a part not there yet counts as empty. */
type Holder = Partial<Pick<GameState, 'inventory' | 'equipment' | 'weaponTemper'>>;

/** A player's crate record. */
export interface Crates {
  opened: number;
  /** The merchant's first crate is still a present. */
  gift: boolean;
  /** Crates since the last weapon at least this good. */
  rare: number;
  legendary: number;
  mythic: number;
  /** Weapons won outright (the Ember Rift's prizes) and not had yet: each raises one crate, whatever the counts come to. */
  owed?: readonly Prize[];
  /** The first fight's own crate is not won yet: a page opened again takes that fight up (night/firstFight.ts), and it holds a rare weapon or better. */
  first?: true;
}
export type Prize = 'legendary' | 'mythic';
type Kept = 'rare' | 'legendary' | 'mythic';

/** What a crate can be made like, by the place it came from (night/spoils.ts), in the order friends tell each other: add at the end. */
export const CRATES_MADE = ['oak', 'sea', 'storm', 'lord', 'bite'] as const;
/** The crate's name in the bag. */
export const CRATE = 'Weapon Crate';
export const CRATE_PRICE = 45;

/** The chance of each rarity, in percent. They sum to 100. */
export const ODDS: Readonly<Record<Rarity, number>> = Object.freeze({ common: 46, uncommon: 30, rare: 16.5, legendary: 6, mythic: 1.5 });
/** Within this many crates, one at least this good: the count each guarantee is reached at. */
export const GUARANTEE: Readonly<Record<Kept, number>> = Object.freeze({ rare: 5, legendary: 16, mythic: 45 });
const KEPT = Object.keys(GUARANTEE) as Kept[];

/** Nothing opened yet. */
export const EMPTY_CRATES: Readonly<Crates> = Object.freeze({ opened: 0, gift: true, rare: 0, legendary: 0, mythic: 0 });

/** What an opened crate held, how many of it the player has now, and the wonder that came with it. */
export interface CrateHeld { weapon: Weapon; isNew: boolean; copies: number; wonder: WonderWon | null }

/** The blow that breaks a crate open, by what it holds (night/crateBreak.ts): each one it stands says that something rarer is in it. */
export const BREAKS_AT: Readonly<Record<Rarity, number>> = Object.freeze({ common: 2, uncommon: 2, rare: 3, legendary: 4, mythic: 5 });
/** The least it can be, once it has stood `blows` of them. */
export const shownAfter = (blows: number): Rarity => CRATE_RARITIES.find((r) => BREAKS_AT[r] > blows) ?? 'mythic';

/** What comes after, seconds since it broke, and how high the weapon rises, metres: it is told of once it has been seen, goes to the player, and the crate is gone a little after. */
/** Nearer than this one lies at their feet, and is struck whichever way they look, metres. */
export const AT_FEET_M = 0.9;
export const BREAKING = Object.freeze({ toldS: 0.7, goneS: 0.65, risesM: 2.35 });
/** The rarer it is, the longer it hangs there to be looked at, seconds. */
export const goesAfter = (rarity: Rarity) => 1.6 + 0.3 * CRATE_RARITIES.indexOf(rarity);

const whole = (v: unknown) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
/** A saved record, or a fresh one: counts floored and never negative. */
export function liveCrates(saved: unknown): Crates {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return EMPTY_CRATES;
  const s: { [K in keyof Crates]?: unknown } = saved;
  const owed = Array.isArray(s.owed) ? s.owed.filter((r): r is Prize => r === 'legendary' || r === 'mythic').slice(0, 9) : [];
  return { opened: whole(s.opened), gift: s.gift !== false, rare: whole(s.rare), legendary: whole(s.legendary), mythic: whole(s.mythic), ...(owed.length && { owed }), ...(s.first === true && { first: true as const }) };
}

/** What a crate is sure to hold: nothing plainer than `least`, and so much stronger than another of its name (game/plus.ts). */
export interface Sure { readonly least?: Rarity | undefined; readonly plus?: number | undefined }
/** So many of them are kept. */
export const SURE_MOST = 99;
/** A saved list of them, or none: what says nothing of a crate is left out. */
export const liveSure = (saved: unknown): Sure[] => (Array.isArray(saved) ? saved : []).slice(0, SURE_MOST).flatMap((v: { [K in keyof Sure]?: unknown } | null) => {
  const least = CRATE_RARITIES.find((r) => r === v?.least), plus = plusTold(v?.plus);
  return least || plus ? [{ ...(least && { least }), ...(plus && { plus }) }] : [];
});

const rank = (rarity: Rarity) => CRATE_RARITIES.indexOf(rarity);

/** The record with a weapon won: a crate that would have held less holds one of `prize`. */
export const owePrize = (crates: Crates, prize: Prize): Crates => ({ ...crates, owed: [...(crates.owed ?? []), prize] });
/** The prize the next crate has, the best of them first. */
const nextOwed = ({ owed }: Crates): Prize | null => (owed?.includes('mythic') ? 'mythic' : owed?.[0] ?? null);

/** How many more crates until one at least this good is certain, at least 1. */
export const cratesUntil = (crates: Crates) => {
  const prize = nextOwed(crates);
  return Object.fromEntries(KEPT.map((k) => [k, (prize && rank(prize) >= rank(k)) || (crates.first && k === 'rare') ? 1 : Math.max(1, GUARANTEE[k] - crates[k])])) as Record<Kept, number>;
};

/** The rarity a roll of `u` (0 to 1) gives this record: the odds', raised to any guarantee that is due. */
function rollRarity(crates: Crates, u: number, least: Rarity): Rarity {
  let at = Math.min(0.999999, Math.max(0, u)) * 100;
  let got: Rarity = CRATE_RARITIES[0];
  for (const r of CRATE_RARITIES) { got = r; at -= ODDS[r]; if (at < 0) break; }
  for (const k of KEPT) if (crates[k] + 1 >= GUARANTEE[k] && rank(k) > rank(got)) got = k;
  const floor = crates.first ? 'rare' : least; // the very first one stands the blow that would open a plain one
  return rank(got) < rank(floor) ? floor : got;
}

/** Open one crate: `rarityU` and `pickU` are two rolls. `least`: it holds nothing plainer. Returns the weapon and the record after it. */
export function rollCrate(crates: Crates, rarityU: number, pickU: number, least: Rarity = 'common'): { weapon: Weapon; crates: Crates } {
  // A prize is spent only where the crate would have held less: what luck or a guarantee gives is not it.
  const rolled = rollRarity(crates, rarityU, least), prize = nextOwed(crates), spent = !!prize && rank(prize) > rank(rolled), rarity = spent ? prize : rolled;
  const pool = CRATE_WEAPONS.filter((w) => w.rarity === rarity);
  const weapon = pool[Math.min(pool.length - 1, Math.floor(pickU * pool.length))];
  const { owed = [], first: _won, ...counts } = crates, left = spent ? owed.filter((_, i) => i !== owed.indexOf(prize)) : owed;
  const next: Crates = { ...counts, opened: crates.opened + 1, ...(left.length && { owed: left }) };
  for (const k of KEPT) next[k] = rank(rarity) >= rank(k) ? 0 : crates[k] + 1;
  return { weapon, crates: next };
}

/**
 * The strip the reel runs past, the winner at `stop`: every other tile rolled at the crate's own odds, so what flies past
 * is as rare as the odds say.
 */
export function reelStrip(winner: Weapon, random: () => number, length = 42, stop = length - 5) {
  const out: Weapon[] = [];
  for (let i = 0; i < length; i++) {
    out.push(i === stop ? winner : rollCrate({ ...EMPTY_CRATES }, random(), random()).weapon);
  }
  return out;
}

const BAGS = ['blocks', 'tools', 'magic'] as const;
const bagged = (inventory: Inventory | undefined, item: BagKey) => BAGS.reduce((n, b) => n + whole(inventory?.[b]?.[item]), 0);

/** How many of `name` the player has, in the bag and in hand. */
export const copiesOf = (state: Holder, name: BagKey | null) => name === null ? 0 : bagged(state?.inventory, name) + (state?.equipment?.weapon === name ? 1 : 0);

/** The inventory with one `item` fewer, or null where no bag holds one. */
function take(inventory: Inventory, item: BagKey): Inventory | null {
  const bag = BAGS.find((b) => whole(inventory[b]?.[item]) > 0);
  return bag ? { ...inventory, [bag]: { ...inventory[bag], [item]: (inventory[bag][item] ?? 0) - 1 } } : null;
}
const give = (inventory: Inventory, item: BagKey, n = 1): Inventory => ({ ...inventory, blocks: { ...inventory.blocks, [item]: whole(inventory.blocks?.[item]) + n } });

/** What Mara can make of a weapon's copies. */
export interface Forging {
  name: WeaponName;
  giant: GiantName;
  /** Two of a weapon make its giant; with the giant already owned, one spare makes it stronger. */
  kind: 'giant' | 'temper';
  copies: number;
  /** The forging takes the one in hand, so the screen asks first. */
  usesHeld: boolean;
  /** How much stronger than another of its name it is after it (game/plus.ts); and the giant was before it, or the one of the two that is asked. */
  temper: number;
  was: number;
}

/** What Mara can make of the copies the player holds, best first. */
export function forgeable(state: Holder): Forging[] {
  const out: (Forging & { rank: number })[] = [];
  for (const w of CRATE_WEAPONS) {
    const copies = copiesOf(state, w.name);
    const giant = giantOf(w.name);
    if (!giant) continue;
    const inBag = bagged(state?.inventory, w.name), own = plusOf(state?.weaponTemper, w.name);
    if (copiesOf(state, giant) > 0) {
      const temper = plusOf(state?.weaponTemper, giant);
      // By one; or as strong as the spare, where that came from deeper in the dark.
      if (copies > 0 && temper < TEMPER_MAX) out.push({ rank: rank(w.rarity), name: w.name, giant, kind: 'temper', copies, usesHeld: inBag < 1, temper: Math.max(temper + 1, own), was: temper });
    } else if (copies >= 2) {
      // As strong as the two it is made of; and one kept in a chest has its strength in the same count, so this one comes out as far along.
      out.push({ rank: rank(w.rarity), name: w.name, giant, kind: 'giant', copies, usesHeld: inBag < 2, temper: Math.max(plusOf(state?.weaponTemper, giant), own), was: own });
    }
  }
  return out.sort((a, b) => b.rank - a.rank).map(({ rank: _, ...f }) => f);
}

/**
 * Forge `name`'s copies as forgeable lists them. A giant made goes to the hand when one of its two was there, else to the
 * bag. Null when there is nothing to forge.
 */
export function forgeCopies(state: Pick<GameState, 'inventory' | 'equipment' | 'weaponTemper'> & Partial<Pick<GameState, 'chests'>>, name: WeaponName, away = false) {
  const offer = forgeable(state).find((o) => o.name === name);
  if (!offer) return null;
  let inventory: Inventory = state.inventory;
  let equipment: Equipment = state.equipment;
  for (let i = 0; i < (offer.kind === 'giant' ? 2 : 1); i++) {
    const less = take(inventory, name);
    if (less) inventory = less;
    else equipment = { ...equipment, weapon: null };
  }
  const made = madeAtLeast(state.weaponTemper, offer.giant, offer.temper);
  // Both went into it, and their strength with them: the next of that name is a new one.
  const weaponTemper = hasLeft({ ...state, inventory, equipment }, name, away) ? made : without(made, name);
  if (offer.kind === 'temper') { /* it went into the giant */ } else if (offer.usesHeld) equipment = { ...equipment, weapon: offer.giant };
  else inventory = give(inventory, offer.giant);
  // The one in hand went into its giant's temper: the giant takes its place if it was in the bag.
  if (offer.kind === 'temper' && !equipment.weapon) {
    const less = take(inventory, offer.giant);
    if (less) { inventory = less; equipment = { ...equipment, weapon: offer.giant }; }
  }
  return { offer, inventory, equipment, weaponTemper };
}

/** The spares the merchant buys: every weapon in the bag, `{ name, have, price, prized }`, dearest first. The one in hand is not
 *  listed. `prized`: one a player would miss, a legendary, a mythic, a giant or one that was made stronger, so the counter asks before it goes. */
export function spares(state: Holder & Partial<Pick<GameState, 'weaponTemper'>>) {
  return (Object.keys(state?.inventory?.blocks || {}) as BagKey[])
    .map((name) => { const w = weaponByName(name); return { name, have: bagged(state?.inventory, name), price: w?.resale || 0, prized: !!w && (w.giant || rank(w.rarity) >= rank('legendary') || plusOf(state.weaponTemper, name) > 0) }; })
    .filter((r) => r.have > 0 && r.price > 0)
    .sort((a, b) => b.price - a.price);
}

/** Whether there is another of it, in hand, in the bag or in a chest; who is `away` from their own chests may have one there. */
const hasLeft = (state: Holder & Partial<Pick<GameState, 'chests'>>, name: BagKey, away: boolean) =>
  away || copiesOf(state, name) > 0 || [...state.chests?.values() ?? []].some((c) => whole(c.inventory?.[name]) > 0);
const without = (tempers: Record<string, number>, name: string): Record<string, number> => (name in tempers ? Object.fromEntries(Object.entries(tempers).filter(([n]) => n !== name)) : tempers);

/** Sell one spare: the bag, the coins and the tempers after it, or null. A weapon's strength goes with the last of it, so the next one
 *  is new; one who is `away` from their own chests may have another there. */
export function sellSpare(state: Pick<GameState, 'inventory' | 'coins' | 'equipment' | 'weaponTemper'> & Partial<Pick<GameState, 'chests'>>, name: string, away = false): { inventory: Inventory; coins: number; weaponTemper: Record<string, number> } | null {
  const w = weaponByName(name);
  const inventory = w ? take(state.inventory, w.name) : null;
  if (!w || !inventory) return null;
  const weaponTemper = hasLeft({ ...state, inventory }, w.name, away) ? state.weaponTemper : without(state.weaponTemper, w.name);
  return { inventory, coins: whole(state.coins) + w.resale, weaponTemper };
}
