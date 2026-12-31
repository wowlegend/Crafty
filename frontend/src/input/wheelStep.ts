// wheelStep.ts: the wheel walks the belt a slot a notch, not a slot an event. What a notch reports runs from 4 px (Safari and Chrome on a Mac) to 120 (Chrome on
// Linux) or 3 lines (Firefox), and a trackpad sends dozens of small events and goes on after the fingers have lifted, so no number of pixels is one
// notch. Here a gesture is a run of events one way with no pause in it: its first slot comes at once, and another with every STEP_PX more.

/** The smallest notch any browser reports. */
const START_PX = 4;
/** One notch in Chrome on Windows. */
const STEP_PX = 100;
/** A pause longer than this begins another. A trackpad's events come about every frame. */
const GESTURE_GAP_MS = 80;
const LINE_PX = 40;
const PAGE_PX = 800;

type Turn = Partial<Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode'>> & Pick<WheelEvent, 'timeStamp'>;

/** A stepper for one listener. Feed it every wheel event; it returns -1, 0 or +1 slots. */
export function makeWheelStepper() {
  let moved = 0;
  let dir = 0;
  let last = -Infinity;
  let stepped = false;
  return (e: Turn): -1 | 0 | 1 => {
    const unit = e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? PAGE_PX : 1;
    const dy = (e.deltaY || 0) * unit;
    const dx = (e.deltaX || 0) * unit;
    // A sideways swipe, or a mostly sideways one, is not a scroll through the bar.
    if (dy === 0 || Math.abs(dy) <= Math.abs(dx)) return 0;
    const sign = dy > 0 ? 1 : -1;
    if (e.timeStamp - last > GESTURE_GAP_MS || sign !== dir) {
      moved = 0;
      stepped = false;
      dir = sign;
    }
    last = e.timeStamp;
    moved += Math.abs(dy);
    if (moved < (stepped ? STEP_PX : START_PX)) return 0;
    moved = 0;
    stepped = true;
    return sign;
  };
}

/** The slot `step` on from `index` in a bar of `size`. A block chosen from the bag that has no slot of its own (-1: snow, leaves) stands in the last one
 *  (ui/hud/Belt.tsx), and the wheel goes on from there. */
export function nextHotbarSlot(index: number, step: number, size: number) {
  return ((index < 0 ? size - 1 : index) + step + size) % size;
}
