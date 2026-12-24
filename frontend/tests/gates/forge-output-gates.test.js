// No offer of the Forge gives a thing that does nothing, or asks for what the world cannot yield: a bag takes any name, and a purchase whose name
// nothing read once ate the materials.
import { expect, it } from 'vitest';
import { LOOT_TABLES } from '../../src/data/lootTables.ts';
import { getItemSlot, getWeaponBaseDamage, EQUIPMENT_STATS } from '../../src/game/equipment.ts';
import { ARMOUR_LINES, buy, forgeOffers, WEAPON_LINE } from '../../src/game/forge.ts';
import { RELIC_MAX_TIER, RELICS, wornAdds } from '../../src/game/relics.ts';
import { idForBlock } from '../../src/world/blockIds.ts';
import { BLOCK_TYPES } from '../../src/world/Blocks.ts';

const drops = new Set(Object.values(LOOT_TABLES).flatMap((rows) => rows.map((row) => row.item)));
const BARE = { inventory: { blocks: {}, tools: {}, magic: {} }, coins: 0, equipment: {}, relicTiers: {} };
const offers = [...new Map([
  ...[null, ...WEAPON_LINE].map((weapon) => ({ equipment: { weapon } })),
  ...Object.keys(RELICS).flatMap((relic) => Array.from({ length: RELIC_MAX_TIER }, (_, i) => ({ equipment: { relic }, relicTiers: { [relic]: i + 1 } }))),
  ...Object.entries(ARMOUR_LINES).flatMap(([slot, pieces]) => pieces.map((piece) => ({ equipment: { [slot]: piece } }))),
].flatMap((s) => forgeOffers({ ...BARE, ...s })).map((o) => [o.id, o])).values()];

it.each(offers.map((o) => [o.id, o]))('%s is worth having, can be paid for, and is what is given', (_id, o) => {
  const below = o.line === 'armour' ? ARMOUR_LINES[o.slot][ARMOUR_LINES[o.slot].indexOf(o.give) - 1] ?? null : null;
  if (o.line === 'weapon') expect([getItemSlot(o.give), getWeaponBaseDamage(o.give) > getWeaponBaseDamage(null)]).toEqual(['weapon', true]);
  else if (o.line === 'relic') {
    const adds = (tier) => Math.abs(wornAdds({ equipment: { relic: o.give }, relicTiers: { [o.give]: tier } }, RELICS[o.give].mod.key));
    expect(adds(o.tier)).toBeGreaterThan(adds(o.tier - 1));
  } else if (o.line === 'armour') expect([getItemSlot(o.give), EQUIPMENT_STATS[o.give].armor > (below ? EQUIPMENT_STATS[below].armor : 0)]).toEqual([o.slot, true]);
  else expect(idForBlock(o.give)).not.toBeNull();
  for (const key of Object.keys(o.price.blocks)) expect(idForBlock(key) !== null || drops.has(key), key).toBe(true);

  const { blade } = o.price;
  const { ok, state } = buy({
    inventory: { blocks: Object.fromEntries([...Object.keys(BLOCK_TYPES), ...Object.keys(o.price.blocks), ...(blade ? [blade] : [])].map((k) => [k, 99])), tools: {}, magic: {} }, coins: 9999,
    equipment: { weapon: blade ?? null, relic: o.line === 'relic' ? o.give : null, ...(o.line === 'armour' && { [o.slot]: below }) },
    relicTiers: o.line === 'relic' ? { [o.give]: o.tier - 1 } : {},
  }, o);
  expect(ok).toBe(true);
  expect(o.line === 'weapon' ? state.equipment.weapon : o.line === 'armour' ? state.equipment[o.slot] : o.give).toBe(o.give);
  if (o.line === 'relic') expect(state.relicTiers[o.give]).toBe(o.tier);
  if (o.line === 'goods') expect(state.inventory.blocks[o.give]).toBe(99 + o.count);
});

it('that is every blade, every temper, every piece of armour and every good', () => {
  const lines = Object.groupBy(offers, (o) => o.line);
  expect([lines.weapon.length, lines.relic.length, lines.armour.length]).toEqual([WEAPON_LINE.length, Object.keys(RELICS).length * (RELIC_MAX_TIER - 1), Object.values(ARMOUR_LINES).flat().length]);
  expect(lines.goods.length).toBeGreaterThan(0);
});
