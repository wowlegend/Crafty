// The way: the compass strip, the one line that says what to do.
import React, { type ReactNode } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT, type Line } from '../../i18n/i18n.ts';
import { Key } from '../primitives/index.ts';
import { isTouchUIMode } from '../../input/touchDevice';
import { questDescription } from '../../game/questText.js';
import { leadQuest, type Quest } from '../../quests/journal.ts';
import { keyName, usePad } from '../../input/pad.ts';
import { goalOf, ground, story } from '../../game/road.ts';
import { FireLeft, RoadLine, useRoadLine } from './RoadLine.tsx';
import { Compass, type CompassSources } from '../Compass.tsx';

/** A line about a button of the mouse has its picture before it. */
const BUTTON: Partial<Record<Line, string>> = { 'coach.strike': 'LMB', 'coach.cast': 'RMB' };

/** What to do now, one thing: in a run of the Rift or a new player's first fight, theirs; on the ground of a place that leads
 *  (game/road.ts ground), by the Rift's light, or in a place that is done and has to be got out of, its next step (missions/hud.tsx); else
 *  the road's (ui/hud/RoadLine.tsx); and with the story told, whatever the player stands at, or the lead bounty and its count. */
export const ObjectiveLine = React.memo(({ quests }: { quests: readonly Quest[] }) => {
  const t = useT();
  const locale = useGameStore((s) => s.locale) || 'en';
  const road = useRoadLine();
  const told = useGameStore((s) => goalOf(s) === 'free');
  const Step = useGameStore((s) => ((told || s.missionHere === 'rift' || ground(s) || s.missionViews?.leaving(s)) && s.missionViews?.open(s) ? s.missionViews.Objective : null));
  const lead = told ? leadQuest(quests) : null;
  // A run of the Ember Rift says its own (missions/rift/hud.tsx).
  const Rift = useGameStore((s) => (s.riftPowers ? s.missionViews?.Rift : null));
  const held = useGameStore((s) => s.nightsHeld);
  const coach = useGameStore((s) => s.coach);
  const pad = usePad(); // keyName's answer changes with it
  if (Rift) return <Rift />;
  if (coach) return <div data-testid="objective-line" data-coach={coach} className="objective halo">{BUTTON[coach] && (pad || !isTouchUIMode()) && <Key>{BUTTON[coach]}</Key>}<span>{t(coach, { key: keyName('R') })}</span></div>;
  const idle = !Step && !road && !lead;
  if (idle && (story.told || !told)) return null;
  return (
    <div data-testid="objective-line" className="objective halo">
      {idle ? <span>{held > 1 ? t('road.led.held', { n: held }) : t('road.led')}</span> : Step ? <Step /> : road ? <RoadLine line={road} /> : lead && <><span>{questDescription(t, locale, lead)}</span><small className="num">{lead.progress}/{lead.target}</small></>}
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
