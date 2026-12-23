// won.ts: the two Hearts that are won and not worn into waking: the dragon's from the dragon, the giant's from the giant. Whoever beat one
// before there was a Heart in it has it too: their world remembers (`bossTier`, the giant's own record).
import { useGameStore } from '../store/useGameStore.jsx';
import type { GameState } from '../store/gameState.ts';
import { leadsWorld } from '../net/role.ts';
import { winHeart } from './book.ts';

const SAYS = { dragon: 'notice.heart.won.dragon', giant: 'notice.heart.won.giant' } as const;
export function win(h: 'dragon' | 'giant') {
  const s = useGameStore.getState(), runeBook = winHeart(s.runeBook, h);
  if (runeBook === s.runeBook) return;
  useGameStore.setState({ runeBook });
  s.addNotification?.(SAYS[h], 'reward', { vars: { key: 'K' } });
}
/** What the player's own world says they have beaten. A friend's world says what the friend did. */
export function claim(s: Pick<GameState, 'bossTier' | 'missions'>) {
  if (!leadsWorld()) return;
  if ((s.bossTier ?? 0) > 0) win('dragon');
  if (Number(s.missions?.giant?.beaten) > 0) win('giant');
}
