import { useEffect } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import { useT } from '../i18n/i18n.ts';
import { emit, EVENTS } from '../game/eventBus.ts';
import { Icon } from './primitives/index.ts';
import { useSurfaceProps } from './primitives/Modal.tsx';
import { Sparks } from './title/Flame.tsx';

/** The game is beaten: dawn comes up over the player's own land, with what it took to get here and where to go next. A
 *  choice with no handler is not drawn. */
export function VictoryScreen({ onKeepExploring, onPlayAgain, onNewWorld }: { onKeepExploring?: () => void; onPlayAgain?: () => void; onNewWorld?: () => void;
  /** The way out if its chunk never comes (ui/panels/lazyPanels.ts PanelBoundary). */
  onClose?: () => void }) {
  const t = useT();
  const surface = useSurfaceProps();
  // The climax's sting, once, as the screen comes up. The sound layer plays it from the bus.
  useEffect(() => { emit(EVENTS.victory); }, []);
  // Read once: nothing behind this screen moves on while it is up.
  const { level, nightCount, questState } = useGameStore.getState();
  const kills = questState?.stats?.kills;
  const deeds = ([['victory.level', level], ['victory.nights', nightCount], ['victory.foes', kills]] as const).filter(([, n]) => (n ?? 0) > 0);
  const choices = ([
    [onKeepExploring, 'wander', 'ui.keepExploring', 'victory.keep.what', 'victory-keep-exploring'],
    [onPlayAgain, 'replay', 'victory.again', 'victory.again.what', 'victory-play-again'],
    [onNewWorld, 'globe', 'menu.newWorld', 'victory.new.what', 'victory-new-world'],
  ] as const).filter(([go]) => go);
  return (
    <div role="dialog" {...surface} aria-label={t('victory.title')} data-testid="victory-overlay" className="victory">
      <div className="victory-sun" aria-hidden />
      <Sparks n={26} rise={620} spread={420} className="victory-sparks" />
      <div className="victory-body">
        <div className="victory-mark" aria-hidden><Icon name="laurel" size={150} /><Icon name="crown" size={56} className="victory-crown" /></div>
        <h1>{t('victory.title')}</h1>
        <p>{t('overlay.victoryLine')}</p>
        <dl>{deeds.map(([key, n]) => <div key={key}><dd>{n}</dd><dt>{t(key)}</dt></div>)}</dl>
        <div className="victory-choices">
          {choices.map(([go, icon, name, what, id], i) => (
            <button key={id} type="button" className="cut lit-row victory-choice" autoFocus={i === 0} data-testid={id} onClick={go}>
              <Icon name={icon} size={38} /><b>{t(name)}</b><small>{t(what)}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
