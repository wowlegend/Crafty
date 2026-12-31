// hudLayout.ts: the HUD's layout (hudMode.ts) as this window has it now.
import { useSyncExternalStore } from 'react';
import { onHands } from '../input/hands.ts';
import { isTouchDevice } from '../input/touchDevice.ts';
import { hudMode } from './hudMode.ts';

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
