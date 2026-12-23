// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { LOOT_TABLES, CHEST_LOOT } from '../../src/data/lootTables.ts';
import { ITEMS } from '../../src/data/items.js';
import { getItemSlot } from '../../src/game/equipment.js';
import { CONSUMABLE_EFFECTS } from '../../src/game/consumables.ts';
import { WEAPON_LINE, ARMOUR_LINES, GOODS, forgeOffers } from '../../src/game/forge.js';
import { LOOT_BUY_PRICE } from '../../src/game/merchant.js';
import { CRATE } from '../../src/game/crates.js';
import { ALL_WEAPONS } from '../../src/game/weapons.js';
import { ALL_RELICS } from '../../src/game/relics.js';
import { BOSS_LOOT } from '../../src/game/bossConfig.ts';
import { bossTierStats } from '../../src/game/bossTier.ts';
import { QUEST_LIST } from '../../src/QuestSystem.jsx';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// EVERY ITEM HAS A SOURCE AND A USE (TRIAGE:item-economy-after-the-cut). The crafting grid's removal left ten pieces of
// armour with no way to get them and eight drops with nothing to spend them on. An equippable item the game never gives
// is dead weight in the registry; a drop that does nothing is a pickup that lies. So every equippable registered item
// must come from somewhere the game hands things out, and every drop a creature or chest leaves must be wearable, usable,
// a Forge price or something the merchant buys.
//
// WHAT THIS DOES NOT CHECK: whether a source is reachable in play (a quest the player never takes, a 4% drop), or whether
// a price is fair; only that the path exists in data.

// Every drop: each creature's table, the chests, the dragon's first kill and a returning dragon's.
const drops = [
  ...Object.values(LOOT_TABLES).flatMap((rows) => rows.map((r) => r.item)), ...CHEST_LOOT.map((r) => r.item),
  ...BOSS_LOOT.map(([item]) => item), ...bossTierStats(1).loot.map(([item]) => item),
];

/** Every item the game hands out, by where it comes from. */
function sources() {
  const out = new Map();
  const add = (item, from) => out.set(item, [...(out.get(item) || []), from]);
  for (const item of drops) add(item, 'loot');
  for (const q of QUEST_LIST) if (q.itemReward) add(q.itemReward.item, `quest:${q.id}`);
  for (const items of Object.values(useGameStore.getInitialState().inventory)) for (const k of Object.keys(items || {})) add(k, 'start');
  for (const blade of WEAPON_LINE) add(blade, 'forge:weapon');
  for (const pieces of Object.values(ARMOUR_LINES)) for (const piece of pieces) add(piece, 'forge:armour');
  for (const g of GOODS) add(g.give, 'forge:goods');
  for (const potion of ['Health Potion', 'Mana Potion']) add(potion, 'merchant');
  add(CRATE, 'merchant');
  for (const r of Object.keys(ALL_RELICS)) add(r, 'any hostile'); // arms/relicPowers.js pickRelic
  for (const w of ALL_WEAPONS) add(w.name, w.giant ? 'forge:giant' : 'crate');
  return out;
}

// Every key some Forge price takes, read off every offer the armour, weapon and relic lines can list.
function forgeMaterials() {
  const empty = { inventory: { blocks: {}, tools: {}, magic: {} }, coins: 0, equipment: {}, relicTiers: {} };
  const states = [empty, ...Object.entries(ARMOUR_LINES).flatMap(([slot, pieces]) => pieces.map((p) => ({ ...empty, equipment: { [slot]: p } })))];
  return new Set(states.flatMap((s) => forgeOffers(s).flatMap((o) => Object.keys(o.price.blocks))));
}

describe('every item has a source and a use', () => {
  it('every registered item comes from loot, a quest, the starting bags, the Forge, a crate or the merchant', () => {
    const given = sources();
    const registered = Object.values(ITEMS).map((d) => d.name);
    expect(registered.filter((n) => getItemSlot(n)).length, 'the registry read no equippable item').toBeGreaterThan(15);
    const orphans = registered.filter((n) => !given.has(n));
    expect(orphans, 'a registered item no path in the game gives').toEqual([]);
  });

  it('every drop a creature, chest or dragon leaves is worn, used, a Forge price or bought by the merchant', () => {
    const materials = forgeMaterials();
    const uses = (item) => [
      getItemSlot(item) && 'equip',
      Object.prototype.hasOwnProperty.call(CONSUMABLE_EFFECTS, item) && 'consume',
      materials.has(item) && 'forge',
      Object.prototype.hasOwnProperty.call(LOOT_BUY_PRICE, item) && 'merchant',
    ].filter(Boolean);
    const distinct = [...new Set(drops)];
    expect(distinct.length, 'the loot tables read no drop').toBeGreaterThan(10);
    expect(distinct.filter((item) => uses(item).length === 0), 'a drop that does nothing when picked up').toEqual([]);
  });
});
