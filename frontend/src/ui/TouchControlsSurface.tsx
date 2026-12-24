import { useEffect, useRef, type ComponentProps, type CSSProperties } from 'react';
import { settled } from '../game/road.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { heavyChargeLevel } from '../game/heavyAttack.ts';
import { chargeRingDeg, cooldownFraction, CHARGE_SWEEPS } from '../input/touchHold.ts';
import { THUMB_CLUSTER, TOP_CLUSTER, viewButtonAt } from './thumbCluster.ts';
import { useHudMode } from './hudLayout.ts';
import { useHookButton } from './useHookButton.ts';
import '../theme/fightPad.css';
import { Icon } from './primitives/index.ts';
import { useFoeNear, useOpening } from './touch/fightNow.ts';
import type { IconName } from './primitives/Icon.tsx';
import { viewIcon } from './viewChoice.tsx';
import { useView } from '../fight/viewPick.ts';
import { playerFight } from '../fight/playerFight.ts';
import { readReticle, subscribeReticle } from '../input/reticle.ts';

/** One drawn button (theme/fightPad.css .fp): a round of dark glass with a glyph of ours. Its place is the hit-area's own. */
const Round = ({ at, icon, size, kind = '', children, ...props }: ComponentProps<'div'> & { at: CSSProperties; icon: IconName; size: number; kind?: string; [data: `data-${string}`]: unknown }) => (
  <div className={`fp ${kind}`} style={at} {...props}>
    <Icon name={icon} size={size} />
    {children}
  </div>
);

// The radial CHARGE RING drawn round the action button: a mask keeps only the outer band
// of a conic sweep. Only the sweep changes, written by the tick below as a whole-degree index into CHARGE_SWEEPS
// (input/touchHold.js).
/** Write a ring only when its sweep (`deg`, -1 = hidden) differs from what THIS element last got, so an idle tick writes
 *  nothing. Keyed by the element too: a ring re-mounted mid-charge is a new element and must be painted. NO ALLOCATION (review F5): it compares two numbers and an element, and writes a prebuilt string — this
 *  used to build a style object, its template string and a key string per ring per frame. */
interface Painted { el: HTMLElement | null; deg: number | null }
function paintRing(el: HTMLElement | null, deg: number, slot: Painted) {
  if (!el) return;
  if (slot.el === el && slot.deg === deg) return;
  slot.el = el;
  slot.deg = deg;
  if (deg < 0) {
    el.style.opacity = '0';
    return;
  }
  el.style.opacity = '1';
  el.style.background = CHARGE_SWEEPS[deg];
}

/**
 * What the touch layer draws: the stick at the left thumb, the fight at the right, the bag and the pause in the corner. No
 * listeners: the live layer (TouchControls.jsx) lays its hit-areas over these, from the same rectangles.
 */
export default function TouchControlsSurface() {
  const binds = useGameStore((s) => s.binds > 0 && settled(s));
  const mode = useHudMode(), viewAt = viewButtonAt(mode);
  const hookAt = useHookButton(), view = useView(), open = useOpening(), foe = useFoeNear();
  const gun = useGameStore((s) => s.shipState === 'wheel'); // at the wheel this button fires the ship's gun
  // A self-contained rAF reads getState() and writes to DOM refs, so there is no per-frame React state.
  const sweepRef = useRef<HTMLSpanElement>(null);
  const heavyRingRef = useRef<HTMLSpanElement>(null);
  const heavyRing = useRef<Painted>({ el: null, deg: null });
  // The hand is lit while the sight is on ground or a wall in reach: there a block can go.
  const handRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const paint = (aim: ReturnType<typeof readReticle>) => { if (handRef.current) handRef.current.dataset.lit = String(aim === 'mine' || aim === 'open'); };
    paint(readReticle());
    return subscribeReticle(paint);
  }, [foe]);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const el = sweepRef.current;
      if (el) {
        const frac = cooldownFraction(useGameStore.getState().abilityCooldowns?.snare);
        const deg = frac === null ? '' : String(Math.round(frac * 360));
        if (el.dataset.deg !== deg) {
          el.dataset.deg = deg;
          el.style.opacity = deg ? '1' : '0';
          if (deg) el.style.background = `conic-gradient(rgb(7 13 18 / 0.74) ${deg}deg, transparent 0)`;
        }
      }
      // What is in the great blow that is held for; in the saddle, the water or the beast's body heavyAttack's own state, 0 through a tap. One or the other: they count
      // from different moments, and a ring that went from one to the other would fall back.
      const heavy = playerFight.ready ? playerFight.filled : heavyChargeLevel(performance.now());
      const ring = heavyRingRef.current, full = String(playerFight.stage === 3);
      if (ring && ring.dataset.full !== full) ring.dataset.full = full;
      paintRing(heavyRingRef.current, heavy > 0 ? chargeRingDeg(heavy) : -1, heavyRing.current);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 42, pointerEvents: 'none' }}>
      {binds && <Round data-testid="touch-bind-glyph" at={THUMB_CLUSTER.bind} icon="tether" size={30}><span ref={sweepRef} className="fp-sweep" /></Round>}
      {/* data-touch-zone: the place the drawn stick sends the thumb, so no control may sit on it. The knob's position is
          TouchControls' to write, never a prop's. On an upright phone two lines of what Talk would do fit under it. */}
      <div data-touch-zone="joystick" className="stick"
        style={{ position: 'absolute', left: 'max(env(safe-area-inset-left,0px), var(--stick-in, 7%))', bottom: mode === 'phone' ? 'max(11% + 42px, 120px, env(safe-area-inset-bottom,0px) + 112px)' : 'var(--stick-up, 13%)', width: 'var(--stick, 148px)', height: 'var(--stick, 148px)' }}>
        <div data-touch-knob className="stick-knob" style={{ transform: 'translate(-50%, -50%)' }} />
      </div>
      <Round data-testid="touch-action-glyph" at={THUMB_CLUSTER.action} icon={gun ? 'cannon' : open ? 'finisher' : 'sword'} size={50} kind={open ? 'fp-main fp-finish' : 'fp-main'}>
        <span ref={heavyRingRef} data-testid="touch-charge-heavy" className="fp-charge" />
      </Round>
      {!foe && <div ref={handRef} className="fp fp-use" style={THUMB_CLUSTER.use} data-testid="touch-use-glyph"><Icon name="cube" size={34} /></div>}
      <Round data-testid="touch-dodge-glyph" at={THUMB_CLUSTER.dodge} icon="dodge" size={34} />
      <Round data-testid="touch-jump-glyph" at={THUMB_CLUSTER.jump} icon="jump" size={34} />
      {hookAt && <Round data-testid="touch-hook-glyph" at={hookAt} icon="hook" size={32} />}
      <Round data-testid="touch-bag-glyph" at={TOP_CLUSTER.bag} icon="backpack" size={26} />
      <Round data-testid="touch-pause-glyph" at={TOP_CLUSTER.pause} icon="pause" size={24} />
      <Round data-testid="touch-view-glyph" at={viewAt} icon={viewIcon(view)} size={24} />
    </div>
  );
}
