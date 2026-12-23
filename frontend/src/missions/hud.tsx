// hud.tsx — what the missions say on screen: the card for a moment (a power won, a guardian up) and the next step, which
// leads the quest tracker's line while the player is on a mission's ground. Both mount through the boot chunk's slots.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT, type Line } from '../i18n/i18n.js';
import { missionRuns } from './live.ts';
import { RiftFlash } from './rift/hud.tsx';
import type { CardId } from './types.ts';

const CARD_MS = 9000;

/** The light a player goes through between two mended places (mend/ringStone.ts), with the name of where they are going. */
export function Journey() {
  const t = useT();
  const to = useGameStore((s) => s.journey?.to);
  const [kept, setKept] = useState<Line | null>(null);
  useEffect(() => {
    if (to) { setKept(to); return undefined; }
    const id = setTimeout(() => setKept(null), 700);
    return () => clearTimeout(id);
  }, [to]);
  return kept && <div className="journey" data-away={to ? undefined : ''} data-testid="journey"><h3>{t(kept)}</h3></div>;
}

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
  if (!shown) return <RiftFlash />;
  return (
    <>
      <RiftFlash />
      <div data-testid="mission-card" data-mission-card={shown.id} className="earned">
        {shown.over && <small>{t(shown.over, shown.vars)}</small>}
        <h3>{t(shown.title ?? shown.id, shown.vars)}</h3>
        <p>{t(shown.text ?? `${shown.id as CardId}.text`, shown.vars)}</p>
      </div>
    </>
  );
}

/** The mission's next step. The step can turn on a dug wall, which is no store key of its own, so it is
 *  asked again when the blocks change. */
export function MissionObjective() {
  const t = useT();
  const id = useGameStore((s) => s.missionHere);
  const key = useGameStore((s) => (s.missionHere && s.worldBlocks ? missionRuns()[s.missionHere]?.goal?.() : null));
  const [kept] = useState((): { key: Line | null } => ({ key: null }));
  if (key) kept.key = key;
  const line = key || kept.key;
  if (!id || !line) return null;
  return (
    <span data-testid="mission-objective" data-mission-goal={line}>{t(line)}</span>
  );
}
