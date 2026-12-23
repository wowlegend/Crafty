import { cn } from './cn.js';

/** A keyboard key, or a mouse button's icon, as the game shows one wherever it names a control. */
export function Key({ className, children, ...props }) {
  return <kbd className={cn('keycap', className)} {...props}>{children}</kbd>;
}
