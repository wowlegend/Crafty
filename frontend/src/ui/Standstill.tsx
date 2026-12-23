import { Flame } from './title/Flame.tsx';
import { Button } from './primitives/index.ts';
import { cn } from './primitives/cn.ts';

/** The game has stopped and one press starts it again: the mouse let go, the picture lost, the world saved elsewhere. The
 *  Hearth, what happened, and the button; `onPress` on the whole screen makes all of it the button. `solid` hides a world
 *  that is no longer drawn or no longer kept. */
export function Standstill({ title, text, action, onPress, onAction, solid = false, role = 'dialog', testId, actionTestId }: {
  title?: string; text?: string; action: string; onPress?: () => void; onAction?: () => void; solid?: boolean;
  role?: 'dialog' | 'alertdialog'; testId?: string; actionTestId?: string;
}) {
  return (
    <div role={role} aria-modal="true" aria-label={title ?? text} data-testid={testId} onClick={onPress} className={cn('standstill', solid && 'standstill-solid', onPress && 'cursor-pointer')}>
      <Flame className="standstill-fire" />
      {title && <h2>{title}</h2>}
      {text && <p>{text}</p>}
      <Button size="lg" onClick={onAction} data-testid={actionTestId}>{action}</Button>
    </div>
  );
}
