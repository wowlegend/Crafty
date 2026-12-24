// useUp.ts: what in the bag is drunk, eaten or cashed in, from the bag's own page, or by one press while the fight goes on: the potion that is
// needed most. With friends about nothing waits behind an open bag.
import { GameMethods } from '../GameMethods.ts';
import { atTheEar } from '../audio/atTheEar.ts';
import type { BagKey } from '../data/items.ts';
import { consumeEffect } from '../game/consumables.ts';
import { worldNow } from '../game/worldClock.ts';
import { notifyDenied } from '../store/denyToast.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.tsx';

/** Whether every effect of it would be clamped away now: it is kept, not spent for nothing. */
export function wasted(item: string): boolean {
  const fx = consumeEffect(item), s = useGameStore.getState();
  return !!fx && !fx.xp && (!fx.heal || s.playerHealth >= s.maxHealth) && (!fx.mana || s.mana >= s.maxMana);
}

/** One of `item` is used up. False where it does nothing now. */
export function useUp(item: BagKey): boolean {
  const fx = consumeEffect(item);
  if (!fx || wasted(item)) return false;
  const s = useGameStore.getState();
  if (fx.heal) s.healPlayer?.(fx.heal);
  if (fx.mana) s.restoreMana?.(fx.mana);
  if (fx.xp) GameMethods.grantXP?.(fx.xp, item);
  s.removeFromInventory(item, 1);
  if (fx.xp) atTheEar('rareDrop', 1.3); else atTheEar('drink', fx.mana ? 1.14 : 1); // a blue draught lighter than a red; what a star or a gem holds let go
  return true;
}

export type Potion = 'Health Potion' | 'Mana Potion';
type Body = Pick<GameState, 'playerHealth' | 'maxHealth' | 'mana' | 'maxMana' | 'inventory'>;
const lacks = (have: number, most: number) => (most > 0 ? Math.max(0, 1 - have / most) : 0);
/** The potion a press would drink: health before mana once a third of it is gone, else whichever is lacked more. Null with none that helps. */
export function potionFor(s: Body): Potion | null {
  const { blocks } = s.inventory, blood = blocks['Health Potion'] ? lacks(s.playerHealth, s.maxHealth) : 0, mana = blocks['Mana Potion'] ? lacks(s.mana, s.maxMana) : 0;
  if (!blood && !mana) return null;
  return blood > 0.33 || blood >= mana ? 'Health Potion' : 'Mana Potion';
}

/** From one to the next, ms of the world: a second tap of the same press is no second potion. */
const GULP_MS = 450;
let last = -Infinity;
/** The key's, the button's and the controller's: drink, or say why not. */
export function drink() {
  const s = useGameStore.getState(), potion = potionFor(s), now = worldNow();
  if (!s.isAlive || now - last < GULP_MS && now >= last) return;
  if (!potion) { notifyDenied(s.inventory.blocks['Health Potion'] || s.inventory.blocks['Mana Potion'] ? 'full' : 'no-potion'); return; }
  if (useUp(potion)) last = now;
}
