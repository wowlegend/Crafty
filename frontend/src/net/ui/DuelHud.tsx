// DuelHud.jsx — the friendly battle on screen (net/duel.js): the asking, each fighter's battle hearts and rounds, the count,
// and who won.
import React, { useEffect, useState, type ReactNode } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { Icon } from '../../ui/primitives/index.ts';
import { Gem } from './CardPicker.tsx';
import { Asks } from './Asks.tsx';
import { colourHex, nameText } from '../names.ts';
import { act, worldHears } from '../role.ts';
import { me } from '../players.ts';
import { GameMethods } from '../../GameMethods.ts';
import { currentPlay, useCoop } from '../session.ts';
import { mayDuel, nearby } from '../duelRun.ts';
import { COUNT_MS, WINS, isOut, type Duel } from '../duel.ts';
import type { PlayerId } from '../messages.ts';

/** Ask the friends beside this player for a battle, or say why not. */
export function askForDuel() {
  const s = useGameStore.getState();
  const near = nearby(me(), currentPlay()?.friends ?? []);
  if (!worldHears('duel')) s.addNotification?.('coop.duel.notHere', 'info');
  else if (!near.length) s.addNotification?.('coop.duel.nobody', 'info');
  else if (!mayDuel(s, me())) s.addNotification?.('coop.duel.busy', 'info');
  else act('duel.ask', null, me());
}
export const answerDuel = (yes: boolean) => act('duel.answer', yes, me());

/** Whether this player is being asked now. */
export const askedToDuel = (d: Duel | null) => d?.phase === 'ask' && d.asked.includes(me().id);

export function DuelHud({ keys }: { keys: boolean }) {
  const t = useT();
  const d = useGameStore((s) => s.duel);
  const locale = useGameStore((s) => s.locale);
  const { friends, card } = useCoop();
  const [met] = useState(() => new Map<PlayerId, (typeof friends)[number]>()); // whoever wins and goes home at once is named still
  for (const f of friends) met.set(f.id, f);
  const [, beat] = useState(0);
  const live = !!d;
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(() => beat((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, [live]);
  if (!d) return null;

  const self = me();
  const who = (id: PlayerId) => (id === self.id ? card : met.get(id)) ?? card;
  const name = (id: PlayerId) => nameText(who(id).name, locale);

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
  const out = d.phase === 'fight' && fighting && isOut(d, { x: self.x, z: self.z, aboard: !!GameMethods.ship?.bears(self) });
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
      {out && <Banner small>{t(d.aboard ? 'coop.duel.deck' : 'coop.duel.back')}</Banner>}
      {d.phase === 'over' && <Banner crown={d.won !== null}>{d.off ? t('coop.duel.off') : d.won === null ? t('coop.duel.none') : t('coop.duel.won', { name: name(d.won) })}</Banner>}
    </>
  );
}

function Banner({ children, big = null, small = false, crown = false }: { children: ReactNode; big?: number | null; small?: boolean; crown?: boolean }) {
  return (
    <div className="duel-say" data-small={small ? '' : undefined} data-testid="duel-banner">
      {crown && <Icon name="crown" size={64} />}
      <span>{children}</span>
      {big !== null && <span key={big} className="duel-count">{big}</span>}
    </div>
  );
}
