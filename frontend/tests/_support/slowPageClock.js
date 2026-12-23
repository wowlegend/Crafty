/** Slows performance.now to `factor` of real time from this moment, continuous at the switch. framer-motion reads it on
 *  every frame and its springs and tweens run against it, so at a tenth a 350 ms spring lasts 3.5 s and a frame that stalls
 *  for a second still lands inside it. Undo with restorePageClock. */
export function slowPageClock(factor) {
  const real = performance.now.bind(performance);
  const base = real();
  performance.now = () => base + (real() - base) * factor;
}

/** Puts performance.now back, whatever state it was left in. */
export function restorePageClock() {
  if (Object.prototype.hasOwnProperty.call(performance, 'now')) delete performance.now;
}
