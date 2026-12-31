import { onGlass } from './hands.ts';

/** Whether this device has a screen that is touched, whatever else it has: an iPad with a trackpad calls itself a computer. A laptop with one
 *  has both, and is one or the other by the hands on it: what is drawn by this answer follows onHands, or the words (i18n.ts useT) or the
 *  layout (ui/hudLayout.ts), which do. */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return onGlass() ?? (navigator.maxTouchPoints > 0 || !!window.matchMedia?.('(any-pointer: coarse)')?.matches);
}
