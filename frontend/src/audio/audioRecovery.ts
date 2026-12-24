// When the shared AudioContext runs: not on a page nobody sees, and again after the platform stops it.
//
// iOS WebKit leaves a context 'interrupted' after an app switch, a call or Siri, and resume() alone can leave it there
// (WebKit bugs 273511 and 276016); it can also report 'running' while its clock has stopped (bug 263627). A suspend()
// then resume() recovers both (MDN, BaseAudioContext.state, "Resuming interrupted play states in iOS Safari", and the
// workaround in bug 276016). Nothing here changes a level: it only restarts the clock the mix already runs on.

// The events that carry user activation (HTML, "activation-triggering input event": keydown, mousedown, pointerdown
// from a mouse, pointerup otherwise, touchend), plus click, which WebKit dispatches inside the tap's gesture.
const GESTURE_EVENTS = ['keydown', 'mousedown', 'pointerdown', 'pointerup', 'touchend', 'click'];
const LISTEN = { capture: true, passive: true };

/** @internal How long a 'running' context's clock may stand still after the page comes back before it counts as stopped. */
export const FROZEN_CLOCK_MS = 300;

/** Calls `fn` at the start of every user gesture, before the page's own handlers; returns the uninstaller. */
export function onUserGesture(fn: () => void) {
  for (const type of GESTURE_EVENTS) window.addEventListener(type, fn, LISTEN);
  return () => { for (const type of GESTURE_EVENTS) window.removeEventListener(type, fn, LISTEN); };
}

/** True for any state the game cannot play in but can leave: 'suspended', 'interrupted' or a state not yet named. */
function contextNeedsRecovery(ctx: AudioContext | null | undefined) {
  return !!ctx && ctx.state !== 'running' && ctx.state !== 'closed';
}

const warn = (e: unknown) => console.warn('Audio context restart refused:', e);

/**
 * suspend() then resume(), both asked for now: the context runs them in order, and resume() is inside the caller's
 * gesture. A context already 'suspended' needs only the resume(), so a browser that never interrupts one (Chromium)
 * is never asked to suspend a context it is about to start.
 */
function restartContext(ctx: AudioContext | null | undefined) {
  if (!ctx || ctx.state === 'closed') return;
  if (ctx.state !== 'suspended' && typeof ctx.suspend === 'function') Promise.resolve(ctx.suspend()).catch(warn);
  Promise.resolve(ctx.resume()).catch(warn);
}

export const pageHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

/** Restarts the context if it needs recovery, unless the page is hidden: it comes back with the page. */
export function wakeContext(ctx: AudioContext | null | undefined) {
  if (!pageHidden() && contextNeedsRecovery(ctx)) restartContext(ctx);
}

/** Whether a sound started now is heard now. One started on a stopped clock waits for it, and a minute of heartbeats would
 *  then beat at once. One that has never run counts only during a press, for the tap that starts it makes a sound itself: with
 *  nobody at the title, a storm's thunder would wait there and all strike at the first tap. */
export const canSound = (ctx: AudioContext | null | undefined): ctx is AudioContext => !!ctx && !pageHidden() && (ctx.state as string) !== 'interrupted' && ctx.state !== 'closed'
  && !(ctx.state === 'suspended' && (ctx.currentTime > 0 || navigator.userActivation?.isActive === false));

/** Calls `away` when the page is hidden (another tab, another app, a locked phone), `back` when it is shown again (also out
 *  of the back-forward cache, by pageshow). Returns the uninstaller. */
export function onPageAway(away: () => void, back: () => void) {
  const turn = () => (pageHidden() ? away() : back());
  document.addEventListener('visibilitychange', turn);
  window.addEventListener('pageshow', turn);
  return () => {
    document.removeEventListener('visibilitychange', turn);
    window.removeEventListener('pageshow', turn);
  };
}

/**
 * Stops the context `getCtx()` returns while the page is hidden, and recovers it on every gesture and when the page is
 * shown again. A context that says it runs then is restarted if its clock has not moved for FROZEN_CLOCK_MS. Returns the
 * uninstaller.
 */
export function installAudioRecovery(getCtx: () => AudioContext | null | undefined) {
  let frozenCheck: ReturnType<typeof setTimeout> | undefined;
  const offGesture = onUserGesture(() => wakeContext(getCtx()));
  const offAway = onPageAway(() => {
    clearTimeout(frozenCheck);
    // Whatever it says it is: a resume() still on its way would start it behind the player's back.
    const ctx = getCtx();
    if (ctx && ctx.state !== 'closed') Promise.resolve(ctx.suspend()).catch(warn);
  }, () => {
    const ctx = getCtx();
    if (!ctx || ctx.state === 'closed') return;
    // The suspend() above may still be on its way: resume() goes in behind it, and does nothing to a context that runs.
    if (contextNeedsRecovery(ctx)) restartContext(ctx);
    else Promise.resolve(ctx.resume()).catch(warn);
    const before = ctx.currentTime;
    clearTimeout(frozenCheck);
    frozenCheck = setTimeout(() => {
      if (ctx.state === 'running' && ctx.currentTime === before) restartContext(ctx);
    }, FROZEN_CLOCK_MS);
  });
  return () => {
    offGesture();
    offAway();
    clearTimeout(frozenCheck);
  };
}
