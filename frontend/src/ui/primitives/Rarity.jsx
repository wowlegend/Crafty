import { RARITY_ORDER } from '../../theme/tokens.js';
import { cn } from './cn.js';

/** The cubes that count an item's rarity, so it reads without its colour: one for common, one more for each step up. */
export function RarityPips({ rarity, className }) {
  const n = RARITY_ORDER.indexOf(rarity) + 1;
  if (!n) return null;
  return <span className={cn('pips', `text-rarity-${rarity}`, className)} aria-hidden>{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>;
}
