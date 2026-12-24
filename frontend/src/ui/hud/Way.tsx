// The way: the compass strip, the one line that says what to do.
import React, { useEffect, useState, type ReactNode } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT } from '../../i18n/i18n.ts';
import { questDescription } from '../../game/questText.js';
import { leadQuest, type Quest } from '../../quests/journal.ts';
import { GameMethods } from '../../GameMethods.ts';
import { keyName, usePad } from '../../input/pad.ts';
import type { MissionId } from '../../missions/types.ts';
import { Compass, type CompassSources } from '../Compass.tsx';

/** The mission the player has heard of and not done, asked once a second: what it hangs on is spread over the missions' own state. */
function useRoad() {
  const [road, setRoad] = useState<MissionId | null>(null);
  useEffect(() => {
    const ask = () => setRoad(GameMethods.mission?.road?.()?.id ?? null);
    ask();
    const id = setInterval(ask, 1000);
    return () => clearInterval(id);
  }, []);
  return road;
}

/** What to do now: on a mission's ground its next step (missions/hud.jsx), else the story's line while it is untold
 *  (night/questSpineViews.jsx), else the mission the road leads to, else the lead quest's and its count. */
export const ObjectiveLine = React.memo(({ quests }: { quests: readonly Quest[] }) => {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const Story = useGameStore((s) => (s.missionHere && s.missionViews?.open(s) ? s.missionViews.Objective : s.spineViews?.open(s.questSpine) ? s.spineViews.Objective : null));
  const road = useRoad();
  const lead = leadQuest(quests);
  // A run of the Ember Rift says its own (missions/rift/hud.tsx).
  const Rift = useGameStore((s) => (s.riftPowers ? s.missionViews?.Rift : null));
  const coach = useGameStore((s) => s.coach);
  usePad(); // keyName's answer changes with it
  if (Rift) return <Rift />;
  if (coach) return <div data-testid="objective-line" data-coach={coach} className="objective halo"><span>{t(coach, { key: keyName('R') })}</span></div>;
  if (!Story && !road && !lead) return null;
  return (
    <div data-testid="objective-line" className="objective halo">
      {Story ? <Story /> : road ? <span>{t(`mission.${road}.title`)}</span> : lead && <><span>{questDescription(t, locale, lead)}</span><small className="num">{lead.progress}/{lead.target}</small></>}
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
    {children}
  </div>;
};
