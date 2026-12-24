/** Whether this device has a screen that is touched, whatever else it has: an iPad with a trackpad calls itself a computer. */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return navigator.maxTouchPoints > 0 || !!window.matchMedia?.('(any-pointer: coarse)')?.matches;
}
