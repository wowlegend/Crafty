import { onGlass } from './hands.ts';

/**
 * isTouchDevice() -- capability detection for whether to mount the touch overlay (spec section 5).
 * Uses any-pointer:coarse (NOT pointer:coarse) so a hybrid iPad-with-trackpad -- which reports a
 * desktop-class UA + pointer:fine -- still registers its touchscreen. 3-tier, SSR-safe.
 * A laptop with a touch screen has both, and is one or the other by the hands on it (hands.ts): what is drawn by this answer
 * follows onHands, or the words (i18n.ts useT) or the layout (ui/hudLayout.ts), which do.
 */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const glass = onGlass();
  if (glass !== null) return glass;
  if (window.PointerEvent && 'maxTouchPoints' in navigator) {
    if (navigator.maxTouchPoints > 0) return true;
    // a fine-only device with PointerEvent + 0 touch points is desktop, UNLESS any-pointer:coarse
    return window.matchMedia?.('(any-pointer: coarse)')?.matches ?? false;
  }
  return (window.matchMedia?.('(any-pointer: coarse)')?.matches ?? false) || 'ontouchstart' in window;
}

/**
 * "Touch-UI mode" -- whether the touch UI (overlay + HUD adaptations like hiding the keyboard
 * cheatsheet) should be active. True on a real touch device. Lets the overlay AND the
 * HUD key off ONE consistent predicate.
 */
export function isTouchUIMode(): boolean {
  return isTouchDevice();
}
