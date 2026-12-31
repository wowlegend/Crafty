// ownPress.ts: what spends, takes or undoes something wants a press of its own. A double click or a double tap is one wish, but
// its first press often puts something else under the finger at once (the next three runes, Buy where Equip was, one more of a
// weapon to forge), and the second would do that too, unread. So such a control says what a press on it does now, and a second
// press on the heels of the last, in the same place, for another deed, is dropped. The same deed pressed fast (a lantern, and
// another, and another) and a press that moved on are meant, and pass.

/** Two clicks are a double click for as long as this on Windows, and for less elsewhere. */
export const DOUBLE_MS = 500;
/** Two taps of one thumb land this near each other. */
const SAME_PX = 32;

interface Press { x: number; y: number; at: number; deed: string | null }
let last: Press | null = null;

/** Spread on the control. `deed` changes as soon as a press on it would do something else. */
export const ownPress = (deed: string) => ({ 'data-own-press': deed });

/** A press was made at (x, y): on a control that acts by itself without a click (touchTap.ts), or through the page's clicks here. */
export function notePressAt(x: number, y: number, deed: string | null = null) {
  const press: Press = last = { x, y, at: performance.now(), deed };
  // It counts from when what it did is on the page: a phone may take longer over that than a thumb over its second tap.
  setTimeout(() => { press.at = performance.now(); });
}

/** What was pressed left the page, and a controller's ring went on to `el` by itself: the thumb has not moved, so the last press counts as made there. */
export function pressWentTo(el: Element) {
  if (!last) return;
  const r = el.getBoundingClientRect();
  last.x = r.left + r.width / 2; last.y = r.top + r.height / 2;
}

function onClick(e: MouseEvent) {
  const on = e.target;
  if (!(on instanceof Element)) return;
  const deed = on.closest<HTMLElement>('[data-own-press]')?.dataset.ownPress ?? null;
  let x = e.clientX, y = e.clientY;
  if (!x && !y) { // a key's or a controller's: it is where its control is
    const r = on.getBoundingClientRect();
    if (!r.width) { last = null; return; }
    x = r.left + r.width / 2; y = r.top + r.height / 2;
  }
  if (deed !== null && last && last.deed !== deed && performance.now() - last.at < DOUBLE_MS && Math.hypot(x - last.x, y - last.y) < SAME_PX) {
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  notePressAt(x, y, deed);
}
if (typeof window !== 'undefined') window.addEventListener('click', onClick, true);
