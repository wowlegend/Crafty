// compatMouse.ts: the mouse's press and release, without the ones a browser makes up. It follows a tap on the glass with a mousedown and a mouseup at
// the same place, and the game hears the mouse on the whole window: unfiltered, every tap on any button also struck, dug or built.
import { padPresses } from './pad.ts';
import type { PrimaryInput } from './primaryInput.ts';

/** How long after a finger or a pen a mouse press is its echo, ms. A real click so soon after a touch is lost. */
export const COMPAT_MOUSE_WINDOW_MS = 800;

/** Chromium says of a mouse event whether a touch made it. */
type Press = Pick<MouseEvent, 'button' | 'timeStamp'> & { sourceCapabilities?: { firesTouchEvents?: boolean } | null };

const TOUCHES = ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel'];

/** Hear the mouse on `target`. Each press and release carries its event's own time, which a stalled handler does not change. */
export function installPrimaryMouse({ pressPrimary, releaseHeavySwing, now, target = window }: {
  pressPrimary: PrimaryInput['pressPrimary']; releaseHeavySwing: PrimaryInput['releasePrimary']; now: () => number; target?: Window;
}) {
  let touchedAt = -Infinity;
  /** What each button's press was said to be: its release is the same, though a finger came down between the two or the window has closed. */
  const downWasEcho = new Map<number, boolean>();
  const dropped = { mousedown: 0, mouseup: 0 };
  const isEcho = (e: Press) => !!e.sourceCapabilities?.firesTouchEvents || now() - touchedAt < COMPAT_MOUSE_WINDOW_MS;
  const onTouch = (e: Event) => { const { pointerType = 'touch' } = e as Partial<PointerEvent>; if (pointerType && pointerType !== 'mouse') touchedAt = now(); };
  const onDown = (e: Press) => {
    const echo = !padPresses.has(e) && isEcho(e);
    downWasEcho.set(e.button, echo);
    if (echo) dropped.mousedown += 1; else pressPrimary(e.button, 'mouse', e.timeStamp);
  };
  const onUp = (e: Press) => {
    const echo = downWasEcho.get(e.button) ?? isEcho(e);
    downWasEcho.delete(e.button);
    if (e.button !== 0) return;
    if (echo) dropped.mouseup += 1; else releaseHeavySwing('mouse', e.timeStamp);
  };
  for (const type of TOUCHES) target.addEventListener(type, onTouch, { capture: true, passive: true });
  target.addEventListener('mousedown', onDown);
  target.addEventListener('mouseup', onUp);
  return {
    /** What it has dropped, for the tests' bridge. */
    dropped: () => ({ ...dropped }),
    remove() {
      for (const type of TOUCHES) target.removeEventListener(type, onTouch, { capture: true });
      target.removeEventListener('mousedown', onDown);
      target.removeEventListener('mouseup', onUp);
    },
  };
}
