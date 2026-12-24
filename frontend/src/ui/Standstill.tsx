import type { ReactNode } from 'react';
import { Flame } from './title/Flame.jsx';
import { Button } from './primitives/index.js';
import { cn } from './primitives/cn.js';
import { onTap } from '../input/touchTap.ts';

/** The game has stopped, and one press starts it again unless it does so by itself (no `action`): the mouse let go, the picture lost, the world saved elsewhere. The
 *  Hearth, what happened, and the button; `onPress` on the whole screen makes all of it the button. `solid` hides a world
 *  that is no longer drawn or no longer kept; `late` waits a moment before it shows, and `first` covers the title too. `children` stand under the button. */
export function Standstill({ title, text, action, onPress, onAction, solid = false, late = false, first = false, role = 'dialog', testId, actionTestId, children }: {
  title?: string; text?: string; action?: string; onPress?: () => void; onAction?: () => void; solid?: boolean; late?: boolean; first?: boolean;
  role?: 'dialog' | 'alertdialog'; testId?: string; actionTestId?: string; children?: ReactNode;
}) {
  return (
    <div role={role} aria-modal="true" aria-label={title ?? text} data-testid={testId} {...(onPress && onTap(onPress))} className={cn('standstill', solid && 'standstill-solid', late && 'standstill-late', first && 'standstill-first', onPress && 'cursor-pointer')}>
      <Flame className="standstill-fire" />
      {title && <h2>{title}</h2>}
      {text && <p>{text}</p>}
      {action && <Button size="lg" onClick={onAction} data-testid={actionTestId}>{action}</Button>}
      {children}
    </div>
  );
}
