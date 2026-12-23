// names.ts: what the game's own things are called on screen. An item, a block, a quest and a feat are written in English
// where they are defined, and a save, the loot and the bag know each by a key that never changes (an item by its English
// display name, a block by its id). Only the words shown are the locale's: zh-CN's are in i18n/zhNames.ts, and one that
// table lacks reads in English, never as a key.
import { BLOCK_TYPES } from '../world/Blocks.js';

/** i18n's t, or one fixed to a language. */
export type Say = (key: string, vars?: Record<string, unknown>) => string;

/** `key` in t's language, or `english`, the words the thing was defined with, where no table holds the key. */
export function named(t: Say, key: string, english: string, vars?: Record<string, unknown>): string {
  const said = t(key, vars);
  return said === key ? english : said;
}

/** The one item whose key is not its name: every save's first blade. */
const FIRST_BLADE: Record<string, string> = { sword: 'Sword' };

/** The name of what the bag holds under `key`: an item, a block or a weapon. */
export const itemName = (t: Say, key: string) => named(t, `item.${key}`, (BLOCK_TYPES as Record<string, { name: string } | undefined>)[key]?.name ?? FIRST_BLADE[key] ?? key);
