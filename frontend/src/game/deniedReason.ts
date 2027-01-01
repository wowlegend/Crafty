// deniedReason.ts — what the player is told when a press does nothing (store/denyToast.ts): one line for each reason.
import { t } from '../i18n/i18n.ts';

export const DENIED = {
  'no-mana': 'deny.noMana',
  // Blood Price (powers/curses.ts) takes life for a spell, and never the last of it.
  'no-life': 'deny.noLife',
  // The fire is not full yet (powers/moments.ts awaken).
  'no-ember': 'deny.noEmber',
  // A drink (game/flasks.ts) with none left, and one nobody needs.
  'no-flask': 'deny.noFlask',
  'dry-flask': 'deny.dryFlask',
  'not-hurt': 'deny.notHurt',
  'beast-drink': 'deny.beastDrink',
  // The beast's button, pressed in the beast's body (player/roar.ts askRoar).
  'beast-back': 'deny.beastBack',
  // An element, and the binding, before the level it comes at.
  'element-shut': 'deny.elementShut',
  'bind-shut': 'deny.bindShut',
  // Bind, where no thread starts (player/snare.ts): too healthy, a calm one nobody has struck, one that never binds, a full squad, nobody there.
  'bind-strong': 'deny.bindStrong',
  'bind-leave': 'deny.bindLeave', // too healthy, and from now on the squad leaves it to the player
  'bind-calm': 'deny.bindCalm',
  'bind-never': 'deny.bindNever',
  'bind-full': 'deny.bindFull',
  'bind-none': 'deny.bindNone',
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
  // A Heart at the ship's wheel or her gun, and the beast anywhere on her deck (powers/moments.ts awaken).
  'at-wheel': 'deny.atWheel',
  'at-gun': 'deny.atGun',
  'on-deck': 'deny.onDeck',
  // A mission's own stone, and the crust only the bell's toll breaks (world/mineAtHit.ts, missions/ward.ts).
  'old-stone': 'deny.oldStone',
  // The world's last layer, with nothing under it (world/mineAtHit.ts).
  'world-floor': 'deny.worldFloor',
  'crusted-stone': 'deny.crustedStone',
  'crusted-toll': 'deny.crustedToll',
  // A block set down inside a tower that turns over, or on the Ember Rift's island (missions/types.ts Shed).
  'tower-sheds': 'deny.towerSheds',
  'rift-sheds': 'deny.riftSheds',
  'road-sheds': 'deny.roadSheds',
  // On the wave that never fell, and under it (world/standingWaveHere.ts).
  'ice-sheds': 'deny.iceSheds',
  'ice-holds': 'deny.iceHolds',
  // In another's world: the village of one open to strangers, and what its leader put back (net/worldSync.ts).
  village: 'deny.village',
  'village-way': 'deny.village.way',
  'village-both': 'deny.village.both',
  'went-back': 'deny.wentBack',
  // A dodge with Planted Feet on (powers/curses.ts).
  planted: 'deny.planted',
  // V in a body, or with something in hand, that is seen one way only (fight/viewPick.ts).
  'view-shut': 'deny.viewShut',
  // The talk verb (input/talk.ts) with no villager and no chest in reach.
  'no-talk': 'deny.noTalk',
  // Somebody is, in the first fight, which waits for no chat; and a Hearth that went out, with the fight still on.
  'talk-later': 'deny.talkLater',
  'talk-fight': 'deny.talkFight',
  'fire-later': 'deny.fireLater',
} as const;
export type DenyKind = keyof typeof DENIED;

/** `ctx`: the name of the block the line is about, the key to press, the level the thing comes at, how many a full squad is, or how many metres it is. */
export function deniedReason(kind: DenyKind, ctx: string | number = ''): string {
  if (kind === 'element-shut') return t(DENIED[kind], { level: ctx });
  if (kind === 'beast-back') return t(DENIED[kind], { key: ctx });
  if (kind === 'no-block' || kind === 'no-block-forge') return t(DENIED[kind], { item: ctx || t('deny.block') });
  if (kind === 'village' || kind === 'village-way' || kind === 'village-both') return t(DENIED[kind], { m: ctx });
  return t(DENIED[kind]);
}
