// browserBeat.ts: whether the browser itself gives only thirty frames a second. Low Power Mode does that in Safari and Energy Saver
// in Chrome, and a card with work for two frames of sixty looks just the same from the frames drawn. So a run of such frames
// is met with a question: for a few beats nothing is drawn, and a browser that could give more gives it then. Asked once
// for a run, behind the title where it can be (a fifth of a second with nothing new on the screen), and for a slow card the
// first two quick beats end it.

/** `halved`: thirty a second is the browser's own pace, and says nothing of the card. */
export interface Beat { halved: boolean; last: number; quick: number; slow: number; rest: number; again: number }
export const createBeat = (): Beat => ({ halved: false, last: -Infinity, quick: 0, slow: 0, rest: 0, again: -Infinity });

/** A gap between two beats under this is more than thirty a second, and one between the next two is thirty, ms. */
const QUICK = 21, SLOW = 28, LATE = 42;
/** Slow beats in a row before the question, the beats it takes, and how long an answer against it holds, ms. */
const RUN = 10, REST = 6, HOLDS = 60_000;

/** One animation frame at `t`. True to draw nothing on it. `asks`: whether the answer is worth a pause. */
export function feelBeat(b: Beat, t: number, asks: boolean): boolean {
  const gap = t - b.last;
  b.last = t;
  b.quick = gap < QUICK ? b.quick + 1 : 0; // two in a row: a late frame shortens the gap after it
  b.slow = gap > SLOW && gap < LATE ? b.slow + 1 : 0;
  if (b.quick >= 2) {
    b.halved = false;
    if (b.rest > 0) { b.rest = 0; b.again = t + HOLDS; }
  } else if (b.rest > 0) {
    b.rest -= 1;
    if (b.rest === 0) b.halved = b.slow >= 3; // the first beats still wait for what was drawn before them
  } else if (asks && !b.halved && b.slow >= RUN && t >= b.again) {
    b.rest = REST;
    b.slow = 0;
  }
  return b.rest > 0;
}

/** The browser's, as the game canvas feels it (FrameCap.ts). */
export const beat = createBeat();
