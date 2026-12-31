import type { ComponentProps } from 'react';
import { cn } from './cn.ts';

// The browser's own range input, for its keys and its reader, in the game's look (index.css `.bf-slider`): `--pct` is how much of it is filled.
type SliderProps = Omit<ComponentProps<'input'>, 'type'> & { value: number | string };

export function Slider({ value, min = 0, max = 1, step, onChange, className, ...props }: SliderProps) {
  const v = Number(value);
  const lo = Number(min);
  const hi = Number(max);
  const pct = Number.isFinite(v) && hi > lo ? Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100)) : 0;
  return (
    <input
      type="range"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={onChange}
      className={cn('bf-slider', className)}
      style={{ '--pct': `${pct}%` }}
      {...props}
    />
  );
}
