/**
 * forge.ts — Mara's Forge (DECISIONS 2026-10-28 W1-H item 7; 2026-10-29 items 60-63): what she can make for a player
 * state, each offer with its price in mined blocks and coins, and the purchase. No store, React or THREE.
 *
 * An offer's id names the tier it sells, so a relic tier bought or outgrown, and a blade or a piece of armour the
 * player owns, worn, in a bag or in a chest, is no longer listed and cannot be bought again. A reforge takes its blade from
 * the hand or a bag, so a blade kept in a chest is fetched before it is reforged. What is made is worn at once and what it
 * replaces goes back to the bag, unless what is worn is better (a legendary blade, the dragon's crown): then it goes to the bag itself. A price's keys are what the inventory keys: mined blocks by their key,
 * loot by its name ('Leather', 'Iron Nugget', 'Emerald'), so the drops the night pays are what the armour costs.
 * The goods stay listed, to be bought as often as the player pays.
 */
import { RELIC_MAX_TIER, isRelic, relicTier, type RelicName } from './relics.ts';
import { gearWorth } from './equipment.ts';
import { inSession } from '../net/company.ts';
import type { BagKey, BlockKey, ItemName } from '../data/items.ts';
import type { Counts } from '../store/gameState.ts';

type Bag = 'blocks' | 'tools' | 'magic';
type ArmourSlot = 'offhand' | 'head' | 'chest' | 'boots';

/** What she reads of a player: the store's own fields. A save may hold any of them wrong, so counts are read through count(). */
export interface Buyer {
  inventory?: Partial<Record<Bag, Counts>>;
  coins?: number;
  equipment?: Partial<Record<ArmourSlot | 'weapon' | 'relic', ItemName | null>>;
  relicTiers?: Partial<Record<RelicName, number>>;
  weaponTemper?: Counts;
  chests?: ReadonlyMap<string, { inventory?: Counts }>;
}

interface Price {
  readonly blocks: Readonly<Counts>;
  readonly coins: number;
}
interface Listed<L extends string, Give extends BagKey, P = Price> { readonly id: string; readonly line: L; readonly give: Give; readonly count: number; readonly price: P }
/** `blade` is the one she reforges, which the price takes too. */
export type Offer =
  | (Listed<'weapon', Blade, Price & { readonly blade: Blade | null }> & { readonly tier: number })
  | (Listed<'relic', RelicName> & { readonly tier: number })
  | (Listed<'armour', Armour> & { readonly slot: ArmourSlot; readonly tier: number })
  | Listed<'goods', BlockKey>;
export interface Short { key: string; need: number; have: number }
/** `reason` is 'stale' when the id is no longer listed, 'short' when it cannot be paid, and `short` says what is missing. */
export type Sale<S> = { ok: true; state: S; short?: undefined; reason?: undefined } | { ok: false; state: S; short: Short[]; reason: 'stale' | 'short' };

/** The blades the Forge reforges, weakest first (damage in game/equipment.js). */
export const WEAPON_LINE = Object.freeze(['sword', 'Stone Sword', 'Iron Sword', 'Diamond Sword'] as const);
type Blade = (typeof WEAPON_LINE)[number];

const price = (blocks: Counts, coins: number): Price => Object.freeze({ blocks: Object.freeze(blocks), coins });

// The price of making each blade. The sword is sold only to a player holding no blade at all.
const WEAPON_PRICE: Readonly<Record<Blade, Price>> = Object.freeze({
  sword: price({ wood: 4 }, 0),
  'Stone Sword': price({ stone: 4 }, 10),
  'Iron Sword': price({ iron: 4 }, 30),
  'Diamond Sword': price({ diamond: 4 }, 80),
});

/** The armour the Forge makes, per equipment slot, weakest first (stats in game/equipment.ts EQUIPMENT_STATS). */
export const ARMOUR_LINES = Object.freeze({
  offhand: Object.freeze(['Wooden Shield', 'Iron Shield', 'Diamond Shield'] as const),
  head: Object.freeze(['Leather Helmet', 'Iron Helmet', 'Diamond Helmet'] as const),
  chest: Object.freeze(['Leather Chestplate', 'Iron Chestplate', 'Diamond Chestplate'] as const),
  boots: Object.freeze(['Leather Boots', 'Iron Boots', 'Diamond Boots'] as const),
} satisfies Record<ArmourSlot, readonly ItemName[]>);
type Armour = (typeof ARMOUR_LINES)[ArmourSlot][number];

// The price of each piece: hide and string for leather, mined iron and the nuggets the night's dead drop for iron, mined
// diamond and an emerald for diamond, each tier near the blade of its metal.
const ARMOUR_PRICE: Readonly<Record<Armour, Price>> = Object.freeze({
  'Wooden Shield': price({ wood: 6 }, 0),
  'Leather Helmet': price({ Leather: 3, String: 2 }, 0),
  'Leather Chestplate': price({ Leather: 5, String: 3 }, 5),
  'Leather Boots': price({ Leather: 3, String: 2 }, 0),
  'Iron Shield': price({ iron: 5, 'Iron Nugget': 2 }, 25),
  'Iron Helmet': price({ iron: 4, 'Iron Nugget': 3 }, 20),
  'Iron Chestplate': price({ iron: 7, 'Iron Nugget': 5 }, 40),
  'Iron Boots': price({ iron: 3, 'Iron Nugget': 3 }, 20),
  'Diamond Shield': price({ diamond: 5, Emerald: 1 }, 80),
  'Diamond Helmet': price({ diamond: 4, Emerald: 1 }, 70),
  'Diamond Chestplate': price({ diamond: 7, Emerald: 2 }, 120),
  'Diamond Boots': price({ diamond: 3, Emerald: 1 }, 60),
});

// The price of tempering a relic to each tier above I.
const RELIC_PRICE: Readonly<Record<number, Price>> = Object.freeze({ 2: price({ gold: 3 }, 40), 3: price({ diamond: 3 }, 100) });

/**
 * The blocks no voxel generates or mines to, so the Forge is their only source: cobblestone and glass at one stone or
 * sand a block, the chest at eight wood, so no purchase gives more blocks than it spends. The lantern, the night's light
 * (W3-A L3), costs a night's mining and a little of its coin.
 */
export const GOODS: readonly Listed<'goods', BlockKey>[] = Object.freeze([
  Object.freeze({ id: 'goods:chest', line: 'goods', give: 'chest', count: 1, price: price({ wood: 8 }, 0) }),
  Object.freeze({ id: 'goods:cobblestone', line: 'goods', give: 'cobblestone', count: 4, price: price({ stone: 4 }, 0) }),
  Object.freeze({ id: 'goods:glass', line: 'goods', give: 'glass', count: 4, price: price({ sand: 4 }, 0) }),
  Object.freeze({ id: 'goods:lantern', line: 'goods', give: 'lantern', count: 1, price: price({ coal: 2, iron: 1 }, 20) }),
]);

/** What pays a price's part, in the order it is taken: a diamond is one whether it was dug or won. */
const paidWith = (key: BagKey): readonly BagKey[] => (key === 'diamond' ? ['diamond', 'Diamond'] : [key]);

// Everything some Forge price takes.
const MATERIALS = new Set([...Object.values(WEAPON_PRICE), ...Object.values(RELIC_PRICE), ...Object.values(ARMOUR_PRICE),
  ...GOODS.map((g) => g.price)]
  .flatMap((p) => (Object.keys(p.blocks) as BagKey[]).flatMap<string>(paidWith)));

/** Does any Forge price take `key`? */
export const isForgeMaterial = (key: string) => MATERIALS.has(key);

const BAGS: readonly Bag[] = ['blocks', 'tools', 'magic'];

/** A count as the Forge reads it: floored, and 0 for anything not a positive finite number. */
const count = (v: unknown) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const heldIn = (state: Buyer | null | undefined, bag: Bag, key: BagKey) => count(state?.inventory?.[bag]?.[key]);
/** How many of a price's part the player holds. */
export const stock = (state: Buyer | null | undefined, key: BagKey) => paidWith(key).reduce((n, k) => n + heldIn(state, 'blocks', k), 0);
const holds = (state: Buyer | null | undefined, slot: ArmourSlot | 'weapon', item: ItemName) => state?.equipment?.[slot] === item || BAGS.some((bag) => heldIn(state, bag, item) > 0);
const holdsBlade = (state: Buyer | null | undefined, blade: Blade) => holds(state, 'weapon', blade);
// A chest is the player's own store, so an item kept there is owned; with friends in the world it may be anyone's.
const stores = (state: Buyer | null | undefined, item: ItemName) => {
  const chests = state?.chests;
  if (!chests || typeof chests.values !== 'function' || inSession()) return false;
  for (const c of chests.values()) if (count(c?.inventory?.[item]) > 0) return true;
  return false;
};
const owns = (state: Buyer | null | undefined, slot: ArmourSlot | 'weapon', item: ItemName) => holds(state, slot, item) || stores(state, item);

/** The highest blade on the line the player owns, in hand, in any bag or in a chest, or null. */
export function bestBlade(state: Buyer | null | undefined): Blade | null {
  return WEAPON_LINE.findLast((blade) => owns(state, 'weapon', blade)) ?? null;
}

function weaponOffer(state: Buyer): Offer | null {
  const best = bestBlade(state);
  const next = WEAPON_LINE[best === null ? 0 : WEAPON_LINE.indexOf(best) + 1];
  if (!next) return null;
  const p = WEAPON_PRICE[next];
  return {
    id: `weapon:${next}`, line: 'weapon', give: next, count: 1, tier: WEAPON_LINE.indexOf(next),
    price: { blocks: p.blocks, coins: p.coins, blade: best },
  };
}

function relicOffer(state: Buyer): Offer | null {
  const name = state?.equipment?.relic;
  if (!isRelic(name)) return null;
  const tier = relicTier(state.relicTiers, name) + 1;
  if (tier > RELIC_MAX_TIER) return null;
  return { id: `relic:${name}:${tier}`, line: 'relic', give: name, count: 1, tier, price: RELIC_PRICE[tier] };
}

// The next piece for `slot` above the best the player owns on its line, or null when they own its top.
function armourOffer(state: Buyer, slot: ArmourSlot): Offer | null {
  const line: readonly Armour[] = ARMOUR_LINES[slot];
  let best = -1;
  for (let i = 0; i < line.length; i++) if (owns(state, slot, line[i])) best = i;
  const next = line[best + 1];
  if (!next) return null;
  return { id: `armour:${next}`, line: 'armour', slot, give: next, count: 1, tier: best + 1, price: ARMOUR_PRICE[next] };
}

/** Every offer the Forge makes this player now: the weapon line's next blade, the worn relic's next tier, each armour
 *  slot's next piece, the goods. */
export function forgeOffers(state: Buyer): Offer[] {
  const armour = (Object.keys(ARMOUR_LINES) as ArmourSlot[]).map((slot) => armourOffer(state, slot));
  return [weaponOffer(state), relicOffer(state), ...armour, ...GOODS].filter((o) => o !== null);
}

/** What the player is short of for `offer`: one `{ key, need, have }` per block and for the coins, in price order. */
export function shortfall(state: Buyer | null | undefined, offer: { price: Price & { blade?: Blade | null } } | null | undefined): Short[] {
  const out: Short[] = [];
  for (const [key, need] of Object.entries(offer?.price?.blocks || {}) as [BagKey, number][]) {
    const have = stock(state, key);
    if (have < need) out.push({ key, need, have });
  }
  const coins = count(state?.coins), asked = offer?.price?.coins || 0;
  if (coins < asked) out.push({ key: 'coins', need: asked, have: coins });
  const blade = offer?.price?.blade;
  if (blade && !holdsBlade(state, blade)) out.push({ key: blade, need: 1, have: 0 });
  return out;
}

/** Can the player pay for `offer` as it is listed? */
/** @internal No game code calls it; only its tests do (registry REVIEW:w2g:test-only-exports). */
export function canAfford(state: Buyer, offer: Offer | null | undefined) {
  return !!offer && shortfall(state, offer).length === 0;
}

// Into the bag the Gear panel and a chest show, as equipItem puts a displaced item.
function stow(inventory: Partial<Record<Bag, Counts>>, item: ItemName) {
  inventory.blocks = { ...inventory.blocks, [item]: count(inventory.blocks?.[item]) + 1 };
}

/** Which of the piece made and the one worn stays on, the better; the other goes to the bag. */
function settle(state: Buyer, inventory: Partial<Record<Bag, Counts>>, made: ItemName, worn: ItemName | null | undefined): ItemName {
  const keeps = !!worn && gearWorth(worn, state.weaponTemper as Record<string, number>) > gearWorth(made);
  if (worn) stow(inventory, keeps ? made : worn);
  return keeps ? worn : made;
}

/**
 * Buy `offer`. The price charged is the one `forgeOffers(state)` lists under the offer's id, never one carried on the
 * object passed in. Returns `{ ok: true, state }` with a new state that has spent exactly that price, or
 * `{ ok: false, state, short, reason }` with the same state object, unchanged: `reason` is 'stale' when the id is not
 * listed, 'short' when it cannot be paid (and `short` says what is missing).
 */
export function buy<S extends Buyer>(state: S, offer: { id: string } | null | undefined): Sale<S> {
  const listed = offer ? forgeOffers(state).find((o) => o.id === offer.id) : null;
  if (!listed) return { ok: false, state, short: [], reason: 'stale' };
  const short = shortfall(state, listed);
  if (short.length) return { ok: false, state, short, reason: 'short' };

  const blocks: Counts = { ...state.inventory?.blocks };
  const inventory: Partial<Record<Bag, Counts>> = { ...state.inventory, blocks };
  for (const [key, need] of Object.entries(listed.price.blocks) as [BagKey, number][]) {
    let owed = need;
    for (const k of paidWith(key)) { const taken = Math.min(owed, heldIn(state, 'blocks', k)); if (taken || k === key) blocks[k] = heldIn(state, 'blocks', k) - taken; owed -= taken; }
  }
  const next = { ...state, inventory, coins: count(state.coins) - listed.price.coins };

  if (listed.line === 'weapon') {
    const equipment = { ...state.equipment };
    const blade = listed.price.blade;
    let inHand = equipment.weapon;
    if (blade && inHand === blade) {
      inHand = null; // the blade in hand is the one reforged
    } else if (blade) {
      const bag = BAGS.find((b) => count(inventory[b]?.[blade]) > 0);
      if (bag) inventory[bag] = { ...inventory[bag], [blade]: count(inventory[bag]?.[blade]) - 1 };
    }
    equipment.weapon = settle(state, inventory, listed.give, inHand);
    next.equipment = equipment;
  } else if (listed.line === 'armour') {
    next.equipment = { ...state.equipment, [listed.slot]: settle(state, inventory, listed.give, state.equipment?.[listed.slot]) };
  } else if (listed.line === 'relic') {
    next.relicTiers = { ...(state.relicTiers || {}), [listed.give]: listed.tier };
  } else {
    blocks[listed.give] = heldIn(state, 'blocks', listed.give) + listed.count;
  }
  return { ok: true, state: next };
}
