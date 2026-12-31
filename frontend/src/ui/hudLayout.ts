// hudLayout.ts: which of four layouts the HUD takes in this window. The places themselves are theme/hud.css's, by the `data-hud` this writes; that no two
// pieces meet is tests/e2e/hud-at-rest.spec.js's to say.
//   keys   a keyboard
//   tall   a touch screen with room, an iPad either way up: the thumbs have the bottom corners
//   phone  an upright phone
//   short  a phone on its side: all of it rides the top, since the thumb's buttons climb to within 73 px of it
import { useSyncExternalStore } from 'react';
import { onHands } from '../input/hands.ts';
import { isTouchDevice } from '../input/touchDevice.ts';

const PHONE_BELOW_W = 700;
const SHORT_BELOW_H = 560;

/** PURE. The layout for a viewport. */
export type HudMode = 'keys' | 'tall' | 'phone' | 'short';

export function hudMode(w: number, h: number, touch: boolean): HudMode {
  if (!touch) return 'keys';
  if (w > h && h < SHORT_BELOW_H) return 'short';
  return w < PHONE_BELOW_W ? 'phone' : 'tall';
}

/** useSyncExternalStore's subscribe for anything that follows the layout: the window's size, and the hands that play. */
export const subscribeResize = (onChange: () => void) => {
  window.addEventListener('resize', onChange);
  const end = onHands(onChange);
  return () => { end(); window.removeEventListener('resize', onChange); };
};
/** The layout for this window now. */
export const hudModeNow = () => hudMode(window.innerWidth, window.innerHeight, isTouchDevice());

/** The layout for this window, re-rendering only when it changes (a rotation or a resize: a rare event, never a frame). */
export function useHudMode() {
  return useSyncExternalStore(subscribeResize, hudModeNow, hudModeNow);
}
