import type { ComponentProps } from 'react';
import { cn } from './cn.ts';

// A slab of the interface's night stone: `raise` stands over the world, `base` is a part of one, `inset` a hollow cut into one. What it is filled
// with is the shape's (`--fill`, theme/firelight.css): a background on the element shows square behind its cut corners.
const VARIANTS = { base: 'cut-slab', raise: 'cut-slab shadow-elev-xl', inset: 'cut-inset' };

export const Panel = ({ variant = 'base', className, ...props }: ComponentProps<'div'> & { variant?: keyof typeof VARIANTS }) =>
  <div className={cn('cut font-body text-text', VARIANTS[variant], className)} {...props} />;
