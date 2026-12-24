import { expect, it } from 'vitest';
import { getItemIcon, getItemRarity, isItemName, ITEMS, normalizeItemName } from '../../src/data/items.ts';

it('every item answers to its name, and to the name an early save gave it, with a picture before it', () => {
  const pictures = ['\u{1F969} ', '\u{1F5E1}\u{FE0F} ', '\u{2764}\u{FE0F} ', '\u{2694}\u{FE0F}', '\u{1F451} '];
  for (const { name, icon, rarity } of Object.values(ITEMS)) {
    for (const said of [name, ...pictures.map((p) => p + name)]) expect([normalizeItemName(said), getItemIcon(said), getItemRarity(said)], said).toEqual([name, icon, rarity]);
    expect(isItemName(name), name).toBe(true);
  }
});

it('a block is common and drawn as itself, and so is nothing at all', () => {
  for (const name of ['stone', 'diamond', 'cobblestone', 'Bow', '', null, undefined]) expect([getItemIcon(name), getItemRarity(name)], String(name)).toEqual([null, 'common']);
  expect(['stone', 'chest', 'Bow', 'coins', null].map(isItemName)).toEqual([true, true, false, false, false]);
});
