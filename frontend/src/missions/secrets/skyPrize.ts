// skyPrize.ts: what a rainbow's end, a storm's eye and the dragon's gate give a player, each once: coins, health and magic whole, and with the first of
// its kind a rune. Which have paid is in the player's own save: the same ones stand there still when the page is loaded again.
import { owe } from '../../powers/book.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { PAID_KEPT, type Gear } from '../../travel/gear.ts';
import { getClimateSeed } from '../../world/climate.ts';

type Of = 'bows' | 'gyres' | 'leaps';
const named = (of: Of, key: string) => `${of}:${getClimateSeed()}:${key}`;
/** Whether this one has paid this player. */
export const paid = (of: Of, key: string) => !!useGameStore.getState().travelGear.paid?.includes(named(of, key));

/** Pays it. True for the first of its kind. */
export function pay(of: Of, key: string, coins: number, xp: number): boolean {
  const s = useGameStore.getState(), first = !s.travelGear[of];
  s.addCoins?.(coins);
  s.grantXP?.(xp, 'Quest');
  const st = useGameStore.getState(); // after the pay: a new level is a longer bar to fill
  const travelGear: Gear = { ...st.travelGear, [of]: (st.travelGear[of] ?? 0) + 1, paid: [...(st.travelGear.paid ?? []), named(of, key)].slice(-PAID_KEPT) };
  useGameStore.setState({ travelGear, ...(st.isAlive !== false && { playerHealth: st.maxHealth ?? st.playerHealth, mana: st.maxMana ?? st.mana }), ...(first && { runeBook: owe(st.runeBook, st.level) }) });
  return first;
}
