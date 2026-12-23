// deniedReason.ts — what the player is told when a press does nothing (ui/denyToast.ts): one line for each reason.
import { t } from '../i18n/i18n.ts';

export const DENIED = {
  'no-mana': 'deny.noMana',
  // An unlocked Aspect verb the ember bar cannot pay for: an Aspect reducer's 'short' or 'unpaid' (Components.jsx).
  'no-ember': 'deny.noEmber',
  // Teaches the way to it: Talents, in Character.
  'aspect-locked': 'deny.aspectLocked',
  // No key is named: Mara's Forge opens from G on a keyboard and Talk on touch.
  'no-block': 'deny.noBlock',
  'no-block-forge': 'deny.noBlockForge',
  // A placement into a cell the player's own body fills, above the world's top or under its floor, or that already holds a
  // block (world/placeAtHit.ts).
  'in-the-way': 'deny.inTheWay',
  'off-world': 'deny.offWorld',
  occupied: 'deny.occupied',
  // A Delete Tool click that took nothing (world/mineAtHit.ts): the tool's rule, true of whatever the footprint held.
  'delete-rule': 'deny.deleteRule',
  // A beast form with no room where the player stands (game/formFit.ts).
  'no-room': 'deny.noRoom',
  // A mission's own stone, and the crust only the bell's toll breaks (world/mineAtHit.ts, missions/ward.ts).
  'old-stone': 'deny.oldStone',
  'crusted-stone': 'deny.crustedStone',
  'crusted-toll': 'deny.crustedToll',
  // A block set down inside a tower that turns over, or on the Ember Rift's island (missions/types.ts Shed).
  'tower-sheds': 'deny.towerSheds',
  'rift-sheds': 'deny.riftSheds',
  // The talk verb (input/talk.ts) with no villager and no chest in reach.
  'no-talk': 'deny.noTalk',
} as const;
export type DenyKind = keyof typeof DENIED;

/** `ctx`: the name of the block or the Aspect the line is about. */
export function deniedReason(kind: DenyKind, ctx = ''): string {
  if (kind === 'aspect-locked') return ctx ? t(DENIED[kind], { aspect: ctx }) : t('deny.aspectLockedBare');
  if (kind === 'no-block' || kind === 'no-block-forge') return t(DENIED[kind], { item: ctx || t('deny.block') });
  return t(DENIED[kind]);
}
