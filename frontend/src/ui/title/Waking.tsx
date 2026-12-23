import { useT } from '../../i18n/i18n.ts';
import { TitleBackdrop } from './TitleBackdrop.tsx';

/** What a player who pressed Play first waits on: the title's painting, still, and one line. */
export function Waking() {
  const t = useT();
  return (
    <div className="absolute inset-0 z-50 pointer-events-none" data-testid="world-waking">
      <TitleBackdrop className="absolute inset-0 w-full h-full" />
      <p role="status" className="absolute inset-x-0 bottom-[12vh] text-center font-display text-xl text-text" style={{ textShadow: '0 2px 10px rgb(var(--ui-ink))' }}>{t('world.generating')}</p>
    </div>
  );
}
