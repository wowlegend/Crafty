// The way: the compass strip, the one line that says what to do.
import React, { type ReactNode } from 'react';
import { useGameStore } from '../../store/useGameStore.jsx';
import { useT, type Line } from '../../i18n/i18n.ts';
import { Key } from '../primitives/index.ts';
import { isTouchDevice } from '../../input/touchDevice';
import { keyName, usePad } from '../../input/pad.ts';
import { goalOf, ground, story } from '../../game/road.ts';
import { FireLeft, RoadLine, useRoadLine } from './RoadLine.tsx';
import { useWish } from './wish.ts';
import { Compass, type CompassSources } from '../Compass.tsx';

/** A line about a button of the mouse has its picture before it. */
const BUTTON: Partial<Record<Line, string>> = { 'coach.strike': 'LMB', 'coach.cast': 'RMB', 'coach.brute': 'Shift' };

/** What to do now, one thing: in a run of the Rift, a fight at sea or a new player's first fight, theirs; on the ground of a place that leads
 *  (game/road.ts ground), by the Rift's light, or in a place that is done and has to be got out of, its next step (missions/hud.tsx); else
 *  the road's (ui/hud/RoadLine.tsx); and with the story told, whatever the player stands at, or what is most worth going for (ui/hud/wish.ts). */
export const ObjectiveLine = React.memo(() => {
  const t = useT();
  const road = useRoadLine();
  const told = useGameStore((s) => goalOf(s) === 'free');
  const Step = useGameStore((s) => ((told || s.missionHere === 'rift' || ground(s) || s.missionViews?.leaving(s)) && s.missionViews?.open(s) ? s.missionViews.Objective : null));
  const wish = useWish(t);
  // A run of the Ember Rift says its own (missions/rift/hud.tsx).
  const Rift = useGameStore((s) => (s.riftPowers ? s.missionViews?.Rift : null));
  // A pirate captain is in the bay (ship/foe/RaidBar.tsx).
  const Raid = useGameStore((s) => (s.raid ? s.shipViews?.RaidTip : null));
  const held = useGameStore((s) => s.nightsHeld);
  const coach = useGameStore((s) => s.coach);
  const pad = usePad(); // keyName's answer changes with it
  // By the lantern of the Lantern Road: what holds up there today (missions/lanterns/hud.tsx).
  const Gate = useGameStore((s) => (s.missionHere === 'lanterns' && !s.coach ? s.missionViews?.Gate : null));
  if (Rift) return <Rift />;
  if (Raid) return <Raid />;
  if (Gate) return <Gate />;
  if (coach) return <div data-testid="objective-line" data-coach={coach} className="objective halo">{BUTTON[coach] && (pad || !isTouchDevice()) && <Key>{BUTTON[coach]}</Key>}<span>{t(coach, { key: keyName('R'), jump: pad || !isTouchDevice() ? keyName('Space') : t('controls.jump') })}</span></div>;
  const idle = !Step && !road && !wish;
  if (idle && (story.told || !told)) return null;
  return (
    <div data-testid="objective-line" className="objective halo">
      {idle ? <span>{held > 1 ? t('road.led.held', { n: held }) : t('road.led')}</span> : Step ? <Step /> : road ? <RoadLine line={road} /> : wish && <span data-wish={wish.id}>{t(wish.line, wish.vars)}</span>}
    </div>
  );
});

/** How many nights friends have held, where they hold one fire (vigil/hud.tsx). */
function HeldSlot() {
  const Held = useGameStore((s) => s.vigilViews?.Held ?? null);
  return Held && <Held />;
}

/** `children` hang under it in the same column (the fight: HUD.jsx), so a long line moves them down instead of meeting them. */
export const Way = ({ treasureChests, bossSystem, children }: CompassSources & { children?: ReactNode }) => {
  return <div className="way" data-testid="hud-way">
    <Compass treasureChests={treasureChests} bossSystem={bossSystem} />
    <i className="compass-needle" />
    <HeldSlot />
    <ObjectiveLine />
    <FireLeft />
    {children}
  </div>;
};
