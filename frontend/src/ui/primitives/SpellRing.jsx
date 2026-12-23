import { forwardRef } from 'react';
import { cn } from './cn.js';
import { Key } from './Key.jsx';

// A spell's round: the spell's colour round a dark coin, the loaded one glowing. An optional key sits at its foot.
export const SpellRing = forwardRef(function SpellRing(
  { spell = 'fire', active = false, keyLabel, size = 56, className, children, ...props }, ref) {
  return (
    <div ref={ref} className={cn('spell-ring relative grid place-items-center rounded-full', active && 'spell-ring-lit', className)}
      style={{ width: size, height: size, '--spell': `var(--ui-spell-${spell})` }} {...props}>
      {children}
      {keyLabel && <Key className="absolute -bottom-1.5 left-1/2 -translate-x-1/2">{keyLabel}</Key>}
    </div>
  );
});
