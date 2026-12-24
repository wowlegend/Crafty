import type { ComponentProps } from 'react';
import { cn } from './cn.ts';
import { Icon, type IconName } from './Icon.tsx';
import { Pad } from './Pad.tsx';
import { padForKey, usePad, type PadButton } from '../../input/pad.ts';

const MOUSE: Record<string, IconName | undefined> = { LMB: 'mouse-left', RMB: 'mouse-right' };

/** A control as the game shows one wherever it names it: a key, a mouse with its button lit, or, while a controller is in
 *  hand, the controller's own button or buttons (`pad` where a menu uses another than play does). */
export function Key({ className, children, pad, ...props }: ComponentProps<'kbd'> & { pad?: PadButton }) {
  const maker = usePad();
  const name = typeof children === 'string' ? children : '';
  const press = pad ? [pad] : padForKey(name);
  if (maker && press?.length === 1) return <Pad button={press[0] as PadButton} maker={maker} className={className} />;
  if (maker && press) return <span className={cn('pad-press', className)}>{press.map((b, i) => (b === '+' || b === '\u2192' ? <i key={i}>{b}</i> : <Pad key={i} button={b} maker={maker} />))}</span>;
  const mouse = MOUSE[name];
  if (mouse) return <Icon name={mouse} size={26} className={className} />;
  return <kbd className={cn('keycap', className)} {...props}>{children}</kbd>;
}
