// hud.jsx — what the missions say on screen: the card for a moment (a power won, a guardian up) and the next step, which
// leads the quest tracker's line while the player is on a mission's ground. Both mount through the boot chunk's slots.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { Panel } from '../ui/primitives/index.js';
import { useHudMode, cardPlace } from '../ui/hudLayout.js';
import { missionRuns } from './live.js';

const CARD_MS = 9000;
const ASK = 'rematch.ask'; // among the missions' own words (strings.js)

export function MissionCard() {
  const t = useT();
  const mode = useHudMode();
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
      className="pointer-events-none absolute left-1/2 -translate-x-1/2 z-30" style={{ width: 420, ...cardPlace(mode) }}>
      <Panel variant="raise" className={`text-center ${mode.touch ? 'px-3 py-2' : 'px-4 py-3'}`}>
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

/** The mission in hand for the Journal, in words: the one whose ground the player is on, else the first the compass points
 *  to (missions.js `mark`), with its next step; null when none is. */
export function missionTask(t) {
  const runs = missionRuns();
  const { missionHere } = useGameStore.getState();
  const run = runs[missionHere]?.goal() ? runs[missionHere] : Object.values(runs).find((r) => r.mark?.() && r.goal?.());
  return run ? { id: run.id, title: t(`mission.${run.id}.title`), next: t(run.goal()) } : null;
}
