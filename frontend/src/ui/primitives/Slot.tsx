import type { ComponentProps } from 'react';
import { cn } from './cn.ts';
import { RARITY_FILL } from '../../theme/tokens.ts';

/** A place that holds one thing. Empty it is a hollow; full, its rarity colours the stone and the icon, which takes currentColor; selected, the fire
 *  is under it. */
export function Slot({ rarity, selected = false, className, style, ...props }: ComponentProps<'div'> & { rarity?: keyof typeof RARITY_FILL | null; selected?: boolean }) {
  const fill = rarity ? RARITY_FILL[rarity] : null;
  const look = fill ? { '--fill': `linear-gradient(180deg, ${fill.from}, ${fill.to})`, '--edge': fill.ring, color: fill.icon } : null;
  return <div className={cn('cut slot relative grid place-items-center aspect-square', selected && 'slot-lit', className)} style={{ ...look, ...style }} {...props} />;
}
