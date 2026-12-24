// The way: the compass strip, the one line that says what to do.
import React, { type ReactNode } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { questDescription } from '../../game/questText.js';
import { leadQuest, type Quest } from '../../quests/journal.ts';
import { keyName, usePad } from '../../input/pad.ts';
import { goalOf } from '../../game/road.ts';
import { FireLeft, RoadLine, useRoadLine } from './RoadLine.tsx';
import { Compass, type CompassSources } from '../Compass.tsx';

/** What to do now, one thing: in a run of the Rift or a new player's first fight, theirs; on a mission's ground its next step
 *  (missions/hud.tsx); else the road's (ui/hud/RoadLine.tsx); and with the story told, the lead bounty's and its count. */
export const ObjectiveLine = React.memo(({ quests }: { quests: readonly Quest[] }) => {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const road = useRoadLine();
  // A place that is mended has said all it had to while the road leads on.
  const Step = useGameStore((s) => (s.missionHere && s.missionViews?.open(s) && (!road || !s.missions?.[s.missionHere]?.done) ? s.missionViews.Objective : null));
  const told = useGameStore((s) => goalOf(s) === 'free');
  const lead = told ? leadQuest(quests) : null;
  // A run of the Ember Rift says its own (missions/rift/hud.tsx).
  const Rift = useGameStore((s) => (s.riftPowers ? s.missionViews?.Rift : null));
  const coach = useGameStore((s) => s.coach);
  usePad(); // keyName's answer changes with it
  if (Rift) return <Rift />;
  if (coach) return <div data-testid="objective-line" data-coach={coach} className="objective halo"><span>{t(coach, { key: keyName('R') })}</span></div>;
  if (!Step && !road && !lead) return null;
  return (
    <div data-testid="objective-line" className="objective halo">
      {Step ? <Step /> : road ? <RoadLine line={road} /> : lead && <><span>{questDescription(t, locale, lead)}</span><small className="num">{lead.progress}/{lead.target}</small></>}
    </div>
  );
});

const NONE: readonly Quest[] = [];
/** `children` hang under it in the same column (the fight: HUD.jsx), so a long line moves them down instead of meeting them. */
export const Way = ({ treasureChests, bossSystem, children }: CompassSources & { children?: ReactNode }) => {
  const quests = useGameStore((s) => s.questState?.quests);
  return <div className="way" data-testid="hud-way">
    <Compass treasureChests={treasureChests} bossSystem={bossSystem} />
    <i className="compass-needle" />
    <ObjectiveLine quests={quests ?? NONE} />
    <FireLeft />
    {children}
  </div>;
};
