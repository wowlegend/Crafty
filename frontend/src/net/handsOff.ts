// handsOff.ts: whether anybody sits at this page. A world on our server is awake, and paid for, as long as one page is in it, so one that was left open overnight goes
// home by itself, and whoever comes back to it steps in again by a press (session.ts keepGoing).

/** A long talk, a meal or another tab: nobody notices that they were out for that. */
export const HANDS_OFF_MS = 15 * 60_000;
let at = -Infinity;
export const touched = (when = performance.now()) => { at = when; };
/** For how long nobody has touched it. A hero whom monsters push about is nobody's hands: only a key, a mouse, a finger or a controller is. */
export function untouchedFor() {
  const now = performance.now(), pads = typeof navigator !== 'undefined' && navigator.getGamepads?.() || [];
  if (pads.some((p) => p?.connected && (p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.3 && Math.abs(a) < 0.99)))) at = now;
  return now - at;
}
const KINDS = ['keydown', 'pointerdown', 'mousemove', 'touchmove', 'wheel'] as const, now = (e: Event) => { const { movementX: x, movementY: y } = e as MouseEvent; if (e.type !== 'mousemove' || x || y) touched(); }, opts = { capture: true, passive: true };
/** Listens from now on; returns what ends it. */
export function watchHands() {
  touched();
  for (const kind of KINDS) window.addEventListener(kind, now, opts);
  return () => { for (const kind of KINDS) window.removeEventListener(kind, now, opts); };
}
