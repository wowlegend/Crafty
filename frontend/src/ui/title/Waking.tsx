import { useLayoutEffect } from 'react';
import { useGameStore } from '../../store/useGameStore.tsx';
import { useT } from '../../i18n/i18n.ts';
import { TitleBackdrop } from './TitleBackdrop.tsx';
import { filmCovers, useRecorded } from '../../night/recorded/recorded.ts';

/** What a player who pressed Play first waits on: the title's picture and one line. The world stands still under it. */
export function Waking() {
  const t = useT(), covered = useRecorded(filmCovers);
  useLayoutEffect(() => {
    useGameStore.setState({ worldWaking: true });
    return () => useGameStore.setState({ worldWaking: false });
  }, []);
  return (
    <div className="absolute inset-0 z-50 pointer-events-none" data-testid="world-waking">
      {!covered && <><TitleBackdrop />
      <div className="absolute inset-x-0 bottom-0 h-[38vh] bg-gradient-to-t from-ink/80 to-transparent" />
      <p role="status" className="absolute inset-x-0 bottom-[12vh] text-center font-display text-xl text-text" style={{ textShadow: '0 2px 10px rgb(var(--ui-ink))' }}>{t('world.generating')}</p></>}
    </div>
  );
}
