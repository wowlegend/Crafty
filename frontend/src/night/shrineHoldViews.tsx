// shrineHoldViews.tsx — what the player sees of a hold at a shrine (W3-B R2): the ring on the ground and the bar on the
// HUD. They ride the night chunk; the boot chunk mounts them through two slots that read the store's holdViews and
// render them only while a hold is live (world/Terrain.jsx HoldRingSlot, HUD.jsx HoldBarSlot).
//
// Both read the store's shrineHold, which changes only when the hold starts, when the player crosses the ring and when
// it ends; the bar's fill is written in a rAF from the leader's world clock, a transform only, so nothing re-renders per frame.
import React, { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { leaderNow } from '../game/worldClock.js';
import { useT } from '../i18n/i18n.js';
import { GroundRing } from '../render/GroundRing.tsx';
import { HOLD, holdProgress } from './shrineHold.js';

const OUTSIDE_TINT = '#FF3A2A'; // over the ring's own embers: red

/** The ring the player holds, a band at its edge on the ground round the shrine. Ember inside, red while outside. */
export function HoldRing() {
  const hold = useGameStore((s) => s.shrineHold);
  if (!hold) return null;
  return <GroundRing x={hold.x} y={hold.y ?? 0} z={hold.z} radius={HOLD.defendRadius} tint={hold.outsideSince === null ? '#ffffff' : OUTSIDE_TINT} name="hold-ring" />;
}

/** The bar: how much of the hold is done and, out of the light, the way back into it and how long is left. */
export function HoldBar() {
  const t = useT();
  const hold = useGameStore((s) => s.shrineHold);
  const fill = useRef<HTMLElement>(null);
  const left = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!hold) return undefined;
    let raf = 0;
    const draw = () => {
      const now = leaderNow();
      if (fill.current) fill.current.style.transform = `scaleX(${holdProgress(hold, now)})`;
      if (left.current && hold.outsideSince !== null) {
        left.current.textContent = String(Math.max(0, Math.ceil((HOLD.graceMs - (now - hold.outsideSince)) / 1000)));
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [hold]);
  if (!hold) return null;
  const outside = hold.outsideSince !== null;
  return (
    <div data-testid="shrine-hold-bar" className="hold halo" data-outside={outside}>
      {outside ? <>{t(hold.away === 'high' ? 'hud.holdHigh' : hold.away === 'shut' ? 'hud.holdShut' : 'hud.holdOutside')} <span ref={left} className="num" /></> : t('hud.holdLight')}
      <div className="hold-line"><i ref={fill} /></div>
    </div>
  );
}
