// hud.jsx — what the missions say on screen: the card for a moment (a power won, a guardian up) and the next step, which
// leads the quest tracker's line while the player is on a mission's ground. Both mount through the boot chunk's slots.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useHudMode } from '../ui/hudLayout.js';
import { useT } from '../i18n/i18n.js';
import { Panel } from '../ui/primitives/index.js';
import { missionRuns } from './live.js';

const CARD_MS = 9000;
const ASK = 'rematch.ask'; // among the missions' own words (strings.js)

export function MissionCard() {
  const t = useT();
  const shown = useGameStore((s) => s.missionCard);
  // Over the hotbar, or on a short screen under the compass: lower down it would stand on the crosshair.
  const { short } = useHudMode();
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
      className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-30" style={{ ...(short ? { top: 80 } : { bottom: 136 }), width: 420, maxWidth: short ? '46vw' : '92vw' }}>
      <Panel variant="raise" className="px-4 py-3 text-center">
        {shown.over && <div className="text-text-muted text-xs">{t(shown.over)}</div>}
        <div className="font-display uppercase tracking-wide text-accent text-base">{t(shown.title ?? shown.id)}</div>
        <div className="mt-1 text-text text-sm leading-snug">{t(shown.text ?? `${shown.id}.text`)}</div>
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
  const stone = useGameStore((s) => s.callStone);
  const [kept] = useState(() => ({ key: null }));
  if (key) kept.key = key;
  const line = key || kept.key;
  if (stone && !key) {
    const { key: name, vars } = typeof stone.name === 'string' ? { key: stone.name } : stone.name;
    return (
      <span data-testid="mission-objective" data-call-stone={stone.id} className="min-w-0 text-xs leading-snug">
        <span className="font-bold text-text">{t(name, vars)}</span>
        <span className="text-text-muted">{' \u00B7 '}{t(ASK, { n: stone.tier })}</span>
      </span>
    );
  }
  if (!id || !line) return null;
  return (
    <span data-testid="mission-objective" data-mission-goal={line} className="min-w-0 text-xs leading-snug">
      <span className="font-bold text-text">{t(`mission.${id}.title`)}</span>
      <span className="text-text-muted">{' \u00B7 '}{t(line)}</span>
    </span>
  );
}
