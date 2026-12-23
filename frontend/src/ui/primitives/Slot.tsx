import type { ComponentProps } from 'react';
import { cn } from './cn.ts';
import { RARITY_FILL } from '../../theme/tokens.js';

// A place that holds one thing: a hotbar slot, a bag tile, a worn piece. Empty it is a hollow; full, its rarity colours
// the stone and the icon (inherited through currentColor); selected, the fire is under it.
// `display` replaces the grid default by name, since a display class in className would not reliably win.
type SlotProps = ComponentProps<'div'> & { rarity?: keyof typeof RARITY_FILL | null; gear?: boolean; selected?: boolean; display?: string };

export function Slot({ rarity, gear, selected = false, display = 'grid', className, style, children, ...props }: SlotProps) {
  const fill = gear ? RARITY_FILL.gear : rarity ? RARITY_FILL[rarity] : null;
  const look = fill ? { '--fill': `linear-gradient(180deg, ${fill.from}, ${fill.to})`, '--edge': fill.ring, color: fill.icon } : null;
  return (
    <div className={cn('cut slot relative', display, 'place-items-center aspect-square', selected && 'slot-lit', className)}
      style={look || style ? { ...look, ...style } : undefined} {...props}>
      {children}
    </div>
  );
}
