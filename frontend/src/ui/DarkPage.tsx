// DarkPage.tsx: how deep the night goes (game/dark.ts), chosen at the Hearth by day. A shaft with a lantern on a rope: the player lets it down a step at a time, and
// each step is one plain rule more. What is picked holds at once, so there is nothing to confirm; the big button calls the night there and then.
import { memo, useEffect, useRef, useState } from 'react';
import { Button, Icon, Modal, Panel } from './primitives/index.ts';
import { useT, type Line } from '../i18n/i18n.ts';
import './crates/armsStrings.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { leavesAt, MARK_EVERY, paysAt, prizeOf, RULES, STEPS } from '../game/dark.ts';
import { act, inSession, leadsWorld } from '../net/role.ts';
import type { GameState } from '../store/gameState.ts';
import './dark.css';

/** The night can be called from here by who is alone: friends may be anywhere. */
const canCall = (s: GameState) => s.isDay && !s.dawnRush && leadsWorld() && !inSession();
const RUNGS = Array.from({ length: STEPS + 1 }, (_, i) => i);

export const DarkPage = memo(({ onClose }: { onClose: () => void }) => {
  const t = useT();
  const dark = useGameStore((s) => s.dark), called = useGameStore((s) => s.lordViews?.called), rests = useGameStore(canCall), day = useGameStore((s) => s.isDay);
  // One may look at a step that is not open yet; the lantern stays where it is.
  const [at, setAt] = useState(dark.step);
  useEffect(() => { setAt(dark.step); }, [dark.step]); // a friend's pick too
  const open = at <= dark.open, held = dark.held.includes(at);
  const go = (n: number) => {
    const next = Math.min(STEPS, Math.max(0, n));
    if (next === at) return;
    setAt(next);
    useGameStore.getState().playSpatialSound?.('parchment', [0, 0, 0], 0.6, 100);
    if (day && next <= dark.open) act('night.dark', { step: next });
  };
  const rung = useRef<HTMLButtonElement>(null);
  useEffect(() => { rung.current?.scrollIntoView?.({ block: 'nearest' }); }, [at]);
  const who = called?.(t), rule = at > 0 ? RULES[at - 1][0] : null, prize = prizeOf(at), { least } = leavesAt(at);
  return (
    <Modal testId="dark-page" label={t('dark.title')} className="fixed inset-0 bg-ink/75 grid place-items-center z-50 select-none animate-fade-in" onClose={onClose}>
      <Panel variant="raise" className="dark-page" onClick={(e: React.MouseEvent) => e.stopPropagation()}
        onKeyDown={(e: React.KeyboardEvent) => { const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (by) { e.preventDefault(); e.stopPropagation(); go(at + by); } }}>
        <div className="deep-shaft" aria-hidden style={{ '--at': at / STEPS } as React.CSSProperties}>
          <i className="deep-rope" /><i className="deep-lamp" />
          {RUNGS.map((n) => (
            <button key={n} ref={n === at ? rung : undefined} type="button" tabIndex={-1} className="deep-rung" data-open={n <= dark.open || undefined} data-held={dark.held.includes(n) || undefined} data-at={n === at || undefined}
              data-mark={(n > 0 && n % MARK_EVERY === 0) || undefined} data-n={n} onClick={() => go(n)}>
              {n > 0 && n % MARK_EVERY === 0 && <><span>{n}</span><Icon name="ember" size={18} className={`deep-flame deep-flame-${n / MARK_EVERY}`} /></>}
            </button>
          ))}
        </div>
        <div className="deep-says">
          <header>
            <h2>{t('dark.title')}</h2>
            <Button variant="ghost" size="icon" text="text-text-muted" aria-label={t('ui.close')} data-testid="dark-close" onClick={onClose} className="w-11 h-11 flex-none"><Icon name="close" size={18} /></Button>
          </header>
          {who && <p className="deep-who">{t('lord.tonight')}: <b>{who}</b></p>}
          <div className="deep-step" aria-live="polite" data-testid="dark-step" data-step={at}>
            <Button variant="secondary" size="icon" className="w-12 h-12 flex-none" aria-label={t('dark.shallower')} data-testid="dark-up" disabled={at === 0} onClick={() => go(at - 1)}><Icon name="chevron" size={22} className="-rotate-90" /></Button>
            <div><b>{at ? t('dark.step', { n: at }) : t('dark.flat')}</b><p key={at}>{t(rule ? `dark.rule.${rule}` as Line : 'dark.none')}</p></div>
            <Button variant="secondary" size="icon" className="w-12 h-12 flex-none" aria-label={t('dark.deeper')} data-testid="dark-down" disabled={at === STEPS} onClick={() => go(at + 1)}><Icon name="chevron" size={22} className="rotate-90" /></Button>
          </div>
          {at === 0 && <p className="deep-why">{t('dark.why')}</p>}
          {!open ? <p className="deep-shut" data-testid="dark-shut">{dark.open === 0 ? t('dark.shut.first') : t('dark.shut', { n: dark.open })}</p> : (
            <>
              {at > 0 && <p className="deep-pays"><Icon name="coins" size={18} />{t('dark.pays', { n: Math.round((paysAt(at) - 1) * 100) })}</p>}
              {at > 0 && <p className="deep-pays"><Icon name="chest-open" size={18} />{t(least ? 'dark.leaves.least' : 'dark.leaves', { n: at, rarity: least ? t(`rarity.${least}`).toLowerCase() : '' })}</p>}
              {at > 0 && <p className="deep-pays" data-held={held || undefined}><Icon name={held ? 'check' : 'sword'} size={18} />{held ? t('dark.held') : t(at % MARK_EVERY ? 'dark.pays.first' : 'dark.pays.mark', { n: at, rarity: t(`rarity.${prize}`).toLowerCase() })}</p>}
            </>
          )}
          {day && dark.open > at + 1 && <Button variant="secondary" data-testid="dark-deepest" className="self-start" onClick={() => go(dark.open)}><Icon name="chevron" size={18} className="rotate-90" />{t('dark.down', { n: dark.open })}</Button>}
          {at > 1 && <ul className="deep-more scroll">{RULES.slice(0, at - 1).map(([id]) => <li key={id}>{t(`dark.rule.${id}` as Line)}</li>).reverse()}</ul>}
          <footer>
            {!day ? <small>{t('dark.late')}</small> : <small>{t('dark.any')}</small>}
            {rests && <Button data-testid="dark-call" disabled={!open} onClick={() => { onClose(); useGameStore.getState().startDuskRush?.(); }}><Icon name="moon" size={18} />{t('dark.call')}</Button>}
          </footer>
        </div>
      </Panel>
    </Modal>
  );
});
DarkPage.displayName = 'DarkPage';
