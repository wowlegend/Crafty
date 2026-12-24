import { useT } from '../i18n/i18n.ts';
import { canFill, fromIcon, setFull, useIsFull } from '../input/fullScreen.ts';
import { Icon } from './primitives/index.ts';

/** Into the whole screen and out of it, where the browser gives one (input/fullScreen.ts). It keeps no focus: Space and
 *  Enter are the game's. */
export function FullScreenButton({ className }: { className: string }) {
  const t = useT();
  const full = useIsFull();
  if (!canFill() || fromIcon()) return null; // from the icon there is nothing to put away
  const name = t(full ? 'full.leave' : 'full.enter');
  return (
    <button type="button" className={className} aria-label={name} title={name} data-testid="full-screen" onClick={(e) => { e.currentTarget.blur(); setFull(!full); }}>
      <Icon name={full ? 'unfill' : 'fill'} size={20} />
    </button>
  );
}
