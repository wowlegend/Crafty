import type { ComponentProps } from 'react';
import { cn } from './cn.ts';

type ToggleProps = Omit<ComponentProps<'button'>, 'onChange'> & { on: boolean | null | undefined; onChange: (on: boolean) => void; label: string };

/** An on/off switch: a coal in a groove, cold at the left and burning at the right. */
export function Toggle({ on, onChange, label, className, ...props }: ToggleProps) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} onClick={() => onChange(!on)} className={cn('toggle', className)} {...props}>
      <span className="toggle-coal" />
    </button>
  );
}
