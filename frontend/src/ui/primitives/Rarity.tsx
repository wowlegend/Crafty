import { RARITY_ORDER, type Rarity } from '../../theme/tokens.ts';
import { cn } from './cn.ts';

/** The cubes that count an item's rarity, so it reads without its colour: one for common, one more for each step up. */
export function RarityPips({ rarity, className }: { rarity: Rarity; className?: string }) {
  const n = RARITY_ORDER.indexOf(rarity) + 1;
  if (!n) return null;
  return <span className={cn('pips', `text-rarity-${rarity}`, className)} aria-hidden>{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>;
}
