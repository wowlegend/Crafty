// DuelHud.jsx — the friendly battle on screen (net/duel.js): the asking, each fighter's battle hearts and rounds, the count,
// and who won.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useT } from '../../i18n/i18n.js';
import { Button } from '../../ui/primitives/index.js';
import { Icon } from '../../ui/primitives/Icon.jsx';
import { ON_WORLD_TEXT } from '../../ui/onWorldText.js';
import { isTouchDevice } from '../../input/touchDevice.ts';
import { colourHex, nameText } from '../names.js';
import { act } from '../role.js';
import { me } from '../players.js';
import { currentPlay, useCoop } from '../session.js';
import { mayDuel, nearby } from '../duelRun.js';
import { COUNT_MS, RING_M, WINS } from '../duel.js';

/** Ask the friends beside this player for a battle, or say why not. */
export function askForDuel() {
  const s = useGameStore.getState();
  const near = nearby(me(), currentPlay()?.friends ?? []);
  if (!near.length) s.addNotification?.('coop.duel.nobody', 'info');
  else if (!mayDuel(s)) s.addNotification?.('coop.duel.busy', 'info');
  else act('duel.ask', null, me());
}
export const answerDuel = (yes) => act('duel.answer', yes, me());

/** Whether this player is being asked now. */
export const askedToDuel = (d) => d?.phase === 'ask' && d.asked.includes(me().id);

export function DuelHud() {
  const t = useT();
  const d = useGameStore((s) => s.duel);
  const locale = useGameStore((s) => s.locale);
  const { friends, card } = useCoop();
  const [, beat] = useState(0);
  const live = !!d;
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(() => beat((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, [live]);
  if (!d) return null;

  const self = me();
  const who = (id) => (id === self.id ? card : friends.find((f) => f.id === id)) ?? card;
  const name = (id) => nameText(who(id).name, locale);
  const touch = isTouchDevice();

  if (d.phase === 'ask') {
    if (d.by === self.id) return <Banner small>{t('coop.duel.waiting')}</Banner>;
    if (!askedToDuel(d)) return null;
    return (
      <div className="absolute inset-x-0 top-40 z-40 flex justify-center" data-testid="duel-ask">
        <div className="flex flex-col items-center gap-2 rounded-lg border-chrome border-accent bg-panel px-5 py-3 text-text">
          <span className="flex items-center gap-2 font-display text-lg"><Icon name="sword" size={22} />{t('coop.duel.ask', { name: name(d.by) })}</span>
          <span className="text-sm text-text-muted">{t('coop.duel.about')}</span>
          <div className="flex gap-3">
            <Button size="sm" onClick={() => answerDuel(true)}>{!touch && '[O] '}{t('coop.duel.yes')}</Button>
            <Button size="sm" variant="secondary" onClick={() => answerDuel(false)}>{!touch && '[P] '}{t('coop.duel.no')}</Button>
          </div>
        </div>
      </div>
    );
  }

  const age = currentPlay()?.duel.age() ?? 0;
  const count = Math.ceil((COUNT_MS - age) / 1000);
  const fighting = d.in.includes(self.id);
  const out = d.phase === 'fight' && fighting && Math.hypot(self.x - d.at[0], self.z - d.at[2]) > RING_M;
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-24 z-30 flex justify-center gap-6" data-testid="duel-score">
        {d.in.map((id) => (
          <div key={id} className="w-44">
            <div className="flex items-center gap-2 text-sm font-semibold text-text" style={ON_WORLD_TEXT}>
              <span className="truncate">{name(id)}</span>
              <span className="ml-auto flex gap-1">
                {Array.from({ length: WINS }, (_, i) => <span key={i} className="h-3 w-3 rotate-45 border-2 border-ink" style={{ background: i < d.wins[id] ? colourHex(who(id).colour) : 'transparent' }} />)}
              </span>
            </div>
            <div className="mt-1 h-3.5 overflow-hidden rounded-sm border-2 border-ink bg-track">
              <div className="h-full transition-[width] duration-150" style={{ width: `${Math.max(0, d.hearts[id])}%`, background: colourHex(who(id).colour) }} />
            </div>
          </div>
        ))}
      </div>
      {d.phase === 'count' && (
        <Banner big={count > 0 && count <= 3 ? count : null}>
          {d.n > 1 ? (d.won === null ? t('coop.duel.level') : t('coop.duel.took', { name: name(d.won) })) : t('coop.duel.round', { n: d.n })}
        </Banner>
      )}
      {d.phase === 'fight' && age < 900 && <Banner>{t('coop.duel.go')}</Banner>}
      {out && <Banner small>{t('coop.duel.back')}</Banner>}
      {d.phase === 'over' && <Banner crown={d.won !== null}>{d.won === null ? t('coop.duel.none') : t('coop.duel.won', { name: name(d.won) })}</Banner>}
    </>
  );
}

function Banner({ children, big = null, small = false, crown = false }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-44 z-30 flex flex-col items-center text-center font-display text-text" style={ON_WORLD_TEXT} data-testid="duel-banner">
      {crown && <Icon name="crown" size={56} className="text-accent" />}
      <span className={small ? 'text-xl' : 'text-4xl'}>{children}</span>
      {big !== null && <span key={big} className="text-7xl text-accent">{big}</span>}
    </div>
  );
}
