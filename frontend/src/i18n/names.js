// names.js: what the game's own things are called on screen. An item, a block, a quest and a feat are written in English
// where they are defined, and a save, the loot and the bag know each by a key that never changes (an item by its English
// display name, a block by its id). Only the words shown are the locale's: zh-CN's are in i18n/zhNames.js, and one that
// table lacks reads in English, never as a key.
import { BLOCK_TYPES } from '../world/Blocks.js';

/** `key` in t's language, or `english`, the words the thing was defined with, where no table holds the key. */
export function named(t, key, english, vars) {
  const said = t(key, vars);
  return said === key ? english : said;
}

/** The one item whose key is not its name: every save's first blade. */
const FIRST_BLADE = { sword: 'Sword' };

/** The name of what the bag holds under `key`: an item, a block or a weapon. */
export const itemName = (t, key) => named(t, `item.${key}`, BLOCK_TYPES[key]?.name ?? FIRST_BLADE[key] ?? key);
