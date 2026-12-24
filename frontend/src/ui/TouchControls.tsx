import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { isTouchDevice } from '../input/touchDevice.ts';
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
import { turnView } from '../fight/viewPick.ts';
import { useHookButton } from './useHookButton.ts';
import { GameMethods } from '../GameMethods.ts';
import { PowerPad } from './touch/PowerPad.tsx';
import { GuardPad } from './touch/GuardPad.tsx';
import { useHand } from './touch/fightNow.ts';
import { slideLook } from './touch/slideLook.ts';

/**
 * TouchControls (M1 wiring + M2 visible surface) -- the touch overlay. Desktop-inert
 * BY CONSTRUCTION: it renders only on touch devices. It writes ONLY through setIntent / setActive /
 * store.performVerb -- NEVER reads the browser pointer-lock element (single-active-authority) and
 * NEVER setState per move (Game-Loop-Isolation, trap-6). The visible glyphs live in
 * <TouchControlsSurface> (pointerEvents:none); the transparent data-touch-btn hit-areas, aligned to
 * those glyphs, are the real targets.
 */
interface Covered { powersOpen: boolean; otherPanelOpen: boolean }
export default function TouchControls({ powersOpen = false, otherPanelOpen = false }: Partial<Covered>) {
  if (!isTouchDevice()) return null;
  return <TouchControlsLive powersOpen={powersOpen} otherPanelOpen={otherPanelOpen} />;
}

// PHASE 0c — PRESS-AND-HOLD CONTROLS (plan docs/superpowers/plans/2026-10-27-crafty-touch-hold.md).
//
// A press keeps its pointer: with capture, a thumb that drifts off the control still releases ON it. A synthetic or
// already-ended pointer cannot be captured (setPointerCapture throws NotFoundError), and jsdom has no capture at all;
// the release handlers below still end the hold, so the throw is swallowed rather than allowed to abort the press.
function capturePointer(e: PointerEvent) {
  const el = e.currentTarget;
  if (!el || typeof el.setPointerCapture !== 'function') return;
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // see above: the press stands; a release handler ends it
  }
}
// Every way a touch can end. iOS can swallow pointerup inside a system gesture and deliver pointercancel instead;
// capture can be lost with neither; pointerleave covers a browser that does not capture. Each handler must be
// idempotent, because one lift delivers pointerup AND lostpointercapture AND (for touch) pointerleave.
const releaseHandlers = (end: (e: PointerEvent) => void) => ({ onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end, onPointerLeave: end });
// A long press must not raise a platform menu over a hold control. Defensive: not verified on a device.
const noMenu = (e: MouseEvent) => e.preventDefault();
// Ends every hold at once: the hook's and the jump's intents drop, and the touch heavy is CANCELLED, never thrown. For every way a held
// control loses its finger without a lift reaching it. The power button's own hold is PowerPad's to drop.
function dropHolds(actionClaim: ReturnType<typeof makePointerClaim>) {
  if (actionClaim.clear()) cancelHeavy();
  GameMethods.fishing?.release();
  for (const held of ['hook', 'kite', 'jump'] as const) setIntent(held, false);
}

// powersOpen, otherPanelOpen: the Powers and the Feats flags, from App, for the hold cancel below. Show Stats is not a
// panel (ui/panelState.js): it draws a readout in the canvas, and the buttons stay live under it.
/** Where the move thumb has pushed the knob, pixels from its middle; null at rest. */
type Nub = ReturnType<typeof handleTouchMove>;

function TouchControlsLive({ powersOpen, otherPanelOpen }: Covered) {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  const routerRef = useRef(makeTouchRouter());
  const active = useActiveInput();              // SAFE reactive read (transition-state only)
  // W4-T11: the drawn knob follows the thumb by a direct DOM write, one a frame, never React state (GLI trap-6): where it
  // should be, and the frame that will put it there.
  const nubRef = useRef<Nub>(null);
  const nubRafRef = useRef(0);
  // The action button's held charge belongs to ONE finger: a second finger's press does not swing again
  // or take the charge over, and its lift does not throw or end the first finger's heavy.
  const [actionClaim] = useState(() => makePointerClaim());
  const [look] = useState(() => ({ action: slideLook(), jump: slideLook(), hook: slideLook() }));
  // EVERY surface that covers the game (panelState.js coveringSurfaceUp: a panel, the ending, the lost-context panel). A
  // held control must not outlive one going up (review F3): the WORLD opener (a chest, through the interact verb) does
  // not lower `active` on touch — there is no pointer lock to lose — so a held heavy kept slowing the walk behind the chest and
  // threw on the lift. A boolean
  // selector: it re-renders only on the open/close transition, so Game-Loop Isolation holds.
  const storePanelOpen = useGameStore((s) => coveringSurfaceUp(s));
  const panelOpen = storePanelOpen || powersOpen || otherPanelOpen;
  // A hold must end however its control goes away, or the next press has no rising edge and is eaten. Input going
  // dead (pause, death), a panel opening or unmounting drops it at once — the heavy is CANCELLED, never thrown.
  useEffect(() => {
    if (active && !panelOpen) return;
    dropHolds(actionClaim);
  }, [active, panelOpen, actionClaim]);
  // The page losing focus or going away (review round 2): an app switch, the multitasking gesture or a navigation can
  // take the finger with no pointerup, cancel or lost capture reaching the control. The heavy kept charging, and its
  // claim refused every later press on the action button.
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

    // Touches that start on a UI control are owned by that control's own handler -- skip them here so a tap
    // never also starts a move/look zone (no camera jump) and preventDefault() never eats its click.
    //
    // X3: this used to match ONLY `button[data-touch-btn]`, so a hotbar slot -- a `<button
    // data-hotbar-block>` inside `[data-hud-interactive]` -- was treated as scenery, routed into a look-drag,
    // and had its synthesized click suppressed. A voxel BUILDING game was locked to one block on iPad.
    //
    // Widening the selector alone did NOT fix it, which a live DOM probe showed and a code reading did not:
    // this root is `inset:0` with default `pointer-events:auto`, so it was the TOPMOST element everywhere.
    // `elementFromPoint` at a hotbar slot returned THIS DIV, never the hotbar, and the `data-touch-btn`
    // buttons only ever worked because they are its CHILDREN. The ownership test was asking the wrong
    // element. The root is now transparent to hit-testing (see the style below) so the real target is the
    // HUD control itself; `t.target` is then exactly the element the touch began on.
    const isButton = (t: Touch) => ownsTouch(t.target);

    // FOCUS GATE. `getInput().active` alone is not the invariant. There are TWO panel openers with
    // different focus contracts: the bag lowers `active` by hand, the WORLD opener (Terrain's
    // open(h), via the interact verb) does not — it gets away with it on desktop only because exiting
    // pointer-lock lowers `active` as a side effect. On touch there is no pointer lock, so opening a chest
    // by walking up to it left `active` true and every tap inside that panel was swallowed by the
    // look-drag router. Reading the covering surfaces (panelState.js coveringSurfaceUp: every panel, the ending,
    // the lost-context panel) instead of lowering `active` in a third place: two hand-maintained copies of
    // this invariant already drifted once (2026-06-07), which is why panelState.js exists. Not the death
    // screen: a death drops `active` itself (player/Player.tsx resetInput). Transient getState read
    // at EVENT time — not a subscription, so Game-Loop-Isolation holds.
    const touchFocusOpen = () => getInput().active && !coveringSurfaceUp(useGameStore.getState());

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
      if (!touchFocusOpen()) return; // focus gate: paused, or ANY panel open (see touchFocusOpen)
      const w = window.innerWidth;
      let routed = false;
      for (const t of e.changedTouches) if (!isButton(t)) { router.onStart(t, w); routed = true; }
      if (routed) e.preventDefault(); // skip for pure button taps so iOS does not suppress onPointerUp
    };
    const onMove = (e: TouchEvent) => {
      if (!touchFocusOpen()) return; // focus gate: let panel scroll / native touch through
      const n = handleTouchMove(router, e.changedTouches, { camera: camera(), setStick, sensitivity: useGameStore.getState().lookSensitivity ?? 1 });
      e.preventDefault();
      // The move INTENTS are written every event inside handleTouchMove; this only nudges the drawn knob, and only when
      // the move thumb is in this batch (n is null on a look-only event -> the held stick is not recentred).
      if (n) {
        nubRef.current = n;
        nubRafRef.current ||= requestAnimationFrame(() => {
          nubRafRef.current = 0;
          placeKnob(nubRef.current);
        });
      }
    };
    const onEnd = (e: TouchEvent) => {
      // Cleanup runs UNCONDITIONALLY and before any gate: a touch that ends after the gate closed (a panel
      // opened mid-drag) must still clear its intents, or the player keeps walking with no finger down.
      const thumbLifted = handleTouchEnd(router, e.changedTouches, { setStick });
      // preventDefault, however, is ONLY for touches we actually own. This handler used to be bound to the
      // root layer, which never saw a menu touch, so an unconditional preventDefault here was harmless.
      // Bound to `window` (X3) it sees every touchend in the app — and it suppressed the synthesized click
      // on the title screen's "Start Adventure", killing touch cold-start outright.
      if (touchFocusOpen() && [...e.changedTouches].some((t) => !ownsTouch(t.target))) e.preventDefault();
      // The stick's own thumb lifted, not just any finger: the knob goes home, and a frame still waiting to draw the
      // last move would push it back out.
      if (thumbLifted) rest();
    };

    // X3: these listen on WINDOW, not on this root. The root is now `pointer-events:none` so a tap reaches
    // the HUD control underneath it; that also means the root stops being an ancestor of the touch target,
    // so a listener bound to it would never fire and move/look would die entirely. Window sees every touch
    // regardless of which element it landed on, which is what a global input router actually wants.
    // passive:false so preventDefault() actually cancels scroll/zoom/pull-to-refresh (spec section 4).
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
      if (isTouchDevice()) setActive(false); // or the gate stays open with nothing to close it; the hands that took over play on (input/hands.ts)
    };
  }, [actionClaim]);

  const atWheel = useGameStore((s) => s.shipState === 'wheel'); // both hands are full: the gun is the big button's
  const binds = useGameStore((s) => s.binds > 0 && settled(s));
  const viewAt = viewButtonAt(useHudMode());
  const hookAt = useHookButton(), hand = useHand();
  // pointerEvents 'auto' re-enables hit-testing on each control, since the root below is now 'none' (X3).
  const hit: CSSProperties = { position: 'absolute', background: 'transparent', border: 'none', padding: 0, opacity: 0, pointerEvents: 'auto' };
  return (
    <div
      ref={rootRef}
      data-touch-layer
      style={{
        position: 'fixed', inset: 0, zIndex: 40, touchAction: 'none',
        // X3: pointerEvents 'none' is LOAD-BEARING, not cosmetic. This layer is inset:0 over the whole
        // viewport, so while it was hit-testable it was the topmost element EVERYWHERE and swallowed every
        // tap aimed at the HUD beneath it — the hotbar could not be clicked at all on touch. Its own
        // controls opt back in via `hit` above, and the touch listeners moved to `window` so routing still
        // sees everything. Do not "tidy" this back to auto.
        pointerEvents: 'none',
        WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none',
      }}
    >
      {active && <TouchControlsSurface />}

      {active && (
        // As Esc does: the settings, with Resume at the top of them.
        <button data-touch-btn {...onTap(() => { useGameStore.getState().setShowSettings(true); setActive(false); })} aria-label={t('a11y.pause')} data-testid="touch-pause"
          style={{ ...hit, ...TOP_CLUSTER.pause }} />
      )}
      {active && (
        // PHASE 0c: the primary is press-and-hold, as on the mouse. The press swings AT ONCE (never delayed to the
        // release) and, on an attack, begins the heavy's charge; the release throws it once charged. Both go through
        // the store seams player/keys.ts publishes beside performVerb, as the 'touch' source, so a compat mouseup from a
        // second finger's tap cannot end this charge (heavyAttack.releaseHeavy checks the source). This used to
        // dispatch on pointerup with no release at all, so the heavy could never be performed on touch.
        // Per finger (F6): only the claiming pointer presses and only it releases; refused while a panel is open (F3).
        // Each carries its event's own time (e.timeStamp): the game reads the hold on the finger, not on handlers a
        // stall can hold apart — a tap whose lift was handled late threw the heavy.
        <button data-touch-btn aria-label={t('a11y.action')} data-testid="touch-action"
          onPointerDown={(e) => {
            if (panelOpen || !actionClaim.claim(e.pointerId)) return;
            capturePointer(e);
            look.action.down(e);
            useGameStore.getState().pressPrimary?.(0, 'touch', e.timeStamp);
          }}
          onPointerMove={look.action.move}
          {...releaseHandlers((e) => { if (actionClaim.free(e.pointerId)) useGameStore.getState().releasePrimary?.('touch', e.timeStamp); })}
          onContextMenu={noMenu}
          style={{ ...hit, ...THUMB_CLUSTER.action }} />
      )}
      <GuardPad live={active && !panelOpen} />
      <PowerPad live={active && !panelOpen && !atWheel} />
      {active && hand && (
        // The hand, where the guard is while a foe is near: it puts the block in hand where the sight is, or opens the chest there.
        <button data-touch-btn aria-label={t('a11y.place')} data-testid="touch-use"
          onPointerDown={() => { if (!panelOpen) useGameStore.getState().performVerb?.(2, 'use'); }}
          style={{ ...hit, ...THUMB_CLUSTER.use }} />
      )}
      {active && (
        <button data-touch-btn aria-label={t('a11y.jump')} data-testid="touch-jump"
          onPointerDown={(e) => { capturePointer(e); look.jump.down(e); setIntent('kite', true); setIntent('jump', true); }}
          onPointerMove={look.jump.move}
          {...releaseHandlers(() => { setIntent('kite', false); setIntent('jump', false); })}
          onContextMenu={noMenu}
          style={{ ...hit, ...THUMB_CLUSTER.jump }} />
      )}
      {active && (
        // M3 #6: touch DODGE -- edge-triggered (the dodge state machine in player/dodge.ts consumes the intent,
        // so one press = one roll); mirrors the glyph in TouchControlsSurface.
        <button data-touch-btn aria-label={t('a11y.dodge')} data-testid="touch-dodge"
          onPointerDown={() => {
            // PULSED: held long enough that a once-per-frame state machine
            // cannot miss the rising edge, then cleared. Setting it true with no release relied entirely
            // on the consumer to clear it, and the consumer only clears while input is LOCKED — so a tap
            // that landed as a panel opened stayed queued and spent itself as a roll on the way back.
            setIntent('dodge', true);
            setTimeout(() => setIntent('dodge', false), TAP_HOLD_MS);
          }}
          style={{ ...hit, ...THUMB_CLUSTER.dodge }} />
      )}
      {active && hookAt && (
        // Held like Q: the press throws, and the lift lets go of the line when the thumb stayed past the bite.
        <button data-touch-btn aria-label={t('a11y.hook')} data-testid="touch-hook"
          onPointerDown={(e) => { capturePointer(e); look.hook.down(e); setIntent('hook', true); }}
          onPointerMove={look.hook.move}
          {...releaseHandlers(() => setIntent('hook', false))}
          onContextMenu={noMenu}
          style={{ ...hit, ...hookAt }} />
      )}

      {/* The bag: it opens the menu on the gear, and every other page is a tab from there. It opens under
          the finger, so it taps as Pause does (input/touchTap.ts). Talk is the prompt's own (ui/hud/ActPrompt.jsx). */}
      {active && (
        <button data-touch-btn {...onTap(() => { useGameStore.getState().setShowInventory(true); setActive(false); })} aria-label={t('a11y.bag')} data-testid="touch-bag"
          style={{ ...hit, ...TOP_CLUSTER.bag }} />
      )}

      {/* The fight's view: behind the hero, or their own eyes. */}
      {active && (
        <button data-touch-btn {...onTap(turnView)} aria-label={t('set.view')} data-testid="touch-view"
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
