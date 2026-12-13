// liftOrClick.js — a control a finger works on the lift, a mouse or a key on the click (AUDIT:replica-1101:4-ui-16).
//
// A tap's click never comes while another finger is down: Chromium cancels the tap when a second pointer goes down, and
// iOS's tap recognizer fails while another touch is tracked. So Pause, the hotbar slots and the Settings gear, which
// acted on the click, did nothing while the left thumb held the joystick. They act on a touch's lift instead.
//
// THE GHOST CLICK. After a lift the browser sends a click, hit-tested wherever the finger was. Acting on the lift mounts a
// surface under the finger (the resume overlay after Pause, the Settings scrim after the gear), and that click then
// resumed play or closed Settings at once. So a lift swallows the next click, in the capture phase on the window,
// within GHOST_MS; a click with no lift before it (a mouse, a key) acts as before.

/** How long after a lift its click may still arrive. */
export const GHOST_MS = 700;

let liftedAt = -Infinity;

/**
 * Handlers for a control: `act` runs once per press, on a touch's lift or on any other click.
 * @param {(e: Event) => void} act
 * @param {Window} [win]
 */
export function liftOrClick(act, win = window) {
  return {
    onPointerUp: (e) => {
      if (e.pointerType !== 'touch') return;
      liftedAt = e.timeStamp;
      act(e);
      const swallow = (ev) => {
        win.removeEventListener('click', swallow, true);
        if (ev.timeStamp - liftedAt < GHOST_MS) {
          ev.preventDefault();
          ev.stopPropagation();
        }
      };
      win.addEventListener('click', swallow, true);
      setTimeout(() => win.removeEventListener('click', swallow, true), GHOST_MS);
    },
    onClick: (e) => {
      if (e.timeStamp - liftedAt < GHOST_MS) return;
      act(e);
    },
  };
}
