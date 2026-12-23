// shrineHoldViews.jsx — what the player sees of a hold at a shrine (W3-B R2): the ring on the ground and the bar on the
// HUD. They ride the night chunk; the boot chunk mounts them through two slots that read the store's holdViews and
// render them only while a hold is live (world/Terrain.jsx HoldRingSlot, HUD.jsx HoldBarSlot).
//
// Both read the store's shrineHold, which changes only when the hold starts, when the player crosses the ring and when
// it ends; the bar's fill is written in a rAF from the leader's world clock, a transform only, so nothing re-renders per frame.
import React, { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { leaderNow } from '../game/worldClock.js';
import { useT } from '../i18n/i18n.js';
import { HOLD, holdProgress } from './shrineHold.js';

const EMBER = '#FFB347';
const WARN = '#E0482E';

/** The ring the player holds, a band at its edge on the ground round the shrine. Ember inside, red while outside. */
export function HoldRing() {
  const hold = useGameStore((s) => s.shrineHold);
  if (!hold) return null;
  const outside = hold.outsideSince !== null;
  return (
    <mesh position={[hold.x, hold.y ?? 0, hold.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
      <ringGeometry args={[HOLD.defendRadius - 0.45, HOLD.defendRadius, 64]} />
      <meshBasicMaterial color={outside ? WARN : EMBER} transparent opacity={0.75} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** The bar: how much of the hold is done and, outside the ring, how long is left to get back. */
export function HoldBar() {
  const t = useT();
  const hold = useGameStore((s) => s.shrineHold);
  const fill = useRef(null);
  const left = useRef(null);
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
    <div data-testid="shrine-hold-bar" style={{ position: 'fixed', top: 96, left: '50%', transform: 'translateX(-50%)', width: 320,
      pointerEvents: 'none', textAlign: 'center', color: outside ? WARN : '#FFE9C7', font: '600 14px system-ui, sans-serif',
      textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>
      <div>{outside ? <>{t('hud.holdOutside')} <span ref={left} /></> : t('hud.holdLight')}</div>
      <div style={{ marginTop: 6, height: 8, borderRadius: 4, background: 'rgba(20,12,6,0.6)', overflow: 'hidden' }}>
        <div ref={fill} style={{ height: '100%', background: outside ? WARN : EMBER, transformOrigin: 'left', transform: 'scaleX(0)' }} />
      </div>
    </div>
  );
}
