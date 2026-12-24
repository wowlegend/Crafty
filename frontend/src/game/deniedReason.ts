// deniedReason.ts — what the player is told when a press does nothing (store/denyToast.ts): one line for each reason.
import { t } from '../i18n/i18n.ts';

export const DENIED = {
  'no-mana': 'deny.noMana',
  // The fire is not full yet (powers/moments.ts awaken).
  'no-ember': 'deny.noEmber',
  // A drink (game/flasks.ts) with none left, and one nobody needs.
  'no-flask': 'deny.noFlask',
  'not-hurt': 'deny.notHurt',
  // An element, and the binding, before the level it comes at.
  'element-shut': 'deny.elementShut',
  'bind-shut': 'deny.bindShut',
  // A press of the binding that takes nobody (player/snare.ts whyNot).
  'bind-full': 'deny.bindFull',
  'bind-none': 'deny.bindNone',
  'bind-never': 'deny.bindNever',
  'bind-calm': 'deny.bindCalm',
  'bind-strong': 'deny.bindStrong',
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
  // In another's world: the village of one open to strangers, and what its leader put back (net/worldSync.ts).
  village: 'deny.village',
  'village-way': 'deny.village.way',
  'village-both': 'deny.village.both',
  'went-back': 'deny.wentBack',
  // A dodge with Planted Feet on (powers/curses.ts).
  planted: 'deny.planted',
  // The talk verb (input/talk.ts) with no villager and no chest in reach.
  'no-talk': 'deny.noTalk',
} as const;
export type DenyKind = keyof typeof DENIED;

/** `ctx`: the name of the block the line is about, the level the thing comes at, or how many metres it is. */
export function deniedReason(kind: DenyKind, ctx: string | number = ''): string {
  if (kind === 'element-shut' || kind === 'bind-shut' || kind === 'bind-full') return t(DENIED[kind], { level: ctx });
  if (kind === 'no-block' || kind === 'no-block-forge') return t(DENIED[kind], { item: ctx || t('deny.block') });
  if (kind === 'village' || kind === 'village-way' || kind === 'village-both') return t(DENIED[kind], { m: ctx });
  return t(DENIED[kind]);
}
