// useUp.ts: what in the bag is drunk, eaten or cashed in, on the bag's own page. In a fight the key drinks a flask, and then a potion (player/drink.ts).
import { GameMethods } from '../GameMethods.ts';
import { atTheEar } from '../audio/atTheEar.ts';
import type { BagKey } from '../data/items.ts';
import { consumeEffect } from '../game/consumables.ts';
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
  if (fx.heal) s.healPlayer?.(Math.round(fx.heal * s.maxHealth));
  if (fx.mana) s.restoreMana?.(fx.mana);
  if (fx.xp) GameMethods.grantXP?.(fx.xp, item);
  s.removeFromInventory(item, 1);
  if (fx.xp) atTheEar('rareDrop', 1.3); else atTheEar('drink', fx.mana ? 1.14 : 1); // a blue draught lighter than a red; what a star or a gem holds let go
  return true;
}
