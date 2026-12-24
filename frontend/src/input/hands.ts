// hands.ts: a laptop whose screen can be touched has a mouse and keys as well, so the hands that pressed last decide what stands on the screen
// and what its lines name, as they do for a controller (input/pad.ts), and until a finger comes it is a laptop. A phone or a tablet has its glass
// whatever is plugged into it: its first pointer is coarse, or its browser has no pointer to lock.
import { releasePointerLock } from './pointerLock.ts';
import { isTextEntry } from './textEntry.ts';

// Asked once: a page on its way out answers no to every media query.
const both = typeof window !== 'undefined' && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0
  && !!window.matchMedia?.('(pointer: fine)')?.matches && typeof document.documentElement.requestPointerLock === 'function';
let finger = false;
const heard = new Set<() => void>();

/** On such a laptop, whether a finger plays now; null on every other device, which has one pair of hands for good. */
export const onGlass = (): boolean | null => (both ? finger : null);
/** Told when the hands change, once the press that changed them is over: what was under it is still there to take it. */
export const onHands = (tell: () => void) => { heard.add(tell); return () => { heard.delete(tell); }; };

if (both) {
  let owed = false;
  const tell = () => { if (owed) setTimeout(() => { owed = false; for (const f of heard) f(); }); };
  const now = (glass: boolean) => {
    if (glass === finger) return;
    finger = glass;
    owed = true;
    if (glass) releasePointerLock(); // under a lock a tap comes from the corner of the screen (pointerLock.ts), and play goes on without it (player/keys.ts)
  };
  const opts = { capture: true, passive: true };
  window.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'pen') now(e.pointerType === 'touch'); }, opts);
  window.addEventListener('pointerup', tell, opts);
  window.addEventListener('pointercancel', tell, opts);
  window.addEventListener('keydown', (e) => { if (!isTextEntry(e.target)) { now(false); tell(); } }, opts); // a screen's own keyboard types too
}
