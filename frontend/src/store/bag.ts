// bag.ts: what the player owns: the bag, the chests, the coins, what they wear, and what the forge, the merchant and the crates do to it.
import type { BagKey, BlockKey, ItemName } from '../data/items.ts';
import { copiesOf, CRATE, CRATE_PRICE, EMPTY_CRATES, forgeCopies, rollCrate, sellSpare, type Crates, type Sure } from '../game/crates.ts';
import { statsWith } from '../game/equipment.ts';
import { buy as forgeBuy } from '../game/forge.ts';
import { sellLoot } from '../game/merchant.ts';
import { deriveMaxStats } from '../game/progression.ts';
import { RELIC_PLACES, relicPlaces, type RelicName, type RelicPlace } from '../game/relics.ts';
import { STARTING_BAG, STARTING_BLADE } from '../game/startingBag.ts';
import { giantOf, type WeaponName } from '../game/weapons.ts';
import { madeAtLeast, nextPlus, type Tempers } from '../game/plus.ts';
import { NO_WONDERS, SETS_FOR, found, put, wonderFrom, type Source, type Wonder, type Wonders } from '../game/wonders.ts';
import { resolvePlacement } from '../world/placementEconomy.ts';
import type { Chest, Counts, GameState, GetState, SetState, Slice, Slot, WornPlace } from './gameState.ts';

/** One of `item` out of the first bag that has any, in the bags it is given. */
const takeOne = ({ blocks, tools, magic }: GameState['inventory'], item: ItemName) => {
  const bag = [blocks, tools, magic].find((b) => (b[item] ?? 0) > 0);
  if (bag) bag[item] = (bag[item] ?? 0) - 1;
  return !!bag;
};
/** What follows from a change of gear: the caps, and the health and the mana held under them. */
const worn = (state: GameState, equipment: GameState['equipment']) => {
  const { maxHealth, maxMana } = deriveMaxStats(state.level, statsWith(state.level, equipment));
  return { maxHealth, maxMana, playerHealth: Math.min(state.playerHealth, maxHealth), mana: Math.min(state.mana, maxMana) };
};

export interface BagFields {
  equipment: Record<Slot, ItemName | null> & { [P in Exclude<RelicPlace, 'relic'>]?: ItemName | null };
  relicTiers: Partial<Record<RelicName, number>>;
  crates: Crates;
  /** What the next ones out of the bag are sure to hold, the first first: crates that lay in the world as their page went (ecs/lying.ts). */
  sureCrates: readonly Sure[];
  /** How much stronger each weapon has been made (game/plus.ts). */
  weaponTemper: Tempers;
  /** The wonders found, and those in each weapon (game/wonders.ts). */
  wonders: Wonders;
  inventory: { blocks: Counts; tools: Counts; magic: Counts };
  chests: Map<string, Chest>;
}
export interface BagTakes {
  addCoins: [coins: number];
  spendCoins: [coins: number];
  sellToMerchant: [item: ItemName];
  buyForgeOffer: [offer: { id: string }];
  setFrostCharge: [charge: number];
  forgeGiant: [weapon: WeaponName, away?: boolean];
  strengthen: [weapon: ItemName, away?: boolean];
  findWonder: [from: Source, weapon: string, first?: Wonder];
  putWonder: [weapon: string, at: number, wonder: Wonder | null];
  /** `away`: in a friend's world, whose chests are not theirs. */
  sellSpareWeapon: [weapon: string, away?: boolean];
  equipItem: [slot: Slot, item: ItemName];
  unequipItem: [slot: WornPlace];
  addToInventory: [item: BagKey, quantity?: number];
  removeFromInventory: [item: BagKey, quantity?: number];
  consumeForPlacement: [block: BlockKey];
  transferItem: [chest: string, item: BagKey, quantity: number | undefined, direction: 'to_chest' | 'from_chest'];
}

export const bag = (set: SetState, get: GetState) => ({
  // A humble start, so that the first finds and the forge matter (game/startingBag.ts).
  inventory: {
    blocks: { ...STARTING_BAG },
    tools: { shovel: 1, axe: 1, sword: 1 },
    magic: {}
  },
  addToInventory: (item, quantity = 1) => set((state) => ({
    inventory: {
      ...state.inventory,
      blocks: { ...state.inventory.blocks, [item]: (state.inventory.blocks[item] || 0) + quantity }
    }
  })),
  removeFromInventory: (item, quantity = 1) => set((state) => ({
    inventory: {
      ...state.inventory,
      blocks: { ...state.inventory.blocks, [item]: Math.max(0, (state.inventory.blocks[item] || 0) - quantity) }
    }
  })),
  // Whether a block may be placed and what it costs, asked once a cell (world/placeAtHit.ts): false where there is none to spend.
  consumeForPlacement: (blockName) => {
    const { inventory, removeFromInventory } = get();
    const { allowed, consume } = resolvePlacement(inventory.blocks[blockName]);
    if (!allowed) return false;
    removeFromInventory(blockName, consume);
    return true;
  },
  chests: new Map(),
  transferItem: (coords, item, quantity = 1, direction) => set((state) => {
    const chest = state.chests.get(coords);
    if (!chest) return {}; // a friend broke it with this panel open: put in, a thing would be nowhere
    const chestInv = { ...chest.inventory };
    const playerBlocks = { ...state.inventory.blocks };

    if (direction === 'to_chest') {
      const playerQty = playerBlocks[item] || 0;
      if (playerQty < quantity) return {};
      playerBlocks[item] = playerQty - quantity;
      chestInv[item] = (chestInv[item] || 0) + quantity;
    } else {
      const chestQty = chestInv[item] || 0;
      if (chestQty < quantity) return {};
      chestInv[item] = chestQty - quantity;
      playerBlocks[item] = (playerBlocks[item] || 0) + quantity;
    }

    const newChests = new Map(state.chests);
    newChests.set(coords, { ...chest, inventory: chestInv });

    return {
      inventory: { ...state.inventory, blocks: playerBlocks },
      chests: newChests
    };
  }),

  coins: 0,
  addCoins: (n) => set((state) => ({ coins: Math.max(0, state.coins + (Number(n) || 0)) })),
  // False, and nothing taken, where there are not enough.
  spendCoins: (n) => {
    const amt = Math.max(0, Math.floor(Number(n) || 0));
    const have = get().coins;
    if (have < amt) return false;
    set({ coins: have - amt });
    return true;
  },

  equipment: {
    head: null,
    chest: null,
    boots: null,
    weapon: STARTING_BLADE,
    offhand: null,
    relic: null
  },
  equipItem: (slot, itemName) => set((state) => {
    // A relic goes to the first place that is open and empty, or else into the first of all.
    const open = slot === 'relic' ? relicPlaces(state) : [];
    if (slot === 'relic' && RELIC_PLACES.some((p) => state.equipment[p] === itemName)) return {};
    const place = open.find((p) => !state.equipment[p]) ?? slot;
    const was = state.equipment[place], equipment = { ...state.equipment, [place]: itemName };
    const inventory = { blocks: { ...state.inventory.blocks }, tools: { ...state.inventory.tools }, magic: { ...state.inventory.magic } };
    if (!takeOne(inventory, itemName)) return {};
    // To the bag the Gear panel and a chest show, whichever bag it came from.
    if (was) inventory.blocks[was] = (inventory.blocks[was] ?? 0) + 1;
    return { equipment, inventory: { ...state.inventory, ...inventory }, ...worn(state, equipment) };
  }),
  unequipItem: (slot) => set((state) => {
    const was = state.equipment[slot];
    if (!was) return {};
    const equipment = { ...state.equipment, [slot]: null };
    const blocks = { ...state.inventory.blocks, [was]: (state.inventory.blocks[was] || 0) + 1 };
    return { equipment, inventory: { ...state.inventory, blocks }, ...worn(state, equipment) };
  }),

  // The tier each relic was tempered to at the forge, 2 or 3; one with no line is at 1 (game/relics.ts).
  relicTiers: {},
  // Buy what the forge offers (game/forge.ts): its price is spent, or nothing changes and the answer says what is short.
  buyForgeOffer: (offer) => {
    const state = get();
    const r = forgeBuy({ inventory: state.inventory, coins: state.coins, equipment: state.equipment, relicTiers: state.relicTiers, weaponTemper: state.weaponTemper, chests: state.chests }, offer);
    if (!r.ok) return r;
    const { inventory, coins, equipment, relicTiers, weaponTemper } = r.state;
    set({ inventory, coins, equipment, relicTiers, weaponTemper, ...(equipment !== state.equipment ? worn(state, equipment) : null) });
    return r;
  },
  // One drop to the merchant (game/merchant.ts): it leaves the bag and is paid for, or nothing changes.
  sellToMerchant: (item) => {
    const state = get();
    const r = sellLoot({ inventory: state.inventory, coins: state.coins }, item);
    if (r.ok) set({ inventory: r.state.inventory, coins: r.state.coins });
    return r.ok;
  },

  // The weapon crates (game/crates.ts): what this player has opened, and how much stronger each weapon has been made.
  crates: EMPTY_CRATES,
  sureCrates: [],
  weaponTemper: {},
  wonders: NO_WONDERS,
  // The merchant's first is a present. True when one went in the bag.
  buyCrate: () => {
    const { crates, coins } = get();
    const price = crates.gift ? 0 : CRATE_PRICE;
    if (coins < price) return false;
    set((s) => ({ crates: { ...s.crates, gift: false }, coins: s.coins - price }));
    get().addToInventory(CRATE);
    return true;
  },
  // The weapon is in the bag before the reel turns, so nothing that stops the reel loses it. `copies` counts this one; null with no crate.
  // `lies`: one that lies in the world, and not in the bag, and what that one is sure to hold; the bag's own have it from `sureCrates`.
  openCrate: (lies = false, inIt: Sure = {}) => {
    const s = get(), [next = {}, ...sureCrates] = s.sureCrates, { least, plus } = lies ? inIt : next;
    const have = lies ? s.cratesOut : Math.floor(s.inventory.blocks[CRATE] || 0);
    if (have < 1) return null;
    const { weapon, crates } = rollCrate(s.crates, Math.random(), Math.random(), least);
    const had = copiesOf(s, weapon.name);
    const isNew = had === 0 && copiesOf(s, giantOf(weapon.name)) === 0;
    if (lies) set({ crates, cratesOut: have - 1 });
    else {
      const blocks = { ...s.inventory.blocks };
      delete blocks[CRATE];
      if (have > 1) blocks[CRATE] = have - 1;
      set({ crates, sureCrates, inventory: { ...s.inventory, blocks } });
    }
    get().addToInventory(weapon.name);
    if (plus) set((now) => ({ weaponTemper: madeAtLeast(now.weaponTemper, weapon.name, plus) }));
    return { weapon, isNew, copies: had + 1, wonder: get().findWonder('crate', weapon.name) };
  },
  // `weapon` was found at `from`, or took part in a deed there, with a wonder of that place in it (`first`, if nobody here has seen it): which, how great it is now, and whether that weapon had room. Null where the place has none left.
  findWonder: (from, weapon, first) => {
    const id = first && !get().wonders.known[first] ? first : wonderFrom(get().wonders, from, Math.random());
    if (!id) return null;
    const { wonders, won } = found(get().wonders, id, weapon);
    set({ wonders });
    return won;
  },
  // Mara puts a wonder in a weapon, for coins, or takes one out for nothing. False, and nothing changed, where it may not be.
  putWonder: (weapon, at, wonder) => {
    const { wonders, coins } = get(), next = put(wonders, weapon, at, wonder), price = wonder ? SETS_FOR : 0;
    if (!next || coins < price) return false;
    set({ wonders: next, coins: coins - price });
    return true;
  },
  // Mara makes a weapon one stronger, for coins (game/plus.ts). False, and nothing changed, where she goes no further or it cannot be paid.
  strengthen: (name, away = false) => {
    const { weaponTemper, dark, coins } = get(), next = nextPlus(weaponTemper, dark, name, away);
    if (!next || coins < next.price) return false;
    set({ weaponTemper: madeAtLeast(weaponTemper, name, next.to), coins: coins - next.price });
    return true;
  },
  // Two of `name` into its giant, or a spare into the giant already owned. Answers what was made, or null.
  forgeGiant: (name, away = false) => {
    const state = get();
    const r = forgeCopies(state, name, away);
    if (!r) return null;
    set({ inventory: r.inventory, equipment: r.equipment, weaponTemper: r.weaponTemper, ...(r.equipment !== state.equipment ? worn(state, r.equipment) : null) });
    return r.offer;
  },
  sellSpareWeapon: (name, away = false) => {
    const r = sellSpare(get(), name, away);
    if (r) set(r);
    return !!r;
  },
  // Everfrost's charge, 0 to 1 (arms/strike.ts). Not saved.
  frostCharge: 0,
  setFrostCharge: (v) => { const next = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100; if (next !== get().frostCharge) set({ frostCharge: next }); },
}) satisfies Slice;
