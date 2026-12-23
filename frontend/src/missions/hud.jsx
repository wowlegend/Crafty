// hud.jsx — what the missions say on screen: the card for a moment (a power won, a guardian up) and the next step, which
// leads the quest tracker's line while the player is on a mission's ground. Both mount through the boot chunk's slots.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { Icon, Panel } from '../ui/primitives/index.js';
import { isTouchDevice } from '../input/touchDevice.js';
import { talk } from '../input/talk.js';
import { missionRuns } from './live.js';

const CARD_MS = 9000;

export function MissionCard() {
  const t = useT();
  const shown = useGameStore((s) => s.missionCard);
  useEffect(() => {
    if (!shown) return undefined;
    const id = setTimeout(() => {
      if (useGameStore.getState().missionCard === shown) useGameStore.setState({ missionCard: null });
    }, CARD_MS);
    return () => clearTimeout(id);
  }, [shown]);
  if (!shown) return null;
  return (
    <div data-testid="mission-card" data-mission-card={shown.id}
      className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-30" style={{ bottom: 136, width: 420, maxWidth: '92vw' }}>
      <Panel variant="raise" className="px-4 py-3 text-center">
        <div className="font-display uppercase tracking-wide text-accent text-base">{t(shown.id)}</div>
        <div className="mt-1 text-text text-sm leading-snug">{t(`${shown.id}.text`)}</div>
      </Panel>
    </div>
  );
}

/** The mission's title and its next step. The step can turn on a dug wall, which is no store key of its own, so it is
 *  asked again when the blocks change. */
export function MissionObjective() {
  const t = useT();
  const id = useGameStore((s) => s.missionHere);
  const key = useGameStore((s) => (s.missionHere && s.worldBlocks ? missionRuns()?.[s.missionHere]?.goal() : null));
  const [kept] = useState(() => ({ key: null }));
  if (key) kept.key = key;
  const line = key || kept.key;
  if (!id || !line) return null;
  return (
    <span data-testid="mission-objective" data-mission-goal={line} className="min-w-0 text-xs leading-snug">
      <span className="font-bold text-text">{t(`mission.${id}.title`)}</span>
      <span className="text-text-muted">{' \u00B7 '}{t(line)}</span>
    </span>
  );
}

/** What Talk would do here, over the reticle's foot; on touch, the button that does it. */
export function MissionOffer() {
  const t = useT();
  const line = useGameStore((s) => s.missionOffer);
  if (!line) return null;
  const shade = { textShadow: '0 1px 5px rgba(0,0,0,0.95), 0 0 14px rgba(0,0,0,0.6)', top: 'calc(50% + 54px)' };
  if (isTouchDevice()) {
    return (
      <button type="button" data-touch-btn data-testid="mission-offer" onClick={() => talk(useGameStore.getState())} style={{ top: shade.top }}
        className="cut absolute left-1/2 -translate-x-1/2 z-30 bg-surface/85 text-accent font-display text-base tracking-wide px-5 min-h-11 pointer-events-auto">{t(line)}</button>
    );
  }
  return (
    <div data-testid="mission-offer" className="absolute left-1/2 -translate-x-1/2 z-30 pointer-events-none font-display text-base tracking-wide text-text" style={shade}>
      <span className="text-accent">G</span>{' \u00B7 '}{t(line)}
    </div>
  );
}

/** The way to the pirate's map on his sea (ui/SeaMapPanel.tsx): the key that opens it, or on touch a button that does. */
export function SeaMapButton() {
  const t = useT();
  const open = () => useGameStore.getState().setShowSeaMap(true);
  if (isTouchDevice()) {
    return (
      <button type="button" data-touch-btn data-testid="sea-map-open" onClick={open} aria-label={t('maps.chart.title')}
        className="cut absolute left-3 top-[34%] z-30 flex items-center gap-2 bg-surface/85 text-accent font-display text-sm tracking-wide px-3 min-h-11 pointer-events-auto">
        <Icon name="map" size={20} />{t('maps.chart.open')}
      </button>
    );
  }
  return (
    <div data-testid="sea-map-open" className="absolute right-4 bottom-[212px] z-30 pointer-events-none font-display text-sm tracking-wide text-text" style={{ textShadow: '0 1px 5px rgba(0,0,0,0.95), 0 0 14px rgba(0,0,0,0.6)' }}>
      <span className="text-accent">M</span>{' \u00B7 '}{t('maps.chart.open')}
    </div>
  );
}
