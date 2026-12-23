// EndingScreen.tsx — the game is won. A picture of the island at peace, what this player did, and three ways on: stay in the
// world, live the same land again, or set out for a new one. Its own chunk (ending.ts loads it); EndingSlot.tsx mounts it.
//
// Nothing here can be lost by a stray press. The choices wake once the telling is over and the hands are still, the first
// of them and Esc both stay, and the two that leave ask again in place.
import { useCallback, useEffect, useRef, useState } from 'react';
import { m } from 'framer-motion';
import { useGameStore } from '../../store/useGameStore';
import { useT, type Line } from '../../i18n/i18n.ts';
import { mergeStrings } from '../../night/nightStrings.js';
import { mobNoun, pluralForm } from '../../game/questText.js';
import { EVENTS, emit } from '../../game/eventBus.ts';
import { savePosition } from '../../game/saveSchema.ts';
import { givenName, keptName, startWorld } from '../../game/newWorld.ts';
import { mintWorldSeed } from '../../world/worldMint.ts';
import { treasureTaken } from '../../missions/story.ts';
import { inSession, net } from '../../net/role.ts';
import { Icon, Modal } from '../primitives/index.ts';
import { EndingPicture } from './EndingPicture.tsx';
import { answered, closeEnding } from './ending.ts';
import { journeyFacts, type Fact } from './facts.ts';
import { WORDS } from './words.ts';
import './ending.css';

mergeStrings(WORDS);
export { preloadPicture } from './EndingPicture.tsx';

/** How long the telling takes, and how long the hands must be still after it before a press is a choice, ms. */
export const TELLING_MS = 3000;
export const STILL_MS = 450;
const CALM_TELLING_MS = 500;

type Way = 'again' | 'new' | 'home';
const ICONS = { stay: 'compass', again: 'replay', new: 'seed', home: 'hearth' } as const;

const isCalm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** True once the telling is over, or cut short by a press, and nothing has been pressed for a moment since. */
function useAwake(): { awake: boolean; told: boolean } {
  const [told, setTold] = useState(false);
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    const from = performance.now();
    let timer = 0;
    const settle = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(() => setAwake(true), ms); };
    const telling = window.setTimeout(() => { setTold(true); settle(STILL_MS); }, isCalm() ? CALM_TELLING_MS : TELLING_MS);
    const press = (e: Event) => {
      if (e instanceof KeyboardEvent && !['Enter', ' ', 'Escape'].includes(e.key)) return;
      // The blow that won the game is often one of many: the first second is not a wish to skip.
      if (performance.now() - from < 1000) return;
      clearTimeout(telling);
      setTold(true);
      settle(STILL_MS);
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('keydown', press, true);
    return () => { clearTimeout(timer); clearTimeout(telling); window.removeEventListener('pointerdown', press, true); window.removeEventListener('keydown', press, true); };
  }, []);
  return { awake, told };
}

const friendName = (f: NonNullable<Fact['friend']>, t: ReturnType<typeof useT>, locale: string): string =>
  ('type' in f ? mobNoun(t, locale, f.type, 1) : f.name ?? t('pup.unnamed'));

/** Past this many letters (a Chinese one is as wide as two) a name takes a line of its own on a small page. */
const LONG_NAME = 8;
const wide = (name: string): boolean => [...name].reduce((n, c) => n + (c > '\u2e80' ? 2 : 1), 0) > LONG_NAME;

function FactTile({ fact, i }: { fact: Fact; i: number }) {
  const t = useT();
  const locale = useGameStore((s) => s.locale);
  const label = `ending.fact.${fact.id}${fact.counted ? `.${pluralForm(locale, fact.n ?? 0)}` : ''}`;
  const friend = fact.friend && friendName(fact.friend, t, locale);
  return (
    <li className="ending-fact" style={{ '--i': i } as React.CSSProperties} data-fact={fact.id} data-long={friend && wide(friend) ? '' : undefined}>
      <b><Icon name={fact.icon} size={24} className="ending-fact-icon" />{friend ?? fact.n?.toLocaleString(locale)}</b>
      <span>{t(label as Line)}</span>
    </li>
  );
}

interface ChoiceProps { id: 'stay' | Way; line: Line; main?: boolean; onPick: () => void }
function Choice({ id, line, main, onPick }: ChoiceProps) {
  const t = useT();
  return (
    <button type="button" className={`cut ending-choice ${main ? 'ending-choice-main' : ''}`} onClick={onPick} data-testid={`ending-${id}`}>
      <Icon name={ICONS[id]} size={30} className="ending-choice-icon" />
      <span className="ending-choice-name">{t(`ending.${id}`)}</span>
      <span className="ending-choice-line">{t(line)}</span>
    </button>
  );
}

export function EndingScreen() {
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const [facts] = useState(() => journeyFacts(useGameStore.getState()));
  // The giant's story or, in a world won before the giant was in the game, the dragon's.
  const [tale] = useState<'treasure' | 'dragon'>(() => (treasureTaken(useGameStore.getState().missions) ? 'treasure' : 'dragon'));
  // On a friend's page the world is not theirs to leave behind or to begin again: they stay, or go home (net/session.js).
  const [visiting] = useState(() => !!net.save);
  const [keep] = useState(() => keptName(t('ending.name.won')));
  const { awake, told } = useAwake();
  const [asked, setAsked] = useState<Way | null>(null);
  const [state, setState] = useState<'here' | 'leaving' | 'failed'>('here');

  // The win's own sting, once, as the picture comes up.
  useEffect(() => { emit(EVENTS.victory); }, []);

  const stay = useCallback(() => { if (awake && state !== 'leaving') closeEnding(); }, [awake, state]);
  const back = useCallback(() => { setAsked(null); setState('here'); }, []);
  const ask = (way: Way) => { if (awake) setAsked(way); };

  const go = (way: Way) => {
    if (state === 'leaving') return;
    setState('leaving');
    // The line is drawn before the page is busy saving and gone.
    requestAnimationFrame(() => setTimeout(() => {
      if (way === 'home') {
        // What they earned is kept, or they stay; one whose own world was deleted has nothing left to keep.
        const s = useGameStore.getState();
        if (!s.saveActiveWorld(savePosition(s)) && !useGameStore.getState()._slotDeleted) { setState('failed'); return; }
        import('../../net/session.js').then((n) => n.goHome(), () => setState('failed'));
        return;
      }
      answered(); // before the world is saved and left
      const made = way === 'again'
        ? startWorld({ name: givenName() ?? t('ending.name.again'), seed: useGameStore.getState().worldSeed, keep })
        : startWorld({ name: t('ending.name.new'), seed: mintWorldSeed(), keep });
      if (!made) setState('failed');
    }, 0));
  };

  // The safe line has the focus: the first choice, and Not yet when it asks again.
  useEffect(() => {
    if (awake) root.current?.querySelector<HTMLElement>('button[data-first], [data-first] button')?.focus({ preventScroll: true });
  }, [awake, asked, state]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (asked && state !== 'leaving') back(); else if (!asked) stay();
        return;
      }
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step || !awake) return;
      e.preventDefault();
      const items = [...(root.current?.querySelectorAll('button') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      items[at < 0 ? 0 : (at + step + items.length) % items.length]?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [asked, awake, back, stay, state]);

  return (
    <m.div className="fixed inset-0 z-modal" exit={{ opacity: 0 }} transition={{ duration: 0.45 }}>
      <Modal ref={root} label={t('ending.title')} testId="ending-screen" dismissOnBackdrop={false} className="ending" data-tale={tale} data-told={told || undefined}>
        <EndingPicture tale={tale} />
        <div className="ending-shade" />
        <header className="ending-head">
          <p className="ending-kicker">{t('ending.kicker')}</p>
          <h1 className="ending-title">{t('ending.title')}</h1>
          <p className="ending-line">{t(`ending.line.${tale}`)}</p>
        </header>
        <div className="ending-foot">
          <ul className="ending-facts" aria-label={t('ending.journey')}>{facts.map((f, i) => <FactTile key={f.id} fact={f} i={i} />)}</ul>
          {asked ? (
            <section className="cut cut-slab ending-ask" data-testid="ending-ask" data-asked={asked} aria-live="polite">
              <div>
                <h2>{t(`ending.sure.${asked}`)}</h2>
                <p>{t(state === 'failed' ? (asked === 'home' ? 'ending.failed.home' : 'ending.failed') : asked === 'home' ? 'ending.sure.home.line' : 'ending.sure.line', { name: keep })}</p>
                {asked !== 'home' && inSession() && <p>{t('ending.sure.friends')}</p>}
              </div>
              {state === 'leaving' ? <p role="status" className="ending-leaving">{t('ending.leaving')}</p> : (
                <div className="ending-ask-buttons">
                  <button type="button" data-first className="btn cut btn-secondary" onClick={back} data-testid="ending-no">{t('ending.sure.no')}</button>
                  <button type="button" className="btn cut btn-primary" onClick={() => go(asked)} data-testid="ending-yes">{t(`ending.sure.yes.${asked}`)}</button>
                </div>
              )}
            </section>
          ) : (
            <nav className="ending-choices" data-first data-awake={awake || undefined} data-testid="ending-choices">
              <Choice id="stay" main line={`ending.stay.line.${tale}`} onPick={stay} />
              {visiting ? <Choice id="home" line="ending.home.line" onPick={() => ask('home')} /> : (
                <>
                  <Choice id="again" line="ending.again.line" onPick={() => ask('again')} />
                  <Choice id="new" line="ending.new.line" onPick={() => ask('new')} />
                </>
              )}
            </nav>
          )}
        </div>
      </Modal>
    </m.div>
  );
}
