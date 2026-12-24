// TouchControls.tsx: what a finger plays with: the stick and the look, wherever they begin, and the buttons. The buttons here are where a finger
// lands, and nothing to see: what is drawn is TouchControlsSurface.tsx, on the same rectangles (thumbCluster.ts).
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { useGameStore } from '../store/useGameStore.tsx';
import { settled } from '../game/road.ts';
import { useT } from '../i18n/i18n.ts';
import { useActiveInput } from '../input/useActiveInput.ts';
import { setIntent, setStick, setActive, getInput } from '../input/inputState.ts';
import { TAP_HOLD_MS, makePointerClaim } from '../input/touchHold.ts';
import { cancelHeavy } from '../game/heavyAttack.ts';
import { makeTouchRouter } from '../input/touchMath.ts';
import { ownsTouch } from '../input/touchOwnership.ts';
import { handleTouchMove, handleTouchEnd } from '../input/touchHandlers.ts';
import { onTap } from '../input/touchTap.ts';
import TouchControlsSurface from './TouchControlsSurface.tsx';
import { coveringSurfaceUp } from './panelState.ts';
import { THUMB_CLUSTER, TOP_CLUSTER, viewButtonAt } from './thumbCluster.ts';
import { useHudMode } from './hudLayout.ts';
import { otherView } from '../fight/viewPick.ts';
import { useHookButton } from './useHookButton.ts';
import { GameMethods } from '../GameMethods.ts';
import { PowerPad } from './touch/PowerPad.tsx';
import { GuardPad } from './touch/GuardPad.tsx';
import { useFoeNear } from './touch/fightNow.ts';

// A press keeps its pointer, so that a thumb that drifts off the button still lifts on it. One that has already ended cannot be captured: the press
// stands all the same, and a release handler ends it.
function capturePointer(e: PointerEvent) {
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* see above */ }
}
// Every way a touch can end: iOS may swallow the lift inside a gesture of its own. One lift comes as several of these, so each handler may run twice.
const releaseHandlers = (end: (e: PointerEvent) => void) => ({ onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end, onPointerLeave: end });
// A long press raises no menu.
const noMenu = (e: MouseEvent) => e.preventDefault();
// Every hold is let go, and the heavy blow is called off, never thrown: for a button that loses its finger with no lift. The power button's own is
// PowerPad's to drop.
function dropHolds(actionClaim: ReturnType<typeof makePointerClaim>) {
  if (actionClaim.clear()) cancelHeavy();
  GameMethods.fishing?.release();
  for (const held of ['hook', 'kite', 'jump'] as const) setIntent(held, false);
}

/** Where the move thumb has pushed the knob, pixels from its middle; null at rest. */
type Nub = ReturnType<typeof handleTouchMove>;

export default function TouchControls() {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const routerRef = useRef(makeTouchRouter());
  const active = useActiveInput();
  // The drawn knob follows the thumb by a write to its element, once a frame: where it should be, and the frame that will put it there.
  const nubRef = useRef<Nub>(null);
  const nubRafRef = useRef(0);
  // A held blow belongs to one finger: a second neither strikes again nor ends it.
  const [actionClaim] = useState(() => makePointerClaim());
  // A panel, a death or a pause takes the button from under the thumb, and a hold that outlived it would eat the next press.
  const panelOpen = useGameStore(coveringSurfaceUp);
  useEffect(() => {
    if (active && !panelOpen) return;
    dropHolds(actionClaim);
  }, [active, panelOpen, actionClaim]);
  // So does the page going away: another app takes the finger and no lift ever comes.
  useEffect(() => {
    const drop = () => dropHolds(actionClaim);
    const onVisibility = () => { if (document.visibilityState === 'hidden') drop(); };
    window.addEventListener('blur', drop);
    window.addEventListener('pagehide', drop);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', drop);
      window.removeEventListener('pagehide', drop);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [actionClaim]);
  useEffect(() => () => dropHolds(actionClaim), [actionClaim]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const router = routerRef.current;
    const camera = () => useGameStore.getState().gameCamera;

    // A touch that begins on a control is that control's own (input/touchOwnership.ts): it neither walks nor looks, and its click is not eaten.
    const isButton = (t: Touch) => ownsTouch(t.target);
    // `active` alone does not say it: a chest opened from the world leaves it up, since there is no lock to lose. The death screen drops it itself.
    const live = () => getInput().active && !coveringSurfaceUp(useGameStore.getState());

    const placeKnob = (nub: Nub) => {
      const knob = rootRef.current?.querySelector<HTMLElement>('[data-touch-knob]');
      if (knob) knob.style.transform = nub ? `translate(calc(-50% + ${nub.x}px), calc(-50% + ${nub.y}px))` : 'translate(-50%, -50%)';
    };

    /** The stick at rest, and its knob home. */
    const rest = () => {
      setStick(0, 0);
      cancelAnimationFrame(nubRafRef.current);
      nubRafRef.current = 0;
      placeKnob(null);
    };
    // A device turned in the hand: a thumb still down is now somewhere else on the screen, and its lift may never come.
    let wide = window.innerWidth > window.innerHeight;
    const onTurn = () => {
      if (window.innerWidth > window.innerHeight === wide) return;
      wide = !wide;
      router.keep([]);
      rest();
      dropHolds(actionClaim);
    };

    const onStart = (e: TouchEvent) => {
      if (router.keep(e.touches)) rest();
      if (!live()) return;
      const w = window.innerWidth;
      let routed = false;
      for (const t of e.changedTouches) if (!isButton(t)) { router.onStart(t, w); routed = true; }
      if (routed) e.preventDefault(); // never for a tap on a button: iOS would hold back its lift
    };
    const onMove = (e: TouchEvent) => {
      if (!live()) return; // a panel scrolls
      const n = handleTouchMove(router, e.changedTouches, { camera: camera(), setStick, sensitivity: useGameStore.getState().lookSensitivity ?? 1 });
      e.preventDefault();
      if (n) { // null when only the look moved
        nubRef.current = n;
        nubRafRef.current ||= requestAnimationFrame(() => {
          nubRafRef.current = 0;
          placeKnob(nubRef.current);
        });
      }
    };
    const onEnd = (e: TouchEvent) => {
      // Whatever is up: a thumb that lifts after a panel opened must still stop the walk.
      const thumbLifted = handleTouchEnd(router, e.changedTouches, { setStick });
      // Only for touches of the game's own: this hears every lift on the page, and would eat the title's clicks.
      if (live() && [...e.changedTouches].some((t) => !ownsTouch(t.target))) e.preventDefault();
      // The stick's own thumb lifted, not just any finger: the knob goes home, and a frame still waiting to draw the
      // last move would push it back out.
      if (thumbLifted) rest();
    };

    // On the window, since the layer itself takes no touch (its style below says why), and not passive, so that preventDefault stops a scroll or a zoom.
    window.addEventListener('touchstart', onStart, { passive: false });
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd, { passive: false });
    window.addEventListener('touchcancel', onEnd, { passive: false });
    window.addEventListener('resize', onTurn);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      window.removeEventListener('resize', onTurn);
      cancelAnimationFrame(nubRafRef.current);
      setStick(0, 0); // clear on unmount
      setActive(false); // no way to play is left
    };
  }, [actionClaim]);

  const atWheel = useGameStore((s) => s.shipState === 'wheel'); // both hands are full: the gun is the big button's
  const binds = useGameStore((s) => s.binds > 0 && settled(s));
  const viewAt = viewButtonAt(useHudMode());
  const hookAt = useHookButton(), foe = useFoeNear();
  const hit: CSSProperties = { position: 'absolute', background: 'transparent', border: 'none', padding: 0, opacity: 0, pointerEvents: 'auto' };
  return (
    <div
      ref={rootRef}
      data-touch-layer
      style={{
        position: 'fixed', inset: 0, zIndex: 40, touchAction: 'none',
        // The layer lies over the whole screen: were it to take touches, nothing of the HUD under it could be pressed. Its buttons ask for them back.
        pointerEvents: 'none',
        WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none',
      }}
    >
      {active && <TouchControlsSurface />}

      {active && (
        <button data-touch-btn {...onTap(() => setActive(false))} aria-label={t('a11y.pause')} data-testid="touch-pause"
          style={{ ...hit, ...TOP_CLUSTER.pause }} />
      )}
      {active && (
        // Held, as on the mouse: the press strikes at once and begins the great blow, the lift throws it. Each carries its event's own time, since a stall
        // can hold two handlers apart and turn a tap into a hold.
        <button data-touch-btn aria-label={t('a11y.action')} data-testid="touch-action"
          onPointerDown={(e) => {
            if (panelOpen || !actionClaim.claim(e.pointerId)) return;
            capturePointer(e);
            useGameStore.getState().pressPrimary?.(0, 'touch', e.timeStamp);
          }}
          {...releaseHandlers((e) => { if (actionClaim.free(e.pointerId)) useGameStore.getState().releasePrimary?.('touch', e.timeStamp); })}
          onContextMenu={noMenu}
          style={{ ...hit, ...THUMB_CLUSTER.action }} />
      )}
      <GuardPad live={active && !panelOpen} />
      <PowerPad live={active && !panelOpen && !atWheel} />
      {active && !foe && (
        // The hand, where the guard is while a foe is near: it puts the block in hand where the sight is, or opens the chest there.
        <button data-touch-btn aria-label={t('a11y.place')} data-testid="touch-use"
          onPointerDown={() => { if (!panelOpen) useGameStore.getState().performVerb?.(2, 'use'); }}
          style={{ ...hit, ...THUMB_CLUSTER.use }} />
      )}
      {active && (
        <button data-touch-btn aria-label={t('a11y.jump')} data-testid="touch-jump"
          onPointerDown={() => { setIntent('kite', true); setIntent('jump', true); }}
          onPointerUp={() => { setIntent('kite', false); setIntent('jump', false); }}
          onPointerLeave={() => { setIntent('kite', false); setIntent('jump', false); }}
          style={{ ...hit, ...THUMB_CLUSTER.jump }} />
      )}
      {active && (
        // One press, one roll.
        <button data-touch-btn aria-label={t('a11y.dodge')} data-testid="touch-dodge"
          onPointerDown={() => {
            // Held up for a moment, so that what reads it once a frame cannot miss it, and then let go here: a tap as a panel opens must not wait for the way back.
            setIntent('dodge', true);
            setTimeout(() => setIntent('dodge', false), TAP_HOLD_MS);
          }}
          style={{ ...hit, ...THUMB_CLUSTER.dodge }} />
      )}
      {active && hookAt && (
        // Held like Q: the press throws, and the lift lets go of the line when the thumb stayed past the bite.
        <button data-touch-btn aria-label={t('a11y.hook')} data-testid="touch-hook"
          onPointerDown={(e) => { capturePointer(e); setIntent('hook', true); }}
          {...releaseHandlers(() => setIntent('hook', false))}
          onContextMenu={noMenu}
          style={{ ...hit, ...hookAt }} />
      )}

      {/* The bag: it opens the menu on the gear, and every other page is a tab from there. It opens under
          the finger, so it taps as Pause does (input/touchTap.ts). Talk is the prompt's own (ui/hud/ActPrompt.tsx). */}
      {active && (
        <button data-touch-btn {...onTap(() => { useGameStore.getState().setShowInventory(true); setActive(false); })} aria-label={t('a11y.bag')} data-testid="touch-bag"
          style={{ ...hit, ...TOP_CLUSTER.bag }} />
      )}

      {/* The fight's view: behind the hero, or their own eyes. */}
      {active && (
        <button data-touch-btn {...onTap(otherView)} aria-label={t('set.view')} data-testid="touch-view"
          style={{ ...hit, ...viewAt }} />
      )}

      {active && binds && (
        // Binding a monster, once it is had: a tap is the key's press and lift.
        <button data-touch-btn aria-label={t('controls.bind')} data-testid="touch-bind"
          onPointerDown={() => { setIntent('snare', true); setTimeout(() => setIntent('snare', false), TAP_HOLD_MS); }}
          style={{ ...hit, ...THUMB_CLUSTER.bind }} />
      )}
    </div>
  );
}
