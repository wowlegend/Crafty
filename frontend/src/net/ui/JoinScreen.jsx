import React from 'react';
import { useT } from '../../i18n/i18n.js';
import { mergeStrings } from '../../night/nightStrings.js';
import { Button, Icon } from '../../ui/primitives/index.js';
import { TitleBackdrop } from '../../ui/title/TitleBackdrop.jsx';
import { Wordmark } from '../../ui/title/Wordmark.jsx';
import { giveUp, useCoop } from '../session.js';
import { CardPicker } from './CardPicker.jsx';
import { COOP_STRINGS } from './coopStrings.js';

mergeStrings(COOP_STRINGS);

const WAITING = { asking: 'coop.join.asking', linking: 'coop.join.linking', loading: 'coop.join.loading' };

/** What an invite opens, in front of the game: who you will be, the knock, and why it did not work when it did not. */
export function JoinScreen({ onJoin, onHome }) {
  const t = useT();
  const { status, problem } = useCoop();
  const waiting = WAITING[status];
  return (
    <div className="title" data-testid="join-screen">
      <TitleBackdrop className="title-paint" />
      <div className="title-shade" />
      <div className="title-stage">
        <div className="title-mark"><Wordmark className="w-full" /></div>
        <div className="title-list" style={{ gap: 14, minHeight: 0, maxHeight: '100%', overflowY: 'auto' }}>
          <h2 className="font-display text-3xl text-text">{t('coop.join.title')}</h2>
          {waiting ? (
            <>
              <p className="title-note" role="status" data-testid="join-status">{t(waiting)}</p>
              {status !== 'loading' && <Button variant="secondary" onClick={giveUp}>{t('coop.join.stop')}</Button>}
            </>
          ) : (
            <>
              <p className="title-note">{t('coop.join.about')} {t('coop.direct')}</p>
              <CardPicker />
              {problem && <p className="title-note font-semibold" style={{ color: 'rgb(var(--ui-warn))' }} role="alert" data-testid="join-problem">{t(`coop.why.${problem}`)}</p>}
              <Button variant="primary" size={null} className="title-play" onClick={onJoin} data-testid="join-knock">{t('coop.join.go')}</Button>
              <button type="button" className="title-line" onClick={onHome} data-testid="join-home"><Icon name="globe" size={22} className="flex-none" /><span>{t('coop.join.home')}</span></button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
