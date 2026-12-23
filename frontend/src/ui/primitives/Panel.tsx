import type { ComponentProps } from 'react';
import { cn } from './cn.ts';

// A slab of the interface's night stone. `raise` is a slab standing over the world, `base` a part of one, `inset` a hollow
// cut into one. `bg`, `text` and `shadow` replace a default by name, since a same-property class in className would not
// reliably win.
const VARIANTS = {
  base: { bg: 'cut-slab', shadow: '' },
  raise: { bg: 'cut-slab', shadow: 'shadow-elev-xl' },
  inset: { bg: 'cut-inset', shadow: '' },
};

type PanelProps = ComponentProps<'div'> & { variant?: keyof typeof VARIANTS; bg?: string; text?: string; shadow?: string };

export function Panel({ variant = 'base', bg, text = 'text-text', shadow, className, ...props }: PanelProps) {
  const v = VARIANTS[variant] ?? VARIANTS.base;
  return <div className={cn('cut font-body', v.bg, bg, text, shadow ?? v.shadow, className)} {...props} />;
}
