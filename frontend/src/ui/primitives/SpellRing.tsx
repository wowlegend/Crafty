import type { ComponentProps } from 'react';
import { cn } from './cn.ts';
import { Key } from './Key.tsx';

// A spell's round: the spell's colour round a dark coin, the loaded one glowing. An optional key sits at its foot.
type SpellRingProps = ComponentProps<'div'> & { spell?: string; active?: boolean; keyLabel?: string | null; size?: number };

export function SpellRing({ spell = 'fire', active = false, keyLabel, size = 56, className, children, ...props }: SpellRingProps) {
  return (
    <div className={cn('spell-ring relative grid place-items-center rounded-full', active && 'spell-ring-lit', className)}
      style={{ width: size, height: size, '--spell': `var(--ui-spell-${spell})` }} {...props}>
      {children}
      {keyLabel && <Key className="absolute -bottom-1.5 left-1/2 -translate-x-1/2">{keyLabel}</Key>}
    </div>
  );
}
