// deniedReason.js — pure toast copy for the silent-denial paths (UX-legibility interleave, 2026-06-13).
// `(kind[, ctx]) -> string` so the wiring sites stay thin and the copy is unit-pinned; a kind routed through t()
// reads the store's locale, and the rest are English until they are routed too.
import { t } from '../i18n/i18n.js';

export function deniedReason(kind, ctx = '') {
  switch (kind) {
    case 'no-mana':
      return t('deny.noMana');
    // The fire is not full yet (powers/moments.ts awaken).
    case 'no-ember':
      return t('deny.noEmber');
    // ctx = the level an element comes at.
    case 'element-shut':
      return t('deny.elementShut', { level: ctx });
    // ctx = the level the binding comes at.
    case 'bind-shut':
      return t('deny.bindShut', { level: ctx });
    // ctx = the block's display name. No key is named: Mara's Forge opens from G on a keyboard and Talk on touch.
    case 'no-block':
      return t('deny.noBlock', { item: ctx || t('deny.block') });
    case 'no-block-forge':
      return t('deny.noBlockForge', { item: ctx || t('deny.block') });
    // A placement into a cell the player's own body fills (world/placeAtHit.js).
    case 'in-the-way':
      return t('deny.inTheWay');
    // A placement cell above the world's top or under its floor (world/placeAtHit.js).
    case 'off-world':
      return t('deny.offWorld');
    // A placement cell that already holds a block (world/placeAtHit.js, the worker's answer).
    case 'occupied':
      return t('deny.occupied');
    // A Delete Tool click that took nothing (world/mineAtHit.js): the tool's rule, true of whatever the footprint held.
    case 'delete-rule':
      return t('deny.deleteRule');
    // A beast form with no room where the player stands (game/formFit.js).
    case 'no-room':
      return t('deny.noRoom');
    // A mission's own stone, and the crust only the bell's toll breaks (world/mineAtHit.js, missions/ward.js).
    case 'old-stone':
      return t('deny.oldStone');
    case 'crusted-stone':
      return t('deny.crustedStone');
    case 'crusted-toll':
      return t('deny.crustedToll');
    // A block set down inside a tower that turns over (missions/tower/run.ts sheds).
    case 'tower-sheds':
      return t('deny.towerSheds');
    // On the Ember Rift's island (missions/rift/run.ts sheds).
    case 'rift-sheds':
      return t('deny.riftSheds');
    // The talk verb (input/talk.js) with no villager and no chest in reach.
    case 'no-talk':
      return t('deny.noTalk');
    default:
      return "You can't do that yet";
  }
}
