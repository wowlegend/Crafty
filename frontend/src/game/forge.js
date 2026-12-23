/**
 * forge.js — Mara's Forge (DECISIONS 2026-10-28 W1-H item 7; 2026-10-29 items 60-63): what she can make for a player
 * state, each offer with its price in mined blocks and coins, and the purchase. No store, React or THREE.
 *
 * State: `{ inventory: { blocks, tools, magic }, coins, equipment, relicTiers, chests? }`, the store's own fields; `chests`
 * is the store's Map of chest records, each `{ inventory }`.
 * Offer: `{ id, line: 'weapon'|'relic'|'armour'|'goods', give, count, slot?, tier?, price: { blocks: { key: n }, coins,
 * blade? } }`. The id names the tier it sells, so a relic tier bought or outgrown, and a blade or a piece of armour the
 * player owns, worn, in a bag or in a chest, is no longer listed and cannot be bought again. A reforge takes its blade from
 * the hand or a bag, so a blade kept in a chest is fetched before it is reforged. A piece of armour is made new and worn at
 * once, and what it replaces goes back to the bag. A price's keys are what the inventory keys: mined blocks by their key,
 * loot by its name ('Leather', 'Iron Nugget', 'Emerald'), so the drops the night pays are what the armour costs.
 * The goods stay listed, to be bought as often as the player pays.
 */
import { RELIC_MAX_TIER, relicByName, relicTier } from './relics.js';
import { inSession } from '../net/role.js';

/** The blades the Forge reforges, weakest first (damage in game/equipment.js). */
export const WEAPON_LINE = Object.freeze(['sword', 'Stone Sword', 'Iron Sword', 'Diamond Sword']);

const price = (blocks, coins) => Object.freeze({ blocks: Object.freeze(blocks), coins });

// The price of making each blade. The sword is sold only to a player holding no blade at all.
const WEAPON_PRICE = Object.freeze({
  sword: price({ wood: 4 }, 0),
  'Stone Sword': price({ stone: 4 }, 10),
  'Iron Sword': price({ iron: 4 }, 30),
  'Diamond Sword': price({ diamond: 4 }, 80),
});

/** The armour the Forge makes, per equipment slot, weakest first (stats in store/useGameStore.jsx EQUIPMENT_STATS). */
export const ARMOUR_LINES = Object.freeze({
  offhand: Object.freeze(['Wooden Shield', 'Iron Shield', 'Diamond Shield']),
  head: Object.freeze(['Leather Helmet', 'Iron Helmet', 'Diamond Helmet']),
  chest: Object.freeze(['Leather Chestplate', 'Iron Chestplate', 'Diamond Chestplate']),
  boots: Object.freeze(['Leather Boots', 'Iron Boots', 'Diamond Boots']),
});

// The price of each piece: hide and string for leather, mined iron and the nuggets the night's dead drop for iron, mined
// diamond and an emerald for diamond, each tier near the blade of its metal.
const ARMOUR_PRICE = Object.freeze({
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
const RELIC_PRICE = Object.freeze({ 2: price({ gold: 3 }, 40), 3: price({ diamond: 3 }, 100) });

/**
 * The blocks no voxel generates or mines to, so the Forge is their only source: cobblestone and glass at one stone or
 * sand a block, the chest at eight wood, so no purchase gives more blocks than it spends. The lantern, the night's light
 * (W3-A L3), costs a night's mining and a little of its coin.
 */
export const GOODS = Object.freeze([
  Object.freeze({ id: 'goods:chest', line: 'goods', give: 'chest', count: 1, price: price({ wood: 8 }, 0) }),
  Object.freeze({ id: 'goods:cobblestone', line: 'goods', give: 'cobblestone', count: 4, price: price({ stone: 4 }, 0) }),
  Object.freeze({ id: 'goods:glass', line: 'goods', give: 'glass', count: 4, price: price({ sand: 4 }, 0) }),
  Object.freeze({ id: 'goods:lantern', line: 'goods', give: 'lantern', count: 1, price: price({ coal: 2, iron: 1 }, 20) }),
]);

// Every block some Forge price takes.
const MATERIALS = new Set([...Object.values(WEAPON_PRICE), ...Object.values(RELIC_PRICE), ...Object.values(ARMOUR_PRICE),
  ...GOODS.map((g) => g.price)]
  .flatMap((p) => Object.keys(p.blocks)));

/** Does any Forge price take block `key`? */
export const isForgeMaterial = (key) => MATERIALS.has(key);

const BAGS = ['blocks', 'tools', 'magic'];

/** A count as the Forge reads it: floored, and 0 for anything not a positive finite number. */
const count = (v) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const heldIn = (state, bag, key) => count(state?.inventory?.[bag]?.[key]);
const holds = (state, slot, item) => state?.equipment?.[slot] === item || BAGS.some((bag) => heldIn(state, bag, item) > 0);
const holdsBlade = (state, blade) => holds(state, 'weapon', blade);
// A chest is the player's own store, so an item kept there is owned; with friends in the world it may be anyone's.
const stores = (state, item) => {
  const chests = state?.chests;
  if (!chests || typeof chests.values !== 'function' || inSession()) return false;
  for (const c of chests.values()) if (count(c?.inventory?.[item]) > 0) return true;
  return false;
};
const owns = (state, slot, item) => holds(state, slot, item) || stores(state, item);
const ownsBlade = (state, blade) => owns(state, 'weapon', blade);

/** The highest blade on the line the player owns, in hand, in any bag or in a chest, or null. */
export function bestBlade(state) {
  for (let i = WEAPON_LINE.length - 1; i >= 0; i--) if (ownsBlade(state, WEAPON_LINE[i])) return WEAPON_LINE[i];
  return null;
}

function weaponOffer(state) {
  const best = bestBlade(state);
  const next = WEAPON_LINE[best === null ? 0 : WEAPON_LINE.indexOf(best) + 1];
  if (!next) return null;
  const p = WEAPON_PRICE[next];
  return {
    id: `weapon:${next}`, line: 'weapon', give: next, count: 1, tier: WEAPON_LINE.indexOf(next),
    price: { blocks: p.blocks, coins: p.coins, blade: best },
  };
}

function relicOffer(state) {
  const name = state?.equipment?.relic;
  if (!relicByName(name)) return null;
  const tier = relicTier(state.relicTiers, name) + 1;
  if (tier > RELIC_MAX_TIER) return null;
  return { id: `relic:${name}:${tier}`, line: 'relic', give: name, count: 1, tier, price: RELIC_PRICE[tier] };
}

// The next piece for `slot` above the best the player owns on its line, or null when they own its top.
function armourOffer(state, slot) {
  const line = ARMOUR_LINES[slot];
  let best = -1;
  for (let i = 0; i < line.length; i++) if (owns(state, slot, line[i])) best = i;
  const next = line[best + 1];
  if (!next) return null;
  return { id: `armour:${next}`, line: 'armour', slot, give: next, count: 1, tier: best + 1, price: ARMOUR_PRICE[next] };
}

/** Every offer the Forge makes this player now: the weapon line's next blade, the worn relic's next tier, each armour
 *  slot's next piece, the goods. */
export function forgeOffers(state) {
  const armour = Object.keys(ARMOUR_LINES).map((slot) => armourOffer(state, slot));
  return [weaponOffer(state), relicOffer(state), ...armour, ...GOODS].filter(Boolean);
}

/** What the player is short of for `offer`: one `{ key, need, have }` per block and for the coins, in price order. */
export function shortfall(state, offer) {
  const out = [];
  for (const [key, need] of Object.entries(offer?.price?.blocks || {})) {
    const have = heldIn(state, 'blocks', key);
    if (have < need) out.push({ key, need, have });
  }
  const coins = count(state?.coins);
  if (coins < (offer?.price?.coins || 0)) out.push({ key: 'coins', need: offer.price.coins, have: coins });
  const blade = offer?.price?.blade;
  if (blade && !holdsBlade(state, blade)) out.push({ key: blade, need: 1, have: 0 });
  return out;
}

/** Can the player pay for `offer` as it is listed? */
/** @internal No game code calls it; only its tests do (registry REVIEW:w2g:test-only-exports). */
export function canAfford(state, offer) {
  return !!offer && shortfall(state, offer).length === 0;
}

// The equipItem rule for a displaced item: back into the bag that already keys it, else the blocks bag.
function stow(inventory, item) {
  const bag = BAGS.find((b) => inventory[b] && Object.prototype.hasOwnProperty.call(inventory[b], item)) || 'blocks';
  inventory[bag] = { ...inventory[bag], [item]: count(inventory[bag]?.[item]) + 1 };
}

/**
 * Buy `offer`. The price charged is the one `forgeOffers(state)` lists under the offer's id, never one carried on the
 * object passed in. Returns `{ ok: true, state }` with a new state that has spent exactly that price, or
 * `{ ok: false, state, short, reason }` with the same state object, unchanged: `reason` is 'stale' when the id is not
 * listed, 'short' when it cannot be paid (and `short` says what is missing).
 */
export function buy(state, offer) {
  const listed = offer ? forgeOffers(state).find((o) => o.id === offer.id) : null;
  if (!listed) return { ok: false, state, short: [], reason: 'stale' };
  const short = shortfall(state, listed);
  if (short.length) return { ok: false, state, short, reason: 'short' };

  const inventory = { ...state.inventory, blocks: { ...state.inventory.blocks } };
  for (const [key, need] of Object.entries(listed.price.blocks)) inventory.blocks[key] = heldIn(state, 'blocks', key) - need;
  const next = { ...state, inventory, coins: count(state.coins) - listed.price.coins };

  if (listed.line === 'weapon') {
    const equipment = { ...state.equipment };
    const blade = listed.price.blade;
    let inHand = equipment.weapon;
    if (blade && inHand === blade) {
      inHand = null; // the blade in hand is the one reforged
    } else if (blade) {
      const bag = BAGS.find((b) => count(inventory[b]?.[blade]) > 0);
      inventory[bag] = { ...inventory[bag], [blade]: count(inventory[bag][blade]) - 1 };
    }
    if (inHand) stow(inventory, inHand);
    equipment.weapon = listed.give;
    next.equipment = equipment;
  } else if (listed.line === 'armour') {
    const equipment = { ...state.equipment };
    if (equipment[listed.slot]) stow(inventory, equipment[listed.slot]);
    equipment[listed.slot] = listed.give;
    next.equipment = equipment;
  } else if (listed.line === 'relic') {
    next.relicTiers = { ...(state.relicTiers || {}), [listed.give]: listed.tier };
  } else {
    inventory.blocks[listed.give] = heldIn(state, 'blocks', listed.give) + listed.count;
  }
  return { ok: true, state: next };
}
