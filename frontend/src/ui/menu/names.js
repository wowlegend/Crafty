// The names a player reads for the things in the game, by the registry's own key. The key is the save's (an inventory is a
// map from it), so it never changes with the language; only what is drawn does.
import { BLOCK_TYPES } from '../../world/Blocks';

/** The name of an item or a block in the player's language. */
export function itemName(t, key) {
  const s = t(`item.${key}`);
  return s === `item.${key}` ? BLOCK_TYPES[key]?.name ?? key : s;
}
