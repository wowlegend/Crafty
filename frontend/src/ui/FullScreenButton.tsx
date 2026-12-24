import { useT } from '../i18n/i18n.ts';
import { canFill, setFull, useIsFull } from '../input/fullScreen.ts';
import { Icon } from './primitives/index.ts';

/** Into the whole screen and out of it, where the browser gives one (input/fullScreen.ts). It keeps no focus: Space and
 *  Enter are the game's. */
export function FullScreenButton({ className }: { className: string }) {
  const t = useT();
  const full = useIsFull();
  if (!canFill()) return null;
  const name = t(full ? 'full.leave' : 'full.enter');
  return (
    <button type="button" className={className} aria-label={name} title={name} data-testid="full-screen" onClick={(e) => { e.currentTarget.blur(); setFull(!full); }}>
      <Icon name={full ? 'unfill' : 'fill'} size={20} />
    </button>
  );
}
