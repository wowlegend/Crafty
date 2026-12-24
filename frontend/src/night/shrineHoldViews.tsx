// shrineHoldViews.tsx — what the player sees of a hold at a shrine (W3-B R2): the ring on the ground and the bar on the
// HUD. They ride the night chunk; the boot chunk mounts them through two slots that read the store's holdViews and
// render them only while a hold is live (world/Terrain.jsx HoldRingSlot, HUD.jsx HoldBarSlot).
//
// Both read the store's shrineHold, which changes only when the hold starts, when a wave comes or one of it falls, when the player crosses
// the ring and when it ends, so nothing re-renders per frame.
import React, { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { leaderNow } from '../game/worldClock.js';
import { useT } from '../i18n/i18n.js';
import { GroundRing } from '../render/GroundRing.tsx';
import { HOLD } from './shrineHold.js';

const OUTSIDE_TINT = '#FF3A2A'; // over the ring's own embers: red

/** The ring the player holds, a band at its edge on the ground round the shrine. Ember inside, red while outside. */
export function HoldRing() {
  const hold = useGameStore((s) => s.shrineHold);
  if (!hold) return null;
  return <GroundRing x={hold.x} y={hold.y ?? 0} z={hold.z} radius={HOLD.defendRadius} tint={hold.outsideSince === null ? '#ffffff' : OUTSIDE_TINT} name="hold-ring" />;
}

/** What is left to do: a flame for each wave, lit as they are beaten, and how many still stand; outside the ring, how long is left to get
 *  back. The keeper has the bar at the top to itself (ui/GreatBar.tsx). */
export function HoldBar() {
  const t = useT();
  const hold = useGameStore((s) => s.shrineHold);
  const back = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!hold || hold.outsideSince === null) return undefined;
    const since = hold.outsideSince;
    const draw = () => { if (back.current) back.current.textContent = String(Math.max(0, Math.ceil((HOLD.graceMs - (leaderNow() - since)) / 1000))); };
    draw();
    const id = setInterval(draw, 200);
    return () => clearInterval(id);
  }, [hold]);
  if (!hold) return null;
  const outside = hold.outsideSince !== null;
  return (
    <div data-testid="shrine-hold-bar" className="hold halo" data-outside={outside}>
      {outside ? <>{t('hud.holdOutside')} <span ref={back} className="num" /></> : hold.wave === HOLD.waves ? t('hud.holdKeeper') : t('hud.holdLight', { n: hold.left })}
      <div className="hold-waves" aria-hidden>{Array.from({ length: HOLD.waves }, (_, i) => <i key={i} data-is={i < hold.wave - 1 ? 'won' : i === hold.wave - 1 ? 'now' : 'next'} />)}</div>
    </div>
  );
}
