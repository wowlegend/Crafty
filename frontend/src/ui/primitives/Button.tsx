import type { ComponentProps } from 'react';
import { cn } from './cn.ts';

// The button. Primary is a bar of ember, one to a screen; secondary is night stone that catches the light when you reach
// it; ghost has no body until then. The look is theme/firelight.css `.btn`; here are only its names and sizes.
const VARIANTS = { primary: 'btn-primary', secondary: 'btn-secondary', ghost: 'btn-ghost', danger: 'btn-danger' };

// `icon` is a square the caller sizes with w-/h-. `size={null}` leaves gap, type size and padding to className.
const SIZES = {
  sm: 'gap-1.5 text-sm px-3 py-1.5',
  md: 'gap-2 text-base px-4 py-2',
  lg: 'gap-2.5 text-lg px-7 py-3',
  icon: 'p-0',
};

// `text` names a text colour in place of the variant's: `.btn` sets its colour in the components layer, so it wins.
// `resting` is a moment's `disabled` (ui/menu/useRest.ts) that keeps the focus, so a controller's ring stays where it was.
type ButtonProps = ComponentProps<'button'> & { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES | null; text?: string; resting?: boolean };

export function Button({ variant = 'primary', size = 'md', text, className, type = 'button', resting = false, ...props }: ButtonProps) {
  return <button type={type} className={cn('btn cut', VARIANTS[variant] ?? VARIANTS.primary, size && SIZES[size], text, resting && 'btn-resting', className)} {...props} {...(resting && { 'aria-disabled': true, onClick: undefined })} />;
}
