// The names a player reads for the things in the game, by the registry's own key. The key is the save's (an inventory is a
// map from it), so it never changes with the language; only what is drawn does.
import { BLOCK_TYPES } from '../../world/Blocks.js';
import type { Say } from '../../i18n/i18n.ts';

export type BlockKey = keyof typeof BLOCK_TYPES;
export const isBlock = (key: string): key is BlockKey => key in BLOCK_TYPES;

/** The name of an item or a block in the player's language. */
export function itemName(t: Say, key: string): string {
  const s = t(`item.${key}`);
  return s === `item.${key}` ? (isBlock(key) ? BLOCK_TYPES[key].name : key) : s;
}
