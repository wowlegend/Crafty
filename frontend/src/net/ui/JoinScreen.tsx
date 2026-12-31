import React from 'react';
import { useT } from '../../i18n/i18n.ts';
import { mergeStrings } from '../../night/nightStrings.js';
import { Button, Icon } from '../../ui/primitives/index.ts';
import { TitleBackdrop } from '../../ui/title/TitleBackdrop.tsx';
import { Wordmark } from '../../ui/title/Wordmark.tsx';
import { toVillage } from '../invited.ts';
import { giveUp, useCoop, type Coop } from '../session.ts';
import { CardPicker } from './CardPicker.tsx';
import { COOP_STRINGS, type CoopLine } from './coopStrings.ts';
import { sayWhy } from './whyLine.ts';

mergeStrings(COOP_STRINGS);

const WAITING: Readonly<Partial<Record<Coop['status'], CoopLine>>> = { asking: 'coop.join.asking', linking: 'coop.join.linking', loading: 'coop.join.loading' };

/** What an invite opens, in front of the game: who you will be, the knock, and why it did not work when it did not. */
export function JoinScreen({ open, onJoin, onHome }: { open: boolean; onJoin: () => void; onHome: () => void }) {
  const t = useT();
  const { status, problem, waits } = useCoop();
  const waiting = status !== 'asking' ? WAITING[status] : open ? 'coop.world.asking' : waits ? 'coop.why.back' : 'coop.join.asking';
  return (
    <div className="title" data-testid="join-screen">
      <TitleBackdrop alive />
      <div className="title-shade" />
      <div className="title-stage">
        <div className="title-mark"><Wordmark className="w-full" /></div>
        <div className="title-list join-list">
          <h2 className="font-display text-3xl text-text">{t(toVillage ? 'coop.village.title' : open ? 'coop.world.title' : waits ? 'coop.holdOn' : 'coop.join.title')}</h2>
          {waiting ? (
            <>
              <p className="title-note" role="status" data-testid="join-status">{t(waiting)}</p>
              {status !== 'loading' && <Button variant="secondary" onClick={() => { giveUp(); if (waits) onHome(); }}>{t(waits ? 'coop.leave' : 'coop.join.stop')}</Button>}
            </>
          ) : (
            <>
              <p className="title-note">{open ? t(toVillage ? 'coop.village.about' : 'coop.world.about') : `${t('coop.join.about')} ${t('coop.direct')}`} <a className="hero-link" href="/privacy.html" target="_blank" rel="noreferrer">{t('hero.privacy')}</a></p>
              <CardPicker />
              {problem && <p className="title-note friends-problem" role="alert" data-testid="join-problem">{sayWhy(t, problem, open)}</p>}
              <Button variant="primary" size={null} className="title-play" onClick={onJoin} data-testid="join-knock">{t(open ? 'coop.world.go' : 'coop.join.go')}</Button>
              <button type="button" className="title-line" onClick={() => { giveUp(); onHome(); }} data-testid="join-home"><Icon name="globe" size={22} className="flex-none" /><span>{t('coop.join.home')}</span></button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
