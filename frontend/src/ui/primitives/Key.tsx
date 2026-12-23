import type { ComponentProps } from 'react';
import { cn } from './cn.ts';

/** A keyboard key, or a mouse button's icon, as the game shows one wherever it names a control. */
export function Key({ className, children, ...props }: ComponentProps<'kbd'>) {
  return <kbd className={cn('keycap', className)} {...props}>{children}</kbd>;
}
