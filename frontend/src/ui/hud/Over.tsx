// The screen that ends a stretch of play: you fell. The ending is its own (ui/ending).
import React from 'react';
import { m } from 'framer-motion';
import { useGameStore } from '../../store/useGameStore';
import { amongStrangers, worldHears } from '../../net/company.ts';
import { inCompany, me } from '../../net/players.ts';
import { EVENTS, on } from '../../game/eventBus.ts';
import { nightsSurvived } from '../../game/bloodMoon.ts';
import { useT, type Line } from '../../i18n/i18n.ts';
import { Button } from '../primitives/index.js';
import { Flame } from '../title/Flame.jsx';
import { lastFall } from '../../fight/greatFoes.ts';
import { entityName } from '../../game/creatureName.ts';
import { onTap } from '../../input/touchTap.ts';

const Run = () => {
  const t = useT();
  const s = useGameStore.getState(), { level } = s, nights = amongStrangers() ? 0 : nightsSurvived(s); // the run's own numbers, as they stood when the screen came up
  return (
    <div className="over-run">
      <span>{t('hud.levelReached', { level })}</span>
      {nights > 0 && <span>{t(nights === 1 ? 'overlay.night' : 'overlay.nights', { n: nights })}</span>}
    </div>
  );
};

/** The fire gone out: a cold flame with its last coal, and one way back, for a player whose other thumb is still on the
 *  stick they fell with (input/touchTap.ts). */
export const DeathScreen = ({ onRespawn }: { onRespawn: (lifted?: boolean) => void }) => {
  const t = useT();
  const inReach = inCompany() && worldHears('coop.lift');
  React.useEffect(() => on(EVENTS.lifted, (who) => { if (who === me().id) onRespawn(true); }), [onRespawn]);
  // Told kindly, and truly: one that has beaten them twice does hit softer (game/greatOnes.ts eased).
  const [line] = React.useState<Line>(() => (lastFall.times === 0 ? 'overlay.deathLine' : lastFall.times === 1 ? 'overlay.fellGreat' : 'overlay.fellAgain'));
  const [who] = React.useState(() => (lastFall.by ? entityName(t, lastFall.by) : null));
  return (
    <m.div className="over" data-testid="death-screen" role="alertdialog" aria-label={t('overlay.death')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5 }}>
      <div className="over-fire" aria-hidden>
        <div className="fire">
          <svg viewBox="0 0 40 60" className="fire-cold"><path fill="rgb(var(--ui-ink) / 0.8)" stroke="rgb(var(--ui-line-raise))" strokeWidth="1.2" d="M20 0 L25 13 L32 9 L33 24 L39 32 L36 48 L28 60 H12 L4 49 L1 33 L8 22 L9 10 L15 16Z" /></svg>
          <div className="fire-lit" style={{ clipPath: 'inset(76% -20% 0 -20%)' }}><Flame /></div>
        </div>
      </div>
      <h1>{t('overlay.death')}</h1>
      {who && <p className="over-by" data-testid="death-by">{t('overlay.fellBy', { who })}</p>}
      <p>{t(line)}</p>
      {inReach && <p data-testid="death-lie">{t('coop.lie')}</p>}
      <Run />
      <Button variant="primary" {...onTap(() => onRespawn())} data-testid="death-respawn">{t('ui.respawn')}</Button>
    </m.div>
  );
};
