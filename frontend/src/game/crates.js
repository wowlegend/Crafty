// crates.js — the weapon crate: what it costs, what it holds, its true odds, its guarantees, and what copies become.
//
// Bought with coins the player earned in play, never with money. The odds are ODDS, the screen shows ODDS, and the roll
// reads ODDS. A guarantee counts crates since the last weapon that good, so a long dry run ends at a number the player can
// see. Pure: state in, state out; the store (buyCrate, openCrate, forgeGiant, temperGiant, sellSpare) applies it.
import { CRATE_RARITIES, CRATE_WEAPONS, TEMPER_MAX, giantOf, weaponByName } from './weapons.js';

/** The crate's name in the bag. */
export const CRATE = 'Weapon Crate';
export const CRATE_PRICE = 45;

/** The chance of each rarity, in percent. They sum to 100. */
export const ODDS = Object.freeze({ common: 46, uncommon: 30, rare: 16.5, legendary: 6, mythic: 1.5 });
/** Within this many crates, one at least this good: the count each guarantee is reached at. */
export const GUARANTEE = Object.freeze({ rare: 5, legendary: 16, mythic: 45 });
const KEPT = Object.keys(GUARANTEE);

/** A player's crate record: how many they have opened, the free first one, and the run since each guaranteed rarity. */
export const EMPTY_CRATES = Object.freeze({ opened: 0, gift: true, rare: 0, legendary: 0, mythic: 0 });

const whole = (v) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
/** A saved record, or a fresh one: counts floored and never negative. */
export function liveCrates(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return EMPTY_CRATES;
  return { opened: whole(saved.opened), gift: saved.gift !== false, rare: whole(saved.rare), legendary: whole(saved.legendary), mythic: whole(saved.mythic) };
}

/** Saved tempers, each a giant's name and a whole number up to TEMPER_MAX; anything else is dropped. */
export function liveTempers(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
  return Object.fromEntries(Object.entries(saved)
    .map(([name, n]) => [name, Math.min(TEMPER_MAX, whole(n))])
    .filter(([name, n]) => n > 0 && weaponByName(name)?.giant));
}

/** How many more crates until each guarantee comes due, at least 1. */
export const cratesUntil = (crates) => Object.fromEntries(KEPT.map((k) => [k, Math.max(1, GUARANTEE[k] - crates[k])]));

const rank = (rarity) => CRATE_RARITIES.indexOf(rarity);

/** The rarity a roll of `u` (0 to 1) gives this record: the odds', raised to any guarantee that is due. */
export function rollRarity(crates, u) {
  let at = Math.min(0.999999, Math.max(0, u)) * 100;
  let got = CRATE_RARITIES[0];
  for (const r of CRATE_RARITIES) { got = r; at -= ODDS[r]; if (at < 0) break; }
  for (const k of KEPT) if (crates[k] + 1 >= GUARANTEE[k] && rank(k) > rank(got)) got = k;
  return got;
}

/** Open one crate: `rarityU` and `pickU` are two rolls. Returns the weapon and the record after it. */
export function rollCrate(crates, rarityU, pickU) {
  const rarity = rollRarity(crates, rarityU);
  const pool = CRATE_WEAPONS.filter((w) => w.rarity === rarity);
  const weapon = pool[Math.min(pool.length - 1, Math.floor(pickU * pool.length))];
  const next = { ...crates, opened: crates.opened + 1 };
  for (const k of KEPT) next[k] = rank(rarity) >= rank(k) ? 0 : crates[k] + 1;
  return { weapon, crates: next };
}

/**
 * The strip the reel runs past, the winner at `stop`: every other tile rolled at the crate's own odds, so what flies past
 * is as rare as the odds say.
 */
export function reelStrip(winner, random, length = 42, stop = length - 5) {
  const out = [];
  for (let i = 0; i < length; i++) {
    out.push(i === stop ? winner : rollCrate({ ...EMPTY_CRATES }, random(), random()).weapon);
  }
  return out;
}

const BAGS = ['blocks', 'tools', 'magic'];
const bagged = (inventory, item) => BAGS.reduce((n, b) => n + whole(inventory?.[b]?.[item]), 0);

/** How many of `name` the player has, in the bag and in hand. */
export const copiesOf = (state, name) => bagged(state?.inventory, name) + (state?.equipment?.weapon === name ? 1 : 0);

function take(inventory, item) {
  const bag = BAGS.find((b) => whole(inventory[b]?.[item]) > 0);
  return bag ? { ...inventory, [bag]: { ...inventory[bag], [item]: inventory[bag][item] - 1 } } : null;
}
const give = (inventory, item, n = 1) => ({ ...inventory, blocks: { ...inventory.blocks, [item]: whole(inventory.blocks?.[item]) + n } });

/**
 * What Mara can make of the copies the player holds, best first: `{ name, giant, kind: 'giant' | 'temper', copies,
 * usesHeld, temper }`. Two of a weapon make its giant; with the giant already owned, one spare tempers it.
 * `usesHeld`: the forging takes the one in hand, so the screen asks first.
 */
export function forgeable(state) {
  const out = [];
  for (const w of CRATE_WEAPONS) {
    const copies = copiesOf(state, w.name);
    const giant = giantOf(w.name);
    const inBag = bagged(state?.inventory, w.name);
    if (copiesOf(state, giant) > 0) {
      const temper = whole(state?.weaponTemper?.[giant]);
      if (copies > 0 && temper < TEMPER_MAX) out.push({ name: w.name, giant, kind: 'temper', copies, usesHeld: inBag < 1, temper: temper + 1 });
    } else if (copies >= 2) {
      out.push({ name: w.name, giant, kind: 'giant', copies, usesHeld: inBag < 2, temper: 0 });
    }
  }
  return out.sort((a, b) => rank(weaponByName(b.name).rarity) - rank(weaponByName(a.name).rarity));
}

/**
 * Forge `name`'s copies as forgeable lists them. A giant made goes to the hand when one of its two was there, else to the
 * bag. Null when there is nothing to forge.
 */
export function forgeCopies(state, name) {
  const offer = forgeable(state).find((o) => o.name === name);
  if (!offer) return null;
  let inventory = state.inventory;
  let equipment = state.equipment;
  for (let i = 0; i < (offer.kind === 'giant' ? 2 : 1); i++) {
    const less = take(inventory, name);
    if (less) inventory = less;
    else equipment = { ...equipment, weapon: null };
  }
  let weaponTemper = state.weaponTemper;
  if (offer.kind === 'temper') weaponTemper = { ...weaponTemper, [offer.giant]: offer.temper };
  else if (offer.usesHeld) equipment = { ...equipment, weapon: offer.giant };
  else inventory = give(inventory, offer.giant);
  // The one in hand went into its giant's temper: the giant takes its place if it was in the bag.
  if (offer.kind === 'temper' && !equipment.weapon) {
    const less = take(inventory, offer.giant);
    if (less) { inventory = less; equipment = { ...equipment, weapon: offer.giant }; }
  }
  return { offer, inventory, equipment, weaponTemper };
}

/** The spares the merchant buys: every weapon in the bag, `{ name, have, price }`, dearest first. The one in hand is not
 *  listed. */
export function spares(state) {
  return Object.keys(state?.inventory?.blocks || {})
    .map((name) => ({ name, have: bagged(state.inventory, name), price: weaponByName(name)?.resale || 0 }))
    .filter((r) => r.have > 0 && r.price > 0)
    .sort((a, b) => b.price - a.price);
}

/** Sell one spare: the bag and the coins after it, or null. */
export function sellSpare(state, name) {
  const w = weaponByName(name);
  const inventory = w ? take(state.inventory, name) : null;
  return inventory ? { inventory, coins: whole(state.coins) + w.resale } : null;
}
