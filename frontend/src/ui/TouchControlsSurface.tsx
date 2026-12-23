import { powersOn } from '../powers/on.ts';
import { useEffect, useRef, type ComponentProps, type CSSProperties } from 'react';
import { aspectRing, unlockedAspectVerbs, fanLayout, fanItemStyle, fanOpenerStyle, ASPECT_ROW_BOTTOM, SPELL_ROW_BOTTOM, cooldownFraction, anyOnCooldown } from '../input/aspectWheel.js';
import { SPELL_ORDER, spellLabelKey, spellGlyph } from '../input/spellPicker.js';
import { useGameStore } from '../store/useGameStore.jsx';
import type { GameState } from '../store/gameState.ts';
import { useT, type Line } from '../i18n/i18n.ts';
import { isCaptureMode } from '../devtest/captureMode.ts';
import type { AspectVerb } from '../game/keyMap.ts';
import { heavyChargeLevel } from '../game/heavyAttack.ts';
import { ANTICIPATION_SEC } from '../game/beastTransform.ts';
import { chargeFraction, chargeRingDeg, CHARGE_SWEEPS } from '../input/touchHold.ts';
import { useSpellAnchorRight } from '../input/useSpellAnchor.ts';
import { THUMB_CLUSTER, TOP_CLUSTER } from './thumbCluster.ts';
import { useHookButton } from './useHookButton.ts';
import { Icon } from './primitives/index.ts';
import { useOpening } from './touch/fightNow.ts';
import type { IconName } from './primitives/Icon.tsx';
import { viewIcon } from './viewChoice.tsx';
import { useView } from '../fight/viewPick.ts';

type Aspect = { verb: AspectVerb; aspect: string };
const ASPECT_ICON: Readonly<Record<AspectVerb, IconName>> = { roar: 'paw', grab: 'grab', snare: 'tether', imbue: 'imbue' };

/** One drawn button (theme/hud.css .tb): a round of dark glass with a glyph of ours. Its place is the hit-area's own. */
const Round = ({ at, icon, size, kind = '', spell, children, ...props }: ComponentProps<'div'> & { at: CSSProperties; icon: IconName; size: number; kind?: string; spell?: string; [data: `data-${string}`]: unknown }) => (
  <div className={`tb ${kind}`} style={{ ...at, ...(spell && { '--spell': `var(--ui-spell-${spell})` }) }} {...props}>
    <Icon name={icon} size={size} />
    {children}
  </div>
);

// The radial CHARGE RING drawn round a hold control (the roar sector, the action button): a mask keeps only the outer band
// of a conic sweep. Only the sweep changes, written by the tick below as a whole-degree index into CHARGE_SWEEPS
// (input/touchHold.js).
/** Write a ring only when its sweep (`deg`, -1 = hidden) differs from what THIS element last got, so an idle tick writes
 *  nothing. Keyed by the element too: a ring re-mounted mid-charge (the Aspect ring reopened) is a new element and must
 *  be painted. NO ALLOCATION (review F5): it compares two numbers and an element, and writes a prebuilt string — this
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
const ORIGIN = Object.freeze({ x: 0, y: 0 });
const NO_COOLDOWNS: Partial<GameState['abilityCooldowns']> = Object.freeze({}); // the tick's fallback, shared, so a store with no cooldowns allocates nothing

/**
 * What the touch layer draws: the stick at the left thumb, the fight at the right, the bag and the pause in the corner. No
 * listeners: the live layer (TouchControls.jsx) lays its hit-areas over these, from the same rectangles.
 */
export default function TouchControlsSurface({ wheelOpen = false, spellOpen = false }: { wheelOpen?: boolean; spellOpen?: boolean }) {
  const t = useT();
  // X1 + Phase 0c (F9): EVERY Aspect gets a glyph, mirroring the hit-layer (both read aspectRing); a locked one is
  // dimmed and carries a lock, because its sector opens the Talents panel rather than firing.
  // REACTIVE, mirroring TouchControls: a non-reactive read here left the GLYPHS a frame behind the
  // hit-targets after a talent unlock — the tappable sector existed with nothing drawn on it.
  const unlockedTalents = useGameStore((s) => s.unlockedTalents);
  const ring = aspectRing(unlockedTalents) as (Aspect & { locked: boolean })[];
  const aspects = unlockedAspectVerbs(unlockedTalents) as Aspect[]; // the live subset: only these can be cooling down
  const ringPositions = fanLayout(ring.length);
  const spellPositions = fanLayout(SPELL_ORDER.length);
  const hookAt = useHookButton(), view = useView(), open = useOpening();
  const spellAnchor = useSpellAnchorRight(); // the same anchor the hit-targets read (TouchControls)
  const activeSpell = useGameStore((st) => st.activeSpell);

  // Cooldown sweeps, on the control that fires the verb: a self-contained rAF reads getState() and writes to DOM refs, so
  // there is no per-frame React state.
  const sweepRefs = useRef<Partial<Record<AspectVerb, HTMLSpanElement | null>>>({});
  const toggleRef = useRef<HTMLSpanElement>(null);
  const roarRingRef = useRef<HTMLSpanElement>(null);
  const heavyRingRef = useRef<HTMLSpanElement>(null);
  // The tick's own memory: when it first saw the roar charging, and what each ring was last painted with.
  const ringState = useRef<{ roarSince: number | null; roar: Painted; heavy: Painted }>({ roarSince: null, roar: { el: null, deg: null }, heavy: { el: null, deg: null } });
  useEffect(() => {
    if (isCaptureMode()) return undefined; // capture frames must stay byte-identical
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const cds = useGameStore.getState().abilityCooldowns || NO_COOLDOWNS;
      for (const a of aspects) {
        const el = sweepRefs.current[a.verb];
        if (!el) continue;
        const frac = cooldownFraction(cds[a.verb]);
        const deg = frac === null ? '' : String(Math.round(frac * 360));
        if (el.dataset.deg === deg) continue;
        el.dataset.deg = deg;
        el.style.opacity = deg ? '1' : '0';
        if (deg) el.style.background = `conic-gradient(rgb(7 13 18 / 0.74) ${deg}deg, transparent 0)`;
      }
      // The ring is SHUT most of the time, so the closed toggle carries the aggregate or the feedback is
      // invisible exactly when the player needs it.
      const cooling = anyOnCooldown(cds, aspects) ? '1' : '0';
      if (toggleRef.current && toggleRef.current.style.opacity !== cooling) toggleRef.current.style.opacity = cooling;
      // Phase 0c — THE CHARGE RINGS. Each reads the TRUE charge, never the touch. The roar's comes from the transform
      // state machine's own transition flag, beastCharging (Components sets it on startCharge and clears it on enter
      // and cancel), so a roar the machine refused — no full ember bar, on cooldown, dead — draws nothing however
      // long the sector is held. The heavy's comes from heavyAttack's module state, which stays 0 through the tap
      // window, so a tap never flashes a ring.
      const now = performance.now();
      const rs = ringState.current;
      if (useGameStore.getState().beastCharging) {
        if (rs.roarSince === null) rs.roarSince = now;
      } else rs.roarSince = null;
      paintRing(roarRingRef.current, chargeRingDeg(chargeFraction(rs.roarSince, now, ANTICIPATION_SEC * 1000)), rs.roar);
      const heavy = heavyChargeLevel(now);
      paintRing(heavyRingRef.current, heavy > 0 ? chargeRingDeg(heavy) : -1, rs.heavy);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [aspects]);
  const inHand = spellGlyph(activeSpell);
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 42, pointerEvents: 'none' }}>
      {/* the four Aspects: the opener carries a coal while any is cooling, since the ring is shut most of the time */}
      <Round at={fanOpenerStyle(ASPECT_ROW_BOTTOM)} icon="ember" size={30}>
        <span ref={toggleRef} data-testid="aspect-cooling" className="tb-dot" />
      </Round>
      {wheelOpen && ring.map((a, i) => (
        <Round key={a.verb} at={fanItemStyle(ASPECT_ROW_BOTTOM, ringPositions[i] || ORIGIN)} icon={a.locked ? 'lock' : ASPECT_ICON[a.verb]} size={a.locked ? 22 : 30}
          kind={a.locked ? '' : 'tb-main'} aria-label={a.aspect} data-testid={`aspect-glyph-${a.verb}`} data-locked={a.locked ? 'true' : 'false'}>
          {!a.locked && <span ref={(el) => { sweepRefs.current[a.verb] = el; }} data-testid={`aspect-sweep-${a.verb}`} className="tb-sweep" />}
          {!a.locked && a.verb === 'roar' && <span ref={roarRingRef} data-testid="touch-charge-roar" className="tb-charge" />}
        </Round>
      ))}
      {/* the spells: Cast wears the one in hand; the opener above it changes it */}
      {!powersOn && <Round data-testid="touch-spells-glyph" at={fanOpenerStyle(SPELL_ROW_BOTTOM, spellAnchor)} icon="book" size={28} />}
      {spellOpen && SPELL_ORDER.map((id, i) => (
        <Round key={id} at={fanItemStyle(SPELL_ROW_BOTTOM, spellPositions[i] || ORIGIN, spellAnchor)} icon={spellGlyph(id)} size={30} kind="tb-spell" spell={spellGlyph(id)}
          data-active={id === activeSpell} aria-label={t(spellLabelKey(id) as Line)} data-testid={`spell-glyph-${id}`} />
      ))}
      {/* data-touch-zone: the place the drawn stick sends the thumb, so no control may sit on it. The knob's position is
          TouchControls' to write, never a prop's. */}
      <div data-touch-zone="joystick" className="stick"
        style={{ position: 'absolute', left: 'max(env(safe-area-inset-left,0px), 7%)', bottom: '13%', width: 148, height: 148 }}>
        <div data-touch-knob className="stick-knob" style={{ transform: 'translate(-50%, -50%)' }} />
      </div>
      <Round data-testid="touch-action-glyph" at={THUMB_CLUSTER.action} icon={open ? 'finisher' : 'sword'} size={50} kind={open ? 'tb-main fp-finish' : 'tb-main'}>
        <span ref={heavyRingRef} data-testid="touch-charge-heavy" className="tb-charge" />
      </Round>
      {!powersOn && <Round data-testid="touch-cast-glyph" at={THUMB_CLUSTER.cast} icon={inHand} size={38} kind="tb-spell" spell={inHand} />}
      <Round data-testid="touch-dodge-glyph" at={THUMB_CLUSTER.dodge} icon="dodge" size={34} />
      <Round data-testid="touch-jump-glyph" at={THUMB_CLUSTER.jump} icon="jump" size={34} />
      {hookAt && <Round data-testid="touch-hook-glyph" at={hookAt} icon="hook" size={32} />}
      <Round data-testid="touch-bag-glyph" at={TOP_CLUSTER.bag} icon="backpack" size={26} />
      <Round data-testid="touch-pause-glyph" at={TOP_CLUSTER.pause} icon="pause" size={24} />
      <Round data-testid="touch-view-glyph" at={TOP_CLUSTER.view} icon={viewIcon(view)} size={24} />
    </div>
  );
}
