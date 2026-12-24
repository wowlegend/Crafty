// Everything the Forge sells is something the game uses, paid in what the world gives.
import { it, expect } from 'vitest';
import { WEAPON_LINE, ARMOUR_LINES, forgeOffers, buy } from '../../src/game/forge.js';
import { LOOT_TABLES } from '../../src/data/lootTables.js';
import { RELICS, RELIC_MAX_TIER, wornAdds } from '../../src/game/relics.js';
import { EQUIPMENT_STATS, getItemSlot, getWeaponBaseDamage } from '../../src/game/equipment.js';
import { NAME_TO_ID } from '../../src/data/items.js';
import { idForBlock } from '../../src/world/blockIds.js';

const drops = new Set(Object.values(LOOT_TABLES).flatMap((rows) => rows.map((row) => row.item)));
// Whoever holds this blade, wears this relic at this tier, and has the first `worn` pieces of every armour line.
const customer = (weapon, relic, tier, worn) => ({
  inventory: { blocks: {}, tools: {}, magic: {} }, coins: 9999, relicTiers: relic ? { [relic]: tier } : {},
  equipment: { weapon, relic, ...Object.fromEntries(Object.entries(ARMOUR_LINES).map(([slot, line]) => [slot, line[worn - 1] ?? null])) },
});
const customers = [null, ...WEAPON_LINE].flatMap((weapon, i) => [null, ...Object.keys(RELICS)].flatMap((relic) =>
  Array.from({ length: RELIC_MAX_TIER }, (_, t) => customer(weapon, relic, t + 1, Math.min(i, 3)))));

it('each offer can be worn, held or placed, is better than what it follows, and is what the purchase gives', () => {
  const lines = new Set();
  for (const s of customers) for (const o of forgeOffers(s)) {
    lines.add(o.line);
    for (const [key, n] of Object.entries(o.price.blocks)) {
      expect(idForBlock(key) !== null || drops.has(key), `${o.id} costs ${key}, which nothing gives`).toBe(true);
      s.inventory.blocks[key] = Math.max(s.inventory.blocks[key] ?? 0, n);
    }
    const sold = buy(s, o);
    expect(sold.ok, o.id).toBe(true);
    const { equipment, relicTiers, inventory } = sold.state;
    if (o.line === 'goods') {
      expect(idForBlock(o.give), o.id).not.toBeNull();
      expect(inventory.blocks[o.give]).toBeGreaterThanOrEqual(o.count);
    } else if (o.line === 'relic') {
      const { key } = RELICS[o.give].mod;
      expect(Math.abs(wornAdds({ equipment, relicTiers }, key)), o.id).toBeGreaterThan(Math.abs(wornAdds(s, key)));
    } else {
      const slot = getItemSlot(o.give);
      expect(NAME_TO_ID[o.give] ?? o.give, o.id).toBeTruthy();
      expect(equipment[slot], o.id).toBe(o.give);
      const worth = (item) => (slot === 'weapon' ? getWeaponBaseDamage(item) : EQUIPMENT_STATS[item]?.armor ?? 0);
      expect(worth(o.give), o.id).toBeGreaterThan(worth(s.equipment[slot]));
    }
  }
  expect([...lines].sort()).toEqual(['armour', 'goods', 'relic', 'weapon']);
});
