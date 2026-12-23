// DuelHud.jsx — the friendly battle on screen (net/duel.js): the asking, each fighter's battle hearts and rounds, the count,
// and who won.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { useT } from '../../i18n/i18n.js';
import { Icon } from '../../ui/primitives/index.js';
import { Gem } from './CardPicker.jsx';
import { Asks } from './Asks.jsx';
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

export function DuelHud({ keys }) {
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

  if (d.phase === 'ask') {
    if (d.by === self.id) return <Banner small>{t('coop.duel.waiting')}</Banner>;
    if (!askedToDuel(d)) return null;
    return (
      <Asks testId="duel-ask" keys={keys} icon="sword" line={t('coop.duel.ask', { name: name(d.by) })} about={t('coop.duel.about')}
        yes={t('coop.duel.yes')} no={t('coop.duel.no')} onYes={() => answerDuel(true)} onNo={() => answerDuel(false)} />
    );
  }

  const age = currentPlay()?.duel.age() ?? 0;
  const count = Math.ceil((COUNT_MS - age) / 1000);
  const fighting = d.in.includes(self.id);
  const out = d.phase === 'fight' && fighting && Math.hypot(self.x - d.at[0], self.z - d.at[2]) > RING_M;
  return (
    <>
      <div className="duel" data-testid="duel-score">
        {d.in.map((id) => (
          <div key={id} className="duel-side" style={{ '--who': colourHex(who(id).colour) }}>
            <div className="duel-name halo">
              <Gem colour={who(id).colour} /><b>{name(id)}</b>
              <span className="duel-won">{Array.from({ length: WINS }, (_, i) => <i key={i} data-won={i < d.wins[id] ? '' : undefined} />)}</span>
            </div>
            <div className="duel-line"><div style={{ width: `${Math.max(0, d.hearts[id])}%` }} /></div>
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
    <div className="duel-say" data-small={small ? '' : undefined} data-testid="duel-banner">
      {crown && <Icon name="crown" size={64} />}
      <span>{children}</span>
      {big !== null && <span key={big} className="duel-count">{big}</span>}
    </div>
  );
}
