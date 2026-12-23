// hud.jsx — what the missions say on screen: the card for a moment (a power won, a guardian up) and the next step, which
// leads the quest tracker's line while the player is on a mission's ground. Both mount through the boot chunk's slots.
import React, { useEffect, useState } from 'react';
import { useGameStore } from '../store/useGameStore';
import { useT } from '../i18n/i18n.js';
import { m } from 'framer-motion';
import { Panel } from '../ui/primitives/index.js';
import { Sparks } from '../ui/title/Flame.jsx';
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
  if (shown.grand) return <GrandCard key={shown.at} id={shown.id} />;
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

/** A card for the few moments a player tells of afterwards (`grand`): a line of light across the sky over the fight, with
 *  the game going on under it. */
function GrandCard({ id }) {
  const t = useT();
  return (
    <m.div data-testid="mission-card" data-mission-card={id} data-grand
      className="pointer-events-none absolute inset-x-0 top-[19%] z-30 text-center max-sm:top-[27%]"
      initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: CARD_MS / 1000, times: [0, 0.05, 0.9, 1] }}>
      <Sparks n={16} rise={150} spread={260} className="absolute inset-x-0 bottom-2 top-0" />
      <div className="relative py-3" style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--ui-ink) / 0.74) 24%, rgb(var(--ui-ink) / 0.74) 76%, transparent)' }}>
        <div className="mx-auto h-px w-3/5" style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--ui-accent)), transparent)' }} />
        <div className="px-4 pt-2 font-display font-bold text-accent-raise" style={{ fontSize: 'clamp(29px, 4.6vw, 60px)', lineHeight: 1.05, textShadow: '0 2px 0 rgb(66 26 8 / 0.7), 0 0 34px rgb(var(--ui-ember) / 0.6)' }}>{t(id)}</div>
        <div className="mx-auto max-w-[36em] px-4 pb-2 pt-1 text-md text-text" style={{ textWrap: 'balance' }}>{t(`${id}.text`)}</div>
        <div className="mx-auto h-px w-3/5" style={{ background: 'linear-gradient(90deg, transparent, rgb(var(--ui-accent)), transparent)' }} />
      </div>
    </m.div>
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
